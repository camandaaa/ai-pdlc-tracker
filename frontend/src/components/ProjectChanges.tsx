import { useEffect, useState, useRef } from 'react'
import { ArtifactValue } from './artifacts/ArtifactValue'
import { api } from '../api/client'
import type { ChangeSet, ResearchSource } from '../api/types'

const labels: Record<string, string> = {
  goals: 'Цели',
  canvas: 'Canvas',
  usm: 'User Story Map',
  backlog: 'Бэклог',
  activities: 'Активности',
  mvp_release: 'Релиз MVP',
  audience: 'Аудитория',
  problem: 'Проблема',
  solution: 'Решение',
  value: 'Ценность',
  alternatives: 'Альтернативы',
  metrics: 'Метрики',
  risks: 'Риски',
  items: 'Задачи',
}

export function ProjectChanges({
  projectId,
  busy,
  onBusy,
  onUpdated,
}: {
  projectId: number
  busy: boolean
  onBusy: (value: boolean) => void
  onUpdated: () => Promise<void>
}) {
  const inFlight = useRef(false)
  const errorRef = useRef<HTMLDivElement>(null)
  const [loading, setLoading] = useState(true)
  const [sources, setSources] = useState<ResearchSource[]>([])
  const [changes, setChanges] = useState<ChangeSet[]>([])
  const [selected, setSelected] = useState<number[]>([])
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [kind, setKind] = useState<'real' | 'simulation'>('real')
  const [message, setMessage] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    Promise.all([api.getSources(projectId), api.getChanges(projectId)])
      .then(([s, c]) => {
        if (active) {
          setSources(s)
          setChanges(c)
        }
      })
      .catch((e) => {
        if (active)
          setError(
            e instanceof Error ? e.message : 'Не удалось загрузить данные',
          )
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [projectId])

  useEffect(() => {
    if (error) {
      errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [error])

  async function perform(action: () => Promise<void>) {
    if (busy || loading || inFlight.current) return
    inFlight.current = true
    onBusy(true)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ошибка операции')
    } finally {
      inFlight.current = false
      onBusy(false)
    }
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-6">
      <h2 className="text-xl font-semibold">Источники и пересмотр проекта</h2>
      <p className="mt-2 text-sm text-slate-600">
        Добавьте обезличенные записи интервью. Тренер предложит связанные правки
        целей, Canvas, USM и бэклога. До принятия пакета проект не меняется.
      </p>
      {loading && <p role="status">Загружаем источники и историю изменений…</p>}
      {error && (
        <div
          ref={errorRef}
          role="alert"
          className="sticky top-0 z-10 my-3 flex items-start justify-between gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 shadow-xs"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Скрыть ошибку"
            className="shrink-0 rounded px-1.5 py-0.5 text-red-700 hover:bg-red-100"
          >
            ✕
          </button>
        </div>
      )}
      <form
        className="my-6 space-y-3 rounded border border-slate-200 p-4"
        onSubmit={(e) => {
          e.preventDefault()
          void perform(async () => {
            const source = await api.addSource(projectId, {
              title: title.trim(),
              text: text.trim(),
              kind,
            })
            setSources((list) => [...list, source])
            if (source.kind === 'real')
              setSelected((list) => [...list, source.id])
            setTitle('')
            setText('')
          })
        }}
      >
        <h3 className="font-medium">Новое интервью</h3>
        <input
          aria-label="Название интервью"
          placeholder="Интервью P01"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          maxLength={200}
          disabled={loading || busy}
          className="w-full rounded border p-2"
        />
        <select
          aria-label="Тип источника"
          value={kind}
          onChange={(e) => setKind(e.target.value as 'real' | 'simulation')}
          disabled={loading || busy}
          className="rounded border p-2"
        >
          <option value="real">Реальное интервью</option>
          <option value="simulation">Учебная симуляция</option>
        </select>
        <textarea
          aria-label="Текст интервью"
          value={text}
          onChange={(e) => setText(e.target.value)}
          required
          maxLength={30000}
          rows={5}
          disabled={loading || busy}
          placeholder="Вставьте текст интервью или заметки без персональных данных"
          className="w-full rounded border p-2"
        />
        <button
          disabled={loading || busy || !title.trim() || !text.trim()}
          className="rounded bg-indigo-600 px-4 py-2 text-white disabled:opacity-40"
        >
          Сохранить источник
        </button>
      </form>
      <section className="space-y-2">
        <h3 className="font-medium">Источники для пересмотра</h3>
        {sources.length === 0 && (
          <p className="text-sm text-slate-500">
            Сначала добавьте реальное интервью.
          </p>
        )}
        {sources.map((source) => (
          <div key={source.id} className="rounded border p-3">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                disabled={loading || busy || source.kind === 'simulation'}
                checked={selected.includes(source.id)}
                onChange={(e) =>
                  setSelected((ids) =>
                    e.target.checked
                      ? [...ids, source.id]
                      : ids.filter((id) => id !== source.id),
                  )
                }
              />
              <span>
                №{source.id} {source.title} ·{' '}
                {source.kind === 'real'
                  ? 'реальное'
                  : 'учебное, не доказательство спроса'}
              </span>
            </label>
            <details className="mt-2 text-sm">
              <summary>Исходный текст</summary>
              <p className="whitespace-pre-wrap">{source.text}</p>
            </details>
          </div>
        ))}
      </section>
      <form
        className="my-6 space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          void perform(async () => {
            const result = await api.proposeChanges(
              projectId,
              message.trim(),
              selected,
            )
            setChanges((list) => [result, ...list])
            setMessage('')
          })
        }}
      >
        <textarea
          aria-label="Что изменилось"
          required
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={5000}
          disabled={loading || busy}
          rows={3}
          placeholder="Что стало известно и какие решения вы хотите пересмотреть?"
          className="w-full rounded border p-2"
        />
        <button
          disabled={loading || busy || !selected.length || !message.trim()}
          className="rounded bg-indigo-600 px-4 py-2 text-white disabled:opacity-40"
        >
          Предложить связанные правки
        </button>
        {busy && <p role="status">Обрабатываем запрос…</p>}
      </form>
      <section className="space-y-6">
        <h3 className="font-medium">Предложения и история</h3>
        {changes.map((change) => (
          <article
            key={change.id}
            className="rounded-lg border border-slate-300 p-4"
          >
            <p className="text-sm text-slate-500">
              Пакет №{change.id} ·{' '}
              {
                {
                  pending: 'Ожидает решения',
                  applied: 'Применён',
                  rejected: 'Отклонён',
                  undone: 'Отменён',
                }[change.status]
              }
            </p>
            <p className="my-2 font-medium whitespace-pre-wrap">
              {change.summary}
            </p>
            {change.changes.map((item) => (
              <section key={item.artifact_type} className="my-4">
                <h4 className="font-semibold">{labels[item.artifact_type]}</h4>
                <p className="my-1 text-sm">{item.reason}</p>
                {item.citations.map((c, i) => (
                  <blockquote
                    key={i}
                    className="my-2 border-l-2 border-indigo-300 pl-3 text-sm"
                  >
                    «{c.quote}»{' '}
                    <span className="text-slate-500">
                      — источник №{c.source_id}
                    </span>
                  </blockquote>
                ))}
                {Object.keys(item.after)
                  .filter(
                    (key) =>
                      JSON.stringify(item.before[key]) !==
                      JSON.stringify(item.after[key]),
                  )
                  .map((key) => (
                    <div key={key} className="my-2">
                      <p className="text-sm font-medium">
                        {labels[key] || key}
                      </p>
                      <div className="grid gap-2 md:grid-cols-2">
                        <div className="rounded bg-rose-50 p-3">
                          <small>Было</small>
                          <ArtifactValue value={item.before[key]} />
                        </div>
                        <div className="rounded bg-emerald-50 p-3">
                          <small>Предлагается</small>
                          <ArtifactValue value={item.after[key]} />
                        </div>
                      </div>
                    </div>
                  ))}
              </section>
            ))}
            <div className="flex gap-3">
              {(change.status === 'pending'
                ? change.changes.length
                  ? ['apply', 'reject']
                  : ['reject']
                : change.status === 'applied'
                  ? ['undo']
                  : []
              ).map((action) => (
                <button
                  key={action}
                  disabled={loading || busy}
                  className="rounded border border-indigo-300 px-3 py-2 text-sm disabled:opacity-40"
                  onClick={() =>
                    void perform(async () => {
                      const result = await api.changeAction(
                        projectId,
                        change.id,
                        action as 'apply' | 'reject' | 'undo',
                      )
                      setChanges((list) =>
                        list.map((c) => (c.id === result.id ? result : c)),
                      )
                      await onUpdated()
                    })
                  }
                >
                  {
                    (
                      {
                        apply: 'Принять весь пакет',
                        reject: 'Отклонить',
                        undo: 'Отменить применение',
                      } as Record<string, string>
                    )[action]
                  }
                </button>
              ))}
            </div>
            {change.status === 'pending' && (
              <p className="mt-2 text-sm text-slate-500">
                Если часть правок не подходит, отклоните пакет и уточните
                запрос. Связанные изменения принимаются вместе.
              </p>
            )}
          </article>
        ))}
      </section>
    </div>
  )
}
