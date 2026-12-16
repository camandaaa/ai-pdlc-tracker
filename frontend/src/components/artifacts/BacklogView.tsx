import { useState, type FormEvent } from 'react'
import type { BacklogArtifact, BacklogItem, Member } from '../../api/types'

const PRIORITY_META: Record<BacklogItem['priority'], { label: string; style: string }> = {
  must: { label: 'Must', style: 'bg-rose-100 text-rose-800' },
  should: { label: 'Should', style: 'bg-amber-100 text-amber-800' },
  could: { label: 'Could', style: 'bg-sky-100 text-sky-800' },
  wont: { label: "Won't", style: 'bg-slate-200 text-slate-600 line-through' },
}

const STATUS_LABELS: Record<BacklogItem['status'], string> = {
  todo: 'К выполнению',
  doing: 'В работе',
  done: 'Готово',
}

interface Props {
  artifact: Partial<BacklogArtifact>
  members?: Member[]
  busy?: boolean
  onUpdate?: (patch: Partial<BacklogArtifact>) => Promise<void>
}

export function BacklogView({ artifact, members = [], busy = false, onUpdate }: Props) {
  const items = artifact.items ?? []
  const [adding, setAdding] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newPriority, setNewPriority] = useState<BacklogItem['priority']>('should')
  const [newExecutor, setNewExecutor] = useState<BacklogItem['executor']>('human')
  const [newReason, setNewReason] = useState('')

  async function patchItem(id: string, change: Partial<BacklogItem>) {
    if (!onUpdate) return
    const next = items.map((item) => (item.id === id ? { ...item, ...change } : item))
    await onUpdate({ items: next })
  }

  async function addItem(e: FormEvent) {
    e.preventDefault()
    if (!onUpdate || !newTitle.trim()) return
    const existingIds = new Set(items.map((item) => item.id))
    let num = items.length + 1
    while (existingIds.has(`b${num}`)) num += 1
    const created: BacklogItem = {
      id: `b${num}`,
      title: newTitle.trim(),
      priority: newPriority,
      priority_reason: newReason.trim(),
      estimate: null,
      assignee: '',
      executor: newExecutor,
      executor_reason: '',
      status: 'todo',
    }
    await onUpdate({ items: [...items, created] })
    setNewTitle('')
    setNewReason('')
    setAdding(false)
  }

  const activeItems = items.filter((item) => item.priority !== 'wont')
  const agentCount = activeItems.filter((item) => item.executor === 'agent').length
  const doneCount = activeItems.filter((item) => item.status === 'done').length

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500">
        <span>
          Активных: {activeItems.length} · Готово: {doneCount} · ИИ-агент: {agentCount}
        </span>
        {onUpdate && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setAdding((v) => !v)}
            className="text-indigo-600 hover:underline disabled:opacity-40"
          >
            {adding ? 'Скрыть форму' : '+ Добавить задачу'}
          </button>
        )}
      </div>

      {adding && onUpdate && (
        <form
          onSubmit={(e) => void addItem(e)}
          className="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50/40 p-3"
        >
          <input
            required
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            disabled={busy}
            placeholder="Название задачи"
            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Приоритет новой задачи"
              value={newPriority}
              onChange={(e) => setNewPriority(e.target.value as BacklogItem['priority'])}
              disabled={busy}
              className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
            >
              <option value="must">Must</option>
              <option value="should">Should</option>
              <option value="could">Could</option>
              <option value="wont">Won't</option>
            </select>
            <select
              aria-label="Исполнитель новой задачи"
              value={newExecutor}
              onChange={(e) => setNewExecutor(e.target.value as BacklogItem['executor'])}
              disabled={busy}
              className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
            >
              <option value="human">Человек</option>
              <option value="agent">ИИ-агент</option>
            </select>
          </div>
          <input
            value={newReason}
            onChange={(e) => setNewReason(e.target.value)}
            disabled={busy}
            placeholder="Почему такой приоритет? (необязательно)"
            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
          />
          <button
            type="submit"
            disabled={busy || !newTitle.trim()}
            className="rounded bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
          >
            Добавить в бэклог
          </button>
        </form>
      )}

      {items.length === 0 ? (
        <p className="text-sm text-slate-400">
          Задач пока нет. Попросите тренера помочь собрать и приоритизировать бэклог или добавьте задачу вручную.
        </p>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => {
            const pMeta = PRIORITY_META[item.priority] ?? PRIORITY_META.should
            return (
              <li
                key={item.id}
                className={`rounded-lg border p-3 ${
                  item.priority === 'wont'
                    ? 'border-slate-200 bg-slate-50 opacity-70'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium text-slate-800">{item.title}</p>
                  <span className="shrink-0 font-mono text-xs text-slate-400">
                    {item.id}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm">
                  <span className={`rounded px-1.5 py-0.5 font-medium ${pMeta.style}`}>
                    {pMeta.label}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-medium ${
                      item.executor === 'agent'
                        ? 'bg-violet-100 text-violet-800'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {item.executor === 'agent' ? 'ИИ-агент' : 'Человек'}
                  </span>
                  {item.story_id && (
                    <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-indigo-700">
                      USM: {item.story_id}
                    </span>
                  )}
                  {item.estimate !== undefined && item.estimate !== null && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                      Оценка: {item.estimate}
                    </span>
                  )}
                </div>

                {item.priority_reason && (
                  <p className="mt-2 text-sm text-slate-600">
                    <span className="text-slate-400">Приоритет: </span>
                    {item.priority_reason}
                  </p>
                )}
                {item.executor_reason && (
                  <p className="mt-1 text-sm text-slate-600">
                    <span className="text-slate-400">Исполнитель: </span>
                    {item.executor_reason}
                  </p>
                )}

                {onUpdate ? (
                  <div className="mt-2.5 grid grid-cols-[repeat(auto-fit,minmax(min(100%,150px),1fr))] gap-1.5 border-t border-slate-100 pt-2 text-sm">
                    <select
                      aria-label={`Статус задачи ${item.title}`}
                      value={item.status}
                      disabled={busy}
                      onChange={(e) =>
                        void patchItem(item.id, {
                          status: e.target.value as BacklogItem['status'],
                        })
                      }
                      className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5"
                    >
                      {Object.entries(STATUS_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={`Приоритет задачи ${item.title}`}
                      value={item.priority}
                      disabled={busy}
                      onChange={(e) =>
                        void patchItem(item.id, {
                          priority: e.target.value as BacklogItem['priority'],
                        })
                      }
                      className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5"
                    >
                      <option value="must">Must</option>
                      <option value="should">Should</option>
                      <option value="could">Could</option>
                      <option value="wont">Won't</option>
                    </select>
                    <select
                      aria-label={`Тип исполнителя ${item.title}`}
                      value={item.executor}
                      disabled={busy}
                      onChange={(e) =>
                        void patchItem(item.id, {
                          executor: e.target.value as BacklogItem['executor'],
                        })
                      }
                      className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5"
                    >
                      <option value="human">Человек</option>
                      <option value="agent">ИИ-агент</option>
                    </select>
                    {members.length > 0 ? (
                      <select
                        aria-label={`Ответственный ${item.title}`}
                        value={item.assignee}
                        disabled={busy}
                        onChange={(e) =>
                          void patchItem(item.id, { assignee: e.target.value })
                        }
                        className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5"
                      >
                        <option value="">Без ответственного</option>
                        {members.map((m) => (
                          <option key={m.id} value={m.name}>
                            {m.name}
                            {m.role ? ` (${m.role})` : ''}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="self-center px-1 text-slate-400">
                        {item.assignee || 'Не назначен'}
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-slate-500">
                    {STATUS_LABELS[item.status]}
                    {item.assignee ? ` · ${item.assignee}` : ''}
                  </p>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
