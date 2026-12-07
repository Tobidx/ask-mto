"""
Configuration settings for the Ask MTO application.
"""
import json
import os
import random
import re
import time
import uuid
import yaml
from threading import Lock, Thread
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from typing import Optional, Dict, Any, List
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

# Initialize FastAPI app
app = FastAPI()

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Allows all origins
    allow_credentials=True,
    allow_methods=["*"],  # Allows all methods
    allow_headers=["*"],  # Allows all headers
)

# Simple test endpoint that should always work
@app.get("/test")
async def test():
    """A simple test endpoint that should always work."""
    return {"status": "ok", "message": "Test endpoint is working!"}

# Health check endpoint
@app.get("/")
async def root():
    return {"status": "healthy"}

@app.get("/health")
async def health_check():
    return {"status": "healthy"}

print("✅ Basic FastAPI routes initialized successfully!")

# Now import the complex dependencies
from langchain_community.embeddings import OpenAIEmbeddings
from langchain_community.vectorstores import FAISS
from langchain_openai import ChatOpenAI
from langchain.chains import RetrievalQA, LLMChain
from langchain_core.prompts import PromptTemplate

from app.config import config
from app.cosmosdb import store_session
from app.monitoring import track_request, track_rag_performance, log_info, log_error
from app.semantic_kernel import enhance_answer, suggest_followups, store_conversation
from app.verifier import verify_answer, regenerate_answer
from app.router import route_message
from app.planner import build_plan, record_progress, weak_topics_from_stats
from app.store import load_state, save_state

print("✅ All dependencies imported successfully!")

# ─── Get Absolute Paths ──────────────────────────────────────────────────
# Ensures files are found regardless of where the script is run
APP_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(APP_DIR)
VECTORSTORE_PATH = os.path.join(PROJECT_DIR, "vectorstore")
PROMPT_PATH = os.path.join(PROJECT_DIR, "prompt.yaml")

print(f"✅ APP_DIR: {APP_DIR}")
print(f"✅ PROJECT_DIR: {PROJECT_DIR}")
print(f"✅ VECTORSTORE_PATH: {VECTORSTORE_PATH}")
print(f"✅ PROMPT_PATH: {PROMPT_PATH}")

# ─── Load environment ───────────────────────────────────────────────────────────
load_dotenv()
config.validate()
OPENAI_API_KEY = config.OPENAI_API_KEY

