'use client'

import React, { useState, useRef, useEffect } from 'react'
import ReactMarkdown from 'react-markdown'
import Link from 'next/link'
import SignImage from '../components/SignImage'

interface PlanDay {
  day: number
  focus: string[]
  review: string[]
  quiz_topics: string[]
  quiz_count: number
  done: boolean
}

interface Message {
  id: string
  text: string
  isUser: boolean
  timestamp: Date
  sources?: string[]
  image?: string
  plan?: PlanDay[]
  sign?: string | null
}

function getLearnerId(): string {
  try {
    let id = window.localStorage.getItem('askmto-learner')
    if (!id) {
      id =
        typeof window.crypto?.randomUUID === 'function'
          ? window.crypto.randomUUID()
          : `learner-${Date.now()}-${Math.floor(Math.random() * 1e9)}`
      window.localStorage.setItem('askmto-learner', id)
    }
    return id
  } catch {
    return `learner-${Date.now()}`
  }
}

type Lang = 'en' | 'fr'

const STRINGS: Record<Lang, Record<string, string>> = {
  en: {
    subtitle: "Ontario Driver's Licensing Assistant",
    greeting:
      "Hello! I'm your MTO Assistant. Ask me anything about Ontario driver's licensing, including G1 and G2 requirements.",
    placeholder: 'Ask about G1, G2, road tests…',
    send: 'Send',
    signPhoto: 'Sign photo',
    searching: 'Searching the handbook...',
    sources: "Sources from the Driver's Handbook",
    footer:
      "Answers grounded in the Official MTO Driver's Handbook, with sources on every answer",
    quiz: 'G1 Practice Test',
    error: 'Sorry, I encountered an error. Please try again in a moment.',
    attached: 'Sign photo attached. Add a question, or just press Send.',
    remove: 'Remove',
    defaultImageQ: 'What does this sign mean?',
    newChat: 'New chat',
    disclaimer:
      'Ask MTO is an independent study aid and is not affiliated with the Ontario Ministry of Transportation.',
    builtBy: 'Built by',
    thanks: 'Thanks for the feedback',
  },
  fr: {
    subtitle: "Assistant pour le permis de conduire de l'Ontario",
    greeting:
      "Bonjour! Je suis votre assistant MTO. Posez-moi vos questions sur le permis de conduire de l'Ontario, y compris les exigences G1 et G2.",
    placeholder: 'Posez votre question…',
    send: 'Envoyer',
    signPhoto: 'Photo du panneau',
    searching: 'Recherche dans le manuel...',
    sources: "Sources du Guide de l'automobiliste",
    footer:
      "Réponses fondées sur le Guide officiel de l'automobiliste de l'Ontario, avec les sources pour chaque réponse",
    quiz: 'Test pratique G1',
    error: "Désolé, une erreur s'est produite. Veuillez réessayer dans un moment.",
    attached: 'Photo du panneau jointe. Ajoutez une question, ou appuyez simplement sur Envoyer.',
    remove: 'Retirer',
    defaultImageQ: 'Que signifie ce panneau?',
    newChat: 'Nouvelle discussion',
    disclaimer:
      "Ask MTO est un outil d'étude indépendant, sans affiliation avec le ministère des Transports de l'Ontario.",
    builtBy: 'Créé par',
    thanks: 'Merci pour votre avis',
  },
}

const CHIPS: Record<Lang, string[]> = {
  en: [
    'How old do I need to be to get a G1 licence?',
    'What do I need to bring to the G1 knowledge test?',
    'Can I drive on Highway 401 with a G1?',
    'What does a flashing red light mean?',
    'How do I book a road test?',
  ],
  fr: [
    "Quel âge dois-je avoir pour obtenir un permis G1?",
    'Que dois-je apporter à mon examen théorique G1?',
    "Puis-je conduire sur l'autoroute 401 avec un permis G1?",
    'Que signifie un feu rouge clignotant?',
    'Comment réserver un examen de conduite?',
  ],
}

