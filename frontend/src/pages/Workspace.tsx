import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api/client'
import type { Mode, Project } from '../api/types'
import { ArtifactPanel } from '../components/artifacts/ArtifactPanel'
import { Chat, type ChatMessage } from '../components/Chat'
import { ModeToggle } from '../components/ModeToggle'
import { StageSidebar } from '../components/StageSidebar'
import { PRODUCT_NAME } from '../config'
import { getMode, setLastProjectId, setMode as saveMode } from '../storage'

const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Что-то пошло не так')

export function Workspace() {
  const projectId = Number(useParams().id)
  const [project, setProject] = useState<Project | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [mode, setMode] = useState<Mode>(() => getMode(projectId))
  const [sending, setSending] = useState(false)
  const [chatError, setChatError] = useState<string | null>(null)
  const [readyForNext, setReadyForNext] = useState(false)

  useEffect(() => {
    api
      .getProject(projectId)
      .then((p) => {
        setProject(p)
        setLastProjectId(p.id)
      })
      .catch((e) => setLoadError(errorText(e)))
  }, [projectId])

  // История чата текущего этапа / подшага
  const stage = project?.stage
  const substep = project?.substep ?? null
  useEffect(() => {
    if (!stage) return
    setMessages([])
    setChatError(null)
    setReadyForNext(false)
    api
      .getMessages(projectId, stage, substep)
      .then(setMessages)
      .catch((e) => setChatError(errorText(e)))
  }, [projectId, stage, substep])

  function changeMode(value: Mode) {
    setMode(value)
    saveMode(projectId, value)
  }

  async function send(text: string): Promise<boolean> {
    const tempId = `tmp-${Date.now()}`
    setMessages((list) => [...list, { id: tempId, role: 'user', content: text }])
    setSending(true)
    setChatError(null)
    try {
      const res = await api.chat(projectId, { message: text, mode })
      setMessages((list) => [...list, { id: `${tempId}-reply`, role: 'assistant', content: res.reply }])
      setReadyForNext(res.ready_for_next)
      if (res.artifact) {
        setProject((p) => (p ? { ...p, artifacts: { ...p.artifacts, [res.stage]: res.artifact } } : p))
      }
      return true
    } catch (e) {
      setMessages((list) => list.filter((m) => m.id !== tempId))
      setChatError(errorText(e))
      return false
    } finally {
      setSending(false)
    }
  }

  async function changeStage(action: () => Promise<Project>) {
    try {
      setProject(await action())
    } catch (e) {
      setChatError(errorText(e))
    }
  }

  if (loadError) {
    return (
      <div className="p-12 text-center">
        <p className="text-red-700">{loadError}</p>
        <Link to="/" className="mt-4 inline-block text-indigo-600 hover:underline">
          ← К созданию проекта
        </Link>
      </div>
    )
  }
  if (!project) return <p className="p-12 text-center text-slate-400">Загружаем проект…</p>

  const current = project.stages.find((s) => s.key === project.stage)!
  const currentSubstep = current.substeps.find((s) => s.key === project.substep)
  const isLast = project.stages[project.stages.length - 1].key === project.stage

  return (
    <div className="flex h-screen">
      <aside className="flex w-56 shrink-0 flex-col border-r border-slate-200 bg-white p-4 lg:w-64">
        <Link to="/" className="px-3 text-lg font-semibold">
          {PRODUCT_NAME}
        </Link>
        <p className="mt-1 mb-6 truncate px-3 text-sm text-slate-500">{project.name}</p>
        <StageSidebar project={project} onGoto={(key) => changeStage(() => api.gotoStage(projectId, key))} />
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-4 border-b border-slate-200 bg-white px-6 py-3">
          <h2 className="font-semibold">
            {current.title}
            {currentSubstep && <span className="font-normal text-slate-500"> · {currentSubstep.title}</span>}
          </h2>
          <div className="ml-auto flex items-center gap-3">
            <ModeToggle mode={mode} onChange={changeMode} />
            {!isLast && (
              <button
                onClick={() => changeStage(() => api.nextStage(projectId))}
                className={`rounded-lg px-4 py-1.5 text-sm font-medium whitespace-nowrap ${
                  readyForNext ? 'bg-emerald-600 text-white' : 'border border-slate-300 text-slate-600 hover:bg-slate-50'
                }`}
                title={readyForNext ? 'Тренер считает, что этап готов' : 'Тренер ещё не подтвердил готовность этапа'}
              >
                Дальше →
              </button>
            )}
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <div className="min-h-0 min-w-0 flex-1">
            <Chat
              messages={messages}
              sending={sending}
              error={chatError}
              onSend={send}
              respondent={project.substep === 'respondent'}
            />
          </div>
          <ArtifactPanel stage={project.stage} artifact={project.artifacts[project.stage]} />
        </div>
      </main>
    </div>
  )
}
