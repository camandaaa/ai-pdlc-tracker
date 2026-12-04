import type { GoalCriteria, GoalsArtifact } from '../../api/types'

const CRITERIA: { key: keyof GoalCriteria; letter: string; title: string }[] = [
  { key: 'specific', letter: 'S', title: 'Specific — конкретная' },
  { key: 'measurable', letter: 'M', title: 'Measurable — измеримая' },
  { key: 'achievable', letter: 'A', title: 'Achievable — достижимая' },
  { key: 'relevant', letter: 'R', title: 'Relevant — связана с проблемой' },
  { key: 'time_bound', letter: 'T', title: 'Time-bound — есть срок' },
  { key: 'evaluated', letter: 'E', title: 'Evaluated — понятно, как измерять' },
  { key: 'reviewed', letter: 'R', title: 'Reviewed — понятно, когда пересматривать' },
]

export function GoalsView({ artifact }: { artifact: Partial<GoalsArtifact> }) {
  const goals = artifact.goals ?? []
  if (goals.length === 0) {
    return <p className="text-sm text-slate-400">Целей пока нет. Предложите тренеру первую цель.</p>
  }

  return (
    <ol className="space-y-4">
      {goals.map((goal, i) => {
        const passed = CRITERIA.filter((c) => goal.criteria?.[c.key]).length
        return (
          <li key={i} className="rounded-lg border border-slate-200 p-3">
            <p className="text-sm">{goal.text}</p>
            <div className="mt-2 flex items-center gap-1">
              {CRITERIA.map((c) => {
                const ok = goal.criteria?.[c.key]
                return (
                  <span
                    key={c.key}
                    title={`${c.title}: ${ok ? 'выполнен' : 'не выполнен'}`}
                    className={`flex h-6 w-6 items-center justify-center rounded text-xs font-semibold ${
                      ok ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-400 line-through'
                    }`}
                  >
                    {c.letter}
                  </span>
                )
              })}
              <span className="ml-auto text-xs text-slate-500">{passed}/7</span>
            </div>
            {goal.comment && <p className="mt-2 text-xs text-amber-700">{goal.comment}</p>}
          </li>
        )
      })}
    </ol>
  )
}
