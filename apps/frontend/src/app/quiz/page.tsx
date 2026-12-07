'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import SignImage from '../../components/SignImage'

interface QuizQuestion {
  question: string
  options: string[]
  topic: string
  sign?: string | null
}

interface QuizResult {
  question: string
  options: string[]
  chosen_index: number
  correct_index: number
  correct: boolean
  explanation: string
  source: string
  topic: string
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

type Stage = 'idle' | 'loading' | 'taking' | 'scored' | 'error'

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  'https://mindful-spontaneity-production-f5117311.up.railway.app'

export default function QuizPage() {
  const [stage, setStage] = useState<Stage>('idle')
  const [count, setCount] = useState(5)
  const [quizId, setQuizId] = useState('')
  const [questions, setQuestions] = useState<QuizQuestion[]>([])
  const [answers, setAnswers] = useState<number[]>([])
  const [score, setScore] = useState(0)
  const [results, setResults] = useState<QuizResult[]>([])
  const [errorMsg, setErrorMsg] = useState('')
  const [lastScore, setLastScore] = useState<string | null>(null)
  const [bestPct, setBestPct] = useState<number | null>(null)
  const [planDay, setPlanDay] = useState<number | null>(null)

  useEffect(() => {
    try {
      setLastScore(window.localStorage.getItem('askmto-quiz-last'))
      const best = window.localStorage.getItem('askmto-quiz-best')
      if (best !== null) setBestPct(Number(best))
    } catch {
      // storage unavailable; scores simply will not persist
    }
    // Router agent handoff: chat sends quiz and readiness requests here
    // as /quiz?autostart=1&count=10&topics=Sharing the road
    try {
      const params = new URLSearchParams(window.location.search)
      const pd = Number(params.get('plan_day'))
      if (Number.isFinite(pd) && pd > 0) setPlanDay(pd)
      if (params.get('autostart') === '1') {
        const c = Number(params.get('count'))
        const t = params.get('topics')
        startQuiz(
          t ? t.split(',').map((s) => s.trim()).filter(Boolean) : undefined,
          Number.isFinite(c) && c > 0 ? c : undefined
        )
      }
    } catch {
      // URL params are an enhancement; the manual controls still work
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const rememberScore = (s: number, total: number) => {
    try {
      const label = `${s}/${total}`
      window.localStorage.setItem('askmto-quiz-last', label)
      setLastScore(label)
      const pct = Math.round((s / total) * 100)
      const prev = Number(window.localStorage.getItem('askmto-quiz-best') ?? -1)
      if (pct > prev) {
        window.localStorage.setItem('askmto-quiz-best', String(pct))
        setBestPct(pct)
      }
    } catch {
      // ignore
    }
  }

  const [shared, setShared] = useState(false)

  const startQuiz = async (topicsOverride?: string[], countOverride?: number) => {
    setStage('loading')
    setErrorMsg('')
    setShared(false)
    try {
      const res = await fetch(`${API_URL}/quiz`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          count: countOverride ?? count,
          ...(topicsOverride ? { topics: topicsOverride } : {}),
        }),
      })
      if (!res.ok) throw new Error('quiz failed')
      const data = await res.json()
      setQuizId(data.quiz_id)
      setQuestions(data.questions)
      setAnswers(new Array(data.questions.length).fill(-1))
      setStage('taking')
    } catch {
      setErrorMsg('Could not generate a practice test right now. Please try again in a moment.')
      setStage('error')
    }
  }

  const submitQuiz = async () => {
    setStage('loading')
    try {
      const learnerId = getLearnerId()
      const res = await fetch(`${API_URL}/quiz/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quiz_id: quizId, answers, learner_id: learnerId }),
      })
      if (!res.ok) throw new Error('submit failed')
      const data = await res.json()
      setScore(data.score)
      setResults(data.results)
      rememberScore(data.score, data.total)
      setStage('scored')
      if (planDay !== null) {
        try {
          await fetch(`${API_URL}/study-plan/progress`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              learner_id: learnerId,
              day: planDay,
              score_percent: Math.round((data.score / data.total) * 100),
            }),
          })
        } catch {
          // Plan progress is best-effort; the scored screen already shows.
        }
      }
    } catch {
      setErrorMsg('Could not score your test. Please start a new one.')
      setStage('error')
    }
  }

  const shareResult = async () => {
    const text = `I scored ${score}/${results.length} on the Ask MTO G1 practice test. Try it yourself:`
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Ask MTO', text, url: 'https://ask-mto.com/quiz' })
      } else {
        await navigator.clipboard.writeText(`${text} https://ask-mto.com/quiz`)
        setShared(true)
      }
    } catch {
      // user dismissed the share sheet; nothing to do
    }
  }

  const downloadCard = () => {
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 630
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const grad = ctx.createLinearGradient(0, 0, 1200, 630)
    grad.addColorStop(0, '#2563eb')
    grad.addColorStop(1, '#4338ca')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 1200, 630)
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 44px system-ui, sans-serif'
    ctx.fillText('Ask MTO', 80, 110)
    ctx.font = '30px system-ui, sans-serif'
    ctx.fillText('G1 Practice Test', 80, 160)
    ctx.font = 'bold 190px system-ui, sans-serif'
    ctx.fillText(`${score}/${results.length}`, 80, 380)
    ctx.font = '34px system-ui, sans-serif'
    const pct = results.length ? Math.round((score / results.length) * 100) : 0
    ctx.fillText(`${pct}% — ${pct === 100 ? 'Perfect score' : pct >= 80 ? 'Test-ready' : 'Getting there'}`, 80, 450)
    ctx.font = '28px system-ui, sans-serif'
    ctx.fillStyle = 'rgba(255,255,255,0.85)'
    ctx.fillText('ask-mto.com/quiz', 80, 560)
    const a = document.createElement('a')
    a.download = 'ask-mto-score.png'
    a.href = canvas.toDataURL('image/png')
    a.click()
  }

