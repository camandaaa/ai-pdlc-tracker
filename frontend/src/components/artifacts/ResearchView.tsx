import type { ResearchArtifact } from '../../api/types'

export function ResearchView({ artifact }: { artifact: ResearchArtifact }) {
  return (
    <div className="space-y-4 text-sm">
      <section>
        <h4 className="font-medium">Гипотезы</h4>
        {artifact.hypotheses?.map((h, i) => (
          <p key={i}>
            {h.text} <span className="text-slate-500">({h.status})</span>
          </p>
        ))}
      </section>
      <section>
        <h4 className="font-medium">Респонденты</h4>
        <p>{artifact.respondents || 'Пока не определены'}</p>
      </section>
      <section>
        <h4 className="font-medium">Вопросы</h4>
        {artifact.questions?.map((q, i) => (
          <div key={i} className="my-2">
            <p>{q.text}</p>
            {q.issue && <p className="text-amber-700">{q.issue}</p>}
          </div>
        ))}
      </section>
      <section>
        <h4 className="font-medium">Наблюдения и выводы</h4>
        {artifact.insights?.map((insight, i) => (
          <div key={i} className="my-3 border-l-2 border-indigo-300 pl-3">
            <p>{insight.text}</p>
            <blockquote className="my-1 italic">{insight.quote}</blockquote>
            <small>
              Источник №{insight.source_id}: {insight.source}
            </small>
            <p>{insight.canvas_change}</p>
          </div>
        ))}
      </section>
    </div>
  )
}
