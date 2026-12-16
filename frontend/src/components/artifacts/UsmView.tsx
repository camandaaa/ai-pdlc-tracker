import { useState, type FormEvent, type ReactNode } from 'react'
import {
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import type { Activity, Story, StoryStep, UsmArtifact } from '../../api/types'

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
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: story.id,
    disabled: !editable || busy,
  })
  const style = transform
    ? { transform: CSS.Translate.toString(transform) }
    : undefined

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...(editable && !busy ? listeners : {})}
      {...(editable && !busy ? attributes : {})}
      className={`rounded-md border p-2 text-xs shadow-2xs transition ${
        isDragging ? 'z-20 opacity-75 ring-2 ring-indigo-400' : ''
      } ${
        inMvp
          ? 'border-emerald-200 bg-emerald-50/80 text-slate-800'
          : 'border-slate-200 bg-white text-slate-700'
      } ${editable && !busy ? 'cursor-grab active:cursor-grabbing' : ''}`}
    >
      <div className="flex items-start justify-between gap-1.5">
        <span className="font-mono text-[10px] text-slate-400">{story.id}</span>
        {editable && (
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              disabled={busy || story.release <= 1}
              onClick={() => onMoveRelease(-1)}
              title="Поднять в более ранний релиз"
              aria-label={`Поднять историю ${story.title} в более ранний релиз`}
              className="rounded px-1 text-[11px] text-slate-500 hover:bg-white/80 hover:text-indigo-700 disabled:opacity-30"
            >
              ↑
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onMoveRelease(1)}
              title="Перенести в следующий релиз"
              aria-label={`Перенести историю ${story.title} в следующий релиз`}
              className="rounded px-1 text-[11px] text-slate-500 hover:bg-white/80 hover:text-indigo-700 disabled:opacity-30"
            >
              ↓
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onDelete}
              title="Удалить историю"
              aria-label={`Удалить историю ${story.title}`}
              className="rounded px-1 text-[11px] text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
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
      className={`min-w-[165px] border border-slate-200 p-2 align-top transition ${
        isOver
          ? 'bg-indigo-50 ring-2 ring-indigo-300 ring-inset'
          : inMvp
            ? 'bg-emerald-50/20'
            : 'bg-slate-50/40'
      }`}
    >
      <div className="space-y-1.5">{children}</div>
    </td>
  )
}

