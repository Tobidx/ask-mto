'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'

interface QuizQuestion {
  question: string
  options: string[]
  topic: string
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

  useEffect(() => {
    try {
      setLastScore(window.localStorage.getItem('askmto-quiz-last'))
      const best = window.localStorage.getItem('askmto-quiz-best')
      if (best !== null) setBestPct(Number(best))
    } catch {
      // storage unavailable; scores simply will not persist
    }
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

  const startQuiz = async () => {
    setStage('loading')
    setErrorMsg('')
    try {
      const res = await fetch(`${API_URL}/quiz`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ count }),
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
      const res = await fetch(`${API_URL}/quiz/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quiz_id: quizId, answers }),
      })
      if (!res.ok) throw new Error('submit failed')
      const data = await res.json()
      setScore(data.score)
      setResults(data.results)
      rememberScore(data.score, data.total)
      setStage('scored')
    } catch {
      setErrorMsg('Could not score your test. Please start a new one.')
      setStage('error')
    }
  }

  const allAnswered = answers.length > 0 && answers.every((a) => a >= 0)

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex flex-col">
      <header className="bg-white shadow-sm border-b border-gray-200">
        <div className="max-w-4xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-600 rounded-full flex items-center justify-center">
              <span className="text-white font-bold text-lg">M</span>
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900">G1 Practice Test</h1>
              <p className="text-sm text-gray-600">Generated from the Official MTO Driver&apos;s Handbook</p>
            </div>
          </div>
          <Link href="/" className="text-sm text-blue-600 hover:text-blue-800 font-medium">
            Back to chat
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-4xl mx-auto w-full px-4 py-6">
        {stage === 'idle' && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 text-center">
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
                  className={`px-4 py-2 rounded-lg text-sm font-medium ${
                    count === n
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  {n} questions
                </button>
              ))}
            </div>
            <button
              onClick={startQuiz}
              className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium"
            >
              Start practice test
            </button>
          </div>
        )}

        {stage === 'loading' && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 text-center">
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
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 text-center">
            <p className="text-sm text-red-600 mb-4">{errorMsg}</p>
            <button
              onClick={() => setStage('idle')}
              className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium"
            >
              Try again
            </button>
          </div>
        )}

        {stage === 'taking' && (
          <div className="space-y-4">
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 px-5 py-3 rise-in">
              <div className="flex items-center justify-between text-sm text-gray-600 mb-2">
                <span>
                  {answers.filter((a) => a >= 0).length} of {questions.length} answered
                </span>
                <span>{Math.round((answers.filter((a) => a >= 0).length / questions.length) * 100)}%</span>
              </div>
              <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-600 rounded-full transition-all duration-300"
                  style={{ width: `${(answers.filter((a) => a >= 0).length / questions.length) * 100}%` }}
                />
              </div>
            </div>
            {questions.map((q, qi) => (
              <div key={qi} className="bg-white rounded-lg shadow-sm border border-gray-200 p-5 rise-in">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400 mb-1">
                  {q.topic}
                </p>
                <p className="text-sm font-medium text-gray-900 mb-3">
                  {qi + 1}. {q.question}
                </p>
                <div className="space-y-2">
                  {q.options.map((opt, oi) => (
                    <label
                      key={oi}
                      className={`flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer text-sm ${
                        answers[qi] === oi
                          ? 'border-blue-500 bg-blue-50 text-gray-900'
                          : 'border-gray-200 text-gray-700 hover:bg-gray-50'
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
                        className="accent-blue-600"
                      />
                      {opt}
                    </label>
                  ))}
                </div>
              </div>
            ))}
            <button
              onClick={submitQuiz}
              disabled={!allAnswered}
              className="w-full px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed font-medium"
            >
              {allAnswered ? 'Submit answers' : 'Answer every question to submit'}
            </button>
          </div>
        )}

        {stage === 'scored' && (
          <div className="space-y-4">
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 text-center">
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
                className="mt-4 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium"
              >
                Take another test
              </button>
            </div>
            {results.map((r, ri) => (
              <div key={ri} className="bg-white rounded-lg shadow-sm border border-gray-200 p-5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400 mb-1">
                  {r.topic}
                </p>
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
