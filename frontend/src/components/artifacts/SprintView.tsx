import { canFinish, ownerPatch, dodCount, dodKeys, dodLabels } from '../../planning'
import { useState } from 'react'
import type {
  BacklogArtifact,
  BacklogItem,
  Member,
  ProjectMetrics,
  SprintArtifact,
} from '../../api/types'
import { CheckIcon } from '../Icons'

const fieldStyle = 'mt-1 block w-full rounded border border-slate-300 bg-white'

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
  artifact: Partial<SprintArtifact>
  artifacts?: Record<string, unknown>
  metrics?: ProjectMetrics | null
  members?: Member[]
  busy?: boolean
  onUpdate?: (patch: Partial<SprintArtifact>) => Promise<void>
  onUpdateOther?: (type: string, patch: Record<string, unknown>) => Promise<void>
  onCloseSprint?: (opts: { estimate_unit: string; carry_over_unfinished: boolean }) => Promise<void>
}

function buildAgentBrief(item: BacklogItem, sprintGoal: string): string {
  const lines = [
    `Задача ${item.id}: ${item.title}`,
    sprintGoal ? `Цель спринта: ${sprintGoal}` : null,
    `Владелец и ревьюер: ${item.assignee || 'НАЗНАЧИТЬ ДО ЗАПУСКА'}`,
    item.story_id ? `Связанная история USM: ${item.story_id}` : null,
    item.user_story || null,
    item.dependencies?.length ? 'Зависимости: ' + item.dependencies.join(', ') : null,
    item.acceptance_criteria?.length
      ? 'Критерии приёмки:\n' + item.acceptance_criteria.map((c, i) => (i + 1) + '. ' + c).join('\n')
      : 'ДОБАВИТЬ КРИТЕРИИ ПРИЁМКИ ДО ЗАПУСКА',
    item.priority_reason ? `Зачем нужно: ${item.priority_reason}` : null,
    item.executor_reason ? `Почему делегируем агенту: ${item.executor_reason}` : null,
    '',
    'Ограничения и приёмка для ИИ-агента:',
    '- Работай в отдельной ветке, меняй только файлы этой задачи; зависимости и API не меняй без согласования.',
    '- Не используй ключи, пароли и реальные ПДн респондентов; для примеров бери синтетические данные.',
    '- Подготовь небольшой diff, перечисли изменённые файлы и команды проверок, которые реально выполнил.',
    '- Если данных не хватает или задача выходит за границы — остановись и опиши ограничение.',
  ]
  return lines.filter((line): line is string => line !== null).join('\n')
}

