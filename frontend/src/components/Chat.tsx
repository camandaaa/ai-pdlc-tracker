import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { PRODUCT_NAME } from '../config'

export interface ChatMessage {
  id: number | string
  role: 'user' | 'assistant' | 'system'
  content: string
}

export interface ChatStarter {
  label: string
  prompt: string
}

interface Props {
  messages: ChatMessage[]
  sending: boolean
  disabled?: boolean
  loading?: boolean
  error: string | null
  onDismissError?: () => void
  onSend: (text: string) => Promise<boolean> // true — отправлено, поле можно очистить
  respondent?: boolean // в тренажёре собеседник — респондент, а не тренер
  placeholder?: string
  emptyHint?: string
  starters?: ChatStarter[]
}

export function Chat({
  messages,
  sending,
  error,
  onDismissError,
  onSend,
  respondent = false,
  placeholder,
  disabled = false,
  loading = false,
  emptyHint,
  starters = [],
}: Props) {
  const [text, setText] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const scrollToBottom = () => {
      const el = listRef.current
      if (el) {
        el.scrollTop = el.scrollHeight
      } else {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
      }
    }
    scrollToBottom()
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(scrollToBottom) : null
    return () => {
      if (raf !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf)
    }
  }, [messages, sending])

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
      void send()
    }
  }

  const botName = respondent ? 'Респондент' : PRODUCT_NAME
  const botBubble = respondent ? 'bg-amber-50 border border-amber-200' : 'bg-white border border-slate-200'
  const hasConversation = messages.some((m) => m.role !== 'system')

  return (
    <div className="flex h-full flex-col">
      {respondent && (
        <p className="bg-amber-50 px-6 py-3 text-sm text-amber-900">
          Учебная симуляция. Ответы ИИ помогают тренировать вопросы и не подтверждают спрос реальных пользователей.
        </p>
      )}
      <div ref={listRef} className="flex-1 space-y-4 overflow-y-auto p-6 pb-8">
        {!hasConversation && !sending && !loading && (
          <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white/80 p-4 text-center">
            <p className="text-sm text-slate-600">
              {emptyHint ??
                (respondent
                  ? 'Начните интервью — задайте первый вопрос.'
                  : 'Напишите тренеру, с чего хотите начать.')}
            </p>
            {starters.length > 0 && (
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {starters.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    disabled={disabled || sending}
                    onClick={() => void onSend(s.prompt)}
                    className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-sm font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-40"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {messages.map((m) =>
          m.role === 'system' ? (
            <div key={m.id} role="status" className="flex items-center gap-3 py-1">
              <div className="h-px flex-1 bg-slate-200" />
              <span className="rounded-full bg-slate-100 px-3 py-1 text-center text-xs text-slate-600">
                {m.content}
              </span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>
          ) : m.role === 'user' ? (
            <div key={m.id} className="flex justify-end">
              <div className="max-w-[80%] text-base leading-relaxed break-words rounded-2xl rounded-br-sm bg-indigo-600 px-4 py-2.5 whitespace-pre-wrap text-white">
                {m.content}
              </div>
            </div>
          ) : (
            <div key={m.id} className="flex flex-col items-start gap-1">
              <span className="px-1 text-sm text-slate-400">{botName}</span>
              <div className={`markdown max-w-[85%] text-base leading-relaxed break-words rounded-2xl rounded-bl-sm px-4 py-2.5 ${botBubble}`}>
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
              </div>
            </div>
          ),
        )}

        {loading && <p role="status" className="text-sm text-slate-400">Загружаем историю…</p>}
        {sending && <p className="px-1 text-sm text-slate-400">{botName} печатает…</p>}
        <div ref={bottomRef} className="h-1 shrink-0" />
      </div>

      {error && (
        <div
          role="alert"
          className="mx-6 mb-2 flex items-start justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700"
        >
          <span>{error}</span>
          {onDismissError && (
            <button
              type="button"
              onClick={onDismissError}
              aria-label="Скрыть ошибку"
              className="shrink-0 rounded px-1.5 py-0.5 text-red-700 hover:bg-red-100"
            >
              ✕
            </button>
          )}
        </div>
      )}

      <div className="border-t border-slate-200 bg-white p-4">
        <div className="flex gap-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            disabled={sending}
            rows={2}
            placeholder={placeholder ?? 'Сообщение (Enter — отправить)'}
            className="min-w-0 flex-1 resize-none rounded-lg border border-slate-300 px-3 py-2 leading-snug focus:border-indigo-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
          />
          <button
            onClick={() => void send()}
            disabled={disabled || sending || !text.trim()}
            className="shrink-0 rounded-lg bg-indigo-600 px-5 font-medium text-white hover:bg-indigo-700 disabled:opacity-40"
          >
            Отправить
          </button>
        </div>
      </div>
    </div>
  )
}
