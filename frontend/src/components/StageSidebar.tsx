import type { Ceremony, Project } from '../api/types'
import { getStageReadiness } from '../readiness'
import { CheckIcon } from './Icons'

const CEREMONIES: { key: Ceremony; title: string; hint: string }[] = [
  { key: 'daily', title: 'Daily', hint: 'Синхронизация' },
  { key: 'demo', title: 'Demo', hint: 'Показ спринта' },
  { key: 'retro', title: 'Retro', hint: 'Метрики и улучшения' },
]

interface Props {
  disabled?: boolean
  project: Project
  activeCeremony?: Ceremony | null
  onGoto: (stage: string, substep?: string) => void
  onSelectCeremony?: (ceremony: Ceremony) => void
}

export function StageSidebar({
  project,
  activeCeremony = null,
  onGoto,
  onSelectCeremony,
  disabled = false,
}: Props) {
  return (
    <nav className="flex flex-col gap-1">
      {project.stages.map((stage) => {
        const isStageActive = stage.status === 'current' && !activeCeremony
        const clickable =
          stage.status === 'done' || (stage.status === 'current' && Boolean(activeCeremony))
        const readiness = getStageReadiness(stage.key, project.artifacts)
        const icon = isStageActive
          ? '▶'
          : stage.status === 'todo'
            ? ''
            : readiness.status === 'ready'
              ? <CheckIcon label="Готово" className="size-4 text-emerald-600" />
              : readiness.status === 'draft'
                ? '◐'
                : '○'
        const iconStyle =
          !isStageActive && stage.status !== 'todo' && readiness.status === 'draft'
            ? 'text-amber-600'
            : !isStageActive && stage.status !== 'todo' && readiness.status === 'empty'
              ? 'text-slate-400'
              : ''
        return (
          <div key={stage.key}>
            <button
              disabled={disabled || !clickable}
              title={stage.status === 'todo' ? 'Этап пока закрыт' : readiness.reason}
              onClick={() => onGoto(stage.key, stage.status === 'current' ? (project.substep ?? undefined) : undefined)}
              className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${
                isStageActive
                  ? 'bg-indigo-50 font-medium text-indigo-900'
                  : clickable
                    ? 'hover:bg-slate-100'
                    : 'text-slate-400'
              }`}
            >
              <span className={`flex w-5 shrink-0 items-center justify-center ${iconStyle}`}>{icon}</span>
              <span className="min-w-0 flex-1 truncate">{stage.title}</span>
            </button>

            {isStageActive && stage.substeps.length > 0 && (
              <ul className="mt-1 ml-8 flex flex-col gap-0.5 text-sm">
                {stage.substeps.map((s) => {
                  const active = s.key === project.substep
                  return (
                    <li key={s.key}>
                      <button
                        type="button"
                        disabled={disabled || active}
                        onClick={() => onGoto(stage.key, s.key)}
                        className={`w-full rounded px-2.5 py-1.5 text-left text-sm transition ${
                          active
                            ? 'bg-indigo-100/70 font-medium text-indigo-800'
                            : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50'
                        }`}
                      >
                        {s.title}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )
      })}

      {onSelectCeremony && (
        <div className="mt-4 border-t border-slate-200 pt-3">
          <p className="mb-1.5 px-3 text-xs font-semibold tracking-wide text-slate-400 uppercase">
            Церемонии и прогресс
          </p>
          <div className="flex flex-col gap-0.5">
            {CEREMONIES.map((c) => {
              const active = activeCeremony === c.key
              return (
                <button
                  key={c.key}
                  type="button"
                  disabled={disabled}
                  onClick={() => onSelectCeremony(c.key)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left text-sm ${
                    active
                      ? 'bg-violet-50 font-medium text-violet-900'
                      : 'text-slate-700 hover:bg-slate-100 disabled:opacity-50'
                  }`}
                >
                  <span className="shrink-0 whitespace-nowrap">{c.title}</span>
                  <span className="truncate text-xs text-slate-400">{c.hint}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </nav>
  )
}
