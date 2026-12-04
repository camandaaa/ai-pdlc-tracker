import type { ComponentType } from 'react'
import { ResearchView } from './ResearchView'
import { PlanningView } from './PlanningView'
import { GoalsView } from './GoalsView'
import { IkrView } from './IkrView'

// Этап -> как показать его артефакт рядом с чатом. Новый этап — одна строка здесь.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const VIEWS: Record<string, { title: string; View: ComponentType<{ artifact: any }> }> = {
  ikr: { title: 'ИКР', View: IkrView },
  research: { title: 'Исследование', View: ResearchView },
  canvas: { title: 'Canvas', View: PlanningView },
  backlog: { title: 'Бэклог', View: PlanningView },
  goals: { title: 'Цели', View: GoalsView },
}

export function ArtifactPanel({ stage, artifact }: { stage: string; artifact: unknown }) {
  const entry = VIEWS[stage]
  if (!entry) return null
  const { title, View } = entry
  return (
    // На узком экране панель над чатом, на широком — справа от него
    <aside className="order-first max-h-56 shrink-0 overflow-y-auto border-b border-slate-200 bg-white p-5 lg:order-none lg:max-h-none lg:w-80 lg:border-b-0 lg:border-l">
      <h3 className="mb-4 font-semibold">{title}</h3>
      <View artifact={artifact ?? {}} />
    </aside>
  )
}
