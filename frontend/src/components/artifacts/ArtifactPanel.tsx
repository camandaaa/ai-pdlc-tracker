import type { ComponentType } from 'react'
import type { Member, ProjectMetrics } from '../../api/types'
import { BacklogView } from './BacklogView'
import { CanvasView } from './CanvasView'
import { GoalsView } from './GoalsView'
import { IkrView } from './IkrView'
import { ResearchView } from './ResearchView'
import { SprintView } from './SprintView'
import { UsmView } from './UsmView'

interface ViewProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  artifact: any
  artifacts?: Record<string, unknown>
  metrics?: ProjectMetrics | null
  substep?: string | null
  members?: Member[]
  busy?: boolean
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onUpdate?: (patch: any) => Promise<void>
  onUpdateOther?: (type: string, patch: Record<string, unknown>) => Promise<void>
  onOpenChanges?: () => void
  onQuickPrompt?: (text: string) => void
  onCloseSprint?: (opts: { estimate_unit: string; carry_over_unfinished: boolean }) => Promise<void>
}

// Этап -> как показать его артефакт рядом с чатом. Новый этап — одна строка здесь.
const VIEWS: Record<string, { title: string; View: ComponentType<ViewProps> }> = {
  ikr: { title: 'ИКР', View: IkrView },
  research: { title: 'Исследование', View: ResearchView },
  canvas: { title: 'Canvas', View: CanvasView },
  usm: { title: 'User Story Map', View: UsmView },
  backlog: { title: 'Бэклог', View: BacklogView },
  sprint: { title: 'Спринт', View: SprintView },
  goals: { title: 'Цели', View: GoalsView },
}

interface ArtifactPanelProps {
  stage: string
  substep?: string | null
  artifact: unknown
  artifacts?: Record<string, unknown>
  metrics?: ProjectMetrics | null
  members?: Member[]
  busy?: boolean
  onUpdate?: (patch: Record<string, unknown>) => Promise<void>
  onUpdateOther?: (type: string, patch: Record<string, unknown>) => Promise<void>
  onOpenChanges?: () => void
  onQuickPrompt?: (text: string) => void
  onCloseSprint?: (opts: { estimate_unit: string; carry_over_unfinished: boolean }) => Promise<void>
}

export function ArtifactPanel({
  stage,
  substep,
  artifact,
  artifacts,
  metrics,
  members,
  busy = false,
  onUpdate,
  onUpdateOther,
  onOpenChanges,
  onQuickPrompt,
  onCloseSprint,
}: ArtifactPanelProps) {
  const entry = VIEWS[stage]
  if (!entry) return null
  const { title, View } = entry
  return (
    // На узком экране панель над чатом, на широком — справа от него (ширина задаётся разделителем)
    <aside className="order-first max-h-64 shrink-0 overflow-y-auto border-b border-slate-200 bg-white p-5 lg:order-none lg:max-h-none lg:w-[var(--side-panel-width,420px)] lg:border-b-0">
      <h3 className="mb-4 font-semibold">{title}</h3>
      <View
        artifact={artifact ?? {}}
        artifacts={artifacts}
        metrics={metrics}
        substep={substep}
        members={members}
        busy={busy}
        onUpdate={onUpdate}
        onUpdateOther={onUpdateOther}
        onOpenChanges={onOpenChanges}
        onQuickPrompt={onQuickPrompt}
        onCloseSprint={onCloseSprint}
      />
    </aside>
  )
}
