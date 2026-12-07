'use client'

import React, { useState, useRef, useEffect } from 'react'
import ReactMarkdown from 'react-markdown'
import Link from 'next/link'

interface Message {
  id: string
  text: string
  isUser: boolean
  timestamp: Date
  sources?: string[]
  image?: string
}

type Lang = 'en' | 'fr'

const STRINGS: Record<Lang, Record<string, string>> = {
  en: {
    subtitle: "Ontario Driver's Licensing Assistant",
    greeting:
      "Hello! I'm your MTO Assistant. Ask me anything about Ontario driver's licensing, including G1 and G2 requirements.",
    placeholder: 'Ask about G1/G2 licensing, road tests, requirements...',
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
    thanks: 'Thanks for the feedback',
  },
  fr: {
    subtitle: "Assistant pour le permis de conduire de l'Ontario",
    greeting:
      "Bonjour! Je suis votre assistant MTO. Posez-moi vos questions sur le permis de conduire de l'Ontario, y compris les exigences G1 et G2.",
    placeholder: 'Posez une question sur les permis G1/G2, les examens, les exigences...',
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
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex flex-col transition-colors">
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <div className="w-10 h-10 bg-blue-600 rounded-full flex items-center justify-center mx-auto mb-4">
              <span className="text-white font-bold text-lg">M</span>
            </div>
            <p className="text-gray-600">Loading...</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex flex-col transition-colors">
      {/* Header */}
      <header className="bg-white shadow-sm border-b border-gray-200">
        <div className="max-w-4xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-600 rounded-full flex items-center justify-center">
              <span className="text-white font-bold text-lg">M</span>
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900">Ask MTO</h1>
              <p className="text-sm text-gray-600">{t.subtitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-gray-300 overflow-hidden">
              {(['en', 'fr'] as Lang[]).map((l) => (
                <button
                  key={l}
                  onClick={() => switchLang(l)}
                  className={`px-3 py-2 text-sm font-medium ${
                    lang === l ? 'bg-blue-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  {l.toUpperCase()}
                </button>
              ))}
            </div>
            <Link
              href="/quiz"
              className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700"
            >
              {t.quiz}
            </Link>
            <button
              onClick={startNewChat}
              className="px-4 py-2 bg-gray-100 text-gray-700 text-sm font-medium rounded-lg hover:bg-gray-200"
            >
              {t.newChat}
            </button>
          </div>
        </div>
      </header>

      {/* Chat Messages */}
      <div className="flex-1 max-w-4xl mx-auto w-full px-4 py-6 overflow-y-auto">
        <div className="space-y-4">
          {messages.map((message) => (
            <div
              key={message.id}
              className={`flex msg-in ${message.isUser ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`px-4 py-3 rounded-lg ${
                  message.isUser
                    ? 'max-w-xs lg:max-w-md bg-blue-600 text-white'
                    : 'max-w-md lg:max-w-2xl bg-white text-gray-800 shadow-sm border border-gray-200'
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
                    <ReactMarkdown components={markdownComponents}>
                      {message.text}
                    </ReactMarkdown>
                    {message.sources && message.sources.length > 0 && (
                      <details className="mt-3 pt-2 border-t border-gray-100">
                        <summary className="text-xs font-medium text-blue-600 cursor-pointer hover:text-blue-800">
                          {t.sources} ({message.sources.length})
                        </summary>
                        <div className="mt-2 space-y-2">
                          {message.sources.map((source, idx) => (
                            <div
                              key={idx}
                              className="flex gap-2 rounded-md bg-gray-50 border border-gray-100 p-2.5"
                            >
                              <span className="flex-shrink-0 w-5 h-5 rounded-full bg-blue-100 text-blue-700 text-[11px] font-semibold flex items-center justify-center">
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
                    {!message.isUser && message.id !== '1' && message.text && !(isLoading && message.id === messages[messages.length - 1].id) && (
                      <div className="mt-2 pt-2 border-t border-gray-100 flex items-center gap-2">
                        <button
                          onClick={() => speakMessage(message)}
                          aria-label="Listen to this answer"
                          className="text-sm px-2 py-1 rounded-md hover:bg-gray-100 transition-colors"
                        >
                          {speakingId === message.id ? '⏹️' : '🔊'}
                        </button>
                        {rated[message.id] ? (
                          <span className="text-xs text-gray-500">{t.thanks}</span>
                        ) : (
                          <>
                            <button
                              onClick={() => sendFeedback(message, 'up')}
                              aria-label="Helpful answer"
                              className="text-sm px-2 py-1 rounded-md hover:bg-gray-100 transition-colors"
                            >
                              👍
                            </button>
                            <button
                              onClick={() => sendFeedback(message, 'down')}
                              aria-label="Unhelpful answer"
                              className="text-sm px-2 py-1 rounded-md hover:bg-gray-100 transition-colors"
                            >
                              👎
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}
                <p className={`text-xs mt-1 ${
                  message.isUser ? 'text-blue-100' : 'text-gray-500'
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
          ))}

          {messages.length === 1 && !isLoading && (
            <div className="flex flex-wrap gap-2 pt-1 fade-in">
              {CHIPS[lang].map((chip) => (
                <button
                  key={chip}
                  onClick={() => sendMessage(chip)}
                  className="px-3 py-2 bg-white border border-blue-200 text-blue-700 text-sm rounded-full shadow-sm hover:bg-blue-50 hover:border-blue-300 transition-colors"
                >
                  {chip}
                </button>
              ))}
            </div>
          )}

          {isLoading && messages[messages.length - 1]?.isUser && (
            <div className="flex justify-start">
              <div className="bg-white text-gray-800 shadow-sm border border-gray-200 max-w-xs lg:max-w-md px-4 py-2 rounded-lg">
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
      <div className="bg-white border-t border-gray-200 shadow-lg">
        <div className="max-w-4xl mx-auto px-4 py-4">
          {pendingImage && (
            <div className="flex items-center gap-3 mb-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={pendingImage}
                alt="Sign to send"
                className="h-14 w-auto rounded-md border border-gray-200"
              />
              <p className="text-sm text-gray-600 flex-1">
                {t.attached}
              </p>
              <button
                onClick={() => setPendingImage(null)}
                className="text-sm text-gray-500 hover:text-gray-800"
              >
                {t.remove}
              </button>
            </div>
          )}
          <div className="flex gap-2">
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
              className={`px-4 py-3 rounded-lg disabled:opacity-50 transition-colors text-sm font-medium ${
                listening
                  ? 'bg-red-100 text-red-700 animate-pulse'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              🎤
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isLoading}
              title="Upload a photo of a road sign"
              className="px-4 py-3 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 disabled:opacity-50 transition-colors text-sm font-medium"
            >
              {t.signPhoto}
            </button>
            <div className="flex-1 relative">
              <textarea
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyPress={handleKeyPress}
                placeholder={t.placeholder}
                className="w-full px-4 py-3 border border-gray-300 bg-white text-gray-900 placeholder-gray-500 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
                rows={1}
                disabled={isLoading}
              />
            </div>
            <button
              onClick={() => sendMessage()}
              disabled={(!inputText.trim() && !pendingImage) || isLoading}
              className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {t.send}
            </button>
          </div>
          <p className="text-xs text-gray-500 mt-2 text-center">
            {t.footer}
          </p>
          <p className="text-[11px] text-gray-400 mt-1 text-center">
            {t.disclaimer}
          </p>
        </div>
      </div>
    </div>
  )
}
