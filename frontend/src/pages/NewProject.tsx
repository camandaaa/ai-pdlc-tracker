import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import type { ProjectSummary } from '../api/types'
import { PRODUCT_NAME } from '../config'
import { createDemoProject } from '../demoProject'
import { getLastProjectId, setLastProjectId } from '../storage'

interface MemberRow {
  name: string
  role: string
}

const STAGE_TITLES: Record<string, string> = {
  ikr: 'ИКР',
  goals: 'Цели SMARTER',
  canvas: 'Canvas',
  research: 'Исследование',
  usm: 'User Story Map',
  backlog: 'Бэклог',
  sprint: 'Спринт',
}

export function NewProject() {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [members, setMembers] = useState<MemberRow[]>([{ name: '', role: '' }])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const lastProjectId = getLastProjectId()

  useEffect(() => {
    let active = true
    api
      .listProjects()
      .then((list) => {
        if (active) setProjects(list)
      })
      .catch(() => {
        // Если сервер недоступен, форма создания сама покажет ошибку при отправке
      })
    return () => {
      active = false
    }
  }, [])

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

  async function handleDemo() {
    setSaving(true)
    setError(null)
    try {
      const project = await createDemoProject()
      setLastProjectId(project.id)
      navigate(`/projects/${project.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось создать демо-проект')
      setSaving(false)
    }
  }

  const filledMembers = members.filter((m) => m.name.trim()).length

  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold">{PRODUCT_NAME}</h1>
          <p className="mt-2 text-slate-500">
            Пройдите цикл разработки продукта вместе с ИИ-тренером: от идеи до спринта и ретро.
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleDemo()}
          className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-40"
        >
          Создать демо-проект →
        </button>
      </div>

      {projects.length > 0 ? (
        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-medium text-slate-700">Ваши проекты</h2>
          <ul className="mt-2 divide-y divide-slate-100">
            {projects.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <div className="min-w-0">
                  <Link
                    to={`/projects/${p.id}`}
                    className="font-medium text-indigo-600 hover:underline"
                  >
                    {p.name}
                  </Link>
                  <p className="text-sm text-slate-500">
                    Этап: {STAGE_TITLES[p.stage] ?? p.stage}
                    {p.members_count > 0 ? ` · Участников: ${p.members_count}` : ''}
                    {String(p.id) === lastProjectId ? ' · последний открытый' : ''}
                  </p>
                </div>
                <Link
                  to={`/projects/${p.id}`}
                  className="shrink-0 rounded-lg border border-slate-200 px-3 py-1 text-sm text-slate-600 hover:bg-slate-50"
                >
                  Открыть →
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        lastProjectId && (
          <Link to={`/projects/${lastProjectId}`} className="mt-4 inline-block text-indigo-600 hover:underline">
            Продолжить последний проект →
          </Link>
        )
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
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Участники и роли</span>
            <span className="text-sm text-slate-500">
              Заполнено: {filledMembers} (рекомендуется 5–7)
            </span>
          </div>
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
                  className="px-2.5 text-slate-400 hover:text-red-600 disabled:opacity-30"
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
