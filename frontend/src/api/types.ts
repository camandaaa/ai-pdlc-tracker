// Типы повторяют backend/app/schemas.py. Менять только вместе с бэкендом.

export type Mode = 'teach' | 'fast'
export type Ceremony = 'daily' | 'demo' | 'retro'
export type StageStatus = 'done' | 'current' | 'todo'

export type MemberInput = Omit<Member, 'id'> & { id?: number | null }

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

export interface ProjectSummary {
  id: number
  name: string
  stage: string
  substep: string | null
  members_count: number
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
  session_id?: number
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

export interface CriterionAssessment {
  status: 'pass' | 'missing' | 'unknown'
  evidence: string
  reason: string
}

export interface Goal {
  id?: string
  assessment?: Record<string, CriterionAssessment>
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


export interface ResearchSource {
  id: number
  title: string
  text: string
  kind: 'real' | 'simulation'
}

export interface CanvasArtifact {
  problem: string
  audience: string
  solution: string
  value: string
  alternatives: string
  metrics: string
  risks: string
}

export interface Persona {
  name: string
  description: string
}

export interface ResearchArtifact {
  method?: string
  deadline?: string
  owner?: string
  decision_rule?: string
  hypotheses?: { text: string; status: 'open' | 'confirmed' | 'rejected' }[]
  respondents?: string
  questions?: { text: string; issue: string | null }[]
  persona?: Persona
  insights?: { text: string; source: string; source_id?: number; quote?: string; canvas_change: string }[]
}

export interface Story {
  id: string
  title: string
  release: number
}

export interface StoryStep {
  id: string
  title: string
  stories: Story[]
}

export interface Activity {
  id: string
  title: string
  steps: StoryStep[]
}

export interface UsmArtifact {
  activities: Activity[]
  mvp_release: number
}

export interface DodChecks {
  diff_reviewed: boolean
  tests_run: boolean
  manual_check: boolean
  no_secrets: boolean
}

export interface BacklogItem {
  user_story?: string
  acceptance_criteria?: string[]
  dependencies?: string[]
  assignee_id?: number | null
  dod_checks?: DodChecks
  id: string
  title: string
  story_id?: string | null
  priority: 'must' | 'should' | 'could' | 'wont'
  priority_reason: string
  estimate?: number | null
  assignee: string
  executor: 'human' | 'agent'
  executor_reason: string
  status: 'todo' | 'doing' | 'done'
}

export interface BacklogArtifact {
  items: BacklogItem[]
}

export interface SprintArtifact {
  start_date?: string
  end_date?: string
  capacity_hours?: number | null
  capacity_notes?: string
  goal: string
  item_ids: string[]
}

export interface ChangeSet {
  id: number
  status: 'pending' | 'applied' | 'rejected' | 'undone'
  summary: string
  base_revision: number
  changes: {
    artifact_type: 'goals' | 'canvas' | 'usm' | 'backlog'
    before: Record<string, unknown>
    after: Record<string, unknown>
    reason: string
    citations: { source_id: number; quote: string }[]
  }[]
}

export interface SprintRecordSummary {
  id: number
  number: number
  goal: string
  estimate_unit: string
  planned_count: number
  completed_count: number
  planned_estimate: number | null
  completed_estimate: number | null
  human_completed: number
  agent_completed: number
  closed_at: string
}

export interface RetroActionItem {
  id: number
  sprint_number: number
  action: string
  owner: string
  due_date: string
  effect_signal: string
  status: 'open' | 'done' | 'dropped'
  outcome_note: string
  created_at: string
}

export interface CeremonySession {
  id: number
  ceremony: Ceremony
  title: string
  created_at: string
}

export interface ProjectMetrics {
  current_sprint_number: number
  current_sprint: {
    goal: string
    total: number
    todo: number
    doing: number
    done: number
    human_count: number
    agent_count: number
    unowned_agent_ids: string[]
    has_estimates: boolean
    done_estimate: number
    total_estimate: number
  }
  cycle_time: {
    completed_samples: { item_id: string; title: string; hours: number; from_doing: boolean }[]
    median_hours: number | null
    in_progress_ages: { item_id: string; title: string; hours: number }[]
    note: string
  }
  burndown: {
    points: { date: string; remaining_tasks: number; done_tasks: number; total_tasks: number }[]
    has_enough_days: boolean
    note: string
  }
  velocity: {
    sprints: SprintRecordSummary[]
    trend_ready: boolean
    note: string
  }
  retro_actions: {
    open_count: number
    done_count: number
    items: RetroActionItem[]
  }
  status_events_count: number
}

export interface SprintCloseResponse {
  closed: SprintRecordSummary
  project: Project
  metrics: ProjectMetrics
}
