import { canFinish } from '../planning'
import { useState, type FormEvent } from 'react'
import type {
  BacklogArtifact,
  BacklogItem,
  Ceremony,
  CeremonySession,
  Project,
  ProjectMetrics,
  RetroActionItem,
  SprintArtifact,
} from '../api/types'
import { getStageReadiness } from '../readiness'
import { CheckIcon } from './Icons'

const CEREMONY_GUIDE: Record<
  Ceremony,
  {
    title: string
    subtitle: string
    bullets: string[]
    starters: { label: string; prompt: string }[]
  }
> = {
  daily: {
    title: 'Daily · Синхронизация',
    subtitle: 'До 15 минут: цель, следующий шаг, блокеры',
    bullets: [
      'Что сдвинулось относительно цели спринта?',
      'Какой ближайший шаг у каждого участника?',
      'Что блокирует работу (включая ревью задач ИИ-агентов)?',
    ],
    starters: [
      {
        label: 'Начать Daily по спринту',
        prompt: 'Проведи наш Daily по текущему спринту: помоги сверить прогресс и выявить главный блокер.',
      },
      {
        label: 'Разобрать блокер с ревью ИИ',
        prompt: 'У нас скопились непроверенные изменения от ИИ-агента. Помоги зафиксировать блокер и ближайший шаг.',
      },
    ],
  },
  demo: {
    title: 'Demo · Показ спринта',
    subtitle: 'Работающий сценарий, DoD и обратная связь',
    bullets: [
      'Показывайте сквозной сценарий к цели спринта, а не слайды.',
      'Отделяйте Done (проверен DoD) от черновиков и WIP.',
      'Зафиксируйте отзывы, которые меняют бэклог или Canvas.',
    ],
    starters: [
      {
        label: 'Составить сценарий Demo',
        prompt: 'Помоги подготовить короткий сквозной сценарий Demo по готовым задачам нашего спринта и явно обозначить ограничения.',
      },
      {
        label: 'Разобрать отзывы после Demo',
        prompt: 'Мы провели Demo. Помоги разобрать обратную связь и решить, что менять в бэклоге и плане.',
      },
    ],
  },
  retro: {
    title: 'Retro · Анализ и улучшения',
    subtitle: 'Факты процесса без поиска виноватых',
    bullets: [
      'Сначала проверьте итог открытых улучшений с прошлого Retro.',
      'Разберите реальные метрики потока (burndown, cycle time, velocity) без рейтинга людей.',
      'Зафиксируйте 1–2 улучшения: действие, владелец, срок и признак эффекта.',
    ],
    starters: [
      {
        label: 'Провести Retro спринта',
        prompt: 'Проведи Retro по текущему спринту, нашим метрикам и прошлым улучшениям: помоги найти узкое место и зафиксировать 1–2 проверяемых улучшения процесса.',
      },
      {
        label: 'Оценить работу с ИИ-агентами',
        prompt: 'Помоги на Retro оценить, как мы делегировали и ревьюили задачи ИИ-агентов, и что улучшить в следующем спринте.',
      },
    ],
  },
}

const STATUS_LABELS: Record<BacklogItem['status'], string> = {
  todo: 'К выполнению',
  doing: 'В работе',
  done: 'Готово',
}

const RETRO_STATUS_LABELS: Record<RetroActionItem['status'], string> = {
  open: 'Открыто',
  done: 'Проверено · сработало',
  dropped: 'Отменено',
}

interface Props {
  project: Project
  ceremony: Ceremony
  metrics?: ProjectMetrics | null
  sessions?: CeremonySession[]
  activeSessionId?: number | null
  busy?: boolean
  onSelectSession?: (sessionId: number | null) => void
  onCreateSession?: (title?: string) => Promise<void>
  onAddRetroAction?: (data: {
    action: string
    owner: string
    due_date: string
    effect_signal: string
  }) => Promise<void>
  onUpdateRetroAction?: (
    actionId: number,
    patch: Partial<Pick<RetroActionItem, 'status' | 'outcome_note'>>,
  ) => Promise<void>
  onQuickPrompt?: (text: string) => void
  onUpdateOther?: (type: string, patch: Record<string, unknown>) => Promise<void>
  onOpenTeam?: () => void
}

