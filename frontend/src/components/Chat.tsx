import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import ReactMarkdown from 'react-markdown'
import { PRODUCT_NAME } from '../config'

export interface ChatMessage {
  id: number | string
  role: 'user' | 'assistant'
  content: string
}

interface Props {
  messages: ChatMessage[]
  sending: boolean
  disabled?: boolean
  loading?: boolean
  error: string | null
  onSend: (text: string) => Promise<boolean> // true — отправлено, поле можно очистить
  respondent?: boolean // в тренажёре собеседник — респондент, а не тренер
  placeholder?: string
}

export function Chat({ messages, sending, error, onSend, respondent = false, placeholder, disabled = false, loading = false }: Props) {
  const [text, setText] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, sending])

  async function send() {
    const value = text.trim()
    if (!value || sending || disabled) return
    setText('')
    const ok = await onSend(value)
    if (!ok) setText(value) // вернуть текст, чтобы не набирать заново
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      send()
    }
  }

  const botName = respondent ? 'Респондент' : PRODUCT_NAME
  const botBubble = respondent ? 'bg-amber-50 border border-amber-200' : 'bg-white border border-slate-200'

  return (
    <div className="flex h-full flex-col">
      {respondent && <p className="bg-amber-50 px-6 py-3 text-sm text-amber-900">Учебная симуляция. Ответы ИИ помогают тренировать вопросы и не подтверждают спрос реальных пользователей.</p>}
      <div className="flex-1 space-y-4 overflow-y-auto p-6">
        {messages.length === 0 && !sending && !loading && (
          <p className="text-center text-sm text-slate-400">
            {respondent ? 'Начните интервью — задайте первый вопрос.' : 'Напишите тренеру, с чего хотите начать.'}
          </p>
        )}

        {messages.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className="flex justify-end">
              <div className="max-w-[75%] text-base leading-relaxed wrap-anywhere rounded-2xl rounded-br-sm bg-indigo-600 px-4 py-2.5 whitespace-pre-wrap text-white">
                {m.content}
              </div>
            </div>
          ) : (
            <div key={m.id} className="flex flex-col items-start gap-1">
              <span className="px-1 text-sm text-slate-400">{botName}</span>
              <div className={`markdown max-w-[75%] text-base leading-relaxed wrap-anywhere rounded-2xl rounded-bl-sm px-4 py-2.5 ${botBubble}`}>
                <ReactMarkdown>{m.content}</ReactMarkdown>
              </div>
            </div>
          ),
        )}

        {loading && <p role="status" className="text-sm text-slate-400">Загружаем историю…</p>}
        {sending && <p className="px-1 text-sm text-slate-400">{botName} печатает…</p>}
        <div ref={bottomRef} />
      </div>

      {error && <div className="mx-6 mb-2 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">{error}</div>}

      <div className="border-t border-slate-200 bg-white p-4">
        <div className="flex gap-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            rows={2}
            placeholder={placeholder ?? 'Сообщение (Enter — отправить)'}
            className="min-w-0 flex-1 resize-none rounded-lg border border-slate-300 px-3 py-2 focus:border-indigo-500 focus:outline-none"
          />
          <button
            onClick={send}
            disabled={disabled || sending || !text.trim()}
            className="rounded-lg bg-indigo-600 px-5 font-medium text-white disabled:opacity-40"
          >
            Отправить
          </button>
        </div>
      </div>
    </div>
  )
}
