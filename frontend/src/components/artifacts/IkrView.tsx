import type { IkrArtifact } from '../../api/types'

const FIELDS: { key: keyof IkrArtifact; title: string }[] = [
  { key: 'problem', title: 'Проблема' },
  { key: 'ikr', title: 'Идеальный конечный результат' },
  { key: 'idea', title: 'Идея продукта' },
]

export function IkrView({ artifact }: { artifact: Partial<IkrArtifact> }) {
  return (
    <div className="space-y-4">
      {FIELDS.map((f) => (
        <section key={f.key}>
          <h4 className="text-xs font-medium tracking-wide text-slate-500 uppercase">{f.title}</h4>
          {artifact[f.key] ? (
            <p className="mt-1 text-sm whitespace-pre-wrap">{artifact[f.key]}</p>
          ) : (
            <p className="mt-1 text-sm text-slate-400">ещё не сформулировано</p>
          )}
        </section>
      ))}
    </div>
  )
}
