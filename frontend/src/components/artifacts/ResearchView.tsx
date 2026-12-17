import { useState } from 'react'
import type { Persona, ResearchArtifact } from '../../api/types'

type HypothesisStatus = 'open' | 'confirmed' | 'rejected'

const planFields = [
  ['method', 'Метод'], ['deadline', 'Срок'], ['owner', 'Ответственный'], ['decision_rule', 'Правило решения'],
] as const

const HYPOTHESIS_META: Record<HypothesisStatus, { label: string; badge: string }> = {
  open: { label: 'Открыта', badge: 'bg-slate-100 text-slate-600' },
  confirmed: { label: 'Подтверждена', badge: 'bg-emerald-100 text-emerald-800' },
  rejected: { label: 'Опровергнута', badge: 'bg-rose-100 text-rose-800' },
}

interface Props {
  artifact: ResearchArtifact
  substep?: string | null
  busy?: boolean
  onUpdate?: (patch: Partial<ResearchArtifact>) => Promise<void>
  onOpenChanges?: () => void
}

export function ResearchView({
  artifact,
  substep,
  busy = false,
  onUpdate,
  onOpenChanges,
}: Props) {
  const [editingPersona, setEditingPersona] = useState(false)
  const [personaDraft, setPersonaDraft] = useState<Persona>({ name: '', description: '' })

  const hypotheses = artifact.hypotheses ?? []
  const questions = artifact.questions ?? []
  const insights = artifact.insights ?? []
  const persona = artifact.persona

  function startPersonaEdit() {
    setPersonaDraft({
      name: persona?.name ?? '',
      description: persona?.description ?? '',
    })
    setEditingPersona(true)
  }

  async function savePersona() {
    if (!onUpdate) return
    try {
      await onUpdate({ persona: personaDraft })
      setEditingPersona(false)
    } catch {
      // Ошибка отображается в Workspace, черновик остаётся открытым
    }
  }

  async function setHypothesisStatus(index: number, status: HypothesisStatus) {
    if (!onUpdate) return
    const updated = hypotheses.map((h, i) => (i === index ? { ...h, status } : h))
    try {
      await onUpdate({ hypotheses: updated })
    } catch {
      // Ошибка отображается в Workspace
    }
  }

  return (
    <div className="space-y-4 text-sm">
      {(!substep || substep === 'plan') && (
        <form
          key={JSON.stringify(planFields.map(([key]) => artifact[key]))}
          className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3"
          onSubmit={(e) => {
            e.preventDefault()
            const data = new FormData(e.currentTarget)
            void onUpdate
              ?.(Object.fromEntries(planFields.map(([k]) => [k, String(data.get(k)).trim()])))
              .catch(() => {})
          }}
        >
          <h4 className="text-base font-semibold">План исследования</h4>
          {planFields.map(([key, title]) => (
            <label key={key} className="block">
              {title}
              <textarea name={key} rows={key === 'decision_rule' ? 3 : 1}
                disabled={!onUpdate || busy} defaultValue={artifact[key]}
                className="mt-1 block w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm" />
            </label>
          ))}
          {onUpdate && (
            <button
              disabled={busy}
              className="rounded bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40"
            >
              Сохранить план
            </button>
          )}
        </form>
      )}
      {substep === 'synthesis' && onOpenChanges && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-900">
          <p>
            Для разбора результатов нужны обезличенные реальные интервью. Добавьте их в панели источников, затем обсудите выводы здесь.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={onOpenChanges}
            className="mt-2 rounded bg-indigo-600 px-2.5 py-1.5 font-medium text-white disabled:opacity-40"
          >
            Открыть «Источники и пересмотр»
          </button>
        </div>
      )}

      <section>
        <h4 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
          Гипотезы
        </h4>
        {hypotheses.length === 0 ? (
          <p className="mt-1 text-sm text-slate-400">Пока не сформулированы</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {hypotheses.map((h, i) => {
              const status = (h.status in HYPOTHESIS_META ? h.status : 'open') as HypothesisStatus
              const meta = HYPOTHESIS_META[status]
              return (
                <li key={i} className="rounded-lg border border-slate-200 p-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-slate-800">{h.text}</p>
                    <span className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-medium ${meta.badge}`}>
                      {meta.label}
                    </span>
                  </div>
                  {onUpdate && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {(['open', 'confirmed', 'rejected'] as HypothesisStatus[]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={busy || status === st}
                          onClick={() => void setHypothesisStatus(i, st)}
                          className={`rounded border px-2.5 py-1.5 text-sm ${
                            status === st
                              ? 'border-indigo-300 bg-indigo-50 font-medium text-indigo-800'
                              : 'border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-40'
                          }`}
                        >
                          {HYPOTHESIS_META[st].label}
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section>
        <h4 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
          Респонденты
        </h4>
        <p className="mt-1 whitespace-pre-wrap text-slate-700">
          {artifact.respondents || <span className="text-sm text-slate-400">Пока не определены</span>}
        </p>
      </section>

      <section className="rounded-lg border border-amber-200 bg-amber-50/50 p-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-semibold tracking-wide text-amber-900 uppercase">
            Учебный респондент (Persona)
          </h4>
          {onUpdate && !editingPersona && (
            <button
              type="button"
              disabled={busy}
              onClick={startPersonaEdit}
              className="shrink-0 whitespace-nowrap text-sm text-amber-800 hover:underline disabled:opacity-40"
            >
              {persona?.name || persona?.description ? 'Изменить' : 'Задать'}
            </button>
          )}
        </div>
        {editingPersona ? (
          <div className="mt-2 space-y-2">
            <input
              aria-label="Имя и роль персоны"
              value={personaDraft.name}
              onChange={(e) => setPersonaDraft((p) => ({ ...p, name: e.target.value }))}
              disabled={busy}
              placeholder="Например: Алексей, первокурсник ИРИТ-РТФ"
              className="w-full rounded border border-amber-300 bg-white px-2.5 py-1.5 text-sm"
            />
            <textarea
              aria-label="Описание персоны"
              rows={3}
              value={personaDraft.description}
              onChange={(e) => setPersonaDraft((p) => ({ ...p, description: e.target.value }))}
              disabled={busy}
              placeholder="Контекст, привычки и текущие сложности"
              className="w-full rounded border border-amber-300 bg-white px-2.5 py-1.5 text-sm"
            />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void savePersona()}
                className="rounded bg-amber-700 px-2.5 py-1.5 text-sm font-medium text-white disabled:opacity-40"
              >
                Сохранить
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setEditingPersona(false)}
                className="rounded border border-amber-300 px-2.5 py-1.5 text-sm text-amber-900"
              >
                Отмена
              </button>
            </div>
          </div>
        ) : persona?.name || persona?.description ? (
          <div className="mt-1.5 space-y-1 text-sm text-amber-950">
            {persona.name && <p className="font-medium">{persona.name}</p>}
            {persona.description && (
              <p className="whitespace-pre-wrap text-amber-900/90">{persona.description}</p>
            )}
          </div>
        ) : (
          <p className="mt-1 text-sm text-amber-800/70">
            Пока не задан — тренер создаст его на плане или вопросах для подшага «Тренажёр».
          </p>
        )}
      </section>

      <section>
        <h4 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
          Вопросы ({questions.length})
        </h4>
        {questions.length === 0 ? (
          <p className="mt-1 text-sm text-slate-400">Пока нет вопросов</p>
        ) : (
          <div className="mt-1.5 space-y-2">
            {questions.map((q, i) => (
              <div key={i} className="rounded border border-slate-200 p-2">
                <p className="text-slate-800">{q.text}</p>
                {q.issue && <p className="mt-1 text-sm text-amber-700">⚠ {q.issue}</p>}
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
            Наблюдения и выводы ({insights.length})
          </h4>
          {onOpenChanges && substep !== 'synthesis' && (
            <button
              type="button"
              disabled={busy}
              onClick={onOpenChanges}
              className="text-sm text-indigo-600 hover:underline disabled:opacity-40"
            >
              Источники →
            </button>
          )}
        </div>
        {insights.length === 0 ? (
          <p className="mt-1 text-sm text-slate-400">
            Пока нет выводов из реальных интервью
          </p>
        ) : (
          insights.map((insight, i) => (
            <div key={i} className="my-2.5 border-l-2 border-indigo-300 pl-3">
              <p className="text-slate-800">{insight.text}</p>
              {insight.quote && (
                <blockquote className="my-1 text-sm italic text-slate-600">
                  «{insight.quote}»
                </blockquote>
              )}
              <small className="text-slate-500">
                Источник №{insight.source_id}: {insight.source}
              </small>
              {insight.canvas_change && (
                <p className="mt-1 text-sm text-indigo-700">{insight.canvas_change}</p>
              )}
            </div>
          ))
        )}
      </section>
    </div>
  )
}
