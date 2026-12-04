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
  priority: 'Приоритет',
  priority_reason: 'Причина приоритета',
  assignee: 'Исполнитель',
  executor: 'Тип исполнителя',
  executor_reason: 'Почему',
  status: 'Статус',
  estimate: 'Оценка',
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
            return (
              <li
                key={String(row.id ?? index)}
                className="rounded border border-slate-200 bg-white/70 p-3"
              >
                <p className="font-medium">
                  {String(row.text ?? row.title ?? '')}
                </p>
                {Object.entries(fields)
                  .filter(
                    ([key]) =>
                      row[key] !== undefined &&
                      row[key] !== null &&
                      row[key] !== '',
                  )
                  .map(([key, label]) => (
                    <p key={key} className="mt-1 text-xs">
                      <span className="text-slate-500">{label}: </span>
                      {values[String(row[key])] ?? String(row[key])}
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
