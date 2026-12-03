import type { Mode } from '../api/types'

const OPTIONS: { value: Mode; label: string; hint: string }[] = [
  { value: 'teach', label: 'Учи меня', hint: 'Тренер ведёт вопросами и подсказками' },
  { value: 'fast', label: 'Помоги быстро', hint: 'Тренер сразу даёт черновик с объяснением' },
]

export function ModeToggle({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
  return (
    <div className="inline-flex rounded-lg bg-slate-100 p-1 text-sm">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          title={o.hint}
          onClick={() => onChange(o.value)}
          className={`rounded-md px-3 py-1.5 whitespace-nowrap transition ${
            mode === o.value ? 'bg-white font-medium shadow-sm' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
