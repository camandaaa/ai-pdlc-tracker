import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  closestCenter,
  pointerWithin,
  type CollisionDetection,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import type { Activity, Story, StoryStep, UsmArtifact } from '../../api/types'
import { CheckIcon } from '../Icons'

interface Props {
  artifact: Partial<UsmArtifact>
  busy?: boolean
  onUpdate?: (patch: Partial<UsmArtifact>) => Promise<void>
}

function nextId(prefix: string, used: Set<string>): string {
  let n = used.size + 1
  while (used.has(`${prefix}${n}`)) n += 1
  return `${prefix}${n}`
}

function DraggableStoryCard({
  story,
  inMvp,
  busy,
  editable,
  onMoveRelease,
  onDelete,
}: {
  story: Story
  inMvp: boolean
  busy: boolean
  editable: boolean
  onMoveRelease: (delta: -1 | 1) => void
  onDelete: () => void
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: story.id,
    disabled: !editable || busy,
  })

  return (
    <div
      ref={setNodeRef}
      {...(editable && !busy ? listeners : {})}
      {...(editable && !busy ? attributes : {})}
      className={`rounded-md border p-2.5 text-sm shadow-2xs transition-colors wrap-anywhere ${
        isDragging ? 'opacity-30 border-dashed border-sky-400' : ''
      } ${
        inMvp
          ? 'border-emerald-200 bg-emerald-50/80 text-slate-800'
          : 'border-slate-200 bg-white text-slate-700'
      } ${editable && !busy ? 'touch-none select-none cursor-grab active:cursor-grabbing' : ''}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-1.5">
        <span className="font-mono text-xs text-slate-400">{story.id}</span>
        {editable && (
          <div
            className="flex shrink-0 items-center gap-0.5"
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              disabled={busy || story.release <= 1}
              onClick={() => onMoveRelease(-1)}
              title="Поднять в более ранний релиз"
              aria-label={`Поднять историю ${story.title} в более ранний релиз`}
              className="rounded px-1.5 py-1 text-sm text-slate-600 hover:bg-white/80 hover:text-indigo-700 disabled:opacity-30"
            >
              ↑
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onMoveRelease(1)}
              title="Перенести в следующий релиз"
              aria-label={`Перенести историю ${story.title} в следующий релиз`}
              className="rounded px-1.5 py-1 text-sm text-slate-600 hover:bg-white/80 hover:text-indigo-700 disabled:opacity-30"
            >
              ↓
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onDelete}
              title="Удалить историю"
              aria-label={`Удалить историю ${story.title}`}
              className="rounded px-1.5 py-1 text-sm text-slate-500 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
            >
              ✕
            </button>
          </div>
        )}
      </div>
      <p className="mt-1 leading-snug font-medium">{story.title}</p>
    </div>
  )
}

function DroppableCell({
  id,
  inMvp,
  children,
}: {
  id: string
  inMvp: boolean
  children: ReactNode
}) {
  const { setNodeRef, isOver } = useDroppable({ id })
  return (
    <td
      ref={setNodeRef}
      className={`min-w-[230px] border border-slate-200 p-2 align-top transition ${
        isOver
          ? 'bg-sky-100/80 ring-2 ring-inset ring-sky-500'
          : inMvp
            ? 'bg-emerald-50/20'
            : 'bg-slate-50/40'
      }`}
    >
      <div className="min-h-[76px] space-y-1.5">{children}</div>
    </td>
  )
}

const detectCell: CollisionDetection = (args) => {
  const hits = pointerWithin(args)
  return hits.length ? hits : closestCenter(args)
}

export function UsmView({ artifact, busy = false, onUpdate }: Props) {
  const [activities, setActivities] = useState(artifact.activities ?? [])
  const [activeStoryId, setActiveStoryId] = useState<string | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    setActivities(artifact.activities ?? [])
  }, [artifact.activities])
  const mvpRelease = artifact.mvp_release ?? 1

  const [expanded, setExpanded] = useState(false)
  useEffect(() => {
    if (!expanded) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [expanded])
  const [addingActivity, setAddingActivity] = useState(false)
  const [newActivityTitle, setNewActivityTitle] = useState('')
  const [newFirstStepTitle, setNewFirstStepTitle] = useState('')

  const [addingStepFor, setAddingStepFor] = useState<string | null>(null)
  const [newStepTitle, setNewStepTitle] = useState('')

  const [addingStoryFor, setAddingStoryFor] = useState<string | null>(null)
  const [newStoryTitle, setNewStoryTitle] = useState('')
  const [newStoryRelease, setNewStoryRelease] = useState(1)

  const [editingActivityId, setEditingActivityId] = useState<string | null>(null)
  const [activityTitleDraft, setActivityTitleDraft] = useState('')
  const [editingStepId, setEditingStepId] = useState<string | null>(null)
  const [stepTitleDraft, setStepTitleDraft] = useState('')

  const sensors = useSensors(
    useSensor(KeyboardSensor),
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  )

  const flatSteps: { activityId: string; step: StoryStep }[] = activities.flatMap((a) =>
    a.steps.map((step) => ({ activityId: a.id, step })),
  )
  const allStories = flatSteps.flatMap((x) => x.step.stories)
  const activeStory = allStories.find((story) => story.id === activeStoryId)
  const mvpStoriesCount = allStories.filter((s) => s.release <= mvpRelease).length
  const maxStoryRelease = allStories.reduce((max, s) => Math.max(max, s.release), 1)
  const releaseCount = Math.max(mvpRelease + 1, maxStoryRelease, 2)
  const releases = Array.from({ length: releaseCount }, (_, i) => i + 1)

  const stepsWithoutMvp = flatSteps
    .filter(({ step }) => !step.stories.some((s) => s.release <= mvpRelease))
    .map(({ step }) => step)

  const mvpComplete = flatSteps.length >= 2 && stepsWithoutMvp.length === 0

  async function saveActivities(nextActivities: Activity[], nextMvp = mvpRelease) {
    if (!onUpdate) return
    setError('')
    setActivities(nextActivities)
    try {
      await onUpdate({ activities: nextActivities, mvp_release: nextMvp })
      return true
    } catch {
      setActivities(activities)
      setError('Не удалось сохранить карту. Изменения отменены. Попробуйте ещё раз.')
      return false
    }
  }

  async function handleAddActivity(e: FormEvent) {
    e.preventDefault()
    if (!onUpdate || !newActivityTitle.trim() || !newFirstStepTitle.trim()) return
    const aid = nextId('a', new Set(activities.map((a) => a.id)))
    const sid = nextId('s', new Set(flatSteps.map((x) => x.step.id)))
    const created: Activity = {
      id: aid,
      title: newActivityTitle.trim(),
      steps: [{ id: sid, title: newFirstStepTitle.trim(), stories: [] }],
    }
    if (!await saveActivities([...activities, created])) return
    setNewActivityTitle('')
    setNewFirstStepTitle('')
    setAddingActivity(false)
  }

  async function handleAddStep(e: FormEvent) {
    e.preventDefault()
    if (!onUpdate || !addingStepFor || !newStepTitle.trim()) return
    const sid = nextId('s', new Set(flatSteps.map((x) => x.step.id)))
    const next = activities.map((a) =>
      a.id === addingStepFor
        ? { ...a, steps: [...a.steps, { id: sid, title: newStepTitle.trim(), stories: [] }] }
        : a,
    )
    if (!await saveActivities(next)) return
    setNewStepTitle('')
    setAddingStepFor(null)
  }

  async function handleAddStory(e: FormEvent) {
    e.preventDefault()
    if (!onUpdate || !addingStoryFor || !newStoryTitle.trim()) return
    const stid = nextId('st', new Set(allStories.map((s) => s.id)))
    const created: Story = {
      id: stid,
      title: newStoryTitle.trim(),
      release: Math.max(1, newStoryRelease),
    }
    const next = activities.map((a) => ({
      ...a,
      steps: a.steps.map((step) =>
        step.id === addingStoryFor
          ? { ...step, stories: [...step.stories, created] }
          : step,
      ),
    }))
    if (!await saveActivities(next)) return
    setNewStoryTitle('')
    setNewStoryRelease(1)
    setAddingStoryFor(null)
  }

  async function moveStory(storyId: string, targetStepId: string, targetRelease: number) {
    if (!onUpdate || targetRelease < 1) return
    const story = allStories.find((s) => s.id === storyId)
    const target = flatSteps.find(({ step }) => step.id === targetStepId)?.step
    if (!story || !target || (target.stories.includes(story) && story.release === targetRelease)) return

    const next = activities.map((a) => ({
      ...a,
      steps: a.steps.map((step) => {
        const stories = step.stories.filter((s) => s.id !== storyId)
        if (step === target) stories.push({ ...story, release: targetRelease })
        return { ...step, stories }
      }),
    }))
    await saveActivities(next)
  }

  async function deleteStory(storyId: string) {
    if (!onUpdate) return
    const next = activities.map((a) => ({
      ...a,
      steps: a.steps.map((step) => ({
        ...step,
        stories: step.stories.filter((s) => s.id !== storyId),
      })),
    }))
    await saveActivities(next)
  }

  async function saveActivityTitle(e: FormEvent, activityId: string) {
    e.preventDefault()
    const title = activityTitleDraft.trim()
    if (!onUpdate || !title) return
    const next = activities.map((a) => (a.id === activityId ? { ...a, title } : a))
    if (!(await saveActivities(next))) return
    setEditingActivityId(null)
    setActivityTitleDraft('')
  }

  async function deleteActivity(activityId: string) {
    if (!onUpdate) return
    const next = activities.filter((a) => a.id !== activityId)
    if (!(await saveActivities(next))) return
    if (editingActivityId === activityId) setEditingActivityId(null)
    if (addingStepFor === activityId) setAddingStepFor(null)
  }

  async function saveStepTitle(e: FormEvent, stepId: string) {
    e.preventDefault()
    const title = stepTitleDraft.trim()
    if (!onUpdate || !title) return
    const next = activities.map((a) => ({
      ...a,
      steps: a.steps.map((step) => (step.id === stepId ? { ...step, title } : step)),
    }))
    if (!(await saveActivities(next))) return
    setEditingStepId(null)
    setStepTitleDraft('')
  }

  async function deleteStep(activityId: string, stepId: string) {
    if (!onUpdate) return
    const next = activities.map((a) =>
      a.id === activityId
        ? { ...a, steps: a.steps.filter((step) => step.id !== stepId) }
        : a,
    )
    if (!(await saveActivities(next))) return
    if (editingStepId === stepId) setEditingStepId(null)
    if (addingStoryFor === stepId) setAddingStoryFor(null)
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveStoryId(null)
    const { active, over } = event
    if (!over) return
    const [targetStepId, releaseStr] = String(over.id).split('::')
    const targetRelease = Number(releaseStr)
    if (!targetStepId || !Number.isInteger(targetRelease) || targetRelease < 1) return
    void moveStory(String(active.id), targetStepId, targetRelease)
  }

  const renderBoard = (isWide: boolean) => (
    <div className="space-y-3 text-sm">
      {error && <p role="alert" className="text-rose-700">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
        <span>
          Активностей: {activities.length} · Шагов: {flatSteps.length} · В MVP:{' '}
          <strong>{mvpStoriesCount}</strong> из {allStories.length}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {onUpdate && (
            <label className="flex items-center gap-1">
              <span className="text-slate-500">Линия MVP:</span>
              <select
                aria-label="Релиз MVP"
                value={mvpRelease}
                disabled={busy}
                onChange={(e) =>
                  void saveActivities(activities, Math.max(1, Number(e.target.value)))
                }
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
              >
                {Array.from({ length: Math.max(releaseCount, 3) }, (_, i) => i + 1).map(
                  (r) => (
                    <option key={r} value={r}>
                      Релиз ≤ {r}
                    </option>
                  ),
                )}
              </select>
            </label>
          )}
          {onUpdate && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setAddingActivity((v) => !v)}
              className="rounded border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-sm font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-40"
            >
              + Активность
            </button>
          )}
          {activities.length > 0 && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
            >
              {isWide ? 'Свернуть' : 'Развернуть карту ⤢'}
            </button>
          )}
        </div>
      </div>

      {flatSteps.length > 0 && (
        <div
          className={`rounded-lg px-3 py-2 text-sm ${
            mvpComplete
              ? 'border border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          {mvpComplete ? (
            <span><CheckIcon /> Сквозной MVP-срез (Релиз ≤ {mvpRelease}) покрывает все шаги пути.</span>
          ) : flatSteps.length < 2 ? (
            <span>⚠ Добавьте минимум 2 шага пути, чтобы получился сквозной сценарий.</span>
          ) : (
            <span>
              ⚠ Пробел в MVP: без истории в Релизе ≤ {mvpRelease} остались шаги:{' '}
              {stepsWithoutMvp.map((s) => `«${s.title}»`).join(', ')}.
            </span>
          )}
        </div>
      )}

      {addingActivity && onUpdate && (
        <form
          onSubmit={(e) => void handleAddActivity(e)}
          className="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50/40 p-3 text-sm"
        >
          <p className="font-medium text-indigo-900">Новая активность и первый шаг</p>
          <input
            required
            value={newActivityTitle}
            onChange={(e) => setNewActivityTitle(e.target.value)}
            disabled={busy}
            placeholder="Активность (например: Подготовка к паре)"
            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
          />
          <input
            required
            value={newFirstStepTitle}
            onChange={(e) => setNewFirstStepTitle(e.target.value)}
            disabled={busy}
            placeholder="Первый шаг пользователя (например: Открывает расписание)"
            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy || !newActivityTitle.trim() || !newFirstStepTitle.trim()}
              className="rounded bg-indigo-600 px-3 py-1.5 font-medium text-white disabled:opacity-40"
            >
              Добавить
            </button>
            <button
              type="button"
              onClick={() => setAddingActivity(false)}
              className="rounded border border-slate-300 bg-white px-3 py-1.5 text-slate-600"
            >
              Отмена
            </button>
          </div>
        </form>
      )}

      {addingStepFor && onUpdate && (
        <form
          onSubmit={(e) => void handleAddStep(e)}
          className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-sm"
        >
          <input
            required
            value={newStepTitle}
            onChange={(e) => setNewStepTitle(e.target.value)}
            disabled={busy}
            placeholder="Название нового шага пользователя"
            className="min-w-[180px] flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5"
          />
          <button
            type="submit"
            disabled={busy || !newStepTitle.trim()}
            className="rounded bg-indigo-600 px-2.5 py-1.5 font-medium text-white disabled:opacity-40"
          >
            Добавить шаг
          </button>
          <button
            type="button"
            onClick={() => setAddingStepFor(null)}
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-slate-600"
          >
            Отмена
          </button>
        </form>
      )}

      {addingStoryFor && onUpdate && (
        <form
          onSubmit={(e) => void handleAddStory(e)}
          className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/50 p-2.5 text-sm"
        >
          <input
            required
            value={newStoryTitle}
            onChange={(e) => setNewStoryTitle(e.target.value)}
            disabled={busy}
            placeholder="Пользовательская история"
            className="min-w-[180px] flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5"
          />
          <select
            aria-label="Релиз новой истории"
            value={newStoryRelease}
            onChange={(e) => setNewStoryRelease(Number(e.target.value))}
            disabled={busy}
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
          >
            {releases.map((r) => (
              <option key={r} value={r}>
                Релиз {r}
                {r <= mvpRelease ? ' (MVP)' : ''}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={busy || !newStoryTitle.trim()}
            className="rounded bg-emerald-600 px-2.5 py-1.5 font-medium text-white disabled:opacity-40"
          >
            Добавить историю
          </button>
          <button
            type="button"
            onClick={() => setAddingStoryFor(null)}
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-slate-600"
          >
            Отмена
          </button>
        </form>
      )}

      {activities.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-500">
          <p className="font-medium text-slate-700">Карта историй пока пуста</p>
          <p className="mt-1">
            Опишите в чате основной сценарий пользователя — тренер соберёт скелет (активности и шаги), разложит истории по релизам и проведёт линию MVP.
          </p>
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={detectCell}
          autoScroll
          onDragStart={({ active }) => setActiveStoryId(String(active.id))}
          onDragCancel={() => setActiveStoryId(null)}
          onDragEnd={handleDragEnd}
        >
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 w-28 min-w-28 whitespace-nowrap border border-slate-200 bg-indigo-950 px-2.5 py-2 text-xs font-semibold tracking-wide text-indigo-100 uppercase">
                    Активность
                  </th>
                  {activities.map((activity) => (
                    <th
                      key={activity.id}
                      colSpan={Math.max(1, activity.steps.length)}
                      className="border border-indigo-200 bg-indigo-600 px-3 py-2 text-sm font-semibold text-white"
                    >
                      {editingActivityId === activity.id ? (
                        <form
                          onSubmit={(e) => void saveActivityTitle(e, activity.id)}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            aria-label={`Новое название активности ${activity.id}`}
                            value={activityTitleDraft}
                            onChange={(e) => setActivityTitleDraft(e.target.value)}
                            disabled={busy}
                            autoFocus
                            className="min-w-0 flex-1 rounded bg-white px-2 py-1 text-sm font-normal text-slate-900"
                          />
                          <button
                            type="submit"
                            disabled={busy || !activityTitleDraft.trim()}
                            aria-label={`Сохранить название активности ${activity.id}`}
                            className="rounded bg-emerald-500 px-2 py-1 text-xs font-medium text-white hover:bg-emerald-400 disabled:opacity-40"
                          >
                            <CheckIcon />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingActivityId(null)}
                            aria-label="Отменить переименование активности"
                            className="rounded bg-indigo-500 px-2 py-1 text-xs text-white hover:bg-indigo-400"
                          >
                            ✕
                          </button>
                        </form>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="min-w-[130px] flex-1 break-words">
                            <span className="mr-1.5 font-mono text-xs text-indigo-200">
                              {activity.id}
                            </span>
                            {activity.title}
                          </span>
                          {onUpdate && (
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setEditingActivityId(activity.id)
                                  setActivityTitleDraft(activity.title)
                                }}
                                title="Переименовать активность"
                                aria-label={`Переименовать активность ${activity.title}`}
                                className="rounded bg-indigo-500/80 px-2 py-1 text-xs font-medium text-white hover:bg-indigo-400 disabled:opacity-40"
                              >
                                ✎
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void deleteActivity(activity.id)}
                                title="Удалить активность"
                                aria-label={`Удалить активность ${activity.title}`}
                                className="rounded bg-indigo-500/80 px-2 py-1 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-40"
                              >
                                ✕
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setAddingStepFor(activity.id)
                                  setNewStepTitle('')
                                }}
                                className="rounded bg-indigo-500 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-400 disabled:opacity-40"
                              >
                                + Шаг
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </th>
                  ))}
                </tr>
                <tr>
                  <th className="sticky left-0 z-10 w-28 min-w-28 whitespace-nowrap border border-slate-200 bg-slate-100 px-2.5 py-2 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                    Шаг пути
                  </th>
                  {activities.flatMap((activity) =>
                    activity.steps.length > 0 ? (
                      activity.steps.map((step) => {
                        const hasMvp = step.stories.some((s) => s.release <= mvpRelease)
                        return (
                          <th
                            key={step.id}
                            className="min-w-[230px] border border-slate-200 bg-slate-50 px-2.5 py-2 align-top text-sm font-semibold text-slate-800"
                          >
                            {editingStepId === step.id ? (
                              <form
                                onSubmit={(e) => void saveStepTitle(e, step.id)}
                                className="flex items-center gap-1"
                              >
                                <input
                                  aria-label={`Новое название шага ${step.id}`}
                                  value={stepTitleDraft}
                                  onChange={(e) => setStepTitleDraft(e.target.value)}
                                  disabled={busy}
                                  autoFocus
                                  className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-sm font-normal text-slate-900"
                                />
                                <button
                                  type="submit"
                                  disabled={busy || !stepTitleDraft.trim()}
                                  aria-label={`Сохранить название шага ${step.id}`}
                                  className="rounded bg-indigo-600 px-2 py-1 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-40"
                                >
                                  <CheckIcon />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingStepId(null)}
                                  aria-label="Отменить переименование шага"
                                  className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-600"
                                >
                                  ✕
                                </button>
                              </form>
                            ) : (
                              <div className="flex flex-wrap items-start justify-between gap-1.5">
                                <div className="min-w-[120px] flex-1 break-words">
                                  <span className="mr-1 font-mono text-xs font-normal text-slate-400">
                                    {step.id}
                                  </span>
                                  <span>{step.title}</span>
                                </div>
                                <div className="flex shrink-0 items-center gap-1">
                                  {!hasMvp && (
                                    <span
                                      title="В этом шаге нет истории для MVP"
                                      className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800"
                                    >
                                      нет MVP
                                    </span>
                                  )}
                                  {onUpdate && (
                                    <>
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => {
                                          setEditingStepId(step.id)
                                          setStepTitleDraft(step.title)
                                        }}
                                        title="Переименовать шаг"
                                        aria-label={`Переименовать шаг ${step.title}`}
                                        className="rounded px-1.5 py-0.5 text-xs font-normal text-slate-500 hover:bg-slate-200 hover:text-indigo-700 disabled:opacity-40"
                                      >
                                        ✎
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void deleteStep(activity.id, step.id)}
                                        title="Удалить шаг"
                                        aria-label={`Удалить шаг ${step.title}`}
                                        className="rounded px-1.5 py-0.5 text-xs font-normal text-slate-500 hover:bg-rose-100 hover:text-rose-700 disabled:opacity-40"
                                      >
                                        ✕
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            )}
                            {onUpdate && editingStepId !== step.id && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setAddingStoryFor(step.id)
                                  setNewStoryTitle('')
                                  setNewStoryRelease(1)
                                }}
                                className="mt-1.5 text-sm font-normal text-indigo-600 hover:underline disabled:opacity-40"
                              >
                                + История
                              </button>
                            )}
                          </th>
                        )
                      })
                    ) : (
                      <th
                        key={`${activity.id}-empty`}
                        className="border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm font-normal text-slate-400"
                      >
                        Нет шагов
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {releases.flatMap((release) => {
                  const inMvp = release <= mvpRelease
                  const row = (
                    <tr key={`rel-${release}`}>
                      <th
                        className={`sticky left-0 z-10 w-28 min-w-28 whitespace-nowrap border border-slate-200 px-2.5 py-2 align-top text-sm font-semibold ${
                          inMvp
                            ? 'bg-emerald-50 text-emerald-900'
                            : 'bg-slate-50 text-slate-600'
                        }`}
                      >
                        <div>Релиз {release}</div>
                        {inMvp && (
                          <span className="mt-0.5 inline-block rounded bg-emerald-200/70 px-1.5 py-0.5 text-xs font-medium text-emerald-900">
                            MVP
                          </span>
                        )}
                      </th>
                      {activities.flatMap((activity) =>
                        activity.steps.length > 0 ? (
                          activity.steps.map((step) => {
                            const cellStories = step.stories.filter(
                              (s) => s.release === release,
                            )
                            return (
                              <DroppableCell
                                key={`${step.id}::${release}`}
                                id={`${step.id}::${release}`}
                                inMvp={inMvp}
                              >
                                {cellStories.map((story) => (
                                  <DraggableStoryCard
                                    key={story.id}
                                    story={story}
                                    inMvp={inMvp}
                                    busy={busy}
                                    editable={Boolean(onUpdate)}
                                    onMoveRelease={(delta) =>
                                      void moveStory(
                                        story.id,
                                        step.id,
                                        story.release + delta,
                                      )
                                    }
                                    onDelete={() => void deleteStory(story.id)}
                                  />
                                ))}
                              </DroppableCell>
                            )
                          })
                        ) : (
                          <td
                            key={`${activity.id}-empty-${release}`}
                            className="border border-slate-200 bg-slate-50/40"
                          />
                        ),
                      )}
                    </tr>
                  )

                  if (release === mvpRelease) {
                    const colCount =
                      1 +
                      activities.reduce(
                        (sum, a) => sum + Math.max(1, a.steps.length),
                        0,
                      )
                    return [
                      row,
                      <tr key="mvp-divider">
                        <td
                          colSpan={colCount}
                          className="border-y-2 border-dashed border-emerald-500 bg-emerald-50/60 px-3 py-2 text-center text-sm font-semibold text-emerald-800"
                        >
                          ▲ Линия MVP (Релиз ≤ {mvpRelease}) — минимальный сквозной сценарий · ▼
                          Следующие релизы
                        </td>
                      </tr>,
                    ]
                  }
                  return [row]
                })}
              </tbody>
            </table>
          </div>
          {onUpdate && (
            <p className="text-xs text-slate-400">
              Перетаскивайте карточки между шагами и релизами или используйте стрелки ↑ / ↓ на карточке.
            </p>
          )}
          <DragOverlay dropAnimation={null}>
            {activeStory && (
              <div className="rotate-[1deg] cursor-grabbing rounded-md bg-white p-2.5 text-sm wrap-anywhere shadow-xl ring-2 ring-sky-500">
                <span className="font-mono text-xs text-slate-500">{activeStory.id}</span>
                <p className="mt-1 font-medium">{activeStory.title}</p>
              </div>
            )}
          </DragOverlay>
        </DndContext>
      )}
    </div>
  )

  return (
    <>
      {!expanded && renderBoard(false)}
      {expanded && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="User Story Map — полный экран"
          className="fixed inset-0 z-50 flex flex-col bg-slate-900/50 p-4 sm:p-6"
        >
          <div className="flex max-h-full flex-1 flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
            <header className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <h3 className="text-base font-semibold text-slate-900">
                User Story Map — карта пути пользователя
              </h3>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Закрыть ✕
              </button>
            </header>
            <div className="flex-1 overflow-auto p-5">{renderBoard(true)}</div>
          </div>
        </div>
      )}
    </>
  )
}