# ─── Lazy Loading Singleton for RAG Components ──────────────────────────
class RAGComponents:
    _instance = None
    _lock = Lock()

    def __init__(self):
        self.qa_chain = None
        self.fallback_chain = None
        self.condense_chain = None
        self.answer_chain = None
        self.quiz_chain = None
        self.retriever = None
        self.stream_llm = None
        self.direct_llm = None
        self.qa_prompt = None
        self.answer_prompt = None

    @classmethod
    def get_instance(cls):
        if not cls._instance:
            with cls._lock:
                if not cls._instance:
                    print("🚀 Initializing RAG components for the first time...")
                    start_time = time.time()
                    cls._instance = cls()
                    cls._instance._load_components()
                    end_time = time.time()
                    print(f"✅ RAG components loaded in {end_time - start_time:.2f} seconds.")
        return cls._instance

    def _load_components(self):
        try:
            # 1. Load FAISS vectorstore
            print("   -> Loading FAISS vectorstore...")
            if not os.path.exists(VECTORSTORE_PATH):
                raise FileNotFoundError(f"Vectorstore not found at {VECTORSTORE_PATH}")
            embeddings = OpenAIEmbeddings(openai_api_key=OPENAI_API_KEY)
            vectorstore = FAISS.load_local(
                VECTORSTORE_PATH,
                embeddings,
                allow_dangerous_deserialization=True
            )
            # 1b. Merge the curated supplement: the handbook's signs and
            # signals content sits in images and tables, so its OCR chunks
            # are the weakest in the index. supplement.json holds clean,
            # verified passages for those topics, embedded here with the
            # backend's own key and merged into the live index.
            try:
                supplement_path = os.path.join(os.path.dirname(__file__), "supplement.json")
                with open(supplement_path, "r", encoding="utf-8") as fh:
                    supplement = json.load(fh)
                texts = [item["text"] for item in supplement]
                metas = [{"topic": item.get("topic", ""), "source": "supplement"} for item in supplement]
                supplement_store = FAISS.from_texts(texts, embeddings, metadatas=metas)
                vectorstore.merge_from(supplement_store)
                print(f"   -> Supplement merged: {len(texts)} passages.")
            except Exception as supp_err:
                print(f"⚠️ Supplement merge skipped: {supp_err}")
            self.retriever = vectorstore.as_retriever(
                search_type="similarity",
                search_kwargs={"k": 8}
            )
            print("   -> FAISS vectorstore loaded.")

            # 2. Build RetrievalQA chain
            print("   -> Building RetrievalQA chain...")
            if not os.path.exists(PROMPT_PATH):
                raise FileNotFoundError(f"Prompt file not found at {PROMPT_PATH}")
            with open(PROMPT_PATH, "r") as f:
                prompt_data = yaml.safe_load(f)

            template = (
                prompt_data["system_prompt"] +
                "\\n\\n" +
                prompt_data["user_prompt"]
            )
            prompt = PromptTemplate(
                template=template,
                input_variables=["context", "question"]
            )
            self.qa_chain = RetrievalQA.from_chain_type(
                llm=ChatOpenAI(model="gpt-4o-mini", temperature=0, openai_api_key=OPENAI_API_KEY),
                chain_type="stuff",
                retriever=self.retriever,
                return_source_documents=True,
                chain_type_kwargs={"prompt": prompt}
            )
            self.qa_prompt = prompt
            print("   -> RetrievalQA chain built.")

            # 3. Build fallback chain
            print("   -> Building fallback chain...")
            fallback_prompt = PromptTemplate(
                input_variables=["question"],
                template="""
You are the Official MTO Driver's Handbook Assistant. While I couldn't find specific information in the handbook for your question, I'll provide helpful guidance based on general Ontario driving safety principles.
Question: {question}
Start with the direct answer in 1-2 sentences. Use a "### Key rules" bullet list for rules or conditions, and a "### Steps" numbered list when the question asks how to do something. Keep the answer under 250 words and clearly note that this guidance is general and not a direct quote from the handbook. If this is a follow-up question (like "what should I do then?"), interpret it in the context of safe driving practices.
"""
            )
            self.fallback_chain = LLMChain(
                llm=ChatOpenAI(model="gpt-4o-mini", temperature=0, openai_api_key=OPENAI_API_KEY),
                prompt=fallback_prompt
            )
            print("   -> Fallback chain built.")

            # 4. Build question-condensing chain (conversational follow-ups)
            print("   -> Building condense chain...")
            condense_prompt = PromptTemplate(
                input_variables=["history", "question"],
                template="""
Given the conversation below and a follow-up message from the user, rewrite the follow-up as ONE standalone question that captures everything the user is asking, so it can be answered on its own.
If the user is challenging or correcting a previous answer (for example "I thought it was 15"), rewrite it as a question that asks to confirm the correct fact from the earlier topic, and keep the user's belief as a short second sentence (for example "Is the minimum age to get a G1 licence in Ontario 15 or 16? The user thought it was 15.").
If the follow-up is already a complete standalone question, return it unchanged.

Conversation:
{history}

Follow-up: {question}

Standalone question:"""
            )
            self.condense_chain = LLMChain(
                llm=ChatOpenAI(model="gpt-4o-mini", temperature=0, openai_api_key=OPENAI_API_KEY),
                prompt=condense_prompt
            )
            print("   -> Condense chain built.")

            # 5. Build conversational answer chain. Unlike RetrievalQA, this
            # chain sees the actual conversation and the user's exact words,
            # so it can reason about what the user means (conclusions,
            # challenges, fragments) instead of only answering a rewritten
            # question out of context.
            print("   -> Building conversational answer chain...")
            answer_prompt = PromptTemplate(
                input_variables=["context", "history", "question"],
                template="""
You are the Official MTO Driver's Handbook Assistant, having a natural conversation with a user about Ontario driving rules. Answer using ONLY the handbook context provided below.

HOW TO RESPOND:
- Read the user's latest message in light of the conversation. People type with typos, fragments and wrong assumptions. Work out what they actually mean before answering.
- ONLY when the user's message states something incorrect or draws a wrong conclusion, correct it plainly and warmly in the first sentence, then explain why. Vary how you say it ("You can, yes — ...", "Good news: ...", "That one's a common mix-up: ...") and never use the same opener twice in one conversation.
- For an ordinary question, begin DIRECTLY with the answer. Never open an ordinary answer with "Actually", "Not quite", "Well" or any correction-style wording; those are reserved for genuine corrections.
- Ages, waiting periods and limits in the handbook are usually MINIMUMS or MAXIMUMS, not exact values. If the minimum age is 16, then a person who is 17 or 18 CAN do it. Never answer "not 18" when 18 is above a stated minimum.
- Open conversationally in 1-2 sentences. Then add "### Key rules", "### Steps" or "### Watch out" sections ONLY when there is extra detail worth structuring.
- Grounding: for numbers, limits, fees and class-specific rules, use only facts from the context, and never transfer a rule from one licence class or person to another.

Conversation so far:
{history}

Handbook context:
{context}

User's latest message: {question}

Your answer:"""
            )
            self.answer_chain = LLMChain(
                llm=ChatOpenAI(model="gpt-4o-mini", temperature=0, openai_api_key=OPENAI_API_KEY),
                prompt=answer_prompt
            )
            self.answer_prompt = answer_prompt
            self.stream_llm = ChatOpenAI(
                model="gpt-4o-mini", temperature=0, streaming=True,
                openai_api_key=OPENAI_API_KEY,
            )
            self.direct_llm = ChatOpenAI(
                model="gpt-4o-mini", temperature=0, openai_api_key=OPENAI_API_KEY,
            )
            print("   -> Conversational answer chain built.")

            # 6. Build quiz generation chain (G1 practice test)
            print("   -> Building quiz chain...")
            quiz_prompt = PromptTemplate(
                input_variables=["context", "topic", "angle"],
                template="""
You write practice questions for the Ontario G1 knowledge test, based ONLY on the handbook context below.

Write ONE multiple-choice question on the topic "{topic}" that can be answered from the context alone.
Angle for this question: {angle}
Rules:
- Exactly 4 options. Exactly one is correct. The other three must be plausible but clearly wrong to someone who studied the handbook.
- The correct option must be directly supported by the context. Do not invent numbers, limits or rules.
- The explanation must be 1-2 sentences and grounded in the context.
- Reply with ONLY a JSON object, no markdown, no extra text, in exactly this shape:
{{"question": "...", "options": ["...", "...", "...", "..."], "correct_index": 0, "explanation": "..."}}

Handbook context:
{context}

JSON:"""
            )
            self.quiz_chain = LLMChain(
                llm=ChatOpenAI(model="gpt-4o-mini", temperature=0.3, openai_api_key=OPENAI_API_KEY),
                prompt=quiz_prompt
            )
            print("   -> Quiz chain built.")
        except Exception as e:
            print(f"❌ Error loading RAG components: {e}")
            log_error("Failed to load RAG components", e)
            raise

# ─── FastAPI setup ──────────────────────────────────────────────────────────────
# app = FastAPI(title="Ask MTO API", description="Ontario MTO Driver's Handbook Assistant")
# app.add_middleware(
#     CORSMiddleware,
#     allow_origins=config.CORS_ORIGINS,
#     allow_credentials=True,
#     allow_methods=["GET", "POST"],
#     allow_headers=["*"],
# )

# Health check endpoints
# @app.get("/")
# async def root():
#     return {"message": "Ask MTO API is running!", "status": "healthy"}

