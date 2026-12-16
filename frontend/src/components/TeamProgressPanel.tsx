import type {
  BacklogArtifact,
  BacklogItem,
  Ceremony,
  Project,
  SprintArtifact,
} from '../api/types'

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
      'Опирайтесь на факты спринта и метрики потока, а не рейтинг людей.',
      'Разберите, где задачи ждали дольше всего (например, ревью ИИ).',
      'Выберите 1–2 улучшения: действие, владелец, срок и признак эффекта.',
    ],
    starters: [
      {
        label: 'Провести Retro спринта',
        prompt: 'Проведи Retro по текущему спринту и нашим метрикам: помоги найти узкое место и сформулировать 1–2 проверяемых улучшения процесса.',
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

function isArtifactFilled(stageKey: string, value: unknown): boolean {
  if (!value || typeof value !== 'object') return false
  const obj = value as Record<string, unknown>
  if (stageKey === 'ikr') return Boolean(obj.problem || obj.ikr || obj.idea)
  if (stageKey === 'goals') return Array.isArray(obj.goals) && obj.goals.length > 0
  if (stageKey === 'canvas')
    return Boolean(obj.problem || obj.audience || obj.solution || obj.value)
  if (stageKey === 'research')
    return Boolean(
      (Array.isArray(obj.hypotheses) && obj.hypotheses.length > 0) ||
        (Array.isArray(obj.questions) && obj.questions.length > 0) ||
        (Array.isArray(obj.insights) && obj.insights.length > 0),
    )
  if (stageKey === 'usm')
    return Array.isArray(obj.activities) && obj.activities.length > 0
  if (stageKey === 'backlog') return Array.isArray(obj.items) && obj.items.length > 0
  if (stageKey === 'sprint')
    return Boolean(obj.goal || (Array.isArray(obj.item_ids) && obj.item_ids.length > 0))
  return false
}

interface Props {
  project: Project
  ceremony: Ceremony
  busy?: boolean
  onQuickPrompt?: (text: string) => void
  onUpdateOther?: (type: string, patch: Record<string, unknown>) => Promise<void>
  onOpenTeam?: () => void
}

export function TeamProgressPanel({
  project,
  ceremony,
  busy = false,
  onQuickPrompt,
  onUpdateOther,
  onOpenTeam,
}: Props) {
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

  const filledStages = project.stages.filter((s) =>
    isArtifactFilled(s.key, project.artifacts[s.key]),
  ).length

  async function changeTaskStatus(id: string, status: BacklogItem['status']) {
    if (!onUpdateOther) return
    const next = backlog.map((item) => (item.id === id ? { ...item, status } : item))
    await onUpdateOther('backlog', { items: next })
  }

  return (
    <aside className="order-first max-h-64 shrink-0 overflow-y-auto border-b border-slate-200 bg-white p-5 lg:order-none lg:max-h-none lg:w-[var(--side-panel-width,420px)] lg:border-b-0">
      <div className="space-y-4 text-sm">
        {/* Памятка церемонии + быстрый старт */}
        <section className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-3">
          <h3 className="font-semibold text-indigo-950">{guide.title}</h3>
          <p className="mt-0.5 text-xs text-indigo-800/80">{guide.subtitle}</p>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-700">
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
                  className="rounded-md border border-indigo-200 bg-white px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-40"
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Прогресс цикла PDLC */}
        <section className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <h4 className="font-semibold tracking-wide text-slate-500 uppercase">
              Готовность артефактов PDLC
            </h4>
            <span className="text-slate-500">
              {filledStages}/{project.stages.length}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {project.stages.map((s) => {
              const ok = isArtifactFilled(s.key, project.artifacts[s.key])
              return (
                <span
                  key={s.key}
                  className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                    ok
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {ok ? '✓ ' : ''}
                  {s.title}
                </span>
              )
            })}
          </div>
        </section>

        {/* Метрики спринта */}
        <section className="space-y-2 rounded-lg border border-slate-200 p-3 text-xs">
          <h4 className="font-semibold tracking-wide text-slate-500 uppercase">
            Метрики текущего спринта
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
                  <div className="text-[10px] text-slate-500">К выполн.</div>
                </div>
                <div className="rounded bg-amber-50 p-1.5">
                  <div className="font-semibold text-amber-800">{doing}</div>
                  <div className="text-[10px] text-amber-700">В работе</div>
                </div>
                <div className="rounded bg-emerald-50 p-1.5">
                  <div className="font-semibold text-emerald-800">{done}</div>
                  <div className="text-[10px] text-emerald-700">Готово</div>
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
                    Done SP: {doneEst}/{totalEst}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                Метрики показывают поток работы, а не рейтинг участников. Один спринт не задаёт тренд velocity.
              </p>
            </>
          )}
        </section>

        {unownedAgent.length > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
            ⚠ Риск ревью: задачи ИИ-агента без владельца —{' '}
            {unownedAgent.map((i) => i.id).join(', ')}.
          </div>
        )}

        {/* Быстрое обновление статусов во время церемонии */}
        {sprintItems.length > 0 && (
          <section className="space-y-1.5">
            <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Доска спринта
            </h4>
            <ul className="space-y-1.5 text-xs">
              {sprintItems.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded border border-slate-200 p-2"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-800">
                      <span className="mr-1 font-mono text-[10px] text-slate-400">
                        {item.id}
                      </span>
                      {item.title}
                    </p>
                    <p className="text-[11px] text-slate-500">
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
                      className="shrink-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-[11px]"
                    >
                      {Object.entries(STATUS_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="shrink-0 text-[11px] text-slate-500">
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
          <div className="flex items-center justify-between text-xs">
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
            <p className="text-xs text-slate-400">
              Участники ещё не добавлены (рекомендуется команда 5–7 человек).
            </p>
          ) : (
            <ul className="space-y-1 text-xs">
              {project.members.map((m) => {
                const owned = sprintItems.filter((i) => i.assignee === m.name)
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
                    <span className="shrink-0 text-[11px] text-slate-500">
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
