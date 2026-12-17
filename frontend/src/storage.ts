// localStorage может быть недоступен (приватный режим) — тогда просто ничего не запоминаем
import type { Mode } from './api/types'

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* ничего страшного */
  }
}

export type PanelLayout = 'auto' | 'side' | 'top'

export const DEFAULT_PANEL_WIDTH = 420
export const DEFAULT_PANEL_HEIGHT = 320
export const DEFAULT_SIDEBAR_WIDTH = 248

export const getPanelWidth = (): number => {
  const raw = read('sidePanelWidth')
  const parsed = raw ? Number(raw) : NaN
  return Number.isFinite(parsed) && parsed >= 280 && parsed <= 1200 ? parsed : DEFAULT_PANEL_WIDTH
}
export const setPanelWidth = (width: number) => write('sidePanelWidth', String(Math.round(width)))

export const getPanelHeight = (): number => {
  const raw = read('sidePanelHeight')
  const parsed = raw ? Number(raw) : NaN
  return Number.isFinite(parsed) && parsed >= 140 && parsed <= 1000 ? parsed : DEFAULT_PANEL_HEIGHT
}
export const setPanelHeight = (height: number) => write('sidePanelHeight', String(Math.round(height)))

export const getSidebarWidth = (): number => {
  const raw = read('sidebarWidth')
  const parsed = raw ? Number(raw) : NaN
  return Number.isFinite(parsed) && parsed >= 180 && parsed <= 380 ? parsed : DEFAULT_SIDEBAR_WIDTH
}
export const setSidebarWidth = (width: number) => write('sidebarWidth', String(Math.round(width)))

export const getSidebarOpen = (): boolean => read('sidebarOpen') !== 'false'
export const setSidebarOpen = (open: boolean) => write('sidebarOpen', String(open))

export const getPanelOpen = (): boolean => read('sidePanelOpen') !== 'false'
export const setPanelOpen = (open: boolean) => write('sidePanelOpen', String(open))

export const getPanelLayout = (): PanelLayout => {
  const raw = read('panelLayout')
  return raw === 'side' || raw === 'top' ? raw : 'auto'
}
export const setPanelLayout = (layout: PanelLayout) => write('panelLayout', layout)

export const getLastProjectId = () => read('lastProjectId')
export const setLastProjectId = (id: number) => write('lastProjectId', String(id))

export const getMode = (projectId: number): Mode => (read(`mode:${projectId}`) === 'fast' ? 'fast' : 'teach')
export const setMode = (projectId: number, mode: Mode) => write(`mode:${projectId}`, mode)
