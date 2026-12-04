import type { Project } from '../api/types'

const ICONS = { done: '✅', current: '▶', todo: '' }

interface Props {
  disabled?: boolean
  project: Project
  onGoto: (stage: string) => void
}

export function StageSidebar({ project, onGoto, disabled = false }: Props) {
  return (
    <nav className="flex flex-col gap-1">
      {project.stages.map((stage) => {
        const clickable = stage.status === 'done'
        const isCurrent = stage.status === 'current'
        return (
          <div key={stage.key}>
            <button
              disabled={disabled || !clickable}
              onClick={() => onGoto(stage.key)}
              className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${
                isCurrent
                  ? 'bg-indigo-50 font-medium text-indigo-900'
                  : clickable
                    ? 'hover:bg-slate-100'
                    : 'text-slate-400'
              }`}
            >
              <span className="w-5 text-center">{ICONS[stage.status]}</span>
              {stage.title}
            </button>

            {isCurrent && stage.substeps.length > 0 && (
              <ul className="mt-1 ml-10 flex flex-col gap-1 text-sm">
                {stage.substeps.map((s) => (
                  <li
                    key={s.key}
                    className={s.key === project.substep ? 'font-medium text-indigo-700' : 'text-slate-500'}
                  >
                    {s.title}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      })}
    </nav>
  )
}
