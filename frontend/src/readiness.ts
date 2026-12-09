import type {
  BacklogArtifact,
  CanvasArtifact,
  GoalsArtifact,
  IkrArtifact,
  ResearchArtifact,
  SprintArtifact,
  UsmArtifact,
} from './api/types'

export type ReadinessStatus = 'ready' | 'draft' | 'empty'

export interface StageReadiness {
  status: ReadinessStatus
  reason: string
}

const SMARTER_KEYS = [
  'specific',
  'measurable',
  'achievable',
  'relevant',
  'time_bound',
  'evaluated',
  'reviewed',
] as const

export function getStageReadiness(
  stageKey: string,
  artifacts: Record<string, unknown>,
): StageReadiness {
  const raw = artifacts[stageKey]
  if (!raw || typeof raw !== 'object') {
    return { status: 'empty', reason: 'Артефакт не заполнен' }
  }

  if (stageKey === 'ikr') {
    const a = raw as Partial<IkrArtifact>
    const filled = [a.problem, a.ikr, a.idea].filter((v) => Boolean(v?.trim())).length
    if (filled === 0) return { status: 'empty', reason: 'Артефакт не заполнен' }
    if (filled === 3) return { status: 'ready', reason: 'Все 3 поля ИКР заполнены' }
    return { status: 'draft', reason: `Заполнено ${filled} из 3 полей ИКР` }
  }

  if (stageKey === 'goals') {
    const goals = (raw as Partial<GoalsArtifact>).goals ?? []
    if (goals.length === 0) return { status: 'empty', reason: 'Цели не добавлены' }
    const fullyVerified = goals.filter((g) =>
      SMARTER_KEYS.every(
        (k) =>
          g.assessment?.[k]?.status === 'pass' &&
          Boolean(g.assessment[k].evidence?.trim()),
      ),
    ).length
    if (goals.length >= 2 && fullyVerified === goals.length) {
      return { status: 'ready', reason: `Проверены по SMARTER: ${fullyVerified}/${goals.length}` }
    }
    return {
      status: 'draft',
      reason: `Целей: ${goals.length}, подтверждены 7/7 по SMARTER: ${fullyVerified}`,
    }
  }

  if (stageKey === 'canvas') {
    const c = raw as Partial<CanvasArtifact>
    const core = [c.problem, c.audience, c.solution, c.value].filter((v) =>
      Boolean(v?.trim()),
    ).length
    const anyFilled = Object.values(c).some((v) => typeof v === 'string' && Boolean(v.trim()))
    if (!anyFilled) return { status: 'empty', reason: 'Canvas не заполнен' }
    if (core === 4) return { status: 'ready', reason: 'Заполнены ключевые блоки Canvas' }
    return { status: 'draft', reason: `Ключевых блоков заполнено: ${core} из 4` }
  }

  if (stageKey === 'research') {
    const r = raw as ResearchArtifact
    const hasHyps = (r.hypotheses?.length ?? 0) > 0
    const hasResp = Boolean(r.respondents?.trim())
    const hasPersona = Boolean(r.persona?.name?.trim() || r.persona?.description?.trim())
    const hasQs = (r.questions?.length ?? 0) > 0
    const cleanQs = hasQs && (r.questions ?? []).every((q) => !q.issue)
    const hasInsights = (r.insights ?? []).some((ins) => Boolean(ins.quote?.trim()))
    if (!hasHyps && !hasResp && !hasPersona && !hasQs && !hasInsights) {
      return { status: 'empty', reason: 'Исследование не начато' }
    }
    if (hasHyps && hasResp && hasPersona && cleanQs && hasInsights) {
      return { status: 'ready', reason: 'План, вопросы, persona и выводы с цитатами готовы' }
    }
    const gaps: string[] = []
    if (!hasHyps || !hasResp) gaps.push('план')
    if (!hasPersona) gaps.push('persona')
    if (!cleanQs) gaps.push('вопросы без замечаний')
    if (!hasInsights) gaps.push('выводы с цитатами')
    return { status: 'draft', reason: `Не хватает: ${gaps.join(', ')}` }
  }

  if (stageKey === 'usm') {
    const u = raw as Partial<UsmArtifact>
    const activities = u.activities ?? []
    if (activities.length === 0) return { status: 'empty', reason: 'Карта историй пуста' }
    const steps = activities.flatMap((a) => a.steps ?? [])
    const mvp = u.mvp_release ?? 1
    const covered =
      steps.length >= 2 &&
      steps.every((s) => (s.stories ?? []).some((st) => st.release <= mvp))
    if (covered) {
      return { status: 'ready', reason: `Сквозной MVP-срез (Релиз ≤ ${mvp}) покрывает все ${steps.length} шагов` }
    }
    return { status: 'draft', reason: 'В MVP-срезе есть незакрытые шаги или меньше 2 шагов' }
  }

  if (stageKey === 'backlog') {
    const items = (raw as Partial<BacklogArtifact>).items ?? []
    if (items.length === 0) return { status: 'empty', reason: 'Бэклог пуст' }
    const active = items.filter((i) => i.priority !== 'wont')
    if (active.length > 0) {
      return { status: 'ready', reason: `Активных задач: ${active.length}` }
    }
    return { status: 'draft', reason: 'Нет активных задач (все помечены wont)' }
  }

  if (stageKey === 'sprint') {
    const s = raw as Partial<SprintArtifact>
    const hasGoal = Boolean(s.goal?.trim())
    const count = s.item_ids?.length ?? 0
    if (!hasGoal && count === 0) return { status: 'empty', reason: 'Спринт не спланирован' }
    if (hasGoal && count > 0) {
      return { status: 'ready', reason: `Заданы цель и ${count} задач(и) спринта` }
    }
    return { status: 'draft', reason: hasGoal ? 'Не выбраны задачи из бэклога' : 'Не задана цель спринта' }
  }

  return { status: 'empty', reason: 'Нет данных' }
}