const markdownComponents = {
  p: (props: React.HTMLAttributes<HTMLParagraphElement>) => (
    <p className="text-sm leading-relaxed mb-2 last:mb-0" {...props} />
  ),
  h1: (props: React.HTMLAttributes<HTMLHeadingElement>) => (
    <h3 className="text-sm font-semibold mt-3 mb-1 first:mt-0" {...props} />
  ),
  h2: (props: React.HTMLAttributes<HTMLHeadingElement>) => (
    <h3 className="text-sm font-semibold mt-3 mb-1 first:mt-0" {...props} />
  ),
  h3: (props: React.HTMLAttributes<HTMLHeadingElement>) => (
    <h3 className="text-sm font-semibold mt-3 mb-1 first:mt-0" {...props} />
  ),
  ul: (props: React.HTMLAttributes<HTMLUListElement>) => (
    <ul className="list-disc pl-5 mb-2 last:mb-0 space-y-1" {...props} />
  ),
  ol: (props: React.OlHTMLAttributes<HTMLOListElement>) => (
    <ol className="list-decimal pl-5 mb-2 last:mb-0 space-y-1" {...props} />
  ),
  li: (props: React.LiHTMLAttributes<HTMLLIElement>) => (
    <li className="text-sm leading-relaxed" {...props} />
  ),
  strong: (props: React.HTMLAttributes<HTMLElement>) => (
    <strong className="font-semibold" {...props} />
  ),
}

const Icon = {
  mic: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <line x1="12" x2="12" y1="19" y2="22" />
    </svg>
  ),
  camera: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
      <circle cx="12" cy="13" r="3" />
    </svg>
  ),
  send: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
      <path d="m22 2-7 20-4-9-9-4Z" />
      <path d="M22 2 11 13" />
    </svg>
  ),
  speaker: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
      <path d="M11 5 6 9H2v6h4l5 4V5Z" />
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
    </svg>
  ),
  stop: (
    <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
      <rect x="5" y="5" width="14" height="14" rx="2" />
    </svg>
  ),
  thumbUp: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
      <path d="M7 10v12" />
      <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
    </svg>
  ),
  thumbDown: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
      <path d="M17 14V2" />
      <path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" />
    </svg>
  ),
  plus: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="w-4 h-4">
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  arrow: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5 shrink-0">
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  ),
}