export function UsmView({ artifact, busy = false, onUpdate }: Props) {
  const activities = artifact.activities ?? []
  const mvpRelease = artifact.mvp_release ?? 1

  const [expanded, setExpanded] = useState(false)
  const [addingActivity, setAddingActivity] = useState(false)
  const [newActivityTitle, setNewActivityTitle] = useState('')
  const [newFirstStepTitle, setNewFirstStepTitle] = useState('')

  const [addingStepFor, setAddingStepFor] = useState<string | null>(null)
  const [newStepTitle, setNewStepTitle] = useState('')

  const [addingStoryFor, setAddingStoryFor] = useState<string | null>(null)
  const [newStoryTitle, setNewStoryTitle] = useState('')
  const [newStoryRelease, setNewStoryRelease] = useState(1)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  )

  const flatSteps: { activityId: string; step: StoryStep }[] = activities.flatMap((a) =>
    a.steps.map((step) => ({ activityId: a.id, step })),
  )
  const allStories = flatSteps.flatMap((x) => x.step.stories)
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
    await onUpdate({ activities: nextActivities, mvp_release: nextMvp })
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
    await saveActivities([...activities, created])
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
    await saveActivities(next)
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
    await saveActivities(next)
    setNewStoryTitle('')
    setNewStoryRelease(1)
    setAddingStoryFor(null)
  }

  async function moveStory(storyId: string, targetStepId: string, targetRelease: number) {
    if (!onUpdate || targetRelease < 1) return
    let moved: Story | null = null
    const without = activities.map((a) => ({
      ...a,
      steps: a.steps.map((step) => {
        const found = step.stories.find((s) => s.id === storyId)
        if (found) moved = { ...found, release: targetRelease }
        return { ...step, stories: step.stories.filter((s) => s.id !== storyId) }
      }),
    }))
    if (!moved) return
    const storyToInsert = moved
    const next = without.map((a) => ({
      ...a,
      steps: a.steps.map((step) =>
        step.id === targetStepId
          ? { ...step, stories: [...step.stories, storyToInsert] }
          : step,
      ),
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

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over) return
    const [targetStepId, releaseStr] = String(over.id).split('::')
    const targetRelease = Number(releaseStr)
    if (!targetStepId || !Number.isInteger(targetRelease) || targetRelease < 1) return
    void moveStory(String(active.id), targetStepId, targetRelease)
  }

  const renderBoard = (isWide: boolean) => (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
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
                className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs"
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
              className="rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-40"
            >
              + Активность
            </button>
          )}
          {activities.length > 0 && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-50"
            >
              {isWide ? 'Свернуть' : 'Развернуть карту ⤢'}
            </button>
          )}
        </div>
      </div>

      {flatSteps.length > 0 && (
        <div
          className={`rounded-lg px-3 py-2 text-xs ${
            mvpComplete
              ? 'border border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          {mvpComplete ? (
            <span>✓ Сквозной MVP-срез (Релиз ≤ {mvpRelease}) покрывает все шаги пути.</span>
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
          className="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50/40 p-3 text-xs"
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
              className="rounded bg-indigo-600 px-3 py-1 font-medium text-white disabled:opacity-40"
            >
              Добавить
            </button>
            <button
              type="button"
              onClick={() => setAddingActivity(false)}
              className="rounded border border-slate-300 bg-white px-3 py-1 text-slate-600"
            >
              Отмена
            </button>
          </div>
        </form>
      )}

      {addingStepFor && onUpdate && (
        <form
          onSubmit={(e) => void handleAddStep(e)}
          className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs"
        >
          <input
            required
            value={newStepTitle}
            onChange={(e) => setNewStepTitle(e.target.value)}
            disabled={busy}
            placeholder="Название нового шага пользователя"
            className="min-w-[180px] flex-1 rounded border border-slate-300 bg-white px-2 py-1"
          />
          <button
            type="submit"
            disabled={busy || !newStepTitle.trim()}
            className="rounded bg-indigo-600 px-2.5 py-1 font-medium text-white disabled:opacity-40"
          >
            Добавить шаг
          </button>
          <button
            type="button"
            onClick={() => setAddingStepFor(null)}
            className="rounded border border-slate-300 bg-white px-2 py-1 text-slate-600"
          >
            Отмена
          </button>
        </form>
      )}

      {addingStoryFor && onUpdate && (
        <form
          onSubmit={(e) => void handleAddStory(e)}
          className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/50 p-2.5 text-xs"
        >
          <input
            required
            value={newStoryTitle}
            onChange={(e) => setNewStoryTitle(e.target.value)}
            disabled={busy}
            placeholder="Пользовательская история"
            className="min-w-[180px] flex-1 rounded border border-slate-300 bg-white px-2 py-1"
          />
          <select
            aria-label="Релиз новой истории"
            value={newStoryRelease}
            onChange={(e) => setNewStoryRelease(Number(e.target.value))}
            disabled={busy}
            className="rounded border border-slate-300 bg-white px-2 py-1"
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
            className="rounded bg-emerald-600 px-2.5 py-1 font-medium text-white disabled:opacity-40"
          >
            Добавить историю
          </button>
          <button
            type="button"
            onClick={() => setAddingStoryFor(null)}
            className="rounded border border-slate-300 bg-white px-2 py-1 text-slate-600"
          >
            Отмена
          </button>
        </form>
      )}

      {activities.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 p-4 text-xs text-slate-500">
          <p className="font-medium text-slate-700">Карта историй пока пуста</p>
          <p className="mt-1">
            Опишите в чате основной сценарий пользователя — тренер соберёт скелет (активности и шаги), разложит истории по релизам и проведёт линию MVP.
          </p>
        </div>
      ) : (
        <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 w-24 border border-slate-200 bg-indigo-950 px-2.5 py-2 text-[11px] font-semibold tracking-wide text-indigo-100 uppercase">
                    Активность
                  </th>
                  {activities.map((activity) => (
                    <th
                      key={activity.id}
                      colSpan={Math.max(1, activity.steps.length)}
                      className="border border-indigo-200 bg-indigo-600 px-3 py-2 text-xs font-semibold text-white"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span>
                          <span className="mr-1.5 font-mono text-[10px] text-indigo-200">
                            {activity.id}
                          </span>
                          {activity.title}
                        </span>
                        {onUpdate && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setAddingStepFor(activity.id)
                              setNewStepTitle('')
                            }}
                            className="shrink-0 rounded bg-indigo-500 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-indigo-400 disabled:opacity-40"
                          >
                            + Шаг
                          </button>
                        )}
                      </div>
                    </th>
                  ))}
                </tr>
                <tr>
                  <th className="sticky left-0 z-10 w-24 border border-slate-200 bg-slate-100 px-2.5 py-2 text-[11px] font-semibold tracking-wide text-slate-600 uppercase">
                    Шаг пути
                  </th>
                  {activities.flatMap((activity) =>
                    activity.steps.length > 0 ? (
                      activity.steps.map((step) => {
                        const hasMvp = step.stories.some((s) => s.release <= mvpRelease)
                        return (
                          <th
                            key={step.id}
                            className="min-w-[165px] border border-slate-200 bg-slate-50 px-2.5 py-2 align-top text-xs font-semibold text-slate-800"
                          >
                            <div className="flex items-start justify-between gap-1">
                              <div>
                                <span className="mr-1 font-mono text-[10px] font-normal text-slate-400">
                                  {step.id}
                                </span>
                                <span>{step.title}</span>
                              </div>
                              {!hasMvp && (
                                <span
                                  title="В этом шаге нет истории для MVP"
                                  className="shrink-0 rounded bg-amber-100 px-1 text-[10px] text-amber-800"
                                >
                                  нет MVP
                                </span>
                              )}
                            </div>
                            {onUpdate && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setAddingStoryFor(step.id)
                                  setNewStoryTitle('')
                                  setNewStoryRelease(1)
                                }}
                                className="mt-1.5 text-[11px] font-normal text-indigo-600 hover:underline disabled:opacity-40"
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
                        className="border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-normal text-slate-400"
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
                        className={`sticky left-0 z-10 w-24 border border-slate-200 px-2.5 py-2 align-top text-xs font-semibold ${
                          inMvp
                            ? 'bg-emerald-50 text-emerald-900'
                            : 'bg-slate-50 text-slate-600'
                        }`}
                      >
                        <div>Релиз {release}</div>
                        {inMvp && (
                          <span className="mt-0.5 inline-block rounded bg-emerald-200/70 px-1.5 py-0.5 text-[10px] font-medium text-emerald-900">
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
                          className="border-y-2 border-dashed border-emerald-500 bg-emerald-50/60 px-3 py-1 text-center text-[11px] font-semibold text-emerald-800"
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
            <p className="text-[11px] text-slate-400">
              Перетаскивайте карточки между шагами и релизами или используйте стрелки ↑ / ↓ на карточке.
            </p>
          )}
        </DndContext>
      )}
    </div>
  )

  return (
    <>
      {renderBoard(false)}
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
                className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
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
