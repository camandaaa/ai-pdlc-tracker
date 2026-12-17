import type { MemberInput } from '../api/types'
import { useEffect, useState, useRef, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api/client'
import type {
  Ceremony,
  CeremonySession,
  Mode,
  Project,
  ProjectMetrics,
  RetroActionItem,
} from '../api/types'
import { ArtifactPanel } from '../components/artifacts/ArtifactPanel'
import { Chat, type ChatMessage } from '../components/Chat'
import { ModeToggle } from '../components/ModeToggle'
import { ProjectChanges } from '../components/ProjectChanges'
import { StageSidebar } from '../components/StageSidebar'
import { TeamModal } from '../components/TeamModal'
import { TeamProgressPanel } from '../components/TeamProgressPanel'
import { PRODUCT_NAME } from '../config'
import { downloadProjectReport } from '../exportReport'
import {
  DEFAULT_PANEL_WIDTH,
  getMode,
  getPanelWidth,
  setLastProjectId,
  setMode as saveMode,
  setPanelWidth as savePanelWidth,
} from '../storage'

const MIN_PANEL_WIDTH = 280
const MIN_CHAT_WIDTH = 320

const CEREMONY_TITLES: Record<Ceremony, string> = {
  daily: 'Daily · Синхронизация',
  demo: 'Demo · Показ спринта',
  retro: 'Retro · Анализ и улучшения',
}

const errorText = (e: unknown) =>
  e instanceof Error ? e.message : 'Что-то пошло не так'

export function Workspace() {
  const projectId = Number(useParams().id)
  return <ProjectWorkspace key={projectId} projectId={projectId} />
}

function ProjectWorkspace({ projectId }: { projectId: number }) {
  const [project, setProject] = useState<Project | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [mode, setMode] = useState<Mode>(() => getMode(projectId))
  const [historyLoading, setHistoryLoading] = useState(true)
  const historyReady = useRef(false)
  const [sending, setSending] = useState(false)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const mounted = useRef(false)
  const [panel, setPanel] = useState<'chat' | 'changes'>('chat')
  const [activeCeremony, setActiveCeremony] = useState<Ceremony | null>(null)
  const [ceremonySessions, setCeremonySessions] = useState<CeremonySession[]>([])
  const [activeSessionId, setActiveSessionId] = useState<number | null>(null)
  const [metrics, setMetrics] = useState<ProjectMetrics | null>(null)
  const [teamOpen, setTeamOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const splitRef = useRef<HTMLDivElement>(null)
  const [panelWidth, setPanelWidth] = useState<number>(() => getPanelWidth())
  const [resizing, setResizing] = useState(false)
  const stopResizeRef = useRef<(() => void) | null>(null)

  function clampPanelWidth(candidate: number): number {
    const containerWidth = splitRef.current?.getBoundingClientRect().width ?? 0
    const maxWidth =
      containerWidth > MIN_PANEL_WIDTH + MIN_CHAT_WIDTH
        ? containerWidth - MIN_CHAT_WIDTH
        : 900
    return Math.round(Math.min(Math.max(candidate, MIN_PANEL_WIDTH), maxWidth))
  }

  function applyPanelWidth(candidate: number) {
    const clamped = clampPanelWidth(candidate)
    setPanelWidth(clamped)
    savePanelWidth(clamped)
  }

  function startResize(e: ReactMouseEvent<HTMLDivElement>) {
    e.preventDefault()
    const startX = e.clientX
    const startWidth = panelWidth
    setResizing(true)
    const prevCursor = document.body.style.cursor
    const prevSelect = document.body.style.userSelect
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'

    let latest = startWidth
    const onMove = (ev: MouseEvent) => {
      // Двигаем разделитель влево — правая панель задач шире, вправо — чат шире
      latest = clampPanelWidth(startWidth + (startX - ev.clientX))
      setPanelWidth(latest)
    }
    const cleanup = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      document.body.style.cursor = prevCursor
      document.body.style.userSelect = prevSelect
      stopResizeRef.current = null
    }
    const onUp = () => {
      cleanup()
      setResizing(false)
      savePanelWidth(latest)
    }
    stopResizeRef.current = cleanup
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  function onSeparatorKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      applyPanelWidth(panelWidth + 24)
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      applyPanelWidth(panelWidth - 24)
    } else if (e.key === 'Home') {
      e.preventDefault()
      applyPanelWidth(DEFAULT_PANEL_WIDTH)
    }
  }

  function lock(value: boolean) {
    busyRef.current = value
    setBusy(value)
  }
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      stopResizeRef.current?.()
    }
  }, [])
  const [chatError, setChatError] = useState<string | null>(null)
  const [readyForNext, setReadyForNext] = useState(false)

  useEffect(() => {
    let active = true
    api
      .getProject(projectId)
      .then((p) => {
        if (active) {
          setProject(p)
          setLastProjectId(p.id)
        }
      })
      .catch((e) => {
        if (active) setLoadError(errorText(e))
      })
    return () => {
      active = false
    }
  }, [projectId])

  // История чата текущего этапа / подшага или выбранной церемонии (и сессии)
  const chatStage = activeCeremony ?? project?.stage
  const chatSubstep = activeCeremony
    ? activeSessionId !== null
      ? `s${activeSessionId}`
      : null
    : (project?.substep ?? null)
  useEffect(() => {
    if (!chatStage) return
    let active = true
    historyReady.current = false
    setHistoryLoading(true)
    setMessages([])
    setChatError(null)
    setReadyForNext(false)
    api
      .getMessages(projectId, chatStage, chatSubstep)
      .then((list) => {
        if (active) {
          setMessages(list)
          historyReady.current = true
        }
      })
      .catch((e) => {
        if (active) setChatError(errorText(e))
      })
      .finally(() => {
        if (active) setHistoryLoading(false)
      })
    return () => {
      active = false
    }
  }, [projectId, chatStage, chatSubstep])

  const needsMetrics = Boolean(activeCeremony || project?.stage === 'sprint')
  useEffect(() => {
    if (!needsMetrics) return
    let active = true
    api
      .getMetrics(projectId)
      .then((m) => {
        if (active) setMetrics(m)
      })
      .catch(() => {
        /* метрики опциональны при сетевом сбое */
      })
    return () => {
      active = false
    }
  }, [projectId, needsMetrics])

  useEffect(() => {
    if (!activeCeremony) return
    let active = true
    api
      .getCeremonySessions(projectId, activeCeremony)
      .then((list) => {
        if (active) setCeremonySessions(list)
      })
      .catch(() => {
        if (active) setCeremonySessions([])
      })
    return () => {
      active = false
    }
  }, [projectId, activeCeremony])

  function changeMode(value: Mode) {
    setMode(value)
    saveMode(projectId, value)
  }

  async function send(text: string): Promise<boolean> {
    if (busyRef.current || !historyReady.current || !project) return false
    lock(true)
    const requestStage = activeCeremony ?? project.stage
    const requestSubstep = activeCeremony
      ? activeSessionId !== null
        ? `s${activeSessionId}`
        : null
      : project.substep
    const tempId = `tmp-${Date.now()}`
    setMessages((list) => [
      ...list,
      { id: tempId, role: 'user', content: text },
    ])
    setSending(true)
    setChatError(null)
    try {
      const payload = activeCeremony
        ? {
            message: text,
            mode,
            ceremony: activeCeremony,
            ...(activeSessionId !== null ? { session_id: activeSessionId } : {}),
          }
        : { message: text, mode }
      const res = await api.chat(projectId, payload)
      if (!mounted.current) return false
      if (res.stage !== requestStage || res.substep !== requestSubstep)
        throw new Error(
          'Этап проекта изменился. Обновите страницу, чтобы увидеть ответ в его чате.',
        )
      setMessages((list) => [
        ...list,
        { id: `${tempId}-reply`, role: 'assistant', content: res.reply },
      ])
      if (!activeCeremony) {
        setReadyForNext(res.ready_for_next)
        if (res.artifact) {
          setProject((p) =>
            p
              ? { ...p, artifacts: { ...p.artifacts, [res.stage]: res.artifact } }
              : p,
          )
          if (res.stage === 'usm' || res.stage === 'backlog') {
            const fresh = await api.getProject(projectId).catch(() => null)
            if (mounted.current && fresh) setProject(fresh)
          }
        }
      }
      return true
    } catch (e) {
      if (!mounted.current) return false
      setMessages((list) => list.filter((m) => m.id !== tempId))
      setChatError(errorText(e))
      return false
    } finally {
      if (mounted.current) {
        setSending(false)
        lock(false)
      }
    }
  }

  async function updateArtifact(
    patch: Record<string, unknown>,
    type?: string,
  ) {
    if (busyRef.current || !project) return
    const targetType = type ?? project.stage
    lock(true)
    setChatError(null)
    try {
      const updated = await api.putArtifact<Record<string, unknown>>(
        projectId,
        targetType,
        patch,
      )
      if (!mounted.current) return
      setProject((p) =>
        p ? { ...p, artifacts: { ...p.artifacts, [targetType]: updated } } : p,
      )
      if (targetType === 'goals') setReadyForNext(false)
      if (targetType === 'usm' || targetType === 'backlog') {
        const freshProject = await api.getProject(projectId).catch(() => null)
        if (mounted.current && freshProject) setProject(freshProject)
      }
      if (targetType === 'backlog' || targetType === 'sprint') {
        const fresh = await api.getMetrics(projectId).catch(() => null)
        if (mounted.current && fresh) setMetrics(fresh)
      }
    } catch (e) {
      if (targetType === 'usm') throw e
      if (mounted.current) setChatError(errorText(e))
    } finally {
      if (mounted.current) lock(false)
    }
  }

  async function refreshMetrics() {
    const fresh = await api.getMetrics(projectId).catch(() => null)
    if (mounted.current && fresh) setMetrics(fresh)
  }

  async function handleCloseSprint(opts: {
    estimate_unit: string
    carry_over_unfinished: boolean
  }) {
    if (busyRef.current) return
    lock(true)
    setChatError(null)
    try {
      const res = await api.closeSprint(projectId, opts)
      if (mounted.current) {
        setProject(res.project)
        setMetrics(res.metrics)
      }
    } catch (e) {
      if (mounted.current) setChatError(errorText(e))
    } finally {
      if (mounted.current) lock(false)
    }
  }

  async function handleCreateSession(title = '') {
    if (busyRef.current || !activeCeremony) return
    lock(true)
    setChatError(null)
    try {
      const created = await api.createCeremonySession(projectId, activeCeremony, title)
      if (mounted.current) {
        setCeremonySessions((list) => [created, ...list])
        setActiveSessionId(created.id)
      }
    } catch (e) {
      if (mounted.current) setChatError(errorText(e))
    } finally {
      if (mounted.current) lock(false)
    }
  }

  async function handleAddRetroAction(data: {
    action: string
    owner: string
    due_date: string
    effect_signal: string
  }) {
    if (busyRef.current) return
    lock(true)
    setChatError(null)
    try {
      await api.addRetroAction(projectId, data)
      await refreshMetrics()
    } catch (e) {
      if (mounted.current) setChatError(errorText(e))
    } finally {
      if (mounted.current) lock(false)
    }
  }

  async function handleUpdateRetroAction(
    actionId: number,
    patch: Partial<Pick<RetroActionItem, 'status' | 'outcome_note'>>,
  ) {
    if (busyRef.current) return
    lock(true)
    setChatError(null)
    try {
      await api.updateRetroAction(projectId, actionId, patch)
      await refreshMetrics()
    } catch (e) {
      if (mounted.current) setChatError(errorText(e))
    } finally {
      if (mounted.current) lock(false)
    }
  }

  async function saveMembers(members: MemberInput[]) {
    if (busyRef.current) return
    lock(true)
    setChatError(null)
    try {
      const updated = await api.updateMembers(projectId, members)
      if (mounted.current) setProject(updated)
    } catch (e) {
      if (mounted.current) setChatError(errorText(e))
    } finally {
      if (mounted.current) lock(false)
    }
  }

  async function handleExport() {
    if (!project || exporting) return
    setExporting(true)
    try {
      const [sources, changes, reportMetrics] = await Promise.all([
        api.getSources(projectId).catch(() => []),
        api.getChanges(projectId).catch(() => []),
        api.getMetrics(projectId).catch(() => null),
      ])
      downloadProjectReport(project, sources, changes, reportMetrics)
    } finally {
      if (mounted.current) setExporting(false)
    }
  }

  async function changeStage(action: () => Promise<Project>) {
    if (busyRef.current) return
    lock(true)
    try {
      const next = await action()
      if (mounted.current) {
        historyReady.current = false
        setHistoryLoading(true)
        setActiveCeremony(null)
        setActiveSessionId(null)
        setProject(next)
        setPanel('chat')
      }
    } catch (e) {
      if (mounted.current) setChatError(errorText(e))
    } finally {
      if (mounted.current) lock(false)
    }
  }

  function openCeremony(ceremony: Ceremony) {
    if (busyRef.current) return
    setActiveCeremony(ceremony)
    setActiveSessionId(null)
    setCeremonySessions([])
    setPanel('chat')
  }

  if (loadError) {
    return (
      <div className="p-12 text-center">
        <p className="text-red-700">{loadError}</p>
        <Link
          to="/"
          className="mt-4 inline-block text-indigo-600 hover:underline"
        >
          ← К созданию проекта
        </Link>
      </div>
    )
  }
  if (!project)
    return <p className="p-12 text-center text-slate-400">Загружаем проект…</p>

  const current = project.stages.find((s) => s.key === project.stage)!
  const currentSubstep = current.substeps.find((s) => s.key === project.substep)
  const isLast = project.stages[project.stages.length - 1].key === project.stage

  return (
    <div className="flex h-screen">
      <aside className="flex w-56 shrink-0 flex-col border-r border-slate-200 bg-white p-4 lg:w-64">
        <Link to="/" className="px-3 text-lg font-semibold">
          {PRODUCT_NAME}
        </Link>
        <p className="mt-1 mb-5 truncate px-3 text-sm text-slate-500">
          {project.name}
        </p>
        <div className="flex-1 overflow-y-auto">
          <StageSidebar
            disabled={busy}
            project={project}
            activeCeremony={activeCeremony}
            onGoto={(key, sub) => {
              if (activeCeremony && key === project.stage && (sub ?? null) === (project.substep ?? null)) {
                setActiveCeremony(null)
                setPanel('chat')
                return
              }
              void changeStage(() => api.gotoStage(projectId, key, sub))
            }}
            onSelectCeremony={openCeremony}
          />
        </div>
        <div className="mt-3 space-y-1.5 border-t border-slate-200 pt-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => setTeamOpen(true)}
            className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-40"
          >
            <span>Команда</span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
              {project.members.length} чел.
            </span>
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExport()}
            className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            {exporting ? 'Готовим отчёт…' : '↓ Экспорт отчёта (.md)'}
          </button>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-4 border-b border-slate-200 bg-white px-6 py-3">
          <h2 className="font-semibold">
            {activeCeremony ? (
              <span className="flex items-center gap-2">
                <span className="rounded bg-violet-100 px-2 py-0.5 text-sm font-medium text-violet-800">
                  Церемония
                </span>
                {CEREMONY_TITLES[activeCeremony]}
              </span>
            ) : (
              <>
                {current.title}
                {currentSubstep && (
                  <span className="font-normal text-slate-500">
                    {' '}
                    · {currentSubstep.title}
                  </span>
                )}
              </>
            )}
          </h2>
          <div className="ml-auto flex items-center gap-3">
            <button
              disabled={busy}
              onClick={() => setPanel(panel === 'chat' ? 'changes' : 'chat')}
              className="rounded border px-3 py-1.5 text-sm disabled:opacity-40"
            >
              {panel === 'chat' ? 'Источники и пересмотр' : 'Вернуться к чату'}
            </button>
            <ModeToggle mode={mode} onChange={changeMode} />
            {!activeCeremony && !isLast && (
              <button
                disabled={busy}
                onClick={() => changeStage(() => api.nextStage(projectId))}
                className={`rounded-lg px-4 py-1.5 text-sm font-medium whitespace-nowrap ${
                  readyForNext
                    ? 'bg-emerald-600 text-white'
                    : 'border border-slate-300 text-slate-600 hover:bg-slate-50'
                }`}
                title={
                  readyForNext
                    ? 'Тренер считает, что этап готов'
                    : 'Тренер ещё не подтвердил готовность этапа'
                }
              >
                Дальше →
              </button>
            )}
          </div>
        </header>

        {panel === 'changes' ? (
          <ProjectChanges
            projectId={projectId}
            busy={busy}
            onBusy={lock}
            onUpdated={async () => {
              const p = await api.getProject(projectId)
              if (mounted.current) {
                setProject(p)
                setReadyForNext(false)
              }
            }}
          />
        ) : (
          <div
            ref={splitRef}
            style={{ '--side-panel-width': `${panelWidth}px` } as CSSProperties}
            className="flex min-h-0 flex-1 flex-col lg:flex-row"
          >
            <div className="min-h-0 min-w-0 flex-1">
              <Chat
                messages={messages}
                sending={sending}
                disabled={busy || historyLoading || !historyReady.current}
                loading={historyLoading}
                error={chatError}
                onSend={send}
                respondent={!activeCeremony && project.substep === 'respondent'}
              />
            </div>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Изменить ширину чата и панели задач"
              aria-valuemin={MIN_PANEL_WIDTH}
              aria-valuenow={panelWidth}
              tabIndex={0}
              title="Потяните для изменения ширины (двойной клик — сбросить)"
              onMouseDown={startResize}
              onDoubleClick={() => applyPanelWidth(DEFAULT_PANEL_WIDTH)}
              onKeyDown={onSeparatorKeyDown}
              className={`group hidden w-2 shrink-0 cursor-col-resize items-center justify-center border-l border-slate-200 transition select-none focus:outline-none lg:flex ${
                resizing ? 'bg-indigo-100' : 'bg-slate-50 hover:bg-indigo-50'
              }`}
            >
              <div
                className={`h-10 w-0.5 rounded-full transition ${
                  resizing
                    ? 'bg-indigo-500'
                    : 'bg-slate-300 group-hover:bg-indigo-400 group-focus-visible:bg-indigo-500'
                }`}
              />
            </div>
            {activeCeremony ? (
              <TeamProgressPanel
                project={project}
                ceremony={activeCeremony}
                metrics={metrics}
                sessions={ceremonySessions}
                activeSessionId={activeSessionId}
                busy={busy}
                onSelectSession={setActiveSessionId}
                onCreateSession={handleCreateSession}
                onAddRetroAction={handleAddRetroAction}
                onUpdateRetroAction={handleUpdateRetroAction}
                onQuickPrompt={(text) => void send(text)}
                onUpdateOther={(type, patch) => updateArtifact(patch, type)}
                onOpenTeam={() => setTeamOpen(true)}
              />
            ) : (
              <ArtifactPanel
                stage={project.stage}
                substep={project.substep}
                artifact={project.artifacts[project.stage]}
                artifacts={project.artifacts}
                metrics={metrics}
                members={project.members}
                busy={busy}
                onUpdate={(patch) => updateArtifact(patch)}
                onUpdateOther={(type, patch) => updateArtifact(patch, type)}
                onOpenChanges={() => setPanel('changes')}
                onQuickPrompt={(text) => void send(text)}
                onCloseSprint={handleCloseSprint}
              />
            )}
          </div>
        )}
      </main>

      {teamOpen && (
        <TeamModal
          members={project.members}
          busy={busy}
          onSave={saveMembers}
          onClose={() => setTeamOpen(false)}
        />
      )}
    </div>
  )
}
