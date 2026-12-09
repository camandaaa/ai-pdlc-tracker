// Моки для работы без бэкенда: VITE_USE_MOCKS=true в frontend/.env
import type { ChatRequest, ChatResponse, Message, Project, ProjectCreate, ProjectSummary, Stage, ResearchSource, ChangeSet } from './types'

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
    goal: 'К пятнице показать сквозной поиск одной аудитории с подсказкой корпуса и этажа и проверить сценарий с 3 первокурсниками.',
    item_ids: ['b1', 'b2'],
  },
}

const projects = new Map<number, Project & { furthest: number }>()
const messages: (Message & { project_id: number })[] = []
let nextId = 1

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

  updateMembers: (id: number, members: { name: string; role: string }[]) => {
    const p = projects.get(id)
    if (!p) return Promise.reject(new Error('Проект не найден'))
    p.members = members.map((m) => ({ id: nextId++, ...m }))
    return delay(snapshot(id))
  },

  chat: (id: number, data: ChatRequest) => {
    const p = projects.get(id)!
    const stage = data.ceremony ?? p.stage
    const substep = data.ceremony ? null : p.substep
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
    const merged =
      data && typeof data === 'object' && !Array.isArray(data)
        ? { ...prev, ...(data as Record<string, unknown>) }
        : data
    p.artifacts = { ...p.artifacts, [type]: merged }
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
}
