import { useState } from 'react'
import type { IkrArtifact } from '../../api/types'

const FIELDS: { key: keyof IkrArtifact; title: string }[] = [
  { key: 'problem', title: 'Проблема' },
  { key: 'ikr', title: 'Идеальный конечный результат' },
  { key: 'idea', title: 'Идея продукта' },
]

interface Props {
  artifact: Partial<IkrArtifact>
  busy?: boolean
  onUpdate?: (patch: Partial<IkrArtifact>) => Promise<void>
}

export function IkrView({ artifact, busy = false, onUpdate }: Props) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<IkrArtifact>({ problem: '', ikr: '', idea: '' })

  function startEdit() {
    setDraft({
      problem: artifact.problem ?? '',
      ikr: artifact.ikr ?? '',
      idea: artifact.idea ?? '',
    })
    setEditing(true)
  }

  async function save() {
    if (!onUpdate) return
    try {
      await onUpdate(draft)
      setEditing(false)
    } catch {
      // Ошибка отображается в Workspace, черновик остаётся открытым
    }
  }

  if (editing) {
    return (
      <div className="space-y-3">
        {FIELDS.map((f) => (
          <label key={f.key} className="block">
            <span className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
              {f.title}
            </span>
            <textarea
              rows={3}
              value={draft[f.key]}
              onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
              disabled={busy}
              className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </label>
        ))}
        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void save()}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
          >
            Сохранить
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setEditing(false)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
          >
            Отмена
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {onUpdate && (
        <div className="flex justify-end">
          <button
            type="button"
            disabled={busy}
            onClick={startEdit}
            className="text-sm text-indigo-600 hover:underline disabled:opacity-40"
          >
            Редактировать
          </button>
        </div>
      )}
      {FIELDS.map((f) => (
        <section key={f.key}>
          <h4 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">{f.title}</h4>
          {artifact[f.key] ? (
            <p className="mt-1 text-sm whitespace-pre-wrap">{artifact[f.key]}</p>
          ) : (
            <p className="mt-1 text-sm text-slate-400">ещё не сформулировано</p>
          )}
        </section>
      ))}
    </div>
  )
}