# @app.get("/health")
# async def health_check():
#     return {"status": "healthy", "service": "ask-mto-api"}

class Question(BaseModel):
    question: str
    history: List[Dict[str, str]] = []
    language: str = "en"
    # Evaluation support: when true, /ask also returns the full retrieved
    # passage texts that grounded the answer (used by the RAGAS harness).
    include_contexts: bool = False


# Appended to generation prompts when the user picks French: the whole
# answer, including the markdown section headings, comes back in French.
FR_INSTRUCTION = (
    "\n\nIMPORTANT: Rédige ta réponse entièrement en français, en gardant la même "
    "structure. Traduis les titres de section ainsi: '### Règles clés', '### Étapes', "
    "'### Attention'. Reste fidèle au contenu du manuel; n'ajoute aucune règle."
)

# Simple conversation context storage (in production, use a proper session store)
conversation_context = {
    "last_question": "",
    "last_answer": ""
}

# Study plan agent state: in memory as the working copy, persisted to
# the durable store (app/store.py) on every change so plans and learner
# stats survive restarts and redeploys.
_persisted = load_state()
_study_plans: Dict[str, Any] = _persisted["plans"]
_learner_stats: Dict[str, Any] = _persisted["stats"]


def _persist_study_state() -> None:
    save_state(_study_plans, _learner_stats)

# In-memory cache of answers to standalone (non-follow-up) questions.
# Repeat questions, such as common G1 questions, return instantly and
# do not pay another LLM call.
_answer_cache: Dict[str, Any] = {}

# ─── G1 practice test ─────────────────────────────────────────────────────────
# Server-side quiz sessions: the client never receives the correct answers
# until it submits. One-shot: a quiz is deleted when it is scored.
_quizzes: Dict[str, Any] = {}

QUIZ_TOPICS = [
    ("Licence eligibility", "minimum age G1 licence requirements vision test knowledge test"),
    ("G1 restrictions", "G1 licence restrictions accompanying driver midnight 400-series highway alcohol"),
    ("Graduated licensing steps", "graduated licensing Level One Level Two road test 12 months"),
    ("Booking a road test", "book road test DriveTest Centre appointment identification fees bring"),
    ("Traffic signals and signs", "traffic lights flashing red light stop sign right of way intersection"),
    ("Speed and following distance", "speed limit city town highway following distance seconds"),
    ("Alcohol, drugs and penalties", "blood alcohol level zero novice driver licence suspension penalties"),
    ("Sharing the road", "cyclists pedestrians school bus flashing lights passing distance"),
    ("Safe driving practices", "tired driving fatigue rest defensive driving space management"),
    ("Vehicle and licence basics", "licence class G M vehicle insurance licence renewal expiry"),
]


class ImageQuestion(BaseModel):
    image: str  # data URL (data:image/jpeg;base64,...) or bare base64
    question: Optional[str] = None
    language: str = "en"


