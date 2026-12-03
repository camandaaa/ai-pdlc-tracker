import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { PRODUCT_NAME } from '../config'
import { getLastProjectId, setLastProjectId } from '../storage'

interface MemberRow {
  name: string
  role: string
}

export function NewProject() {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [members, setMembers] = useState<MemberRow[]>([{ name: '', role: '' }])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const lastProjectId = getLastProjectId()

  const updateMember = (i: number, patch: Partial<MemberRow>) =>
    setMembers((rows) => rows.map((row, j) => (j === i ? { ...row, ...patch } : row)))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const project = await api.createProject({
        name: name.trim(),
        members: members.filter((m) => m.name.trim()).map((m) => ({ name: m.name.trim(), role: m.role.trim() })),
      })
      setLastProjectId(project.id)
      navigate(`/projects/${project.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось создать проект')
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <h1 className="text-3xl font-semibold">{PRODUCT_NAME}</h1>
      <p className="mt-2 text-slate-500">
        Пройдите цикл разработки продукта вместе с ИИ-тренером: от идеи до спринта.
      </p>

      {lastProjectId && (
        <Link to={`/projects/${lastProjectId}`} className="mt-4 inline-block text-indigo-600 hover:underline">
          Продолжить последний проект →
        </Link>
      )}

      <form onSubmit={submit} className="mt-8 space-y-6 rounded-xl border border-slate-200 bg-white p-6">
        <label className="block">
          <span className="text-sm font-medium">Название проекта</span>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Например, «Помощник для первокурсников»"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-indigo-500 focus:outline-none"
          />
        </label>

        <div>
          <span className="text-sm font-medium">Участники и роли</span>
          <div className="mt-2 space-y-2">
            {members.map((m, i) => (
              <div key={i} className="flex gap-2">
                <input
                  value={m.name}
                  onChange={(e) => updateMember(i, { name: e.target.value })}
                  placeholder="Имя"
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 focus:border-indigo-500 focus:outline-none"
                />
                <input
                  value={m.role}
                  onChange={(e) => updateMember(i, { role: e.target.value })}
                  placeholder="Роль: PM, дизайнер, разработчик…"
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setMembers((rows) => rows.filter((_, j) => j !== i))}
                  disabled={members.length === 1}
                  className="px-2 text-slate-400 hover:text-red-600 disabled:opacity-30"
                  title="Убрать участника"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setMembers((rows) => [...rows, { name: '', role: '' }])}
            className="mt-2 text-sm text-indigo-600 hover:underline"
          >
            + Добавить участника
          </button>
        </div>

        {error && <p className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}

        <button
          type="submit"
          disabled={saving || !name.trim()}
          className="w-full rounded-lg bg-indigo-600 py-2.5 font-medium text-white disabled:opacity-40"
        >
          {saving ? 'Создаём…' : 'Начать'}
        </button>
      </form>
    </div>
  )
}
