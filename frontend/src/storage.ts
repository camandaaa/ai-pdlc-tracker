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

export const DEFAULT_PANEL_WIDTH = 420

export const getPanelWidth = (): number => {
  const raw = read('sidePanelWidth')
  const parsed = raw ? Number(raw) : NaN
  return Number.isFinite(parsed) && parsed >= 280 && parsed <= 1200 ? parsed : DEFAULT_PANEL_WIDTH
}
export const setPanelWidth = (width: number) => write('sidePanelWidth', String(Math.round(width)))

export const getLastProjectId = () => read('lastProjectId')
export const setLastProjectId = (id: number) => write('lastProjectId', String(id))

export const getMode = (projectId: number): Mode => (read(`mode:${projectId}`) === 'fast' ? 'fast' : 'teach')
export const setMode = (projectId: number, mode: Mode) => write(`mode:${projectId}`, mode)