  const allAnswered = answers.length > 0 && answers.every((a) => a >= 0)

  return (
    <div className="min-h-screen bg-[#EFE7D2] flex flex-col">
      <header className="sticky top-0 z-20 bg-[#EFE7D2]/95 backdrop-blur-sm">
        <div className="max-w-4xl mx-auto px-2.5 sm:px-4 pt-2.5 sm:pt-3">
          <div className="sign-panel bg-[#00563E] shadow-lg shadow-[#00563E]/25">
            <div className="sign-inner px-3.5 sm:px-5 py-3 flex items-center gap-3">
              <div className="w-11 h-11 rounded-[10px] shrink-0 bg-white flex flex-col items-center justify-center shadow-md">
                <span className="font-display font-black leading-none text-xl text-[#00563E]">M</span>
                <span className="block w-4 h-[3px] mt-1 rounded-full bg-[#FFB81C]" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[9px] sm:text-[10px] font-bold tracking-[0.22em] text-[#FFB81C] uppercase leading-none">Ask MTO</p>
                <h1 className="font-display text-lg sm:text-[22px] font-black uppercase text-white leading-tight truncate">G1 Practice Test</h1>
                <p className="text-[11px] sm:text-xs text-white/75 truncate -mt-0.5">Generated from the Official MTO Driver&apos;s Handbook</p>
              </div>
              <Link href="/" className="shrink-0 px-3.5 py-2 border-2 border-white/60 text-white font-display text-[13px] font-extrabold uppercase tracking-wide rounded-lg hover:bg-white/10 transition-colors">
                Back to chat
              </Link>
            </div>
          </div>
        </div>
        <div className="road-line mt-2.5 sm:mt-3 opacity-90" />
      </header>

      <main className="flex-1 max-w-4xl mx-auto w-full px-3 sm:px-4 py-5 sm:py-6">
        {stage === 'idle' && (
          <div className="bg-white rounded-3xl shadow-xl shadow-slate-900/5 border border-[#D8CBA6] p-6 sm:p-8 text-center rise-in">
            <h2 className="text-lg font-semibold text-gray-900 mb-2">Test your G1 knowledge</h2>
            <p className="text-sm text-gray-600 mb-6">
              Every question is generated from the Official MTO Driver&apos;s Handbook and comes with
              an explanation and the handbook source, so a wrong answer still teaches you something.
            </p>
            {(lastScore || bestPct !== null) && (
              <p className="text-sm text-gray-500 mb-4">
                {lastScore && <>Last score: <span className="font-medium text-gray-700">{lastScore}</span></>}
                {bestPct !== null && <> · Best: <span className="font-medium text-gray-700">{bestPct}%</span></>}
              </p>
            )}
            <div className="flex items-center justify-center gap-2 mb-6">
              {[5, 10, 20, 30].map((n) => (
                <button
                  key={n}
                  onClick={() => setCount(n)}
                  className={`px-4 py-2 rounded-lg text-sm font-display font-bold ${
                    count === n
                      ? 'bg-[#00563E] text-white'
                      : 'bg-[#E9DFC6] text-[#1D1F22]/70 hover:bg-[#DCEAE0]'
                  }`}
                >
                  {n} questions
                </button>
              ))}
            </div>
            <button
              onClick={() => startQuiz()}
              className="px-6 py-3 bg-[#00563E] text-white rounded-lg shadow-md shadow-[#00563E]/25 hover:bg-[#003D2B] font-display font-extrabold uppercase tracking-wide"
            >
              Start practice test
            </button>
          </div>
        )}

        {stage === 'loading' && (
          <div className="bg-white rounded-3xl shadow-xl shadow-slate-900/5 border border-[#D8CBA6] p-6 sm:p-8 text-center">
            <div className="flex items-center justify-center space-x-1 mb-3">
              <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
              <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
              <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
            </div>
            <p className="text-sm text-gray-600">
              Building your test from the handbook. Short tests take a few seconds; a 30-question test can take up to half a minute.
            </p>
          </div>
        )}

        {stage === 'error' && (
          <div className="bg-white rounded-3xl shadow-xl shadow-slate-900/5 border border-[#D8CBA6] p-6 sm:p-8 text-center">
            <p className="text-sm text-red-600 mb-4">{errorMsg}</p>
            <button
              onClick={() => setStage('idle')}
              className="px-6 py-3 bg-[#00563E] text-white rounded-lg shadow-md shadow-[#00563E]/25 hover:bg-[#003D2B] font-display font-extrabold uppercase tracking-wide"
            >
              Try again
            </button>
          </div>
        )}

        {stage === 'taking' && (
          <div className="space-y-4">
            <div className="bg-white rounded-3xl shadow-md shadow-slate-900/5 border border-[#D8CBA6] px-5 py-3.5 rise-in">
              <div className="flex items-center justify-between text-sm text-gray-600 mb-2">
                <span>
                  {answers.filter((a) => a >= 0).length} of {questions.length} answered
                </span>
                <span>{Math.round((answers.filter((a) => a >= 0).length / questions.length) * 100)}%</span>
              </div>
              <div className="h-2 bg-[#DED2B2] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#00563E] rounded-full transition-all duration-300"
                  style={{ width: `${(answers.filter((a) => a >= 0).length / questions.length) * 100}%` }}
                />
              </div>
            </div>
            {questions.map((q, qi) => (
              <div key={qi} className="bg-white rounded-3xl shadow-md shadow-slate-900/5 border border-[#D8CBA6] p-5 rise-in">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400 mb-1">
                  {q.topic}
                </p>
                {q.sign && (
                  <div className="flex justify-center mb-3">
                    <SignImage signKey={q.sign} />
                  </div>
                )}
                <p className="text-sm font-medium text-gray-900 mb-3">
                  {qi + 1}. {q.question}
                </p>
                <div className="space-y-2">
                  {q.options.map((opt, oi) => (
                    <label
                      key={oi}
                      className={`flex items-center gap-3 px-3.5 py-3 rounded-2xl border-2 cursor-pointer text-sm transition-all ${
                        answers[qi] === oi
                          ? 'border-[#00563E] bg-[#E0EBE1] text-gray-900 shadow-sm'
                          : 'border-[#D8CBA6] text-gray-700 hover:border-[#00563E]/50 hover:bg-[#F7F1DF]'
                      }`}
                    >
                      <input
                        type="radio"
                        name={`q-${qi}`}
                        checked={answers[qi] === oi}
                        onChange={() => {
                          const next = [...answers]
                          next[qi] = oi
                          setAnswers(next)
                        }}
                        className="sr-only"
                      />
                      <span
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                          answers[qi] === oi
                            ? 'bg-[#00563E] text-white'
                            : 'bg-[#E9DFC6] text-[#1D1F22]/60'
                        }`}
                      >
                        {'ABCD'[oi]}
                      </span>
                      <span className="leading-relaxed">{opt}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
            <button
              onClick={submitQuiz}
              disabled={!allAnswered}
              className="w-full px-6 py-3.5 bg-[#00563E] text-white rounded-lg shadow-md shadow-[#00563E]/25 hover:bg-[#003D2B] disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none font-display font-extrabold uppercase tracking-wide"
            >
              {allAnswered ? 'Submit answers' : 'Answer every question to submit'}
            </button>
          </div>
        )}

        {stage === 'scored' && (
          <div className="space-y-4">
            <div className="bg-white rounded-3xl shadow-xl shadow-slate-900/5 border border-[#D8CBA6] p-6 sm:p-8 text-center">
              <p className="text-sm text-gray-500 mb-1">Your score</p>
              <p className="text-4xl font-bold text-gray-900">
                {score} / {results.length}
              </p>
              <p className="text-sm text-gray-600 mt-2">
                {score === results.length
                  ? 'Perfect score. You are ready for the real thing.'
                  : score / results.length >= 0.8
                    ? 'Strong result. Review the explanations below and you are in good shape.'
                    : 'Good practice. Review each explanation below, then try another test.'}
              </p>
              <button
                onClick={() => setStage('idle')}
                className="mt-4 px-6 py-3 bg-[#00563E] text-white rounded-lg shadow-md shadow-[#00563E]/25 hover:bg-[#003D2B] font-display font-extrabold uppercase tracking-wide"
              >
                Take another test
              </button>
            </div>

            {(() => {
              const stats: Record<string, { correct: number; total: number }> = {}
              for (const r of results) {
                stats[r.topic] = stats[r.topic] || { correct: 0, total: 0 }
                stats[r.topic].total += 1
                if (r.correct) stats[r.topic].correct += 1
              }
              const weak = Object.entries(stats)
                .filter(([, s]) => s.correct < s.total)
                .map(([name]) => name)
              return (
                <div className="bg-white rounded-3xl shadow-xl shadow-slate-900/5 border border-[#D8CBA6] p-6 rise-in">
                  <h3 className="text-sm font-semibold text-gray-900 mb-3">How you did, by topic</h3>
                  <div className="space-y-2 mb-4">
                    {Object.entries(stats).map(([name, s]) => (
                      <div key={name} className="flex items-center gap-3">
                        <span className="text-sm text-gray-700 w-48 truncate">{name}</span>
                        <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${s.correct === s.total ? 'bg-green-500' : 'bg-amber-500'}`}
                            style={{ width: `${(s.correct / s.total) * 100}%` }}
                          />
                        </div>
                        <span className="text-sm text-gray-600 w-10 text-right">
                          {s.correct}/{s.total}
                        </span>
                      </div>
                    ))}
                  </div>
                  {weak.length > 0 ? (
                    <button
                      onClick={() => startQuiz(weak, 10)}
                      className="w-full px-6 py-3 bg-[#FFB81C] text-[#1D1F22] rounded-lg shadow-md shadow-[#FFB81C]/40 hover:bg-[#f5ac00] font-display font-extrabold uppercase tracking-wide"
                    >
                      Drill my weak topics ({weak.join(', ')}) — 10 questions
                    </button>
                  ) : (
                    <p className="text-sm text-green-700 font-medium">
                      No weak spots in this test. Every topic was perfect.
                    </p>
                  )}
                  <div className="flex gap-2 mt-3">
                    <button
                      onClick={shareResult}
                      className="flex-1 px-4 py-2.5 bg-gray-100 text-gray-800 rounded-lg hover:bg-gray-200 font-medium text-sm"
                    >
                      {shared ? 'Copied to clipboard' : 'Share my result'}
                    </button>
                    <button
                      onClick={downloadCard}
                      className="flex-1 px-4 py-2.5 bg-gray-100 text-gray-800 rounded-lg hover:bg-gray-200 font-medium text-sm"
                    >
                      Download score card
                    </button>
                  </div>
                </div>
              )
            })()}
            {results.map((r, ri) => (
              <div key={ri} className="bg-white rounded-3xl shadow-md shadow-slate-900/5 border border-[#D8CBA6] p-5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400 mb-1">
                  {r.topic}
                </p>
                {r.sign && (
                  <div className="flex justify-center mb-3">
                    <SignImage signKey={r.sign} />
                  </div>
                )}
                <p className="text-sm font-medium text-gray-900 mb-3">
                  {ri + 1}. {r.question}
                </p>
                <div className="space-y-2 mb-3">
                  {r.options.map((opt, oi) => {
                    const isCorrect = oi === r.correct_index
                    const isChosen = oi === r.chosen_index
                    return (
                      <p
                        key={oi}
                        className={`px-3 py-2 rounded-lg border text-sm ${
                          isCorrect
                            ? 'border-green-500 bg-green-50 text-gray-900'
                            : isChosen
                              ? 'border-red-400 bg-red-50 text-gray-900'
                              : 'border-gray-200 text-gray-600'
                        }`}
                      >
                        {opt}
                        {isCorrect && <span className="ml-2 text-green-700 font-medium">Correct answer</span>}
                        {isChosen && !isCorrect && <span className="ml-2 text-red-600 font-medium">Your answer</span>}
                      </p>
                    )
                  })}
                </div>
                <p className="text-sm text-gray-700 leading-relaxed">{r.explanation}</p>
                {r.source && (
                  <p className="text-xs text-gray-500 leading-relaxed border-l-2 border-gray-200 pl-2 mt-2 line-clamp-3">
                    {r.source}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  )
}
