import { useEffect, useState, type FormEvent } from 'react'
import type { Member, MemberInput } from '../api/types'

interface Props {
  members: Member[]
  busy?: boolean
  onSave: (members: MemberInput[]) => Promise<void>
  onClose: () => void
}

export function TeamModal({ members, busy = false, onSave, onClose }: Props) {
  const [rows, setRows] = useState<MemberInput[]>(() =>
    members.length > 0
      ? members
      : [{ name: '', role: '' }],
  )

  const filled = rows.filter((r) => r.name.trim()).length

  function update(i: number, patch: Partial<MemberInput>) {
    setRows((list) => list.map((row, j) => (j === i ? { ...row, ...patch } : row)))
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [busy, onClose])

  async function submit(e: FormEvent) {
    e.preventDefault()
    const cleaned = rows
      .filter((r) => r.name.trim())
      .map((r) => ({ ...r, name: r.name.trim(), role: r.role.trim() }))
    try {
      await onSave(cleaned)
      onClose()
    } catch {
      // Ошибка отображается в Workspace, модалка остаётся открытой
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Состав команды"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose()
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900">Команда проекта</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-sm text-slate-400 hover:text-slate-700"
          >
            ✕
          </button>
        </div>
        <p className="mt-1 text-sm text-slate-500">
          Заполнено участников: <strong>{filled}</strong> (по кейсу рекомендуется команда 5–7 человек).
        </p>

        <form onSubmit={(e) => void submit(e)} className="mt-4 space-y-3">
          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {rows.map((m, i) => (
              <div key={i} className="flex gap-2">
                <input
                  aria-label={`Имя участника ${i + 1}`}
                  value={m.name}
                  onChange={(e) => update(i, { name: e.target.value })}
                  disabled={busy}
                  placeholder="Имя"
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
                <input
                  aria-label={`Роль участника ${i + 1}`}
                  value={m.role}
                  onChange={(e) => update(i, { role: e.target.value })}
                  disabled={busy}
                  placeholder="Роль: PM, Dev, QA…"
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
                <button
                  type="button"
                  disabled={busy || rows.length === 1}
                  onClick={() => setRows((list) => list.filter((_, j) => j !== i))}
                  className="px-2.5 text-slate-400 hover:text-red-600 disabled:opacity-30"
                  title="Убрать участника"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => setRows((list) => [...list, { name: '', role: '' }])}
            className="text-sm font-medium text-indigo-600 hover:underline disabled:opacity-40"
          >
            + Добавить участника
          </button>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-40"
            >
              Сохранить команду
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
