import { canFinish } from '../planning'
import type { MemberInput } from './types'
// Моки для работы без бэкенда: VITE_USE_MOCKS=true в frontend/.env
import type {
  BacklogArtifact,
  Ceremony,
  CeremonySession,
  ChangeSet,
  ChatRequest,
  ChatResponse,
  Message,
  Project,
  ProjectCreate,
  ProjectMetrics,
  ProjectSummary,
  ResearchSource,
  RetroActionItem,
  SprintArtifact,
  SprintCloseResponse,
  SprintRecordSummary,
  Stage,
  UsmArtifact,
} from './types'

const STAGES: Omit<Stage, 'status'>[] = [
  { key: 'ikr', title: 'ИКР', substeps: [] },
  { key: 'goals', title: 'Цели SMARTER', substeps: [] },
  { key: 'canvas', title: 'Canvas', substeps: [] },
  {
    key: 'research',
    title: 'Исследование',
    substeps: [
      { key: 'plan', title: 'План' },
      { key: 'questions', title: 'Вопросы интервью' },
      { key: 'respondent', title: 'Тренажёр' },
      { key: 'synthesis', title: 'Разбор результатов' },
    ],
  },
  { key: 'usm', title: 'User Story Map', substeps: [] },
  { key: 'backlog', title: 'Бэклог', substeps: [] },
  { key: 'sprint', title: 'Спринт', substeps: [] },
]

const ALL_CRITERIA = {
  specific: true, measurable: true, achievable: true, relevant: true,
  time_bound: true, evaluated: true, reviewed: true,
}

const SAMPLE_ARTIFACTS: Record<string, Record<string, unknown>> = {
  ikr: {
    problem: 'Первокурсники тратят первые недели на поиск аудиторий и расписания',
    ikr: 'Студент всегда оказывается в нужной аудитории вовремя, ничего не ища',
    idea: '',
  },
  goals: {
    goals: [
      {
        text: '70% первокурсников ИРИТ-РТФ находят аудиторию быстрее чем за 2 минуты к концу сентября',
        criteria: { ...ALL_CRITERIA, evaluated: false },
        comment: 'Не хватает Evaluated: как и кто будет измерять время поиска?',
      },
      {
        text: 'Сделать удобное приложение',
        criteria: {
          ...ALL_CRITERIA,
          specific: false, measurable: false, time_bound: false, evaluated: false, reviewed: false,
        },
        comment: 'Это задача, а не результат для пользователя',
      },
    ],
  },
  canvas: {
    audience: 'Первокурсники ИРИТ-РТФ с парами в корпусе А',
    problem: 'По номеру аудитории трудно найти корпус и этаж в перерыв',
    alternatives: 'Спрашивают вахтёра или ищут карту в чате потока',
    value: 'Сразу из расписания понятно, куда идти, без отдельного поиска',
    solution: 'Подсказка корпуса, этажа и короткого ориентира рядом с парой',
    metrics: '8 из 10 участников находят кабинет быстрее 2 минут на пилоте',
    risks: 'Гипотеза: проблема чаще всего возникает в первую неделю семестра',
  },
  research: {
    method: 'Интервью и наблюдение',
    deadline: '2026-12-17',
    owner: 'Аня',
    decision_rule: 'Продолжить, если минимум 3 из 5 участников подтвердят проблему.',
    hypotheses: [
      { text: 'Первокурсники тратят более 5 минут на поиск аудиторий корпуса А', status: 'open' },
    ],
    respondents: '6 первокурсников ИРИТ-РТФ с парами в корпусе А',
    persona: {
      name: 'Алексей, 1 курс ИРИТ-РТФ',
      description: 'Вторая неделя учёбы, смотрит расписание на телефоне на ходу, часто путает переходы между этажами.',
    },
    questions: [
      { text: 'Вспомните последний раз, когда искали незнакомую аудиторию. Что произошло?', issue: null },
    ],
    insights: [],
  },
  usm: {
    mvp_release: 1,
    activities: [
      {
        id: 'a1',
        title: 'Поиск аудитории перед парой',
        steps: [
          {
            id: 's1',
            title: 'Открывает расписание',
            stories: [
              { id: 'st1', title: 'Видит ближайшую пару на сегодня', release: 1 },
              { id: 'st2', title: 'Фильтрует расписание по другой дате', release: 2 },
            ],
          },
          {
            id: 's2',
            title: 'Уточняет корпус и этаж',
            stories: [
              { id: 'st3', title: 'Видит корпус и этаж рядом с номером кабинета', release: 1 },
              { id: 'st4', title: 'Различает одноимённые аудитории в разных корпусах', release: 2 },
            ],
          },
          {
            id: 's3',
            title: 'Доходит до кабинета',
            stories: [
              { id: 'st5', title: 'Читает короткий ориентир от главного входа', release: 1 },
              { id: 'st6', title: 'Выбирает альтернативный вход без очереди', release: 2 },
            ],
          },
        ],
      },
    ],
  },
  backlog: {
    items: [
      {
        id: 'b1',
        title: 'Показать корпус и этаж рядом с аудиторией в расписании',
        story_id: 'st3',
        priority: 'must',
        priority_reason: 'Ключевой шаг MVP-среза',
        estimate: 4,
        assignee: '',
        executor: 'agent',
        executor_reason: 'Изолированный UI-компонент с понятными тестами',
        status: 'doing',
        user_story: 'Как студент, я хочу узнать этаж, чтобы быстрее найти аудиторию.',
        acceptance_criteria: ['Номер этажа виден рядом с аудиторией'],
        dependencies: [],
        dod_checks: { diff_reviewed: true, tests_run: false, manual_check: false, no_secrets: false },
      },
      {
        id: 'b2',
        title: 'Провести тест сценария поиска с 3 первокурсниками',
        story_id: 'st5',
        priority: 'must',
        priority_reason: 'Проверка цели спринта на реальных пользователях',
        estimate: 3,
        assignee: '',
        executor: 'human',
        executor_reason: 'Живое тестирование с людьми требует участия команды',
        status: 'todo',
      },
    ],
  },
  sprint: {
    start_date: '2026-12-14',
    end_date: '2026-12-18',
    capacity_hours: 16,
    capacity_notes: 'Оставить два часа на проверку и демо.',
    goal: 'К пятнице показать сквозной поиск одной аудитории с подсказкой корпуса и этажа и проверить сценарий с 3 первокурсниками.',
    item_ids: ['b1', 'b2'],
  },
}