@app.post("/ask-image")
async def ask_image(req: ImageQuestion):
    """Answer a question about an uploaded road-sign photo.

    A vision pass describes the sign (shape, colour, symbols, text);
    that description drives retrieval, and the answer is generated with
    the same grounded conversational chain as text questions.
    """
    import base64 as _b64

    rag = RAGComponents.get_instance()
    data_url = req.image.strip()
    if data_url.startswith("data:"):
        header, _, payload = data_url.partition(",")
        if "base64" not in header or not payload:
            raise HTTPException(status_code=400, detail="Image must be base64-encoded.")
        mime = header[5:].split(";")[0] or "image/jpeg"
    else:
        payload, mime = data_url, "image/jpeg"
    try:
        raw = _b64.b64decode(payload, validate=True)
    except Exception:
        raise HTTPException(status_code=400, detail="Could not decode the image.")
    if len(raw) > 5 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Image is too large (max 5 MB).")
    if mime not in ("image/jpeg", "image/png", "image/webp", "image/gif"):
        raise HTTPException(status_code=415, detail="Unsupported image type.")

    from langchain_core.messages import HumanMessage

    vision_llm = ChatOpenAI(model="gpt-4o-mini", temperature=0, openai_api_key=OPENAI_API_KEY)
    vision_prompt = (
        "Describe the road sign or traffic signal in this photo for a driving-handbook lookup. "
        "State its shape, colours, symbols, arrows and any text or numbers, and what kind of sign "
        "it appears to be (for example: stop sign, warning sign, speed limit sign). "
        "If there is no road sign or traffic signal in the photo, say exactly: NO SIGN. "
        "Reply with the description only, in 1-3 sentences."
    )
    try:
        vision_resp = vision_llm.invoke([
            HumanMessage(content=[
                {"type": "text", "text": vision_prompt},
                {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{payload}"}},
            ])
        ])
        description = (vision_resp.content or "").strip()
    except Exception as e:
        print(f"⚠️ Vision pass failed: {e}")
        raise HTTPException(status_code=502, detail="Could not read the image. Please try again.")
    if not description or description.upper().startswith("NO SIGN"):
        return {
            "answer": "I couldn't spot a road sign or traffic signal in that photo. Try a clearer photo of the sign, taken straight-on if you can.",
            "sources": [],
            "description": "",
        }

    user_q = (req.question or "").strip()
    retrieval_query = f"road sign {description} {user_q}".strip()
    try:
        docs = rag.retriever.invoke(retrieval_query)
    except Exception:
        docs = rag.retriever.get_relevant_documents(retrieval_query)
    context_text = "\n\n".join(d.page_content for d in docs)
    composed = (
        f"The user uploaded a photo of a road sign. Vision description: {description}\n"
        f"User's question: {user_q or 'What does this sign mean, and what must a driver do?'}\n"
        "(This is a brand-new question about the photo. The user is not correcting or "
        "challenging anything, so do not open with a correction; just answer.)"
    )
    if req.language == "fr":
        prompt_text = rag.answer_prompt.format(context=context_text, history="", question=composed)
        answer = rag.direct_llm.invoke(prompt_text + FR_INSTRUCTION).content.strip()
    else:
        answer = rag.answer_chain.predict(context=context_text, history="", question=composed).strip()
    return {
        "answer": answer,
        "sources": [clean_excerpt(d.page_content) for d in docs[:3]],
        "description": description,
    }


class Feedback(BaseModel):
    question: str
    answer: str
    rating: str  # "up" or "down"


_feedback_log: List[Dict[str, Any]] = []


@app.post("/feedback")
async def submit_feedback(req: Feedback):
    """Record a thumbs up/down on an answer (product feedback signal)."""
    if req.rating not in ("up", "down"):
        raise HTTPException(status_code=400, detail="rating must be 'up' or 'down'")
    entry = {
        "question": req.question[:300],
        "answer": req.answer[:300],
        "rating": req.rating,
        "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    _feedback_log.append(entry)
    print(f"📝 Feedback ({req.rating}): {entry['question'][:80]}")
    return {"ok": True, "total": len(_feedback_log)}


class QuizRequest(BaseModel):
    count: int = 5
    topics: Optional[List[str]] = None  # restrict to these topic names (weak-topic drills)


class QuizSubmit(BaseModel):
    quiz_id: str
    answers: List[int]
    learner_id: Optional[str] = None  # when set, per-topic stats feed the study plan


def _parse_quiz_json(raw: str) -> Optional[Dict[str, Any]]:
    """Extract and validate one generated quiz question."""
    import json as _json

    start, end = raw.find("{"), raw.rfind("}")
    if start == -1 or end <= start:
        return None
    try:
        item = _json.loads(raw[start:end + 1])
    except Exception:
        return None
    if (
        isinstance(item.get("question"), str)
        and isinstance(item.get("options"), list)
        and len(item["options"]) == 4
        and all(isinstance(o, str) for o in item["options"])
        and isinstance(item.get("correct_index"), int)
        and 0 <= item["correct_index"] <= 3
        and isinstance(item.get("explanation"), str)
    ):
        return item
    return None


_QUESTION_STOPWORDS = {
    "what", "does", "do", "is", "are", "the", "a", "an", "in", "on", "at",
    "of", "to", "you", "your", "when", "how", "can", "should", "must",
    "with", "for", "it", "this", "that", "mean", "indicate",
}


def _question_tokens(text: str) -> set:
    words = re.sub(r"\W+", " ", text.lower()).split()
    return {w for w in words if w not in _QUESTION_STOPWORDS}


def _is_duplicate(item, kept) -> bool:
    """Near-duplicate check: reworded repeats of the same question
    (same topic, same idea, different phrasing) count as duplicates,
    not just exact string matches. Picture questions about different
    signs share one question text but are different questions."""
    tokens = _question_tokens(item["question"])
    for other in kept:
        if item.get("sign") or other.get("sign"):
            if item.get("sign") != other.get("sign"):
                continue
            return True  # same sign asked twice
        # Compare across ALL topics, not just the item's own: the same
        # question gets generated for two different topic slots (the
        # angle system drifts), and a same-topic-only check lets the
        # exact repeat through.
        other_tokens = _question_tokens(other["question"])
        if not tokens or not other_tokens:
            continue
        jaccard = len(tokens & other_tokens) / len(tokens | other_tokens)
        if jaccard >= 0.5:
            return True
    return False


@app.post("/quiz")
async def create_quiz(req: QuizRequest):
    """Generate a G1 practice test grounded in the handbook.

    Up to 30 questions: topics cycle (each pass reshuffled) and questions
    are generated in parallel so a long test does not take minutes.
    """
    from concurrent.futures import ThreadPoolExecutor

    rag = RAGComponents.get_instance()
    count = max(1, min(req.count, 30))
    topic_pool = QUIZ_TOPICS
    if req.topics:
        selected = [t for t in QUIZ_TOPICS if t[0] in req.topics]
        if selected:
            topic_pool = selected
    topics = []
    while len(topics) < count:
        pool = topic_pool[:]
        random.shuffle(pool)
        topics.extend(pool)
    topics = topics[:count]

    # Picture questions: slots for the signs topic are served from the
    # curated sign bank (drawn sign image + meaning), like the real G1
    # test, instead of text-only generated questions. Bank questions are
    # unique per quiz; if a long quiz exhausts the bank, the remaining
    # sign slots fall back to generated questions.
    from app.signs import SIGN_TOPIC, build_sign_questions
    sign_slots = sum(1 for t in topics if t[0] == SIGN_TOPIC)
    sign_items = build_sign_questions(sign_slots, random) if sign_slots else []
    llm_topics = []
    bank_left = len(sign_items)
    for t in topics:
        if t[0] == SIGN_TOPIC and bank_left > 0:
            bank_left -= 1
            continue  # covered by a bank question
        llm_topics.append(t)

    # Generation angles: parallel calls for the same topic otherwise
    # converge on the same obvious question. Each call gets a different
    # angle and a rotated window of the retrieved passages, so a quiz
    # covers the topic instead of repeating its most famous rule.
    angles = [
        "Ask about a specific number, limit or distance in the context.",
        "Ask about what a driver must do in a concrete situation.",
        "Ask about a prohibition: what the driver must NOT do.",
        "Ask about a definition or meaning of a term in the context.",
        "Ask about a consequence, penalty or what happens if a rule is broken.",
        "Ask about an exception or a special case in the context.",
        "Ask about the correct order of steps or procedure.",
        "Ask about who has the right of way or priority in the situation.",
    ]

    def build_one(job):
        topic_pair, salt = job
        topic_name, topic_query = topic_pair
        try:
            docs = rag.retriever.invoke(topic_query)
        except Exception:
            docs = rag.retriever.get_relevant_documents(topic_query)
        if docs:
            shift = salt % len(docs)
            docs = docs[shift:] + docs[:shift]
        context_text = "\n\n".join(d.page_content for d in docs[:3])[:3000]
        try:
            raw = rag.quiz_chain.predict(
                context=context_text, topic=topic_name,
                angle=angles[salt % len(angles)])
        except Exception as e:
            print(f"⚠️ Quiz generation failed for {topic_name}: {e}")
            return None
        item = _parse_quiz_json(raw)
        if item is None:
            print(f"⚠️ Quiz generation returned invalid JSON for {topic_name}")
            return None
        item["source"] = clean_excerpt(docs[0].page_content) if docs else ""
        item["topic"] = topic_name
        return item

    with ThreadPoolExecutor(max_workers=5) as pool:
        generated = [it for it in pool.map(
            build_one, [(t, i) for i, t in enumerate(llm_topics)])
            if it is not None]
    # Drop duplicate and near-duplicate questions (reworded repeats of
    # the same idea), which topic cycling can produce. Top-up rounds
    # below regenerate any remaining deficit.
    items = []
    for it in sign_items + generated:
        if not _is_duplicate(it, items):
            items.append(it)
    random.shuffle(items)
    # Top up: failed generations and dedupe can leave a long quiz short.
    # Regenerate the deficit (topics reshuffled) for up to 3 extra rounds.
    attempts = 0
    while len(items) < count and attempts < 5:
        attempts += 1
        deficit = count - len(items)
        extra_topics = []
        while len(extra_topics) < deficit:
            pool = topic_pool[:]
            random.shuffle(pool)
            extra_topics.extend(pool)
        extra_topics = extra_topics[:deficit]
        salt_base = len(llm_topics) + attempts * 13
        with ThreadPoolExecutor(max_workers=5) as pool:
            more = [it for it in pool.map(
                build_one,
                [(t, salt_base + i) for i, t in enumerate(extra_topics)])
                if it is not None]
        for it in more:
            if not _is_duplicate(it, items):
                items.append(it)
    if len(items) == 0:
        raise HTTPException(status_code=503, detail="Could not generate a quiz right now. Please try again.")
    quiz_id = str(uuid.uuid4())
    _quizzes[quiz_id] = items
    return {
        "quiz_id": quiz_id,
        "questions": [
            {"question": it["question"], "options": it["options"],
             "topic": it["topic"], "sign": it.get("sign")}
            for it in items
        ],
    }


@app.post("/quiz/submit")
async def submit_quiz(req: QuizSubmit):
    """Score a submitted practice test and return explanations."""
    items = _quizzes.pop(req.quiz_id, None)
    if items is None:
        raise HTTPException(status_code=404, detail="Quiz not found or already scored.")
    results = []
    score = 0
    for i, item in enumerate(items):
        chosen = req.answers[i] if i < len(req.answers) else -1
        correct = chosen == item["correct_index"]
        score += 1 if correct else 0
        if req.learner_id:
            stats = _learner_stats.setdefault(req.learner_id, {})
            entry = stats.setdefault(item["topic"], {"correct": 0, "total": 0})
            entry["total"] += 1
            entry["correct"] += 1 if correct else 0
        results.append({
            "question": item["question"],
            "options": item["options"],
            "chosen_index": chosen,
            "correct_index": item["correct_index"],
            "correct": correct,
            "explanation": item["explanation"],
            "source": item["source"],
            "topic": item["topic"],
            "sign": item.get("sign"),
        })
    if req.learner_id:
        _persist_study_state()
    return {"score": score, "total": len(items), "results": results}


class StudyPlanRequest(BaseModel):
    learner_id: Optional[str] = None
    days: int = 7


class StudyPlanProgress(BaseModel):
    learner_id: str
    day: int
    score_percent: int


@app.post("/study-plan")
async def create_study_plan(req: StudyPlanRequest):
    """Study plan agent: build a day-by-day plan, weakest topics first.

    Weakness comes from the learner's scored quizzes (submitted with a
    learner_id). Each day introduces up to 2 new topics and schedules
    spaced-repetition reviews; every day maps to a quiz the client can
    start with POST /quiz using that day's quiz_topics and quiz_count.
    """
    learner_id = req.learner_id or str(uuid.uuid4())
    topic_names = [name for name, _ in QUIZ_TOPICS]
    weak = weak_topics_from_stats(_learner_stats.get(learner_id, {}), topic_names)
    plan = build_plan(topic_names, days=req.days, weak_topics=weak)
    _study_plans[learner_id] = plan
    _persist_study_state()
    return {"learner_id": learner_id, "days": len(plan), "plan": plan}


@app.get("/study-plan/{learner_id}")
async def get_study_plan(learner_id: str):
    plan = _study_plans.get(learner_id)
    if plan is None:
        raise HTTPException(status_code=404, detail="No study plan for this learner yet.")
    return {"learner_id": learner_id, "days": len(plan), "plan": plan}


@app.post("/study-plan/progress")
async def study_plan_progress(req: StudyPlanProgress):
    """Record a day's score; under 70% the plan adapts with a remedial day."""
    plan = _study_plans.get(req.learner_id)
    if plan is None:
        raise HTTPException(status_code=404, detail="No study plan for this learner yet.")
    plan = record_progress(plan, req.day, req.score_percent)
    _study_plans[req.learner_id] = plan
    _persist_study_state()
    return {"learner_id": req.learner_id, "days": len(plan), "plan": plan}

@app.on_event("startup")
async def startup_event():
    print("🚀 FastAPI server is starting up...")
    # Preload the RAG components in a background thread so the first user
    # question does not pay the full vectorstore + chain load time.
    # get_instance() is lock-guarded, so a request arriving during the
    # preload simply waits for the same single load.
    Thread(target=RAGComponents.get_instance, daemon=True).start()
    print("✅ FastAPI server is ready to accept requests.")

def clean_excerpt(text: str, limit: int = 280) -> str:
    """Turn a raw OCR handbook chunk into a clean, readable source excerpt."""
    t = re.sub(r"\s+", " ", text).strip()
    # The OCR turned handbook bullet points into a stray "e" before capitals.
    t = re.sub(r"\be (?=[A-Z])", "• ", t)
    # Chunks often start mid-sentence with OCR junk (e.g. "e You must not...").
    # If the chunk does not start cleanly, skip to the first full sentence.
    if t and not (t[0].isupper() or t[0].isdigit()):
        idx = t.find(". ")
        if idx != -1 and len(t) - (idx + 2) >= 80:
            t = t[idx + 2:]
    if len(t) > limit:
        t = t[:limit].rsplit(" ", 1)[0].rstrip(",;:") + "..."
    return t


@app.post("/ask")
@track_request("/ask", "POST")
async def ask_question(query: Question):
    if not query.question or not query.question.strip():
        raise HTTPException(status_code=400, detail="Question must not be empty.")
    start_time = time.time()
    rag = RAGComponents.get_instance()

    # 1) Conversation handling. With history, the condense chain produces a
    # standalone retrieval query, but generation goes through the
    # conversational answer chain, which sees the real conversation and the
    # user's exact words. Without history, the plain RetrievalQA path runs.
    enhanced_question = query.question
    history_text = ""
    if query.history:
        history_text = "\n".join(
            f"{'User' if h.get('role') == 'user' else 'Assistant'}: {h.get('text', '')[:300]}"
            for h in query.history[-6:]
        )
        try:
            enhanced_question = rag.condense_chain.predict(
                history=history_text, question=query.question
            ).strip() or query.question
        except Exception as e:
            print(f"⚠️ Condense failed, using raw question: {e}")
            enhanced_question = query.question
    elif any(word in query.question.lower() for word in ["what should i do then", "what should i do", "then what", "what then", "alternatives", "instead"]):
        if conversation_context["last_question"] and conversation_context["last_answer"]:
            enhanced_question = f"Previous question: {conversation_context['last_question']}\\nPrevious answer: {conversation_context['last_answer']}\\nFollow-up question: {query.question}"

    # Cache lookup for standalone questions (follow-ups depend on context).
    # The cache holds English answers only, so French requests skip it.
    is_followup = bool(query.history) or enhanced_question != query.question
    cache_key = query.question.strip().lower()
    if (not is_followup and query.language != "fr"
            and not query.include_contexts and cache_key in _answer_cache):
        return _answer_cache[cache_key]

    # 2) Retrieve + generate
    if query.language == "fr":
        try:
            docs = rag.retriever.invoke(enhanced_question)
        except Exception:
            docs = rag.retriever.get_relevant_documents(enhanced_question)
        context_text = "\n\n".join(d.page_content for d in docs)
        if query.history:
            prompt_text = rag.answer_prompt.format(
                context=context_text, history=history_text, question=query.question
            )
        else:
            prompt_text = rag.qa_prompt.format(context=context_text, question=enhanced_question)
        answer = rag.direct_llm.invoke(prompt_text + FR_INSTRUCTION).content.strip()
    elif query.history:
        try:
            docs = rag.retriever.invoke(enhanced_question)
        except Exception:
            docs = rag.retriever.get_relevant_documents(enhanced_question)
        context_text = "\n\n".join(d.page_content for d in docs)
        answer = rag.answer_chain.predict(
            context=context_text, history=history_text, question=query.question
        ).strip()
    else:
        resp = rag.qa_chain({"query": enhanced_question})
        answer = resp["result"].strip()
        docs = resp["source_documents"]

    # 2) Debug log top‑3 retrieved chunks
    for i, d in enumerate(docs[:3]):
        content = d.page_content[:200].replace('\\n', ' ')
        print(f"[{i}] {content}...")

    # 3) Fallback if RAG says "I don't know"
    normalized_answer = re.sub(r'[\\s\\W_]+', '', answer.lower())
    if "idontknow" in normalized_answer or not normalized_answer:
        fallback_question = enhanced_question if enhanced_question != query.question else query.question
        answer = rag.fallback_chain.predict(question=fallback_question).strip()

    # 3b) Verifier agent: check the answer against the retrieved passages.
    # If a claim is unsupported, run a second retrieval pass aimed at the
    # flagged claims (the first pass may simply have missed the passage),
    # regenerate once against everything found, then verify again.
    # Fails open: a verifier error never blocks the answer.
    verdict = verify_answer(rag.direct_llm, query.question, answer, docs)
    verified = verdict.get("supported")
    final_docs = docs
    if verified is False:
        claims = verdict.get("unsupported_claims", [])
        print(f"🔎 Verifier flagged unsupported claims: {claims}")
        extra_docs = []
        try:
            extra_docs = rag.retriever.invoke(f"{query.question} {' '.join(claims)}")
        except Exception:
            try:
                extra_docs = rag.retriever.get_relevant_documents(
                    f"{query.question} {' '.join(claims)}")
            except Exception:
                extra_docs = []
        seen = set()
        merged_docs = []
        for d in list(extra_docs) + list(docs):
            if d.page_content not in seen:
                seen.add(d.page_content)
                merged_docs.append(d)
        corrected = regenerate_answer(
            rag.direct_llm, query.question, merged_docs, claims,
            history_text=history_text, language=query.language)
        if corrected:
            answer = corrected
            final_docs = merged_docs
            verdict = verify_answer(rag.direct_llm, query.question, answer, merged_docs)
            verified = verdict.get("supported")
    print(f"🔎 Verifier verdict: supported={verified}")

    # 4) Store conversation context for follow-up questions
    conversation_context["last_question"] = query.question
    conversation_context["last_answer"] = answer

    # 5) Store Q&A in CosmosDB (if available)
    session_id = str(uuid.uuid4())
    try:
        store_session(session_id, query.question, answer)
    except Exception as e:
        print(f"⚠️ Failed to store session: {e}")
        # Continue anyway - CosmosDB storage is not critical

    # 6) Track performance
    duration = time.time() - start_time
    track_rag_performance(
        question=query.question,
        answer=answer,
        sources_count=len(docs),
        duration=duration
    )

    # 7) Return answer (and optional top-3 sources, cleaned for display)
    payload = {
        "answer": answer,
        "sources": [clean_excerpt(d.page_content) for d in docs[:3]],
        "verified": verified
    }
    if query.include_contexts:
        payload["contexts"] = [d.page_content for d in final_docs]
    if not is_followup and query.language != "fr" and verified is not False:
        _answer_cache[cache_key] = payload
    return payload

@app.post("/ask/stream")
async def ask_question_stream(query: Question):
    """Streaming version of /ask: server-sent events.

    Emits {"type": "token", "text": ...} events as the answer is
    generated, then one {"type": "done", "sources": [...]} event.
    Same retrieval, prompts and grounding as /ask; only delivery differs.
    """
    if not query.question or not query.question.strip():
        raise HTTPException(status_code=400, detail="Question must not be empty.")
    rag = RAGComponents.get_instance()
    question = query.question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Question is required")

    history_text = ""
    enhanced_question = question
    if query.history:
        history_text = "\n".join(
            f"{'User' if h.get('role') == 'user' else 'Assistant'}: {h.get('text', '')[:300]}"
            for h in query.history[-6:]
        )
        try:
            enhanced_question = rag.condense_chain.predict(
                history=history_text, question=question
            ).strip() or question
        except Exception as e:
            print(f"⚠️ Condense failed (stream), using raw question: {e}")
            enhanced_question = question

    is_followup = bool(query.history)
    cache_key = question.lower()
    if not is_followup and query.language != "fr" and cache_key in _answer_cache:
        cached = _answer_cache[cache_key]

        def cached_events():
            yield f"data: {json.dumps({'type': 'token', 'text': cached['answer']})}\n\n"
            yield f"data: {json.dumps({'type': 'done', 'sources': cached['sources'], 'verified': cached.get('verified')})}\n\n"

        return StreamingResponse(
            cached_events(), media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    try:
        docs = rag.retriever.invoke(enhanced_question)
    except Exception:
        docs = rag.retriever.get_relevant_documents(enhanced_question)
    context_text = "\n\n".join(d.page_content for d in docs)
    sources = [clean_excerpt(d.page_content) for d in docs[:3]]

    if query.history:
        prompt_text = rag.answer_prompt.format(
            context=context_text, history=history_text, question=question
        )
    else:
        prompt_text = rag.qa_prompt.format(context=context_text, question=enhanced_question)
    if query.language == "fr":
        prompt_text += FR_INSTRUCTION

    def events():
        full = ""
        try:
            for chunk in rag.stream_llm.stream(prompt_text):
                piece = chunk.content or ""
                if piece:
                    full += piece
                    yield f"data: {json.dumps({'type': 'token', 'text': piece})}\n\n"
        except Exception as e:
            print(f"⚠️ Streaming generation failed: {e}")
            yield f"data: {json.dumps({'type': 'error', 'message': 'Generation failed'})}\n\n"
            return
        # Verifier agent: check the completed answer against the passages
        # and report the verdict in the done event. Tokens are already
        # sent, so streaming does not regenerate in v1; /ask does.
        verified = None
        if full:
            verdict = verify_answer(rag.direct_llm, question, full, docs)
            verified = verdict.get("supported")
            print(f"🔎 Verifier verdict (stream): supported={verified}")
        if not is_followup and query.language != "fr" and full and verified is not False:
            _answer_cache[cache_key] = {"answer": full, "sources": sources, "verified": verified}
        yield f"data: {json.dumps({'type': 'done', 'sources': sources, 'verified': verified})}\n\n"

    return StreamingResponse(
        events(), media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


class AgentRequest(BaseModel):
    question: str
    history: List[Dict[str, str]] = []
    language: str = "en"
    image: Optional[str] = None  # data URL or bare base64, routes to the sign tool
    learner_id: Optional[str] = None  # ties a study plan to the learner's quiz stats


@app.post("/agent")
async def agent_route(req: AgentRequest):
    """Router agent: classify the message, then dispatch to a tool.

    Tools: answer (the /ask RAG pipeline, verifier included), quiz
    (practice questions), readiness (a 10-question mock test with an
    80% pass mark), sign (the /ask-image vision flow, chosen whenever
    a photo is attached). Fails open to answer.
    """
    if not req.question and not req.image:
        raise HTTPException(status_code=400, detail="Question must not be empty.")
    # "Show me a picture of X": if the message asks to see a sign or a
    # traffic light, answer with the drawn tile for the sign named in
    # the message or, for follow-ups ("show me a picture"), the most
    # recent sign discussed. Deterministic; no LLM call needed.
    if req.question and not req.image:
        from app.signs import find_sign
        low_q = req.question.lower()
        wants_picture = re.search(
            r"\b(show|picture|image|photo|pic|drawing|look like|looks like)\b",
            low_q)
        if not wants_picture and "sign" in low_q \
                and len(low_q.split()) <= 9 and find_sign(req.question):
            # Short sign questions ("what of no turn on left sign")
            # are asking to see the sign even without picture words.
            wants_picture = True
        if wants_picture:
            # Search the learner's own words first (most recent first):
            # the topic they asked about defines what they want to see.
            # Assistant texts are the fallback, since an answer can
            # mention several signs while discussing one question.
            history = req.history or []
            user_texts = [m.get("text", "") for m in reversed(history)
                          if m.get("role") == "user"]
            other_texts = [m.get("text", "") for m in reversed(history)
                           if m.get("role") != "user"]
            sign = None
            for t in [req.question] + user_texts + other_texts:
                sign = find_sign(t)
                if sign:
                    break
            if sign:
                print(f"🖼️ Show-sign: {sign['key']}")
                return {
                    "tool": "show_sign",
                    "decision": {"tool": "show_sign", "checked": True},
                    "sign": sign["key"],
                    "answer": f"Here is the {sign['name'].lower()}. "
                              f"{sign['fact']}",
                    "sources": [],
                }
    rag = RAGComponents.get_instance()
    decision = route_message(
        rag.direct_llm, req.question or "",
        has_image=bool(req.image),
        topics=[name for name, _ in QUIZ_TOPICS],
    )
    tool = decision["tool"]
    print(f"🧭 Router: tool={tool} count={decision['count']} topic={decision['topic']}")
    if tool == "sign":
        result = await ask_image(ImageQuestion(
            image=req.image, question=req.question or None,
            language=req.language))
        return {"tool": "sign", "decision": decision, **result}
    if tool == "plan":
        result = await create_study_plan(StudyPlanRequest(
            learner_id=req.learner_id, days=decision.get("days") or 7))
        return {"tool": "plan", "decision": decision, **result}
    if tool in ("quiz", "readiness"):
        count = decision["count"] or (10 if tool == "readiness" else 5)
        topics = [decision["topic"]] if decision["topic"] else None
        result = await create_quiz(QuizRequest(count=count, topics=topics))
        payload = {"tool": tool, "decision": decision, **result}
        if tool == "readiness":
            payload["pass_mark_percent"] = 80
        return payload
    result = await ask_question(Question(
        question=req.question, history=req.history, language=req.language))
    return {"tool": "answer", "decision": decision, **result}


@app.post("/clear-context")
async def clear_context():
    """Clear conversation context for fresh start"""
    conversation_context["last_question"] = ""
    conversation_context["last_answer"] = ""
    return {"message": "Conversation context cleared"}

# NOTE: /evaluate endpoint removed to reduce production image size.
# This endpoint relies on heavy dependencies (ragas, datasets) that are not
# suitable for a lean production environment. This functionality should be
# run in a separate development/evaluation environment.
# @app.post("/evaluate")
# @track_request("/evaluate", "POST")
# async def evaluate_answer(query: Question):
#     """Evaluate the RAG system's answer using RAGAS metrics"""
#     try:
#         rag = RAGComponents.get_instance()
#         # Get answer from RAG system
#         enhanced_question = query.question
#         if any(word in query.question.lower() for word in ["what should i do then", "what should i do", "then what", "what then", "alternatives", "instead"]):
#             if conversation_context["last_question"] and conversation_context["last_answer"]:
#                 enhanced_question = f"Previous question: {conversation_context['last_question']}\\nPrevious answer: {conversation_context['last_answer']}\\nFollow-up question: {query.question}"
#
#         resp = rag.qa_chain({"query": enhanced_question})
#         answer = resp["result"].strip()
#         docs = resp["source_documents"]
#
#         # Prepare contexts for evaluation
#         contexts = [d.page_content for d in docs[:3]]
#
#         # Run RAGAS evaluation
#         evaluation = evaluate_single_qa(
#             question=query.question,
#             answer=answer,
#             contexts=contexts
#         )
#
#         return {
#             "question": query.question,
#             "answer": answer,
#             "sources": contexts,
#             "evaluation": evaluation
#         }
#
#     except Exception as e:
#         return {
#             "error": f"Evaluation failed: {str(e)}",
#             "question": query.question,
#             "answer": "",
#             "sources": [],
#             "evaluation": {
#                 "context_relevancy": 0.0,
#                 "answer_relevancy": 0.0,
#                 "faithfulness": 0.0,
#                 "context_recall": 0.0,
#                 "overall_score": 0.0
#                          }
#          }

@app.post("/ask-enhanced")
@track_request("/ask-enhanced", "POST")
async def ask_question_enhanced(query: Question):
    """Enhanced ask endpoint with Semantic Kernel orchestration"""
    if not query.question or not query.question.strip():
        raise HTTPException(status_code=400, detail="Question must not be empty.")
    start_time = time.time()
    rag = RAGComponents.get_instance()

    try:
        # 1) Get basic RAG answer (reuse existing logic)
        enhanced_question = query.question
        if any(word in query.question.lower() for word in ["what should i do then", "what should i do", "then what", "what then", "alternatives", "instead"]):
            if conversation_context["last_question"] and conversation_context["last_answer"]:
                enhanced_question = f"Previous question: {conversation_context['last_question']}\\nPrevious answer: {conversation_context['last_answer']}\\nFollow-up question: {query.question}"

        resp = rag.qa_chain({"query": enhanced_question})
        base_answer = resp["result"].strip()
        docs = resp["source_documents"]

        # Fallback if needed
        normalized_answer = re.sub(r'[\\s\\W_]+', '', base_answer.lower())
        if "idontknow" in normalized_answer or not normalized_answer:
            fallback_question = enhanced_question if enhanced_question != query.question else query.question
            base_answer = rag.fallback_chain.predict(question=fallback_question).strip()

        # 2) Enhance answer using Semantic Kernel
        context_text = " ".join([d.page_content[:200] for d in docs[:3]])
        enhancement_result = await enhance_answer(query.question, base_answer, context_text)

        final_answer = enhancement_result.get("enhanced_answer", base_answer)

        # 3) Generate follow-up questions
        followup_result = await suggest_followups(query.question, final_answer)
        followup_questions = followup_result.get("followup_questions", [])

        # 4) Store conversation in Semantic Kernel memory
        session_id = str(uuid.uuid4())
        await store_conversation(query.question, final_answer, session_id)

        # 5) Store in traditional storage
        store_session(session_id, query.question, final_answer)

        # 6) Update conversation context
        conversation_context["last_question"] = query.question
        conversation_context["last_answer"] = final_answer

        # 7) Track performance
        duration = time.time() - start_time
        track_rag_performance(
            question=query.question,
            answer=final_answer,
            sources_count=len(docs),
            duration=duration
        )

        return {
            "answer": final_answer,
            "sources": [clean_excerpt(d.page_content) for d in docs[:3]],
            "followup_questions": followup_questions,
            "enhanced": enhancement_result.get("success", False),
            "session_id": session_id
        }

    except Exception as e:
        log_error("Enhanced ask endpoint failed", e)
        # Fallback to basic response
        return {
            "answer": "Sorry, I encountered an error processing your enhanced request. Please try the basic /ask endpoint.",
            "sources": [],
            "followup_questions": [],
            "enhanced": False,
            "error": str(e)
        }
