import { ArtifactValue } from './ArtifactValue'
export function PlanningView({
  artifact,
}: {
  artifact: Record<string, unknown>
}) {
  return (
    <dl className="space-y-3 text-sm">
      {Object.entries(artifact).map(([key, value]) => (
        <div key={key}>
          <dt className="mb-1 font-medium">
            {(
              {
                problem: 'Проблема',
                audience: 'Аудитория',
                solution: 'Решение',
                value: 'Ценность',
                alternatives: 'Альтернативы',
                metrics: 'Метрики',
                risks: 'Риски',
                items: 'Задачи',
              } as Record<string, string>
            )[key] || key}
          </dt>
          <dd>
            <ArtifactValue value={value} />
          </dd>
        </div>
      ))}
    </dl>
  )
}
