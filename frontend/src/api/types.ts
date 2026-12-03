// Типы повторяют backend/app/schemas.py. Менять только вместе с бэкендом.

export type Mode = 'teach' | 'fast'
export type Ceremony = 'daily' | 'demo' | 'retro'
export type StageStatus = 'done' | 'current' | 'todo'

export interface Member {
  id: number
  name: string
  role: string
}

export interface Substep {
  key: string
  title: string
}

export interface Stage {
  key: string
  title: string
  status: StageStatus
  substeps: Substep[]
}

export interface Project {
  id: number
  name: string
  stage: string
  substep: string | null
  members: Member[]
  stages: Stage[]
  artifacts: Record<string, unknown>
}

export interface ProjectCreate {
  name: string
  members: { name: string; role: string }[]
}

export interface ChatRequest {
  message: string
  mode: Mode
  ceremony?: Ceremony
}

export interface ChatResponse {
  reply: string
  stage: string
  substep: string | null
  artifact: Record<string, unknown> | null
  ready_for_next: boolean
  hint_level: number
}

// ---------- Артефакты ----------

export interface IkrArtifact {
  problem: string
  ikr: string
  idea: string
}

export interface GoalCriteria {
  specific: boolean
  measurable: boolean
  achievable: boolean
  relevant: boolean
  time_bound: boolean
  evaluated: boolean
  reviewed: boolean
}

export interface Goal {
  text: string
  criteria: GoalCriteria
  comment: string
}

export interface GoalsArtifact {
  goals: Goal[]
}

export interface Message {
  id: number
  stage: string
  substep: string | null
  role: 'user' | 'assistant'
  content: string
  hint_level: number
}