function LogoMark({ size = 'md', onGreen = true }: { size?: 'md' | 'lg'; onGreen?: boolean }) {
  const cls = size === 'lg' ? 'w-14 h-14 rounded-xl' : 'w-11 h-11 rounded-[10px]'
  const mCls = size === 'lg' ? 'text-[26px]' : 'text-xl'
  return (
    <div
      className={`${cls} shrink-0 flex flex-col items-center justify-center shadow-md ${
        onGreen ? 'bg-white' : 'bg-[#00563E]'
      }`}
    >
      <span className={`font-display font-black leading-none ${mCls} ${onGreen ? 'text-[#00563E]' : 'text-white'}`}>
        M
      </span>
      <span className="block w-4 h-[3px] mt-1 rounded-full bg-[#FFB81C]" />
    </div>
  )
}

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      text: "Hello! I'm your MTO Assistant. Ask me anything about Ontario driver's licensing, including G1 and G2 requirements.",
      isUser: false,
      timestamp: new Date()
    }
  ])
  const [inputText, setInputText] = useState('')
  const [pendingImage, setPendingImage] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      alert('That photo is over 5 MB. Please pick a smaller one.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => setPendingImage(reader.result as string)
    reader.readAsDataURL(file)
  }
  const [isLoading, setIsLoading] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [lang, setLang] = useState<Lang>('en')
  const t = STRINGS[lang]
  const messagesEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const saved = window.localStorage.getItem('askmto-lang')
    if (saved === 'fr' || saved === 'en') setLang(saved)
  }, [])

  const [rated, setRated] = useState<Record<string, string>>({})
  const [listening, setListening] = useState(false)
  const [speakingId, setSpeakingId] = useState<string | null>(null)

  const startListening = () => {
    const w = window as unknown as Record<string, unknown>
    const Ctor = (w.SpeechRecognition || w.webkitSpeechRecognition) as
      | (new () => {
          lang: string
          interimResults: boolean
          onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
          onend: (() => void) | null
          onerror: (() => void) | null
          start: () => void
        })
      | undefined
    if (!Ctor) return
    const rec = new Ctor()
    rec.lang = lang === 'fr' ? 'fr-CA' : 'en-CA'
    rec.interimResults = false
    rec.onresult = (e) => {
      const transcript = e.results[0]?.[0]?.transcript ?? ''
      if (transcript) setInputText(transcript)
    }
    rec.onend = () => setListening(false)
    rec.onerror = () => setListening(false)
    setListening(true)
    rec.start()
  }

  const speakMessage = (message: Message) => {
    if (!('speechSynthesis' in window)) return
    if (speakingId === message.id) {
      window.speechSynthesis.cancel()
      setSpeakingId(null)
      return
    }
    window.speechSynthesis.cancel()
    const clean = message.text
      .replace(/[#>*`_]/g, '')
      .replace(/\[(.*?)\]\(.*?\)/g, '$1')
      .slice(0, 600)
    const utter = new SpeechSynthesisUtterance(clean)
    utter.lang = lang === 'fr' ? 'fr-CA' : 'en-CA'
    utter.onend = () => setSpeakingId(null)
    utter.onerror = () => setSpeakingId(null)
    setSpeakingId(message.id)
    window.speechSynthesis.speak(utter)
  }

  const sendFeedback = async (message: Message, rating: 'up' | 'down') => {
    if (rated[message.id]) return
    setRated(prev => ({ ...prev, [message.id]: rating }))
    // Find the user question this answer belongs to.
    const idx = messages.findIndex(m => m.id === message.id)
    const question = idx > 0 ? messages[idx - 1].text : ''
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'https://mindful-spontaneity-production-f5117311.up.railway.app'
      await fetch(`${apiUrl}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, answer: message.text.slice(0, 300), rating }),
      })
    } catch {
      // Feedback is best-effort; never interrupt the conversation for it.
    }
  }

  const startNewChat = () => {
    setMessages([
      { id: '1', text: t.greeting, isUser: false, timestamp: new Date() },
    ])
    setPendingImage(null)
    setInputText('')
    setRated({})
  }

  const switchLang = (next: Lang) => {
    setLang(next)
    window.localStorage.setItem('askmto-lang', next)
    // If the conversation is still just the greeting, swap its language too.
    setMessages(prev =>
      prev.length === 1 && prev[0].id === '1'
        ? [{ ...prev[0], text: STRINGS[next].greeting }]
        : prev
    )
  }

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
  }

  useEffect(() => {
    setMounted(true)
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // PWA is an enhancement; never let it break the app.
      })
    }
  }, [])

  useEffect(() => {
    scrollToBottom()
  }, [messages])

  const sendMessage = async (override?: string) => {
    const outgoing = (override ?? inputText).trim()
    if ((!outgoing && !pendingImage) || isLoading) return

    const imageToSend = pendingImage
    const userMessage: Message = {
      id: Date.now().toString(),
      text: outgoing || (imageToSend ? t.defaultImageQ : ''),
      isUser: true,
      timestamp: new Date(),
      image: imageToSend ?? undefined
    }

    setMessages(prev => [...prev, userMessage])
    setInputText('')
    setPendingImage(null)
    setIsLoading(true)

    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'https://mindful-spontaneity-production-f5117311.up.railway.app'

      // Photo of a road sign: vision endpoint (not streamed in v1).
      if (imageToSend) {
        const res = await fetch(`${apiUrl}/ask-image`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            image: imageToSend,
            question: outgoing || undefined,
            language: lang,
          }),
        })
        if (!res.ok) throw new Error('Image request failed')
        const data = await res.json()
        setMessages(prev => [
          ...prev,
          {
            id: (Date.now() + 1).toString(),
            text: data.answer,
            isUser: false,
            timestamp: new Date(),
            sources: data.sources,
          },
        ])
        return
      }
      // Router agent: when a message looks like a quiz or readiness
      // request, the /agent router classifies it; quiz and readiness
      // divert to the practice test page with the router's slots.
      // Plain questions skip this and keep the streaming flow below.
      if (/\b(quiz|practice|mock|drill|test me|am i ready|ready to book|readiness|study plan|study schedule|learning plan|plan my study|plan my test prep|show|picture|photo|look like|looks like)\b/i.test(outgoing) || (outgoing.trim().split(/\s+/).length <= 9 && /\bsigns?\b/i.test(outgoing))) {
        try {
          const rres = await fetch(`${apiUrl}/agent`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              question: outgoing,
              language: lang,
              learner_id: getLearnerId(),
              history: messages
                .filter((m) => m.id !== '1')
                .slice(-6)
                .map((m) => ({ role: m.isUser ? 'user' : 'assistant', text: m.text })),
            }),
          })
          if (rres.ok) {
            const rdata = await rres.json()
            if (rdata.learner_id) {
              try {
                window.localStorage.setItem('askmto-learner', rdata.learner_id)
              } catch {
                // storage unavailable; the plan still renders for this chat
              }
            }
            if (rdata.tool === 'show_sign') {
              setMessages(prev => [
                ...prev,
                {
                  id: (Date.now() + 1).toString(),
                  text: rdata.answer,
                  isUser: false,
                  timestamp: new Date(),
                  sign: rdata.sign,
                },
              ])
              return
            }
            if (rdata.tool === 'plan') {
              setMessages(prev => [
                ...prev,
                {
                  id: (Date.now() + 1).toString(),
                  text: `Here is your ${rdata.days}-day study plan. Each day has a short quiz; your weakest topics come first and reviews are spaced so they stick.`,
                  isUser: false,
                  timestamp: new Date(),
                  plan: rdata.plan,
                },
              ])
              return
            }
            if (rdata.tool === 'quiz' || rdata.tool === 'readiness') {
              const rCount = rdata.decision?.count ?? (rdata.tool === 'readiness' ? 10 : 5)
              const rTopic = rdata.decision?.topic as string | null
              const qs = new URLSearchParams({ autostart: '1', count: String(rCount) })
              if (rTopic) qs.set('topics', rTopic)
              setMessages(prev => [
                ...prev,
                {
                  id: (Date.now() + 1).toString(),
                  text:
                    rdata.tool === 'readiness'
                      ? 'Let us find out. I have set up a 10-question mock test across every topic; 80% or better means you are ready to book.'
                      : 'Starting your practice test now.',
                  isUser: false,
                  timestamp: new Date(),
                },
              ])
              setTimeout(() => {
                window.location.href = `/quiz?${qs.toString()}`
              }, 900)
              return
            }
          }
        } catch {
          // The router is an enhancement; fall through to the answer.
        }
      }

      // Send the recent conversation so follow-ups ("I thought it was 15")
      // are understood in context. The greeting (id '1') is excluded.
      const history = messages
        .filter((m) => m.id !== '1')
        .slice(-6)
        .map((m) => ({ role: m.isUser ? 'user' : 'assistant', text: m.text }))
      const response = await fetch(`${apiUrl}/ask/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ question: outgoing, history, language: lang }),
      })

      if (!response.ok || !response.body) {
        throw new Error('Failed to get response')
      }

      // Streaming: create the bot bubble up front and fill it token by
      // token as server-sent events arrive; sources land with 'done'.
      const botId = (Date.now() + 1).toString()
      setMessages(prev => [
        ...prev,
        { id: botId, text: '', isUser: false, timestamp: new Date(), sources: [] },
      ])

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let answerText = ''
      let failed = false

      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const parts = buffer.split('\n\n')
        buffer = parts.pop() ?? ''
        for (const part of parts) {
          const line = part.trim()
          if (!line.startsWith('data:')) continue
          let evt: { type: string; text?: string; sources?: string[] }
          try {
            evt = JSON.parse(line.slice(5))
          } catch {
            continue
          }
          if (evt.type === 'token' && evt.text) {
            answerText += evt.text
            const snapshot = answerText
            setMessages(prev =>
              prev.map(m => (m.id === botId ? { ...m, text: snapshot } : m))
            )
          } else if (evt.type === 'done') {
            const srcs = evt.sources ?? []
            setMessages(prev =>
              prev.map(m => (m.id === botId ? { ...m, sources: srcs } : m))
            )
          } else if (evt.type === 'error') {
            failed = true
          }
        }
      }

      if (failed || !answerText) {
        throw new Error('Stream failed')
      }
    } catch (error) {
      console.error('Error:', error)
      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        text: t.error,
        isUser: false,
        timestamp: new Date()
      }
      // Drop any empty streaming placeholder before showing the error.
      setMessages(prev => [
        ...prev.filter(m => m.isUser || m.text !== ''),
        errorMessage,
      ])
    } finally {
      setIsLoading(false)
    }
  }

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  if (!mounted) {
    return (
      <div className="min-h-screen bg-[#EFE7D2] flex flex-col">
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <div className="mx-auto mb-4 w-fit">
              <LogoMark size="lg" onGreen={false} />
            </div>
            <p className="text-[#1D1F22]/60 font-medium">Loading...</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#EFE7D2] flex flex-col">
      {/* Header: built like an Ontario guide sign - green field, white keyline */}
      <header className="sticky top-0 z-20 bg-[#EFE7D2]/95 backdrop-blur-sm">
        <div className="max-w-4xl mx-auto px-2.5 sm:px-4 pt-2.5 sm:pt-3">
          <div className="sign-panel bg-[#00563E] shadow-lg shadow-[#00563E]/25">
            <div className="sign-inner px-3.5 sm:px-5 py-3">
              <div className="flex items-center gap-3">
                <LogoMark />
                <div className="min-w-0 flex-1">
                  <p className="text-[8.5px] sm:text-[10px] font-bold tracking-[0.16em] sm:tracking-[0.22em] text-[#FFB81C] uppercase leading-none whitespace-nowrap">
                    Ontario · Driver&apos;s Handbook
                  </p>
                  <h1 className="font-display text-[22px] sm:text-2xl font-black uppercase text-white leading-tight truncate">
                    Ask MTO
                  </h1>
                  <p className="text-[11px] sm:text-xs text-white/75 truncate -mt-0.5">{t.subtitle}</p>
                </div>
                <div className="flex shrink-0 rounded-lg border-2 border-white/50 p-0.5">
                  {(['en', 'fr'] as Lang[]).map((l) => (
                    <button
                      key={l}
                      onClick={() => switchLang(l)}
                      className={`px-2.5 sm:px-3 py-1 rounded-md text-xs sm:text-sm font-display font-extrabold transition-colors ${
                        lang === l ? 'bg-[#FFB81C] text-[#1D1F22]' : 'text-white/85 hover:text-white'
                      }`}
                    >
                      {l.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex gap-2 mt-3">
                <Link
                  href="/quiz"
                  className="flex-1 sm:flex-none text-center px-4 py-2 bg-white text-[#003D2B] font-display text-[13px] font-extrabold uppercase tracking-wide rounded-lg shadow hover:bg-[#FFB81C] hover:text-[#1D1F22] transition-colors"
                >
                  {t.quiz}
                </Link>
                <button
                  onClick={startNewChat}
                  className="flex-1 sm:flex-none px-4 py-2 border-2 border-white/60 text-white font-display text-[13px] font-extrabold uppercase tracking-wide rounded-lg hover:bg-white/10 transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  {Icon.plus}
                  {t.newChat}
                </button>
              </div>
            </div>
          </div>
        </div>
        <div className="road-line mt-2.5 sm:mt-3 opacity-90" />
      </header>

      {/* Chat Messages */}
      <div className="flex-1 max-w-4xl mx-auto w-full px-3 sm:px-4 pt-5 sm:pt-6 pb-36 sm:pb-28 overflow-y-auto">
        <div className="space-y-4">
          {messages.length === 1 && !isLoading && (
            <div className="rise-in sign-panel bg-[#1D1F22] shadow-lg shadow-[#1D1F22]/30">
              <div className="sign-inner px-5 sm:px-6 py-4 sm:py-5" style={{ borderColor: '#FFB81C' }}>
                <p className="text-[9px] sm:text-[10px] font-bold tracking-[0.22em] text-[#FFB81C] uppercase">
                  G1 · G2 · Road Tests
                </p>
                <h2 className="font-display text-[21px] sm:text-2xl font-black uppercase text-white leading-tight mt-1">
                  {lang === 'fr' ? 'Prêt pour votre permis?' : 'Ready for your licence?'}
                </h2>
                <p className="text-[13px] sm:text-sm text-white/70 mt-1 max-w-md leading-relaxed font-medium">
                  {lang === 'fr'
                    ? "Réponses tirées du Guide officiel de l'automobiliste, un test pratique G1, et l'aide par photo pour les panneaux."
                    : 'Answers from the Official Driver’s Handbook, a G1 practice test, and photo help for road signs.'}
                </p>
              </div>
            </div>
          )}
          {messages.map((message, idx) => {
            if (idx === 0 && messages.length === 1) return null
            return (
            <div
              key={message.id}
              className={`flex msg-in items-end gap-2 ${message.isUser ? 'justify-end' : 'justify-start'}`}
            >
              {!message.isUser && (
                <div className="hidden sm:flex w-7 h-7 rounded-md bg-[#00563E] shadow items-center justify-center shrink-0 mb-1">
                  <span className="text-white text-[11px] font-display font-black">M</span>
                </div>
              )}
              <div
                className={`px-4 py-3 ${
                  message.isUser
                    ? 'max-w-[85%] sm:max-w-md bg-[#00563E] text-white rounded-2xl rounded-br-md shadow-md shadow-[#00563E]/25 ring-1 ring-inset ring-white/25'
                    : 'max-w-[92%] sm:max-w-2xl bg-white text-[#1D1F22] shadow-md shadow-[#1D1F22]/5 border border-[#D8CBA6] rounded-2xl rounded-bl-md'
                }`}
              >
                {message.isUser ? (
                  <div>
                    {message.image && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={message.image}
                        alt="Uploaded road sign"
                        className="rounded-md mb-2 max-h-48 w-auto"
                      />
                    )}
                    <p className="text-sm">{message.text}</p>
                  </div>
                ) : (
                  <div>
                    {message.sign && (
                      <div className="flex justify-center mb-2">
                        <SignImage signKey={message.sign} />
                      </div>
                    )}
                    <ReactMarkdown components={markdownComponents}>
                      {message.text}
                    </ReactMarkdown>
                    {message.sources && message.sources.length > 0 && (
                      <details className="mt-3 pt-2 border-t border-gray-100">
                        <summary className="text-xs font-bold text-[#00563E] cursor-pointer hover:text-[#003D2B]">
                          {t.sources} ({message.sources.length})
                        </summary>
                        <div className="mt-2 space-y-2">
                          {message.sources.map((source, idx) => (
                            <div
                              key={idx}
                              className="flex gap-2 rounded-lg bg-[#F7F1DF] border border-[#D8CBA6] p-2.5"
                            >
                              <span className="flex-shrink-0 w-5 h-5 rounded-md bg-[#FFB81C] text-[#1D1F22] text-[11px] font-display font-extrabold flex items-center justify-center">
                                {idx + 1}
                              </span>
                              <div className="min-w-0">
                                <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-0.5">
                                  Driver&apos;s Handbook excerpt
                                </p>
                                <p className="text-xs text-gray-600 leading-relaxed line-clamp-3">
                                  {source}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
                    {message.plan && message.plan.length > 0 && (
                      <div className="mt-3 pt-2 border-t border-gray-100 space-y-3">
                        {message.plan.map((day) => (
                          <div key={day.day} className="rounded-lg bg-[#F7F1DF] border border-[#D8CBA6] p-3">
                            <p className="text-sm font-bold text-[#1D1F22]">Day {day.day}</p>
                            <p className="text-sm text-gray-600">
                              New: {day.focus.length > 0 ? day.focus.join(', ') : 'review only'}
                            </p>
                            {day.review.length > 0 && (
                              <p className="text-sm text-gray-600">Review: {day.review.join(', ')}</p>
                            )}
                            <a
                              href={`/quiz?autostart=1&count=${day.quiz_count}&topics=${encodeURIComponent(day.quiz_topics.join(','))}&plan_day=${day.day}`}
                              className="inline-block mt-2 px-3 py-1.5 bg-[#00563E] text-white text-xs font-bold rounded-lg shadow-sm hover:bg-[#003D2B] transition-colors"
                            >
                              Start Day {day.day} quiz
                            </a>
                          </div>
                        ))}
                      </div>
                    )}
                    {!message.isUser && message.id !== '1' && message.text && !(isLoading && message.id === messages[messages.length - 1].id) && (
                      <div className="mt-2 pt-2 border-t border-gray-100 flex items-center gap-2">
                        <button
                          onClick={() => speakMessage(message)}
                          aria-label="Listen to this answer"
                          className="p-1.5 rounded-full text-gray-500 hover:bg-[#DCEAE0] hover:text-[#00563E] transition-colors"
                        >
                          {speakingId === message.id ? Icon.stop : Icon.speaker}
                        </button>
                        {rated[message.id] ? (
                          <span className="text-xs text-gray-500">{t.thanks}</span>
                        ) : (
                          <>
                            <button
                              onClick={() => sendFeedback(message, 'up')}
                              aria-label="Helpful answer"
                              className="p-1.5 rounded-full text-gray-500 hover:bg-[#DCEAE0] hover:text-[#00563E] transition-colors"
                            >
                              {Icon.thumbUp}
                            </button>
                            <button
                              onClick={() => sendFeedback(message, 'down')}
                              aria-label="Unhelpful answer"
                              className="p-1.5 rounded-full text-gray-500 hover:bg-red-50 hover:text-red-600 transition-colors"
                            >
                              {Icon.thumbDown}
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}
                <p className={`text-xs mt-1 ${
                  message.isUser ? 'text-white/60' : 'text-gray-400'
                }`}>
                  {mounted ? message.timestamp.toLocaleTimeString('en-US', {
                    hour12: true,
                    hour: 'numeric',
                    minute: '2-digit',
                    second: '2-digit'
                  }) : message.timestamp.toLocaleTimeString()}
                </p>
              </div>
            </div>
            )
          })}

          {messages.length === 1 && !isLoading && (
            <div className="grid gap-2 pt-1 fade-in">
              <p className="font-display text-xs font-extrabold uppercase tracking-[0.18em] text-[#1D1F22]/45 px-1">
                {lang === 'fr' ? 'Essayez une question' : 'Try a question'}
              </p>
              {CHIPS[lang].map((chip) => (
                <button
                  key={chip}
                  onClick={() => sendMessage(chip)}
                  className="group flex items-center justify-between gap-3 w-full text-left px-4 py-3 bg-white border border-[#D8CBA6] text-[#1D1F22] text-sm font-semibold rounded-xl shadow-sm hover:shadow-md hover:border-[#00563E] transition-all"
                >
                  <span>{chip}</span>
                  <span className="shrink-0 w-6 h-6 rounded-md bg-[#00563E] text-white flex items-center justify-center group-hover:bg-[#FFB81C] group-hover:text-[#1D1F22] transition-colors">
                    {Icon.arrow}
                  </span>
                </button>
              ))}
            </div>
          )}

          {isLoading && messages[messages.length - 1]?.isUser && (
            <div className="flex justify-start">
              <div className="bg-white text-gray-800 shadow-md shadow-[#1D1F22]/5 border border-[#D8CBA6] max-w-xs lg:max-w-md px-4 py-2.5 rounded-2xl rounded-bl-md">
                <div className="flex items-center space-x-2">
                  <div className="flex space-x-1">
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{animationDelay: '0.1s'}}></div>
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{animationDelay: '0.2s'}}></div>
                  </div>
                  <span className="text-sm text-gray-600">{t.searching}</span>
                </div>
              </div>
            </div>
          )}
        </div>
        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="sticky bottom-0 bg-[#EFE7D2] shadow-[0_-10px_28px_rgba(29,31,34,0.10)] pt-2.5 pb-3 sm:pb-4">
        <div className="max-w-4xl mx-auto px-3 sm:px-4">
          {pendingImage && (
            <div className="flex items-center gap-3 mb-2 bg-white rounded-2xl shadow-md border border-[#D8CBA6] px-3 py-2 fade-in">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={pendingImage}
                alt="Sign to send"
                className="h-12 w-auto rounded-lg border border-gray-200"
              />
              <p className="text-sm text-gray-600 flex-1 min-w-0">
                {t.attached}
              </p>
              <button
                onClick={() => setPendingImage(null)}
                className="text-sm font-medium text-gray-500 hover:text-gray-800 shrink-0"
              >
                {t.remove}
              </button>
            </div>
          )}
          <div className="flex items-end gap-1.5 sm:gap-2 bg-white rounded-[1.75rem] shadow-xl shadow-[#1D1F22]/10 ring-1 ring-[#D8CBA6] pl-2 pr-1.5 py-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleImageSelect}
            />
            <button
              onClick={startListening}
              disabled={isLoading}
              title={listening ? 'Listening...' : 'Ask by voice'}
              aria-label="Ask by voice"
              className={`p-2.5 rounded-full disabled:opacity-50 transition-colors shrink-0 ${
                listening
                  ? 'bg-red-100 text-red-600 animate-pulse'
                  : 'text-gray-500 hover:bg-[#DCEAE0] hover:text-[#00563E]'
              }`}
            >
              {Icon.mic}
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isLoading}
              title={t.signPhoto}
              aria-label={t.signPhoto}
              className="p-2.5 rounded-full text-gray-500 hover:bg-[#DCEAE0] hover:text-[#00563E] disabled:opacity-50 transition-colors shrink-0"
            >
              {Icon.camera}
            </button>
            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyPress={handleKeyPress}
              placeholder={t.placeholder}
              className="flex-1 min-w-0 px-2 py-2.5 bg-transparent text-gray-900 placeholder-gray-400 focus:outline-none resize-none text-[15px]"
              rows={1}
              disabled={isLoading}
            />
            <button
              onClick={() => sendMessage()}
              disabled={(!inputText.trim() && !pendingImage) || isLoading}
              aria-label={t.send}
              title={t.send}
              className="p-3 rounded-full bg-[#FFB81C] text-[#1D1F22] shadow-md shadow-[#FFB81C]/40 hover:shadow-lg hover:bg-[#f5ac00] disabled:opacity-40 disabled:shadow-none disabled:cursor-not-allowed transition-all shrink-0"
            >
              {Icon.send}
            </button>
          </div>
          <p className="text-[11px] sm:text-xs text-gray-500 mt-2.5 text-center px-2">
            {t.footer}
          </p>
          <p className="text-[11px] sm:text-xs text-gray-500 mt-1 text-center px-2">
            {t.builtBy}{' '}
            <span className="font-semibold text-[#00563E]">Tobi Ajibola</span>
          </p>
          <p className="text-[10px] sm:text-[11px] text-gray-400 mt-0.5 text-center px-2">
            {t.disclaimer}
          </p>
        </div>
      </div>
    </div>
  )
}
