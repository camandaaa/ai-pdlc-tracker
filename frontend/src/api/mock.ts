// Моки для работы без бэкенда: VITE_USE_MOCKS=true в frontend/.env
import type { ChatRequest, ChatResponse, Message, Project, ProjectCreate, Stage, ResearchSource, ChangeSet } from './types'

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
}

const projects = new Map<number, Project & { furthest: number }>()
const messages: (Message & { project_id: number })[] = []
const artifacts = new Map<string, unknown>()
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

  chat: (id: number, data: ChatRequest) => {
    const p = projects.get(id)!
    const stage = data.ceremony ?? p.stage
    const substep = data.ceremony ? null : p.substep
    const reply =
      data.mode === 'teach'
        ? `Хороший старт. А **для кого** именно это проблема и в какой ситуации она возникает?\n\n_(мок: «${data.message}»)_`
        : `Вот черновик:\n\n- **Проблема:** …\n- **ИКР:** …\n\nЧто бы вы поменяли?\n\n_(мок: «${data.message}»)_`
    messages.push(
      { project_id: id, id: nextId++, stage, substep, role: 'user', content: data.message, hint_level: 0 },
      { project_id: id, id: nextId++, stage, substep, role: 'assistant', content: reply, hint_level: 1 },
    )
    const artifact = SAMPLE_ARTIFACTS[stage] ?? null
    if (artifact) p.artifacts = { ...p.artifacts, [stage]: artifact }
    const res: ChatResponse = { reply, stage, substep, artifact, ready_for_next: true, hint_level: 1 }
    return delay(res)
  },

  getMessages: (id: number, stage: string, substep: string | null) => {
    return delay(messages.filter((m) => m.project_id === id && m.stage === stage && m.substep === substep))
  },

  getArtifact: <T>(id: number, type: string) => delay((artifacts.get(`${id}:${type}`) ?? {}) as T),

  putArtifact: <T>(id: number, type: string, data: T) => {
    artifacts.set(`${id}:${type}`, data)
    return delay(data)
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

  gotoStage: (id: number, stage: string) => {
    moveTo(id, indexOf(stage))
    return delay(snapshot(id))
  },
}
