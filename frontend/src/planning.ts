import type { BacklogItem, Member } from './api/types'

export const dodLabels = {
  diff_reviewed: 'Человек проверил diff и границы изменений',
  tests_run: 'Запущены согласованные тесты и сборка',
  manual_check: 'Сценарий повторен вручную по инструкции',
  no_secrets: 'В задаче и коде нет ключей, паролей и ПДн',
}
export const dodKeys = Object.keys(dodLabels) as (keyof typeof dodLabels)[]
export const dodCount = (item: BacklogItem) => dodKeys.filter((key) => item.dod_checks?.[key]).length
export const canFinish = (item: BacklogItem) =>
  item.executor !== 'agent' || (Boolean(item.assignee.trim()) && dodCount(item) === dodKeys.length)

export function ownerPatch(members: Member[], value: string) {
  const member = members.find((m) => String(m.id) === value)
  return { assignee_id: member?.id ?? null, assignee: member?.name ?? '' }
}