export function SprintView({
  artifact,
  artifacts,
  metrics = null,
  members = [],
  busy = false,
  onUpdate,
  onUpdateOther,
  onCloseSprint,
}: Props) {
  const goal = artifact.goal ?? ''
  const itemIds = artifact.item_ids ?? []
  const backlog = (artifacts?.backlog as Partial<BacklogArtifact> | undefined)?.items ?? []
  const byId = new Map(backlog.map((item) => [item.id, item]))

  const [editingGoal, setEditingGoal] = useState(false)
  const [goalDraft, setGoalDraft] = useState('')
  const [picking, setPicking] = useState(false)
  const [closing, setClosing] = useState(false)
  const [estimateUnit, setEstimateUnit] = useState('')
  const [carryOver, setCarryOver] = useState(true)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const sprintNumber = metrics?.current_sprint_number ?? 1
  const closedSprints = metrics?.velocity.sprints ?? []

  const sprintItems = itemIds
    .map((id) => byId.get(id))
    .filter((item): item is BacklogItem => Boolean(item))
  const missingIds = itemIds.filter((id) => !byId.has(id))
  const availableItems = backlog.filter(
    (item) => item.priority !== 'wont' && item.status !== 'done' && !itemIds.includes(item.id),
  )

  const totalCount = sprintItems.length
  const doneCount = sprintItems.filter((item) => item.status === 'done').length
  const doingCount = sprintItems.filter((item) => item.status === 'doing').length
  const agentItems = sprintItems.filter((item) => item.executor === 'agent')
  const humanCount = totalCount - agentItems.length
  const unownedAgentItems = agentItems.filter((item) => !item.assignee.trim())
  const progressPct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0

  async function saveGoal() {
    if (!onUpdate) return
    try {
      await onUpdate({ goal: goalDraft.trim() })
      setEditingGoal(false)
    } catch {
      // Ошибка отображается в Workspace, черновик остаётся открытым
    }
  }

  async function addToSprint(id: string) {
    if (!onUpdate || itemIds.includes(id)) return
    try {
      await onUpdate({ item_ids: [...itemIds, id] })
    } catch {
      // Ошибка отображается в Workspace
    }
  }

  async function removeFromSprint(id: string) {
    if (!onUpdate) return
    try {
      await onUpdate({ item_ids: itemIds.filter((x) => x !== id) })
    } catch {
      // Ошибка отображается в Workspace
    }
  }

  async function patchBacklogItem(id: string, patch: Partial<BacklogItem>) {
    if (!onUpdateOther) return
    const next = backlog.map((item) => (item.id === id ? { ...item, ...patch } : item))
    try {
      await onUpdateOther('backlog', { items: next })
    } catch {
      // Ошибка отображается в Workspace
    }
  }

  async function copyBrief(item: BacklogItem) {
    const text = buildAgentBrief(item, goal)
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(item.id)
      setTimeout(() => setCopiedId((cur) => (cur === item.id ? null : cur)), 2000)
    } catch {
      setCopiedId(null)
    }
  }

  return (
    <div className="space-y-4 text-sm">
      {/* Цель спринта */}
      <section className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
            Цель спринта №{sprintNumber}
          </h4>
          {onUpdate && !editingGoal && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setGoalDraft(goal)
                setEditingGoal(true)
              }}
              className="text-sm text-indigo-600 hover:underline disabled:opacity-40"
            >
              {goal ? 'Изменить' : 'Задать'}
            </button>
          )}
        </div>
        {editingGoal ? (
          <div className="mt-2 space-y-2">
            <textarea
              aria-label="Цель спринта"
              rows={3}
              value={goalDraft}
              onChange={(e) => setGoalDraft(e.target.value)}
              disabled={busy}
              placeholder="Какой проверяемый результат команда покажет к концу спринта?"
              className="w-full rounded border border-slate-300 bg-white p-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void saveGoal()}
                className="rounded bg-indigo-600 px-2.5 py-1.5 text-sm font-medium text-white disabled:opacity-40"
              >
                Сохранить
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setEditingGoal(false)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-600"
              >
                Отмена
              </button>
            </div>
          </div>
        ) : goal ? (
          <p className="mt-1 text-base whitespace-pre-wrap text-slate-800">{goal}</p>
        ) : (
          <p className="mt-1 text-sm text-slate-400">
            Пока не сформулирована — обсудите цель и capacity спринта с тренером.
          </p>
        )}
      </section>

      <form
        className="space-y-3 rounded-lg border border-slate-200 p-3"
        key={JSON.stringify([artifact.start_date, artifact.end_date, artifact.capacity_hours, artifact.capacity_notes])}
        onSubmit={(e) => {
          e.preventDefault()
          const data = new FormData(e.currentTarget)
          const hours = data.get('hours')
          void onUpdate
            ?.({
              start_date: String(data.get('start')), end_date: String(data.get('end')),
              capacity_hours: hours ? Number(hours) : null, capacity_notes: String(data.get('notes')).trim(),
            })
            .catch(() => {})
        }}
      >
        <h4 className="text-base font-semibold">Параметры спринта</h4>
        <fieldset disabled={busy || !onUpdate} className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-3">
          <label>Начало<input className={fieldStyle} type="date" name="start" defaultValue={artifact.start_date} /></label>
          <label>Окончание<input className={fieldStyle} type="date" name="end" defaultValue={artifact.end_date} /></label>
          <label>Ёмкость, ч<input className={fieldStyle} type="number" min="0" name="hours" defaultValue={artifact.capacity_hours ?? ''} /></label>
          <label className="col-span-full">Ограничения команды
            <textarea name="notes" className={fieldStyle} defaultValue={artifact.capacity_notes} />
          </label>
        </fieldset>
        {onUpdate && (
          <button
            disabled={busy}
            className="rounded bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40"
          >
            Сохранить параметры
          </button>
        )}
      </form>

      {/* Прогресс и баланс Человек / ИИ-агент */}
      <section className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm">
        <div className="flex items-center justify-between text-slate-600">
          <span>
            Прогресс: <strong>{doneCount}</strong> из {totalCount} ({progressPct}%)
          </span>
          <span>В работе: {doingCount}</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          <span className="rounded bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800">
            Человек: {humanCount}
          </span>
          <span className="rounded bg-violet-50 px-2 py-0.5 font-medium text-violet-800">
            ИИ-агент: {agentItems.length}
          </span>
        </div>
        <p className="text-xs text-slate-500">
          Закладывайте время команды на постановку поручений агентам и ревью diff — «агент написал код» не равно Done.
        </p>
      </section>

      {unownedAgentItems.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          ⚠ Назначьте владельца-человека для ревью задач ИИ-агента:{' '}
          {unownedAgentItems.map((i) => `${i.id} («${i.title}»)`).join(', ')}.
        </div>
      )}

      {/* Нагрузка по команде */}
      {members.length > 0 && totalCount > 0 && (
        <section className="space-y-1.5">
          <h4 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
            Владельцы задач ({members.length} чел.)
          </h4>
          <div className="flex flex-wrap gap-1.5 text-sm">
            {members.map((m) => {
              const owned = sprintItems.filter((i) => i.assignee_id != null ? i.assignee_id === m.id : i.assignee === m.name)
              const reviews = owned.filter((i) => i.executor === 'agent').length
              return (
                <span
                  key={m.id}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-slate-700"
                >
                  {m.name}: <strong>{owned.length}</strong>
                  {reviews > 0 ? ` (ревью ИИ: ${reviews})` : ''}
                </span>
              )
            })}
          </div>
        </section>
      )}

      {/* Задачи спринта */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
            Задачи спринта ({totalCount})
          </h4>
          {onUpdate && backlog.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setPicking((v) => !v)}
              className="text-sm text-indigo-600 hover:underline disabled:opacity-40"
            >
              {picking ? 'Скрыть бэклог' : '+ Взять из бэклога'}
            </button>
          )}
        </div>

        {picking && onUpdate && (
          <div className="space-y-1.5 rounded-lg border border-indigo-200 bg-indigo-50/40 p-2.5 text-sm">
            <p className="font-medium text-indigo-950">Доступные задачи бэклога</p>
            {availableItems.length === 0 ? (
              <p className="text-slate-500">
                Все активные задачи бэклога уже добавлены в спринт.
              </p>
            ) : (
              availableItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2 py-1.5"
                >
                  <div className="min-w-0">
                    <span className="mr-1 font-mono text-xs text-slate-400">
                      {item.id}
                    </span>
                    <span className="text-base font-medium text-slate-800">{item.title}</span>
                    <span className="ml-1.5 text-xs text-slate-500">
                      ({item.executor === 'agent' ? 'ИИ-агент' : 'Человек'})
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void addToSprint(item.id)}
                    className="shrink-0 rounded bg-indigo-600 px-2.5 py-1.5 text-sm font-medium text-white disabled:opacity-40"
                  >
                    + В спринт
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {backlog.length === 0 ? (
          <p className="text-sm text-slate-400">
            Бэклог пока пуст — сначала соберите задачи на этапе «Бэклог», чтобы включить их в спринт.
          </p>
        ) : totalCount === 0 ? (
          <p className="text-sm text-slate-400">
            Задачи в спринт ещё не выбраны. Обсудите набор задач с тренером или нажмите «+ Взять из бэклога».
          </p>
        ) : (
          <ul className="space-y-2.5">
            {sprintItems.map((item) => {
              const pMeta = PRIORITY_META[item.priority] ?? PRIORITY_META.should
              const isAgent = item.executor === 'agent'
              const checked = dodCount(item)

              return (
                <li
                  key={item.id}
                  className="rounded-lg border border-slate-200 bg-white p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="mr-1.5 font-mono text-xs text-slate-400">
                        {item.id}
                      </span>
                      <span className="text-base font-medium text-slate-800">{item.title}</span>
                    </div>
                    {onUpdate && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void removeFromSprint(item.id)}
                        title="Убрать из спринта"
                        aria-label={`Убрать задачу ${item.title} из спринта`}
                        className="shrink-0 text-sm text-slate-400 hover:text-rose-600 disabled:opacity-30"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm">
                    <span className={`rounded px-1.5 py-0.5 font-medium ${pMeta.style}`}>
                      {pMeta.label}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 font-medium ${
                        isAgent
                          ? 'bg-violet-100 text-violet-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {isAgent ? 'ИИ-агент' : 'Человек'}
                    </span>
                    {item.estimate !== undefined && item.estimate !== null && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                        Оценка: {item.estimate}
                      </span>
                    )}
                  </div>

                  {onUpdateOther && (
                    <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(min(100%,150px),1fr))] gap-1.5 text-sm">
                      <select
                        aria-label={`Статус задачи спринта ${item.title}`}
                        value={item.status}
                        disabled={busy}
                        onChange={(e) =>
                          void patchBacklogItem(item.id, {
                            status: e.target.value as BacklogItem['status'],
                          })
                        }
                        className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5"
                      >
                        {Object.entries(STATUS_LABELS).map(([k, label]) => (
                          <option key={k} value={k} disabled={k === 'done' && !canFinish(item)}>
                            {label}
                          </option>
                        ))}
                      </select>
                      {members.length > 0 ? (
                        <select
                          aria-label={`Владелец задачи спринта ${item.title}`}
                          value={item.assignee_id ?? members.find((m) => m.name === item.assignee)?.id ?? ''}
                          disabled={busy}
                          onChange={(e) =>
                            void patchBacklogItem(item.id, ownerPatch(members, e.target.value))
                          }
                          className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5"
                        >
                          <option value="">
                            {isAgent ? 'Назначить ревьюера' : 'Без владельца'}
                          </option>
                          {members.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="self-center px-1 text-slate-400">
                          {item.assignee || 'Владелец не указан'}
                        </span>
                      )}
                    </div>
                  )}

                  {isAgent && !canFinish(item) && (
                    <p className="mt-2 text-sm text-amber-800">
                      {!item.assignee.trim() && 'Назначьте владельца. '}
                      {checked < 4 && 'Для закрытия отметьте все 4 пункта DoD.'}
                    </p>
                  )}
                  {isAgent && (
                    <details className="mt-2.5 rounded-md border border-violet-200 bg-violet-50/50 p-2 text-sm">
                      <summary className="cursor-pointer font-medium text-violet-900">
                        Бриф для ИИ-агента и чек-лист DoD
                      </summary>
                      <div className="mt-2 space-y-2">
                        <pre className="overflow-x-auto rounded border border-violet-200 bg-white p-2 font-mono text-sm whitespace-pre-wrap text-slate-700">
                          {buildAgentBrief(item, goal)}
                        </pre>
                        <button
                          type="button"
                          onClick={() => void copyBrief(item)}
                          className="rounded bg-violet-600 px-2.5 py-1.5 text-sm font-medium text-white hover:bg-violet-700"
                        >
                          {copiedId === item.id ? <>Скопировано <CheckIcon /></> : 'Скопировать бриф'}
                        </button>
                        <div className="space-y-1 border-t border-violet-200/70 pt-2">
                          <p className="font-medium text-violet-950">
                            Чек-лист приёмки (DoD) · {checked}/4
                          </p>
                          {dodKeys.map((key) => (
                            <label
                              key={key}
                              className="flex items-start gap-1.5 text-sm text-slate-700"
                            >
                              <input
                                type="checkbox"
                                checked={item.dod_checks?.[key] ?? false}
                                disabled={busy || !onUpdateOther || item.status === 'done'}
                                onChange={(e) => void patchBacklogItem(item.id, {
                                  dod_checks: {
                                    diff_reviewed: false, manual_check: false, tests_run: false, no_secrets: false,
                                    ...item.dod_checks, [key]: e.target.checked,
                                  },
                                })}
                                className="mt-0.5"
                              />
                              <span>{dodLabels[key]}</span>
                            </label>
                          ))}
                          {item.status === 'done' && checked < 4 && (
                            <p className="text-xs text-amber-800">
                              ⚠ Задача отмечена «Готово», но не все пункты DoD проверены.
                            </p>
                          )}
                        </div>
                      </div>
                    </details>
                  )}
                </li>
              )
            })}
          </ul>
        )}

        {missingIds.length > 0 && (
          <div className="rounded border border-amber-200 bg-amber-50 p-2 text-sm text-amber-900">
            Не найдены в бэклоге: {missingIds.join(', ')}
            {onUpdate &&
              missingIds.map((id) => (
                <button
                  key={id}
                  type="button"
                  disabled={busy}
                  onClick={() => void removeFromSprint(id)}
                  className="ml-2 underline"
                >
                  убрать {id}
                </button>
              ))}
          </div>
        )}
      </section>

      {/* Завершение спринта и архив */}
      {onCloseSprint && (goal.trim() || totalCount > 0) && (
        <section className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-sm">
          {!closing ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600">
                Завершите спринт №{sprintNumber}, чтобы зафиксировать его в истории velocity.
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => setClosing(true)}
                className="shrink-0 rounded border border-indigo-300 bg-white px-2.5 py-1.5 font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-40"
              >
                Завершить спринт
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="font-medium text-slate-800">
                Архивировать спринт №{sprintNumber} ({doneCount}/{totalCount} задач Done)?
              </p>
              <label className="flex items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={carryOver}
                  onChange={(e) => setCarryOver(e.target.checked)}
                  disabled={busy}
                />
                Перенести незавершённые задачи в следующий спринт
              </label>
              <label className="flex items-center gap-2 text-slate-600">
                <span>Единица оценки:</span>
                <select
                  aria-label="Единица оценки спринта"
                  value={estimateUnit}
                  onChange={(e) => setEstimateUnit(e.target.value)}
                  disabled={busy}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                >
                  <option value="">Без единицы</option>
                  <option value="SP">SP (story points)</option>
                  <option value="ч">часы</option>
                </select>
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    try {
                      await onCloseSprint({
                        estimate_unit: estimateUnit,
                        carry_over_unfinished: carryOver,
                      })
                      setClosing(false)
                    } catch {
                      // Ошибка отображается в Workspace
                    }
                  }}
                  className="rounded bg-indigo-600 px-3 py-1.5 font-medium text-white disabled:opacity-40"
                >
                  Подтвердить закрытие
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setClosing(false)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-slate-600"
                >
                  Отмена
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {closedSprints.length > 0 && (
        <section className="space-y-1.5 border-t border-slate-100 pt-3 text-sm">
          <h4 className="font-semibold tracking-wide text-slate-500 uppercase">
            Архив спринтов ({closedSprints.length})
          </h4>
          <ul className="space-y-1.5">
            {closedSprints.map((s) => {
              const unit = s.estimate_unit ? ` ${s.estimate_unit}` : ''
              return (
                <li
                  key={s.id}
                  className="rounded border border-slate-200 bg-slate-50/70 p-2"
                >
                  <div className="flex items-center justify-between font-medium text-slate-800">
                    <span>Спринт №{s.number}</span>
                    <span>
                      {s.completed_count}/{s.planned_count} задач
                      {s.planned_estimate !== null
                        ? ` · ${s.completed_estimate ?? 0}/${s.planned_estimate}${unit}`
                        : ''}
                    </span>
                  </div>
                  {s.goal && <p className="mt-0.5 text-xs text-slate-500">{s.goal}</p>}
                </li>
              )
            })}
          </ul>
          {metrics?.velocity.note && (
            <p className="text-xs text-slate-400">{metrics.velocity.note}</p>
          )}
        </section>
      )}
    </div>
  )
}