export function TeamProgressPanel({
  project,
  ceremony,
  metrics = null,
  sessions = [],
  activeSessionId = null,
  busy = false,
  onSelectSession,
  onCreateSession,
  onAddRetroAction,
  onUpdateRetroAction,
  onQuickPrompt,
  onUpdateOther,
  onOpenTeam,
}: Props) {
  const [addingRetro, setAddingRetro] = useState(false)
  const [retroAction, setRetroAction] = useState('')
  const [retroOwner, setRetroOwner] = useState('')
  const [retroDue, setRetroDue] = useState('')
  const [retroSignal, setRetroSignal] = useState('')
  const [editingNoteId, setEditingNoteId] = useState<number | null>(null)
  const [noteDraft, setNoteDraft] = useState('')

  const guide = CEREMONY_GUIDE[ceremony]
  const backlog =
    (project.artifacts.backlog as Partial<BacklogArtifact> | undefined)?.items ?? []
  const sprint = project.artifacts.sprint as Partial<SprintArtifact> | undefined
  const sprintGoal = sprint?.goal?.trim() ?? ''
  const sprintIds = sprint?.item_ids ?? []
  const byId = new Map(backlog.map((item) => [item.id, item]))
  const sprintItems = sprintIds
    .map((id) => byId.get(id))
    .filter((item): item is BacklogItem => Boolean(item))

  const total = sprintItems.length
  const todo = sprintItems.filter((i) => i.status === 'todo').length
  const doing = sprintItems.filter((i) => i.status === 'doing').length
  const done = sprintItems.filter((i) => i.status === 'done').length
  const donePct = total > 0 ? Math.round((done / total) * 100) : 0
  const doingPct = total > 0 ? Math.round((doing / total) * 100) : 0

  const agentItems = sprintItems.filter((i) => i.executor === 'agent')
  const unownedAgent = agentItems.filter((i) => !i.assignee.trim())

  const estimatedItems = sprintItems.filter((i) => typeof i.estimate === 'number')
  const totalEst = estimatedItems.reduce((sum, i) => sum + (i.estimate ?? 0), 0)
  const doneEst = estimatedItems
    .filter((i) => i.status === 'done')
    .reduce((sum, i) => sum + (i.estimate ?? 0), 0)

  const stageReadiness = project.stages.map((s) => ({
    stage: s,
    ...getStageReadiness(s.key, project.artifacts),
  }))
  const readyStages = stageReadiness.filter((s) => s.status === 'ready').length
  const draftStages = stageReadiness.filter((s) => s.status === 'draft').length

  const sprintNumber = metrics?.current_sprint_number ?? 1
  const retroItems = metrics?.retro_actions.items ?? []
  const burndownPoints = metrics?.burndown.points ?? []
  const maxBurndown = Math.max(1, ...burndownPoints.map((p) => p.total_tasks))

  async function changeTaskStatus(id: string, status: BacklogItem['status']) {
    if (!onUpdateOther) return
    const next = backlog.map((item) => (item.id === id ? { ...item, status } : item))
    try {
      await onUpdateOther('backlog', { items: next })
    } catch {
      // Ошибка отображается в Workspace
    }
  }

  async function submitRetroAction(e: FormEvent) {
    e.preventDefault()
    if (!onAddRetroAction || !retroAction.trim()) return
    try {
      await onAddRetroAction({
        action: retroAction.trim(),
        owner: retroOwner.trim(),
        due_date: retroDue.trim(),
        effect_signal: retroSignal.trim(),
      })
      setRetroAction('')
      setRetroOwner('')
      setRetroDue('')
      setRetroSignal('')
      setAddingRetro(false)
    } catch {
      // Ошибка отображается в Workspace, форма остаётся открытой
    }
  }

  return (
    <aside className="h-full w-full overflow-y-auto bg-white p-5">
      <div className="space-y-4 text-sm">
        {/* Встречи (отдельные сессии церемоний) */}
        {(onSelectSession || onCreateSession) && (
          <section className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold tracking-wide text-slate-500 uppercase">
                Встречи ({sessions.length + 1})
              </span>
              {onCreateSession && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onCreateSession()}
                  className="rounded bg-violet-600 px-2.5 py-1.5 font-medium text-white hover:bg-violet-700 disabled:opacity-40"
                >
                  + Новая встреча
                </button>
              )}
            </div>
            {onSelectSession && (
              <select
                aria-label="Выбор встречи церемонии"
                value={activeSessionId === null ? '' : String(activeSessionId)}
                disabled={busy}
                onChange={(e) =>
                  onSelectSession(e.target.value ? Number(e.target.value) : null)
                }
                className="mt-2 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
              >
                <option value="">Общая ветка ({ceremony.toUpperCase()})</option>
                {sessions.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    {s.title}
                  </option>
                ))}
              </select>
            )}
          </section>
        )}

        {/* Памятка церемонии + быстрый старт */}
        <section className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-3">
          <h3 className="font-semibold text-indigo-950">{guide.title}</h3>
          <p className="mt-0.5 text-sm text-indigo-800/80">{guide.subtitle}</p>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-slate-700">
            {guide.bullets.map((b, i) => (
              <li key={i}>{b}</li>
            ))}
          </ul>
          {onQuickPrompt && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {guide.starters.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  disabled={busy}
                  onClick={() => onQuickPrompt(s.prompt)}
                  className="rounded-md border border-indigo-200 bg-white px-2.5 py-1.5 text-sm font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-40"
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Прогресс цикла PDLC */}
        <section className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <h4 className="font-semibold tracking-wide text-slate-500 uppercase">
              Этапы PDLC по критериям
            </h4>
            <span className="text-slate-500">
              Готово: {readyStages}/{project.stages.length}
              {draftStages > 0 ? ` · Черновик: ${draftStages}` : ''}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {stageReadiness.map(({ stage: s, status, reason }) => (
              <span
                key={s.key}
                title={reason}
                className={`rounded px-2 py-0.5 text-xs font-medium ${
                  status === 'ready'
                    ? 'bg-emerald-100 text-emerald-800'
                    : status === 'draft'
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-slate-100 text-slate-500'
                }`}
              >
                {status === 'ready' ? (
                  <CheckIcon label="Готово" className="mr-1 size-3" />
                ) : status === 'draft' ? '◐ ' : '○ '}
                {s.title}
              </span>
            ))}
          </div>
        </section>

        {/* Метрики текущего спринта */}
        <section className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm">
          <h4 className="font-semibold tracking-wide text-slate-500 uppercase">
            Метрики спринта №{sprintNumber}
          </h4>
          {sprintGoal && (
            <p className="text-slate-700">
              <span className="font-medium text-slate-500">Цель: </span>
              {sprintGoal}
            </p>
          )}
          {total === 0 ? (
            <p className="text-slate-400">
              Задачи в спринт ещё не добавлены — метрики появятся после планирования спринта.
            </p>
          ) : (
            <>
              <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="bg-emerald-500 transition-all"
                  style={{ width: `${donePct}%` }}
                  title={`Готово: ${done}`}
                />
                <div
                  className="bg-amber-400 transition-all"
                  style={{ width: `${doingPct}%` }}
                  title={`В работе: ${doing}`}
                />
              </div>
              <div className="grid grid-cols-3 gap-1.5 pt-1 text-center">
                <div className="rounded bg-slate-50 p-1.5">
                  <div className="font-semibold text-slate-700">{todo}</div>
                  <div className="text-xs text-slate-500">К выполн.</div>
                </div>
                <div className="rounded bg-amber-50 p-1.5">
                  <div className="font-semibold text-amber-800">{doing}</div>
                  <div className="text-xs text-amber-700">В работе</div>
                </div>
                <div className="rounded bg-emerald-50 p-1.5">
                  <div className="font-semibold text-emerald-800">{done}</div>
                  <div className="text-xs text-emerald-700">Готово</div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <span className="rounded bg-emerald-50 px-2 py-0.5 text-emerald-800">
                  Человек: {total - agentItems.length}
                </span>
                <span className="rounded bg-violet-50 px-2 py-0.5 text-violet-800">
                  ИИ-агент: {agentItems.length}
                </span>
                {estimatedItems.length > 0 && (
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
                    Оценки (Done): {doneEst}/{totalEst}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                Метрики показывают поток работы, а не рейтинг участников.
              </p>
            </>
          )}
        </section>

        {/* Burndown и Cycle Time (из реальной истории статусов) */}
        {metrics && (
          <section className="space-y-2.5 rounded-lg border border-slate-200 p-3 text-sm">
            <h4 className="font-semibold tracking-wide text-slate-500 uppercase">
              Поток: Burndown и Cycle Time
            </h4>
            <div>
              <p className="font-medium text-slate-700">Burndown (оставшиеся задачи)</p>
              {burndownPoints.length > 0 ? (
                <div className="mt-1.5 flex items-end gap-1.5 rounded bg-slate-50 p-2">
                  {burndownPoints.slice(-10).map((pt) => {
                    const heightPct = Math.max(
                      12,
                      Math.round((pt.remaining_tasks / maxBurndown) * 100),
                    )
                    return (
                      <div key={pt.date} className="flex flex-1 flex-col items-center gap-0.5">
                        <span className="text-xs font-medium text-slate-700">
                          {pt.remaining_tasks}
                        </span>
                        <div className="flex h-12 w-full items-end">
                          <div
                            title={`${pt.date}: осталось ${pt.remaining_tasks}, готово ${pt.done_tasks}`}
                            className="w-full rounded-t bg-indigo-500/80"
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                        <span className="text-xs text-slate-400">
                          {pt.date.slice(5)}
                        </span>
                      </div>
                    )
                  })}
                </div>
              ) : null}
              <p className="mt-1 text-xs text-slate-500">{metrics.burndown.note}</p>
            </div>

            <div className="border-t border-slate-100 pt-2">
              <p className="font-medium text-slate-700">
                Cycle Time
                {metrics.cycle_time.median_hours !== null
                  ? `: медиана ${metrics.cycle_time.median_hours} ч`
                  : ''}
              </p>
              {metrics.cycle_time.in_progress_ages.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {metrics.cycle_time.in_progress_ages.map((x) => (
                    <span
                      key={x.item_id}
                      className="rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-900"
                    >
                      WIP {x.item_id}: {x.hours} ч
                    </span>
                  ))}
                </div>
              )}
              <p className="mt-1 text-xs text-slate-500">{metrics.cycle_time.note}</p>
            </div>

            <div className="border-t border-slate-100 pt-2">
              <p className="font-medium text-slate-700">
                Velocity (архив спринтов: {metrics.velocity.sprints.length})
              </p>
              {metrics.velocity.sprints.length > 0 && (
                <ul className="mt-1.5 space-y-1">
                  {metrics.velocity.sprints.map((s) => {
                    const unit = s.estimate_unit ? ` ${s.estimate_unit}` : ''
                    return (
                      <li
                        key={s.id}
                        className="flex items-center justify-between rounded bg-slate-50 px-2 py-1 text-xs"
                      >
                        <span className="font-medium text-slate-700">
                          Спринт {s.number}
                        </span>
                        <span className="text-slate-600">
                          {s.completed_count}/{s.planned_count} задач
                          {s.planned_estimate !== null
                            ? ` · оценки ${s.completed_estimate ?? 0}/${s.planned_estimate}${unit}`
                            : ''}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}
              <p className="mt-1 text-xs text-slate-500">{metrics.velocity.note}</p>
            </div>
          </section>
        )}

        {/* Улучшения процесса (Retro Action Items) */}
        {(ceremony === 'retro' || retroItems.length > 0 || onAddRetroAction) && (
          <section className="space-y-2 rounded-lg border border-violet-200 bg-violet-50/30 p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-semibold tracking-wide text-violet-950 uppercase">
                Улучшения Retro ({retroItems.filter((a) => a.status === 'open').length} откр.)
              </h4>
              {onAddRetroAction && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setAddingRetro((v) => !v)}
                  className="text-violet-700 hover:underline disabled:opacity-40"
                >
                  {addingRetro ? 'Скрыть' : '+ Зафиксировать'}
                </button>
              )}
            </div>

            {addingRetro && onAddRetroAction && (
              <form
                onSubmit={(e) => void submitRetroAction(e)}
                className="space-y-1.5 rounded border border-violet-200 bg-white p-2.5"
              >
                <input
                  required
                  aria-label="Улучшение процесса"
                  value={retroAction}
                  onChange={(e) => setRetroAction(e.target.value)}
                  disabled={busy}
                  placeholder="Конкретное улучшение (например: окно ревью PR в 18:00)"
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
                />
                <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,150px),1fr))] gap-1.5">
                  {project.members.length > 0 ? (
                    <select
                      aria-label="Владелец улучшения"
                      value={retroOwner}
                      onChange={(e) => setRetroOwner(e.target.value)}
                      disabled={busy}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                    >
                      <option value="">Владелец…</option>
                      {project.members.map((m) => (
                        <option key={m.id} value={m.name}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      aria-label="Владелец улучшения"
                      value={retroOwner}
                      onChange={(e) => setRetroOwner(e.target.value)}
                      disabled={busy}
                      placeholder="Владелец"
                      className="rounded border border-slate-300 px-2.5 py-1.5 text-sm"
                    />
                  )}
                  <input
                    aria-label="Срок проверки"
                    value={retroDue}
                    onChange={(e) => setRetroDue(e.target.value)}
                    disabled={busy}
                    placeholder="Срок (например: Спринт 2)"
                    className="rounded border border-slate-300 px-2.5 py-1.5 text-sm"
                  />
                </div>
                <input
                  aria-label="Признак эффекта"
                  value={retroSignal}
                  onChange={(e) => setRetroSignal(e.target.value)}
                  disabled={busy}
                  placeholder="Признак эффекта (как проверим на следующем Retro?)"
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy || !retroAction.trim()}
                  className="rounded bg-violet-600 px-2.5 py-1.5 font-medium text-white disabled:opacity-40"
                >
                  Сохранить улучшение
                </button>
              </form>
            )}

            {retroItems.length === 0 ? (
              <p className="text-xs text-slate-500">
                Пока нет сохранённых улучшений. Зафиксируйте 1–2 action items по итогам Retro, чтобы проверить их эффект в следующем спринте.
              </p>
            ) : (
              <ul className="space-y-2">
                {retroItems.map((item) => (
                  <li
                    key={item.id}
                    className="rounded border border-slate-200 bg-white p-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium text-slate-800">{item.action}</p>
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">
                        Спринт {item.sprint_number}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {[
                        item.owner || 'без владельца',
                        item.due_date ? `до ${item.due_date}` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {item.effect_signal && (
                      <p className="mt-0.5 text-xs text-slate-600">
                        <span className="text-slate-400">Признак: </span>
                        {item.effect_signal}
                      </p>
                    )}
                    {item.outcome_note && editingNoteId !== item.id && (
                      <p className="mt-1 rounded bg-emerald-50 px-1.5 py-1 text-xs text-emerald-900">
                        Итог: {item.outcome_note}
                      </p>
                    )}
                    {onUpdateRetroAction && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <select
                          aria-label={`Статус улучшения ${item.action}`}
                          value={item.status}
                          disabled={busy}
                          onChange={(e) =>
                            void onUpdateRetroAction(item.id, {
                              status: e.target.value as RetroActionItem['status'],
                            }).catch(() => {})
                          }
                          className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm"
                        >
                          {Object.entries(RETRO_STATUS_LABELS).map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setEditingNoteId(item.id)
                            setNoteDraft(item.outcome_note)
                          }}
                          className="text-sm text-indigo-600 hover:underline disabled:opacity-40"
                        >
                          {item.outcome_note ? 'Изменить итог' : '+ Итог проверки'}
                        </button>
                      </div>
                    )}
                    {editingNoteId === item.id && onUpdateRetroAction && (
                      <div className="mt-1.5 flex gap-1">
                        <input
                          aria-label="Итог проверки улучшения"
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          disabled={busy}
                          placeholder="Что сработало на практике?"
                          className="flex-1 rounded border border-slate-300 px-2.5 py-1.5 text-sm"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            try {
                              await onUpdateRetroAction(item.id, { outcome_note: noteDraft.trim() })
                              setEditingNoteId(null)
                            } catch {
                              // Ошибка отображается в Workspace
                            }
                          }}
                          className="rounded bg-indigo-600 px-2.5 py-1.5 text-sm font-medium text-white hover:bg-indigo-700"
                        >
                          Ок
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setEditingNoteId(null)}
                          className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
                        >
                          Отмена
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {unownedAgent.length > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-sm text-amber-900">
            ⚠ Риск ревью: задачи ИИ-агента без владельца —{' '}
            {unownedAgent.map((i) => i.id).join(', ')}.
          </div>
        )}

        {/* Быстрое обновление статусов во время церемонии */}
        {sprintItems.length > 0 && (
          <section className="space-y-1.5">
            <h4 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
              Доска спринта
            </h4>
            <ul className="space-y-1.5 text-sm">
              {sprintItems.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded border border-slate-200 p-2"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-800">
                      <span className="mr-1 font-mono text-xs text-slate-400">
                        {item.id}
                      </span>
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-500">
                      {item.executor === 'agent' ? 'ИИ-агент' : 'Человек'}
                      {item.assignee ? ` · ${item.assignee}` : ' · без владельца'}
                    </p>
                  </div>
                  {onUpdateOther ? (
                    <select
                      aria-label={`Статус на церемонии ${item.title}`}
                      value={item.status}
                      disabled={busy}
                      onChange={(e) =>
                        void changeTaskStatus(
                          item.id,
                          e.target.value as BacklogItem['status'],
                        )
                      }
                      className="shrink-0 rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm"
                    >
                      {Object.entries(STATUS_LABELS).map(([k, label]) => (
                        <option key={k} value={k} disabled={k === 'done' && !canFinish(item)}>
                          {label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="shrink-0 text-xs text-slate-500">
                      {STATUS_LABELS[item.status]}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Команда */}
        <section className="space-y-2 border-t border-slate-100 pt-3">
          <div className="flex items-center justify-between text-sm">
            <h4 className="font-semibold tracking-wide text-slate-500 uppercase">
              Команда ({project.members.length} чел.)
            </h4>
            {onOpenTeam && (
              <button
                type="button"
                disabled={busy}
                onClick={onOpenTeam}
                className="text-indigo-600 hover:underline disabled:opacity-40"
              >
                Изменить
              </button>
            )}
          </div>
          {project.members.length === 0 ? (
            <p className="text-sm text-slate-400">
              Участники ещё не добавлены (рекомендуется команда 5–7 человек).
            </p>
          ) : (
            <ul className="space-y-1 text-sm">
              {project.members.map((m) => {
                const owned = sprintItems.filter((i) => i.assignee_id != null ? i.assignee_id === m.id : i.assignee === m.name)
                const aiReviews = owned.filter((i) => i.executor === 'agent').length
                return (
                  <li
                    key={m.id}
                    className="flex items-center justify-between rounded bg-slate-50 px-2 py-1"
                  >
                    <span className="truncate text-slate-700">
                      <strong>{m.name}</strong>
                      {m.role ? ` · ${m.role}` : ''}
                    </span>
                    <span className="shrink-0 text-xs text-slate-500">
                      задач: {owned.length}
                      {aiReviews > 0 ? ` (ИИ: ${aiReviews})` : ''}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
    </aside>
  )
}