const projects = new Map<number, Project & { furthest: number }>()
const messages: (Message & { project_id: number })[] = []
const sprintHistory = new Map<number, SprintRecordSummary[]>()
const retroStore = new Map<number, RetroActionItem[]>()
const sessionStore = new Map<string, CeremonySession[]>()
let nextId = 1

function buildMockMetrics(id: number): ProjectMetrics {
  const p = projects.get(id)
  const backlog = (p?.artifacts.backlog as Partial<BacklogArtifact> | undefined)?.items ?? []
  const sprint = p?.artifacts.sprint as Partial<SprintArtifact> | undefined
  const byId = new Map(backlog.map((i) => [i.id, i]))
  const sprintItems = (sprint?.item_ids ?? []).map((x) => byId.get(x)).filter((x): x is NonNullable<typeof x> => Boolean(x))
  const sprints = sprintHistory.get(id) ?? []
  const actions = retroStore.get(id) ?? []
  const est = sprintItems.filter((i) => typeof i.estimate === 'number')
  const today = new Date().toISOString().slice(0, 10)
  const done = sprintItems.filter((i) => i.status === 'done').length
  return {
    current_sprint_number: sprints.length + 1,
    current_sprint: {
      goal: sprint?.goal ?? '',
      total: sprintItems.length,
      todo: sprintItems.filter((i) => i.status === 'todo').length,
      doing: sprintItems.filter((i) => i.status === 'doing').length,
      done,
      human_count: sprintItems.filter((i) => i.executor !== 'agent').length,
      agent_count: sprintItems.filter((i) => i.executor === 'agent').length,
      unowned_agent_ids: sprintItems.filter((i) => i.executor === 'agent' && !i.assignee.trim()).map((i) => i.id),
      has_estimates: est.length > 0,
      done_estimate: est.filter((i) => i.status === 'done').reduce((s, i) => s + (i.estimate ?? 0), 0),
      total_estimate: est.reduce((s, i) => s + (i.estimate ?? 0), 0),
    },
    cycle_time: {
      completed_samples: [],
      median_hours: null,
      in_progress_ages: [],
      note: 'В mock-режиме история статусов не отслеживается — подключите бэкенд.',
    },
    burndown: {
      points: sprintItems.length ? [{ date: today, remaining_tasks: sprintItems.length - done, done_tasks: done, total_tasks: sprintItems.length }] : [],
      has_enough_days: false,
      note: 'Собран срез за 1 день (мок).',
    },
    velocity: {
      sprints,
      trend_ready: sprints.length >= 2,
      note: sprints.length >= 2 ? `Завершено спринтов: ${sprints.length}` : 'На одном спринте тренда нет.',
    },
    retro_actions: {
      open_count: actions.filter((a) => a.status === 'open').length,
      done_count: actions.filter((a) => a.status === 'done').length,
      items: actions,
    },
    status_events_count: 0,
  }
}

