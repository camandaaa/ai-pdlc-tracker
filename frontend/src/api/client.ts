import type { MemberInput } from './types'
import { USE_MOCKS } from '../config'
import { mockApi } from './mock'
import type {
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
  SprintCloseResponse,
} from './types'

export class ApiError extends Error {}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    })
  } catch {
    throw new ApiError('Сервер недоступен. Проверьте, что бэкенд запущен.')
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    let detail = `Ошибка сервера (${res.status})`
    if (typeof body?.detail === 'string' && body.detail.trim()) {
      detail = body.detail
    } else if (Array.isArray(body?.detail)) {
      const msgs = body.detail
        .map((e: { msg?: unknown }) => (typeof e?.msg === 'string' ? e.msg : ''))
        .filter(Boolean)
      if (msgs.length > 0) detail = msgs.join('; ')
    }
    throw new ApiError(detail)
  }
  return res.json()
}

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) })

export const realApi = {
  getSources: (id: number) => request<ResearchSource[]>(`/projects/${id}/sources`),
  addSource: (id: number, data: Omit<ResearchSource, 'id'>) => post<ResearchSource>(`/projects/${id}/sources`, data),
  getChanges: (id: number) => request<ChangeSet[]>(`/projects/${id}/changes`),
  proposeChanges: (id: number, message: string, source_ids: number[]) => post<ChangeSet>(`/projects/${id}/changes`, { message, source_ids }),
  changeAction: (id: number, changeId: number, action: 'apply' | 'reject' | 'undo') => post<ChangeSet>(`/projects/${id}/changes/${changeId}/${action}`),
  listProjects: () => request<ProjectSummary[]>('/projects'),
  createProject: (data: ProjectCreate) => post<Project>('/projects', data),
  getProject: (id: number) => request<Project>(`/projects/${id}`),
  updateMembers: (id: number, members: MemberInput[]) =>
    request<Project>(`/projects/${id}/members`, { method: 'PUT', body: JSON.stringify(members) }),
  chat: (id: number, data: ChatRequest) => post<ChatResponse>(`/projects/${id}/chat`, data),
  getMessages: (id: number, stage: string, substep: string | null) => {
    const params = new URLSearchParams({ stage })
    if (substep) params.set('substep', substep)
    return request<Message[]>(`/projects/${id}/messages?${params}`)
  },
  getArtifact: <T>(id: number, type: string) => request<T>(`/projects/${id}/artifacts/${type}`),
  putArtifact: <T>(id: number, type: string, data: T) =>
    request<T>(`/projects/${id}/artifacts/${type}`, { method: 'PUT', body: JSON.stringify(data) }),
  nextStage: (id: number) => post<Project>(`/projects/${id}/stage/next`),
  gotoStage: (id: number, stage: string, substep?: string | null) =>
    post<Project>(`/projects/${id}/stage/goto`, substep !== undefined ? { stage, substep } : { stage }),
  getMetrics: (id: number) => request<ProjectMetrics>(`/projects/${id}/metrics`),
  closeSprint: (id: number, body: { estimate_unit?: string; carry_over_unfinished?: boolean }) =>
    post<SprintCloseResponse>(`/projects/${id}/sprints/close`, body),
  getRetroActions: (id: number) => request<RetroActionItem[]>(`/projects/${id}/retro-actions`),
  addRetroAction: (
    id: number,
    data: { action: string; owner?: string; due_date?: string; effect_signal?: string; sprint_number?: number },
  ) => post<RetroActionItem>(`/projects/${id}/retro-actions`, data),
  updateRetroAction: (
    id: number,
    actionId: number,
    patch: Partial<Pick<RetroActionItem, 'status' | 'outcome_note' | 'owner' | 'due_date' | 'effect_signal'>>,
  ) =>
    request<RetroActionItem>(`/projects/${id}/retro-actions/${actionId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  getCeremonySessions: (id: number, ceremony: Ceremony) =>
    request<CeremonySession[]>(`/projects/${id}/ceremonies/${ceremony}/sessions`),
  createCeremonySession: (id: number, ceremony: Ceremony, title = '') =>
    post<CeremonySession>(`/projects/${id}/ceremonies/${ceremony}/sessions`, { title }),
}

export type Api = typeof realApi

export const api: Api = USE_MOCKS ? mockApi : realApi
