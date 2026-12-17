const values: Record<string, string> = {
  must: 'Обязательно',
  should: 'Желательно',
  could: 'При возможности',
  wont: 'Вне текущего плана',
  todo: 'Запланировано',
  doing: 'В работе',
  done: 'Готово',
  human: 'Человек',
  agent: 'ИИ-агент',
}
const fields: Record<string, string> = {
  story_id: 'История USM',
  user_story: 'Пользовательская история',
  priority: 'Приоритет',
  priority_reason: 'Причина приоритета',
  assignee: 'Исполнитель',
  executor: 'Тип исполнителя',
  executor_reason: 'Почему',
  status: 'Статус',
  estimate: 'Оценка',
  acceptance_criteria: 'Критерии приёмки',
  dependencies: 'Зависимости',
}

function formatFieldValue(val: unknown): string {
  if (Array.isArray(val)) return val.map((v) => String(v)).join('; ')
  return values[String(val)] ?? String(val)
}

export function ArtifactValue({ value }: { value: unknown }) {
  if (value === undefined || value === null || value === '')
    return <p className="text-slate-400">Не заполнено</p>
  if (Array.isArray(value))
    return (
      <ul className="space-y-3">
        {value.map((item, index) => {
          if (item && typeof item === 'object') {
            const row = item as Record<string, unknown>
            const steps = Array.isArray(row.steps)
              ? (row.steps as Record<string, unknown>[])
              : null
            return (
              <li
                key={String(row.id ?? index)}
                className="rounded border border-slate-200 bg-white/70 p-3"
              >
                <p className="font-medium">
                  {row.id ? (
                    <span className="mr-1.5 font-mono text-xs text-slate-400">
                      {String(row.id)}
                    </span>
                  ) : null}
                  {String(row.text ?? row.title ?? '')}
                </p>
                {steps && steps.length > 0 && (
                  <ul className="mt-2 space-y-2 border-l-2 border-indigo-200 pl-3 text-sm">
                    {steps.map((step, si) => {
                      const stories = Array.isArray(step.stories)
                        ? (step.stories as Record<string, unknown>[])
                        : []
                      return (
                        <li key={String(step.id ?? si)}>
                          <p className="font-medium text-slate-700">
                            {step.id ? (
                              <span className="mr-1 font-mono text-xs text-slate-400">
                                {String(step.id)}
                              </span>
                            ) : null}
                            {String(step.title ?? '')}
                          </p>
                          {stories.length > 0 && (
                            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-600">
                              {stories.map((st, sti) => (
                                <li key={String(st.id ?? sti)}>
                                  <span className="mr-1 font-mono text-xs text-slate-400">
                                    {String(st.id ?? '')}
                                  </span>
                                  {String(st.title ?? '')}{' '}
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">
                                    Релиз {String(st.release ?? 1)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
                {Object.entries(fields)
                  .filter(([key]) => {
                    const val = row[key]
                    if (val === undefined || val === null || val === '') return false
                    if (Array.isArray(val) && val.length === 0) return false
                    return true
                  })
                  .map(([key, label]) => (
                    <p key={key} className="mt-1 text-sm">
                      <span className="text-slate-500">{label}: </span>
                      {formatFieldValue(row[key])}
                    </p>
                  ))}
              </li>
            )
          }
          return <li key={index}>{String(item)}</li>
        })}
      </ul>
    )
  return <p className="whitespace-pre-wrap break-words">{String(value)}</p>
}
