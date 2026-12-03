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

export const getLastProjectId = () => read('lastProjectId')
export const setLastProjectId = (id: number) => write('lastProjectId', String(id))

export const getMode = (projectId: number): Mode => (read(`mode:${projectId}`) === 'fast' ? 'fast' : 'teach')
export const setMode = (projectId: number, mode: Mode) => write(`mode:${projectId}`, mode)
