import type { GoalCriteria, GoalsArtifact } from '../../api/types'

const CRITERIA: { key: keyof GoalCriteria; letter: string; title: string }[] = [
  { key: 'specific', letter: 'S', title: 'Specific — конкретная' },
  { key: 'measurable', letter: 'M', title: 'Measurable — измеримая' },
  { key: 'achievable', letter: 'A', title: 'Achievable — достижимая' },
  { key: 'relevant', letter: 'R', title: 'Relevant — связана с проблемой' },
  { key: 'time_bound', letter: 'T', title: 'Time-bound — есть срок' },
  { key: 'evaluated', letter: 'E', title: 'Evaluated — понятно, как измерять' },
  {
    key: 'reviewed',
    letter: 'R',
    title: 'Reviewed — понятно, когда пересматривать',
  },
]

export function GoalsView({ artifact }: { artifact: Partial<GoalsArtifact> }) {
  const goals = artifact.goals ?? []
  if (goals.length === 0) {
    return (
      <p className="text-sm text-slate-400">
        Целей пока нет. Предложите тренеру первую цель.
      </p>
    )
  }

  return (
    <div>
      <p className="mb-3 text-xs text-slate-500">
        Оценка ИИ. Зелёная отметка означает обоснованность формулировки, а не
        достижение цели.
      </p>
      <ol className="space-y-4">
        {goals.map((goal, i) => {
          const passed = CRITERIA.filter(
            (c) =>
              goal.assessment?.[c.key]?.status === 'pass' &&
              !!goal.assessment[c.key].evidence?.trim(),
          ).length
          return (
            <li key={i} className="rounded-lg border border-slate-200 p-3">
              <p className="text-sm">{goal.text}</p>
              <div className="mt-2 flex items-center gap-1">
                {CRITERIA.map((c) => {
                  const check = goal.assessment?.[c.key]
                  const ok =
                    check?.status === 'pass' && !!check.evidence?.trim()
                  return (
                    <span
                      key={c.key}
                      title={`${c.title}: ${ok ? 'есть основание' : 'нужна проверка'}`}
                      className={`flex h-6 w-6 items-center justify-center rounded text-xs font-semibold ${
                        ok
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-400 line-through'
                      }`}
                    >
                      {c.letter}
                    </span>
                  )
                })}
                <span className="ml-auto text-xs text-slate-500">
                  {passed}/7
                </span>
              </div>
              <details className="mt-2 text-xs">
                <summary className="cursor-pointer">
                  Основания по критериям
                </summary>
                {CRITERIA.map((c) => {
                  const check = goal.assessment?.[c.key]
                  return (
                    <div key={c.key} className="mt-2">
                      <strong>{c.title}</strong>
                      <p>
                        {check?.status === 'pass'
                          ? 'Есть основание'
                          : check?.status === 'missing'
                            ? 'Не выполнен'
                            : 'Нужны данные / повторная проверка'}
                      </p>
                      {check?.evidence && (
                        <blockquote className="italic">
                          {check.evidence}
                        </blockquote>
                      )}
                      <p>{check?.reason}</p>
                    </div>
                  )
                })}
              </details>
              {goal.comment && (
                <p className="mt-2 text-xs text-amber-700">{goal.comment}</p>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
