import type { MemberInput } from '../api/types'
import { useEffect, useState, useRef, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react'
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
import { Chat, type ChatMessage, type ChatStarter } from '../components/Chat'
import { MenuIcon } from '../components/Icons'
import { ModeToggle } from '../components/ModeToggle'
import { ProjectChanges } from '../components/ProjectChanges'
import { StageSidebar } from '../components/StageSidebar'
import { TeamModal } from '../components/TeamModal'
import { TeamProgressPanel } from '../components/TeamProgressPanel'
import { PRODUCT_NAME } from '../config'
import { downloadProjectReport } from '../exportReport'
import {
  DEFAULT_PANEL_HEIGHT,
  DEFAULT_PANEL_WIDTH,
  DEFAULT_SIDEBAR_WIDTH,
  getMode,
  getPanelHeight,
  getPanelLayout,
  getPanelOpen,
  getPanelWidth,
  getSidebarOpen,
  getSidebarWidth,
  setLastProjectId,
  setMode as saveMode,
  setPanelHeight as savePanelHeight,
  setPanelLayout as savePanelLayout,
  setPanelOpen as savePanelOpen,
  setPanelWidth as savePanelWidth,
  setSidebarOpen as saveSidebarOpen,
  setSidebarWidth as saveSidebarWidth,
  type PanelLayout,
} from '../storage'

const MIN_PANEL_WIDTH = 280
const MIN_CHAT_WIDTH = 320
const MIN_PANEL_HEIGHT = 140
const MIN_CHAT_HEIGHT = 180
const MIN_SIDEBAR_WIDTH = 180
const MAX_SIDEBAR_WIDTH = 380
const AUTO_TOP_THRESHOLD = 760

const CEREMONY_TITLES: Record<Ceremony, string> = {
  daily: 'Daily · Синхронизация',
  demo: 'Demo · Показ спринта',
  retro: 'Retro · Анализ и улучшения',
}

const MODE_SWITCH_NOTICES: Record<Mode, string> = {
  teach: 'Режим «Учи меня» — тренер поведёт команду наводящими вопросами',
  fast: 'Режим «Помоги быстро» — тренер сразу предложит черновик артефакта',
}

const STAGE_GUIDES: Record<string, { hint: string; starters: ChatStarter[] }> = {
  ikr: {
    hint: 'ИКР (Идеальный конечный результат): сначала сформулируйте реальную проблему и желаемый эффект без решения, а затем — амбициозную идею продукта.',
    starters: [
      { label: 'Помочь сформулировать проблему и ИКР', prompt: 'Помоги нашей команде сформулировать проблему и ИКР. С чего лучше начать?' },
      { label: 'Проверить наш черновик идеи', prompt: 'У нас есть сырая идея — помоги разобрать, в чём проблема и какой здесь ИКР.' },
    ],
  },
  goals: {
    hint: 'Цели SMARTER: сформулируйте минимум 2 измеримые цели проекта и проверьте их по 7 критериям с основаниями.',
    starters: [
      { label: 'Помочь составить цели SMARTER', prompt: 'Помоги сформулировать 2 измеримые цели проекта по SMARTER на основе нашего ИКР.' },
      { label: 'Проверить текущие цели', prompt: 'Проверь текущие цели проекта по всем 7 критериям SMARTER с основаниями.' },
    ],
  },
  canvas: {
    hint: 'Canvas проекта: соберите на одном экране аудиторию, проблему, альтернативы, ценность, решение, метрики и ключевые риски.',
    starters: [
      { label: 'Заполнить Canvas по шагам', prompt: 'Давай последовательно соберём 7 блоков Canvas на основе ИКР и целей.' },
      { label: 'Проверить риски и допущения', prompt: 'Какие главные риски и непроверенные допущения нужно вынести в Canvas?' },
    ],
  },
  'research:plan': {
    hint: 'План исследования: зафиксируйте главные гипотезы, профиль респондентов, метод, сроки и правило принятия решения.',
    starters: [
      { label: 'Составить план исследования', prompt: 'Помоги составить план продуктового исследования: гипотезы, респонденты, метод и правило решения.' },
    ],
  },
  'research:questions': {
    hint: 'Вопросы интервью: проверьте сценарий на наводящие формулировки и сфокусируйтесь на реальном прошлом опыте пользователя.',
    starters: [
      { label: 'Помочь составить вопросы', prompt: 'Помоги составить 5–6 открытых вопросов про прошлый опыт респондента без наводящих формулировок.' },
    ],
  },
  'research:respondent': {
    hint: 'Тренажёр интервью: задайте респонденту первый открытый вопрос о его прошлом опыте. Помните — это учебная тренировка, не доказательство спроса.',
    starters: [
      { label: 'Начать учебное интервью', prompt: 'Привет! Расскажи, пожалуйста, про последний раз, когда ты сталкивался с этой задачей — как всё прошло?' },
    ],
  },
  'research:synthesis': {
    hint: 'Разбор результатов: добавьте реальные интервью через «Источники и пересмотр», затем извлеките выводы с дословными цитатами.',
    starters: [
      { label: 'Разобрать добавленные интервью', prompt: 'Разбери добавленные реальные источники и выдели ключевые наблюдения с дословными цитатами.' },
    ],
  },
  usm: {
    hint: 'User Story Map: разложите путь пользователя слева направо (активности → шаги → истории) и проведите сквозную линию MVP (Релиз 1).',
    starters: [
      { label: 'Собрать скелет и MVP-срез', prompt: 'Помоги построить User Story Map: активности, шаги пути пользователя и минимальный сквозной MVP.' },
    ],
  },
  backlog: {
    hint: 'Бэклог продукта: переведите MVP-истории в конкретные задачи с критериями приёмки, приоритетами MoSCoW и разделением «Человек / ИИ-агент».',
    starters: [
      { label: 'Собрать и приоритизировать бэклог', prompt: 'Помоги превратить наш MVP из USM в бэклог с MoSCoW, критериями приёмки и разделением human/agent.' },
    ],
  },
  sprint: {
    hint: 'Спринт с ИИ-агентами: задайте проверяемую цель спринта, сроки и ёмкость команды, выберите задачи и назначьте владельцев-ревьюеров.',
    starters: [
      { label: 'Спланировать спринт', prompt: 'Помоги сформулировать цель спринта, выбрать реалистичный объём задач и проверить роли ревьюеров для ИИ-агентов.' },
    ],
  },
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
  const sidePanelWrapperRef = useRef<HTMLDivElement>(null)
  const sidebarRef = useRef<HTMLElement>(null)
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => getSidebarOpen())
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => getSidebarWidth())
  const [panelOpen, setPanelOpen] = useState<boolean>(() => getPanelOpen())
  const [panelLayout, setPanelLayout] = useState<PanelLayout>(() => getPanelLayout())
  const [panelWidth, setPanelWidth] = useState<number>(() => getPanelWidth())
  const [panelHeight, setPanelHeight] = useState<number>(() => getPanelHeight())
  const [splitWidth, setSplitWidth] = useState<number>(0)
  const [resizingTarget, setResizingTarget] = useState<'sidebar' | 'panel-x' | 'panel-y' | null>(null)
  const stopResizeRef = useRef<(() => void) | null>(null)

  // Авто-раскладка смотрит на реальную ширину рабочей области (если свернуть меню, панели сами встанут рядом)
  const effectiveLayout: 'side' | 'top' =
    panelLayout !== 'auto'
      ? panelLayout
      : splitWidth > 0 && splitWidth < AUTO_TOP_THRESHOLD
        ? 'top'
        : 'side'

  function toggleSidebar() {
    setSidebarOpen((prev) => {
      const next = !prev
      saveSidebarOpen(next)
      return next
    })
  }

  function togglePanelOpen() {
    setPanelOpen((prev) => {
      const next = !prev
      savePanelOpen(next)
      return next
    })
  }

  function togglePanelLayout() {
    const next: PanelLayout = effectiveLayout === 'side' ? 'top' : 'side'
    setPanelLayout(next)
    savePanelLayout(next)
    if (!panelOpen) {
      setPanelOpen(true)
      savePanelOpen(true)
    }
  }

  function clampSidebarWidth(candidate: number): number {
    const maxAllowed =
      typeof window !== 'undefined' && window.innerWidth > 0
        ? Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, window.innerWidth - 360))
        : MAX_SIDEBAR_WIDTH
    return Math.round(Math.min(Math.max(candidate, MIN_SIDEBAR_WIDTH), maxAllowed))
  }

  function applySidebarWidth(candidate: number) {
    const clamped = clampSidebarWidth(candidate)
    setSidebarWidth(clamped)
    saveSidebarWidth(clamped)
  }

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

  function clampPanelHeight(candidate: number): number {
    const containerHeight = splitRef.current?.getBoundingClientRect().height ?? 0
    const maxHeight =
      containerHeight > MIN_PANEL_HEIGHT + MIN_CHAT_HEIGHT
        ? containerHeight - MIN_CHAT_HEIGHT
        : 760
    return Math.round(Math.min(Math.max(candidate, MIN_PANEL_HEIGHT), maxHeight))
  }

  function applyPanelHeight(candidate: number) {
    const clamped = clampPanelHeight(candidate)
    setPanelHeight(clamped)
    savePanelHeight(clamped)
  }

  function beginDrag(
    target: 'sidebar' | 'panel-x' | 'panel-y',
    cursor: 'col-resize' | 'row-resize',
    onDelta: (ev: MouseEvent) => number,
    onCommit: (latest: number) => void,
    initial: number,
  ) {
    setResizingTarget(target)
    const prevCursor = document.body.style.cursor
    const prevSelect = document.body.style.userSelect
    document.body.style.cursor = cursor
    document.body.style.userSelect = 'none'

    let latest = initial
    const onMove = (ev: MouseEvent) => {
      latest = onDelta(ev)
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
      setResizingTarget(null)
      onCommit(latest)
    }
    stopResizeRef.current = cleanup
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  function startSidebarResize(e: ReactMouseEvent<HTMLDivElement>) {
    e.preventDefault()
    const startX = e.clientX
    const renderedW = sidebarRef.current?.getBoundingClientRect().width ?? 0
    const startW = renderedW > 0 ? Math.round(renderedW) : sidebarWidth
    beginDrag(
      'sidebar',
      'col-resize',
      (ev) => {
        const next = clampSidebarWidth(startW + (ev.clientX - startX))
        setSidebarWidth(next)
        return next
      },
      saveSidebarWidth,
      startW,
    )
  }

  function startPanelWidthResize(e: ReactMouseEvent<HTMLDivElement>) {
    e.preventDefault()
    const startX = e.clientX
    const renderedW = sidePanelWrapperRef.current?.getBoundingClientRect().width ?? 0
    const startW = renderedW > 0 ? Math.round(renderedW) : panelWidth
    beginDrag(
      'panel-x',
      'col-resize',
      (ev) => {
        // Двигаем разделитель влево — правая панель задач шире, вправо — чат шире
        const next = clampPanelWidth(startW + (startX - ev.clientX))
        setPanelWidth(next)
        return next
      },
      savePanelWidth,
      startW,
    )
  }

  function startPanelHeightResize(e: ReactMouseEvent<HTMLDivElement>) {
    e.preventDefault()
    const startY = e.clientY
    const renderedH = sidePanelWrapperRef.current?.getBoundingClientRect().height ?? 0
    const startH = renderedH > 0 ? Math.round(renderedH) : panelHeight
    beginDrag(
      'panel-y',
      'row-resize',
      (ev) => {
        // Двигаем разделитель вниз — верхняя панель задач выше, вверх — чат выше
        const next = clampPanelHeight(startH + (ev.clientY - startY))
        setPanelHeight(next)
        return next
      },
      savePanelHeight,
      startH,
    )
  }

  function onSidebarSeparatorKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      applySidebarWidth(sidebarWidth + 24)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      applySidebarWidth(sidebarWidth - 24)
    } else if (e.key === 'Home') {
      e.preventDefault()
      applySidebarWidth(DEFAULT_SIDEBAR_WIDTH)
    }
  }

  function onSeparatorKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (effectiveLayout === 'top') {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        applyPanelHeight(panelHeight + 24)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        applyPanelHeight(panelHeight - 24)
      } else if (e.key === 'Home') {
        e.preventDefault()
        applyPanelHeight(DEFAULT_PANEL_HEIGHT)
      }
      return
    }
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

  useEffect(() => {
    const el = splitRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0
      if (width > 0) setSplitWidth(width)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [project, panel])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        setSidebarOpen((prev) => {
          const next = !prev
          saveSidebarOpen(next)
          return next
        })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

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
    if (value === mode) return
    setMode(value)
    saveMode(projectId, value)
    const notice: ChatMessage = {
      id: `mode-${Date.now()}`,
      role: 'system',
      content: MODE_SWITCH_NOTICES[value],
    }
    setMessages((list) =>
      list.length > 0 && list[list.length - 1].role === 'system'
        ? [...list.slice(0, -1), notice]
        : [...list, notice],
    )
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
          if (res.stage === 'backlog' || res.stage === 'sprint') {
            await refreshMetrics()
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
      if (targetType !== 'usm' && mounted.current) setChatError(errorText(e))
      throw e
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
      throw e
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
      throw e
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
      throw e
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
      throw e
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
    setPanel('chat')
    if (ceremony === activeCeremony) return
    setActiveCeremony(ceremony)
    setActiveSessionId(null)
    setCeremonySessions([])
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

  const sideContent = activeCeremony ? (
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
  )

  return (
    <div className="flex h-screen overflow-hidden">
      {sidebarOpen && (
        <>
          <aside
            ref={sidebarRef}
            style={{ width: `${sidebarWidth}px` }}
            className="flex max-w-[calc(100vw-320px)] shrink-0 flex-col bg-white p-4"
          >
            <div className="flex items-center justify-between gap-2 px-2">
              <Link to="/" className="truncate text-lg font-semibold">
                {PRODUCT_NAME}
              </Link>
              <button
                type="button"
                onClick={toggleSidebar}
                title="Свернуть боковое меню (Cmd/Ctrl+B)"
                aria-label="Свернуть боковое меню"
                className="rounded-md px-2 py-1 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                «
              </button>
            </div>
            <p className="mt-1 mb-5 truncate px-2 text-sm text-slate-500">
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
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Изменить ширину бокового меню"
            aria-valuemin={MIN_SIDEBAR_WIDTH}
            aria-valuemax={MAX_SIDEBAR_WIDTH}
            aria-valuenow={sidebarWidth}
            tabIndex={0}
            title="Потяните для изменения ширины меню (двойной клик — сбросить)"
            onMouseDown={startSidebarResize}
            onDoubleClick={() => applySidebarWidth(DEFAULT_SIDEBAR_WIDTH)}
            onKeyDown={onSidebarSeparatorKeyDown}
            className={`group flex w-1.5 shrink-0 cursor-col-resize items-center justify-center border-r border-slate-200 transition-colors select-none focus:outline-none ${
              resizingTarget === 'sidebar' ? 'bg-indigo-100' : 'bg-white hover:bg-indigo-50'
            }`}
          >
            <div
              className={`h-10 w-0.5 rounded-full transition-colors ${
                resizingTarget === 'sidebar'
                  ? 'bg-indigo-500'
                  : 'bg-transparent group-hover:bg-indigo-400 group-focus-visible:bg-indigo-500'
              }`}
            />
          </div>
        </>
      )}

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-200 bg-white px-4 py-2.5 lg:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={toggleSidebar}
              aria-pressed={sidebarOpen}
              aria-label={sidebarOpen ? 'Скрыть боковое меню' : 'Показать боковое меню'}
              title={sidebarOpen ? 'Скрыть боковое меню (Cmd/Ctrl+B)' : 'Показать боковое меню (Cmd/Ctrl+B)'}
              className={`inline-flex h-7 w-8 shrink-0 items-center justify-center rounded-lg border p-0 transition-colors ${
                sidebarOpen
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                  : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <MenuIcon />
            </button>
            <h2 className="truncate font-semibold">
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
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {panel === 'chat' && (
              <div className="flex items-center overflow-hidden rounded-lg border border-slate-300 bg-white text-sm">
                <button
                  type="button"
                  onClick={togglePanelLayout}
                  aria-label={
                    effectiveLayout === 'side'
                      ? 'Переключить раскладку: панель сверху'
                      : 'Переключить раскладку: панели рядом'
                  }
                  title={
                    effectiveLayout === 'side'
                      ? 'Расположить панель задач сверху над чатом'
                      : 'Расположить панель задач справа от чата'
                  }
                  className="px-2.5 py-1.5 whitespace-nowrap text-slate-700 hover:bg-slate-50"
                >
                  {effectiveLayout === 'side' ? '⬓ Сверху' : '◫ Рядом'}
                </button>
                <button
                  type="button"
                  onClick={togglePanelOpen}
                  aria-pressed={panelOpen}
                  aria-label={panelOpen ? 'Скрыть панель задач' : 'Показать панель задач'}
                  title={panelOpen ? 'Свернуть панель задач (чат на всю ширину)' : 'Показать панель задач'}
                  className={`border-l border-slate-200 px-2.5 py-1.5 whitespace-nowrap ${
                    panelOpen
                      ? 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                      : 'bg-indigo-50 font-medium text-indigo-700 hover:bg-indigo-100'
                  }`}
                >
                  {panelOpen ? 'Скрыть панель' : 'Показать панель'}
                </button>
              </div>
            )}
            <button
              disabled={busy}
              onClick={() => setPanel(panel === 'chat' ? 'changes' : 'chat')}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm whitespace-nowrap hover:bg-slate-50 disabled:opacity-40"
            >
              {panel === 'chat' ? 'Источники и пересмотр' : 'Вернуться к чату'}
            </button>
            {panel === 'chat' && !activeCeremony && project.substep !== 'respondent' && (
              <ModeToggle mode={mode} onChange={changeMode} />
            )}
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
            {!activeCeremony && isLast && (
              <button
                type="button"
                disabled={busy}
                onClick={() => openCeremony('daily')}
                className="rounded-lg border border-violet-300 bg-violet-50 px-3 py-1.5 text-sm font-medium whitespace-nowrap text-violet-800 hover:bg-violet-100 disabled:opacity-40"
                title="Перейти к церемониям Daily / Demo / Retro и метрикам команды"
              >
                Церемонии →
              </button>
            )}
          </div>
        </header>

        {panel === 'changes' && chatError && (
          <div
            role="alert"
            className="mx-6 mt-3 flex items-start justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700"
          >
            <span>{chatError}</span>
            <button
              type="button"
              onClick={() => setChatError(null)}
              aria-label="Скрыть ошибку"
              className="shrink-0 rounded px-1.5 py-0.5 text-red-700 hover:bg-red-100"
            >
              ✕
            </button>
          </div>
        )}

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
              await refreshMetrics()
            }}
          />
        ) : (
          <div
            ref={splitRef}
            className={`flex min-h-0 flex-1 ${
              effectiveLayout === 'top' ? 'flex-col' : 'flex-row'
            }`}
          >
            {panelOpen && effectiveLayout === 'top' && (
              <>
                <div
                  ref={sidePanelWrapperRef}
                  style={{ height: `${panelHeight}px` }}
                  className="max-h-[calc(100%-160px)] min-w-0 shrink-0 overflow-hidden"
                >
                  {sideContent}
                </div>
                <div
                  role="separator"
                  aria-orientation="horizontal"
                  aria-label="Изменить высоту панели задач и чата"
                  aria-valuemin={MIN_PANEL_HEIGHT}
                  aria-valuenow={panelHeight}
                  tabIndex={0}
                  title="Потяните вверх или вниз для изменения высоты (двойной клик — сбросить)"
                  onMouseDown={startPanelHeightResize}
                  onDoubleClick={() => applyPanelHeight(DEFAULT_PANEL_HEIGHT)}
                  onKeyDown={onSeparatorKeyDown}
                  className={`group flex h-2.5 shrink-0 cursor-row-resize items-center justify-center border-y border-slate-200 transition-colors select-none focus:outline-none ${
                    resizingTarget === 'panel-y' ? 'bg-indigo-100' : 'bg-slate-50 hover:bg-indigo-50'
                  }`}
                >
                  <div
                    className={`h-0.5 w-12 rounded-full transition-colors ${
                      resizingTarget === 'panel-y'
                        ? 'bg-indigo-500'
                        : 'bg-slate-300 group-hover:bg-indigo-400 group-focus-visible:bg-indigo-500'
                    }`}
                  />
                </div>
              </>
            )}

            <div className="min-h-0 min-w-0 flex-1">
              <Chat
                messages={messages}
                sending={sending}
                disabled={busy || historyLoading || !historyReady.current}
                loading={historyLoading}
                error={chatError}
                onDismissError={() => setChatError(null)}
                onSend={send}
                respondent={!activeCeremony && project.substep === 'respondent'}
                emptyHint={
                  activeCeremony
                    ? undefined
                    : STAGE_GUIDES[
                        project.substep ? `${project.stage}:${project.substep}` : project.stage
                      ]?.hint
                }
                starters={
                  activeCeremony
                    ? []
                    : (STAGE_GUIDES[
                        project.substep ? `${project.stage}:${project.substep}` : project.stage
                      ]?.starters ?? [])
                }
              />
            </div>

            {panelOpen && effectiveLayout === 'side' && (
              <>
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Изменить ширину чата и панели задач"
                  aria-valuemin={MIN_PANEL_WIDTH}
                  aria-valuenow={panelWidth}
                  tabIndex={0}
                  title="Потяните для изменения ширины (двойной клик — сбросить)"
                  onMouseDown={startPanelWidthResize}
                  onDoubleClick={() => applyPanelWidth(DEFAULT_PANEL_WIDTH)}
                  onKeyDown={onSeparatorKeyDown}
                  className={`group flex w-2 shrink-0 cursor-col-resize items-center justify-center border-l border-slate-200 transition-colors select-none focus:outline-none ${
                    resizingTarget === 'panel-x' ? 'bg-indigo-100' : 'bg-slate-50 hover:bg-indigo-50'
                  }`}
                >
                  <div
                    className={`h-10 w-0.5 rounded-full transition-colors ${
                      resizingTarget === 'panel-x'
                        ? 'bg-indigo-500'
                        : 'bg-slate-300 group-hover:bg-indigo-400 group-focus-visible:bg-indigo-500'
                    }`}
                  />
                </div>
                <div
                  ref={sidePanelWrapperRef}
                  style={{ width: `${panelWidth}px` }}
                  className="max-w-[calc(100%-280px)] min-h-0 shrink-0 overflow-hidden"
                >
                  {sideContent}
                </div>
              </>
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