const delay = <T>(value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), 300))
const indexOf = (key: string) => STAGES.findIndex((s) => s.key === key)

function snapshot(id: number): Project {
  const p = projects.get(id)
  if (!p) throw new Error('Проект не найден')
  const current = indexOf(p.stage)
  return {
    ...p,
    stages: STAGES.map((s, i) => ({
      ...s,
      status: i === current ? 'current' : i <= p.furthest ? 'done' : 'todo',
    })),
  }
}

function moveTo(id: number, stageIndex: number, substep?: string | null) {
  const p = projects.get(id)!
  const stage = STAGES[stageIndex]
  p.stage = stage.key
  p.substep = substep !== undefined ? substep : stage.substeps[0]?.key ?? null
  p.furthest = Math.max(p.furthest, stageIndex)
}

const notAvailable = <T>(): Promise<T> => Promise.reject(new Error('Для исследования и пересмотра подключите сервер: VITE_USE_MOCKS=false.'))

export const mockApi = {
  getSources: (): Promise<ResearchSource[]> => notAvailable(),
  addSource: (): Promise<ResearchSource> => notAvailable(),
  getChanges: (): Promise<ChangeSet[]> => notAvailable(),
  proposeChanges: (): Promise<ChangeSet> => notAvailable(),
  changeAction: (): Promise<ChangeSet> => notAvailable(),
  listProjects: (): Promise<ProjectSummary[]> =>
    delay(
      Array.from(projects.values())
        .reverse()
        .map((p) => ({
          id: p.id,
          name: p.name,
          stage: p.stage,
          substep: p.substep,
          members_count: p.members.length,
        })),
    ),
  createProject: (data: ProjectCreate) => {
    const id = nextId++
    projects.set(id, {
      id,
      name: data.name,
      stage: 'ikr',
      substep: null,
      furthest: 0,
      members: data.members.map((m) => ({ id: nextId++, ...m })),
      stages: [],
      artifacts: {},
    })
    return delay(snapshot(id))
  },

  getProject: (id: number) => delay(snapshot(id)),

  updateMembers: (id: number, members: MemberInput[]) => {
    const p = projects.get(id)
    if (!p) return Promise.reject(new Error('Проект не найден'))
    p.members = members.map((m) => ({ ...m, id: m.id ?? nextId++ }))
    const backlog = p.artifacts.backlog as BacklogArtifact | undefined
    if (backlog) {
      p.artifacts = { ...p.artifacts, backlog: { items: backlog.items.map((item) => {
        if (item.assignee_id == null) return item
        const owner = p.members.find((m) => m.id === item.assignee_id)
        return { ...item, assignee_id: owner?.id ?? null,
          assignee: owner?.name ?? (item.status === 'done' ? item.assignee : '') }
      }) } }
    }
    return delay(snapshot(id))
  },

  chat: (id: number, data: ChatRequest) => {
    const p = projects.get(id)!
    const stage = data.ceremony ?? p.stage
    const substep = data.ceremony
      ? (data.session_id !== undefined ? `s${data.session_id}` : null)
      : p.substep
    const reply = data.ceremony
      ? `Разбираем церемонию **${data.ceremony.toUpperCase()}**: какой главный блокер или итог зафиксируем на ближайший шаг?\n\n_(мок: «${data.message}»)_`
      : data.mode === 'teach'
        ? `Хороший старт. А **для кого** именно это проблема и в какой ситуации она возникает?\n\n_(мок: «${data.message}»)_`
        : `Вот черновик:\n\n- **Проблема:** …\n- **ИКР:** …\n\nЧто бы вы поменяли?\n\n_(мок: «${data.message}»)_`
    messages.push(
      { project_id: id, id: nextId++, stage, substep, role: 'user', content: data.message, hint_level: 0 },
      { project_id: id, id: nextId++, stage, substep, role: 'assistant', content: reply, hint_level: 1 },
    )
    const artifact = data.ceremony ? null : (SAMPLE_ARTIFACTS[stage] ?? null)
    if (artifact) p.artifacts = { ...p.artifacts, [stage]: artifact }
    const res: ChatResponse = {
      reply,
      stage,
      substep,
      artifact,
      ready_for_next: !data.ceremony,
      hint_level: 1,
    }
    return delay(res)
  },

  getMessages: (id: number, stage: string, substep: string | null) => {
    return delay(messages.filter((m) => m.project_id === id && m.stage === stage && m.substep === substep))
  },

  getArtifact: <T>(id: number, type: string) => {
    const p = projects.get(id)
    return delay(((p?.artifacts[type] ?? {}) as T))
  },

  putArtifact: <T>(id: number, type: string, data: T) => {
    const p = projects.get(id)
    if (!p) return Promise.reject(new Error('Проект не найден'))
    const prev = (p.artifacts[type] && typeof p.artifacts[type] === 'object' ? p.artifacts[type] : {}) as Record<string, unknown>
    let merged: unknown =
      data && typeof data === 'object' && !Array.isArray(data)
        ? { ...prev, ...(data as Record<string, unknown>) }
        : data
    if (type === 'backlog' && merged && typeof merged === 'object') {
      const prevItems = (prev.items as BacklogArtifact['items'] | undefined) ?? []
      const incomingItems = ((merged as BacklogArtifact).items ?? [])
      const byId = new Map(prevItems.map((i) => [i.id, i]))
      merged = {
        ...merged,
        items: incomingItems.map((item) => ({ ...(byId.get(item.id) ?? {}), ...item })),
      }
    }
    if (type === 'backlog' && (merged as BacklogArtifact).items?.some((i) => i.status === 'done' && !canFinish(i))) {
      return Promise.reject(new Error('Назначьте владельца и отметьте все 4 пункта DoD.'))
    }
    if (type === 'sprint') {
      const sprint = merged as SprintArtifact
      const backlog = (p.artifacts.backlog as Partial<BacklogArtifact> | undefined)?.items ?? []
      const byId = new Map(backlog.map((i) => [i.id, i]))
      const prevIds = new Set((prev.item_ids as string[] | undefined) ?? [])
      for (const itemId of sprint.item_ids ?? []) {
        const item = byId.get(itemId)
        if (!item) return Promise.reject(new Error(`Задача «${itemId}» не найдена в бэклоге.`))
        if (item.priority === 'wont') {
          return Promise.reject(new Error(`Задача «${itemId}» имеет приоритет wont и не должна попадать в спринт.`))
        }
        if (item.status === 'done' && !prevIds.has(itemId)) {
          return Promise.reject(new Error(`Задача «${itemId}» уже выполнена (done) и не должна добавляться в новый спринт.`))
        }
      }
    }
    const nextArtifacts: Record<string, unknown> = { ...p.artifacts, [type]: merged }
    if (type === 'usm') {
      const usm = merged as UsmArtifact
      const storyIds = new Set(
        (usm.activities ?? []).flatMap((a) => (a.steps ?? []).flatMap((s) => (s.stories ?? []).map((st) => st.id))),
      )
      const backlog = p.artifacts.backlog as BacklogArtifact | undefined
      if (backlog?.items) {
        nextArtifacts.backlog = {
          items: backlog.items.map((item) =>
            item.story_id && !storyIds.has(item.story_id) ? { ...item, story_id: null } : item,
          ),
        }
      }
    } else if (type === 'backlog') {
      const backlog = merged as BacklogArtifact
      const activeIds = new Set((backlog.items ?? []).filter((i) => i.priority !== 'wont').map((i) => i.id))
      const sprint = p.artifacts.sprint as SprintArtifact | undefined
      if (sprint?.item_ids) {
        nextArtifacts.sprint = {
          ...sprint,
          item_ids: sprint.item_ids.filter((itemId) => activeIds.has(itemId)),
        }
      }
    }
    p.artifacts = nextArtifacts
    return delay(merged as T)
  },

  nextStage: (id: number) => {
    const p = projects.get(id)!
    const i = indexOf(p.stage)
    const subs = STAGES[i].substeps.map((s) => s.key)
    const si = p.substep ? subs.indexOf(p.substep) : -1
    if (si >= 0 && si + 1 < subs.length) moveTo(id, i, subs[si + 1])
    else if (i + 1 < STAGES.length) moveTo(id, i + 1)
    else return Promise.reject(new Error('Это последний этап'))
    return delay(snapshot(id))
  },

  gotoStage: (id: number, stage: string, substep?: string | null) => {
    moveTo(id, indexOf(stage), substep)
    return delay(snapshot(id))
  },

  getMetrics: (id: number): Promise<ProjectMetrics> => delay(buildMockMetrics(id)),

  closeSprint: (id: number, body: { estimate_unit?: string; carry_over_unfinished?: boolean }): Promise<SprintCloseResponse> => {
    const p = projects.get(id)
    if (!p) return Promise.reject(new Error('Проект не найден'))
    const m = buildMockMetrics(id)
    const closed: SprintRecordSummary = {
      id: nextId++,
      number: m.current_sprint_number,
      goal: m.current_sprint.goal,
      estimate_unit: body.estimate_unit ?? '',
      planned_count: m.current_sprint.total,
      completed_count: m.current_sprint.done,
      planned_estimate: m.current_sprint.has_estimates ? m.current_sprint.total_estimate : null,
      completed_estimate: m.current_sprint.has_estimates ? m.current_sprint.done_estimate : null,
      human_completed: 0,
      agent_completed: 0,
      closed_at: new Date().toISOString(),
    }
    sprintHistory.set(id, [...(sprintHistory.get(id) ?? []), closed])
    const backlog = (p.artifacts.backlog as Partial<BacklogArtifact> | undefined)?.items ?? []
    const unfinished = backlog.filter((i) => i.status !== 'done').map((i) => i.id)
    p.artifacts = {
      ...p.artifacts,
      sprint: { goal: '', item_ids: body.carry_over_unfinished ? unfinished : [] },
    }
    return delay({ closed, project: snapshot(id), metrics: buildMockMetrics(id) })
  },

  getRetroActions: (id: number): Promise<RetroActionItem[]> => delay(retroStore.get(id) ?? []),

  addRetroAction: (
    id: number,
    data: { action: string; owner?: string; due_date?: string; effect_signal?: string; sprint_number?: number },
  ): Promise<RetroActionItem> => {
    const item: RetroActionItem = {
      id: nextId++,
      sprint_number: data.sprint_number ?? (sprintHistory.get(id)?.length ?? 0) + 1,
      action: data.action,
      owner: data.owner ?? '',
      due_date: data.due_date ?? '',
      effect_signal: data.effect_signal ?? '',
      status: 'open',
      outcome_note: '',
      created_at: new Date().toISOString(),
    }
    retroStore.set(id, [item, ...(retroStore.get(id) ?? [])])
    return delay(item)
  },

  updateRetroAction: (
    id: number,
    actionId: number,
    patch: Partial<Pick<RetroActionItem, 'status' | 'outcome_note' | 'owner' | 'due_date' | 'effect_signal'>>,
  ): Promise<RetroActionItem> => {
    const list = retroStore.get(id) ?? []
    const updated = list.map((a) => (a.id === actionId ? { ...a, ...patch } : a))
    retroStore.set(id, updated)
    const found = updated.find((a) => a.id === actionId)
    return found ? delay(found) : Promise.reject(new Error('Улучшение Retro не найдено'))
  },

  getCeremonySessions: (id: number, ceremony: Ceremony): Promise<CeremonySession[]> =>
    delay(sessionStore.get(`${id}:${ceremony}`) ?? []),

  createCeremonySession: (id: number, ceremony: Ceremony, title = ''): Promise<CeremonySession> => {
    const key = `${id}:${ceremony}`
    const created: CeremonySession = {
      id: nextId++,
      ceremony,
      title: title || `${ceremony.toUpperCase()} · новая встреча`,
      created_at: new Date().toISOString(),
    }
    sessionStore.set(key, [created, ...(sessionStore.get(key) ?? [])])
    return delay(created)
  },
}
