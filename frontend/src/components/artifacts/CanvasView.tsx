import { useState } from 'react'
import type { CanvasArtifact } from '../../api/types'

const FIELDS: { key: keyof CanvasArtifact; title: string; hint: string }[] = [
  { key: 'audience', title: 'Аудитория', hint: 'Узкий сегмент и ранние пользователи' },
  { key: 'problem', title: 'Проблема', hint: 'В какой ситуации возникает и чем мешает' },
  { key: 'alternatives', title: 'Текущие альтернативы', hint: 'Как справляются сейчас' },
  { key: 'value', title: 'Ценность', hint: 'Измеримый результат для пользователя' },
  { key: 'solution', title: 'Минимальное решение', hint: 'Что проверяем в первую очередь' },
  { key: 'metrics', title: 'Ключевые метрики', hint: 'Пороги успеха из целей SMARTER' },
  { key: 'risks', title: 'Риски и допущения', hint: 'Что пока не подтверждено интервью' },
]

interface Props {
  artifact: Partial<CanvasArtifact>
  busy?: boolean
  onUpdate?: (patch: Partial<CanvasArtifact>) => Promise<void>
}

export function CanvasView({ artifact, busy = false, onUpdate }: Props) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<CanvasArtifact>({
    problem: '',
    audience: '',
    solution: '',
    value: '',
    alternatives: '',
    metrics: '',
    risks: '',
  })

  function startEdit() {
    setDraft({
      problem: artifact.problem ?? '',
      audience: artifact.audience ?? '',
      solution: artifact.solution ?? '',
      value: artifact.value ?? '',
      alternatives: artifact.alternatives ?? '',
      metrics: artifact.metrics ?? '',
      risks: artifact.risks ?? '',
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
            <span className="text-sm font-semibold tracking-wide text-slate-600 uppercase">
              {f.title}
            </span>
            <textarea
              rows={2}
              value={draft[f.key]}
              onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
              placeholder={f.hint}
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

  const filled = FIELDS.filter((f) => artifact[f.key]?.trim()).length

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>
          Заполнено {filled} из {FIELDS.length}
        </span>
        {onUpdate && (
          <button
            type="button"
            disabled={busy}
            onClick={startEdit}
            className="text-indigo-600 hover:underline disabled:opacity-40"
          >
            Редактировать
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {FIELDS.map((f) => {
          const val = artifact[f.key]?.trim()
          return (
            <section
              key={f.key}
              className="rounded-lg border border-slate-200 bg-slate-50/60 p-3"
            >
              <h4 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
                {f.title}
              </h4>
              {val ? (
                <p className="mt-1 text-sm whitespace-pre-wrap text-slate-800">{val}</p>
              ) : (
                <p className="mt-1 text-sm text-slate-400">{f.hint}</p>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
