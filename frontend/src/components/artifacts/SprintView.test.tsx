import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SprintView } from './SprintView'
import type { BacklogArtifact, Member, SprintArtifact } from '../../api/types'

const members: Member[] = [
  { id: 1, name: 'Никита', role: 'Dev' },
  { id: 2, name: 'Аня', role: 'PM' },
]

const backlog: BacklogArtifact = {
  items: [
    {
      id: 'b1',
      title: 'Подсказка этажа в расписании',
      story_id: 'st3',
      priority: 'must',
      priority_reason: 'Главный шаг MVP',
      estimate: 4,
      assignee: '',
      executor: 'agent',
      executor_reason: 'Изолированный компонент',
      status: 'doing',
    },
    {
      id: 'b2',
      title: 'Провести тест на 3 студентах',
      priority: 'should',
      priority_reason: 'Проверить цель спринта',
      assignee: 'Аня',
      executor: 'human',
      executor_reason: 'Живое общение с пользователями',
      status: 'todo',
    },
  ],
}

const sprint: SprintArtifact = {
  goal: 'К пятнице проверить поиск этажа на 3 первокурсниках',
  item_ids: ['b1'],
}

describe('SprintView', () => {
  it('shows sprint goal, agent brief, and warns about unowned agent task', () => {
    render(
      <SprintView
        artifact={sprint}
        artifacts={{ backlog }}
        members={members}
      />,
    )

    expect(screen.getByText(sprint.goal)).toBeTruthy()
    expect(screen.getByText(/Назначьте владельца-человека для ревью/)).toBeTruthy()
    expect(screen.getByText('Бриф для ИИ-агента и чек-лист DoD')).toBeTruthy()
    expect(screen.getByText(/Задача b1: Подсказка этажа в расписании/)).toBeTruthy()
  })

  it('adds backlog task to sprint and updates task owner/status in backlog', () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined)
    const onUpdateOther = vi.fn().mockResolvedValue(undefined)

    render(
      <SprintView
        artifact={sprint}
        artifacts={{ backlog }}
        members={members}
        onUpdate={onUpdate}
        onUpdateOther={onUpdateOther}
      />,
    )

    fireEvent.click(screen.getByText('+ Взять из бэклога'))
    fireEvent.click(screen.getByText('+ В спринт'))
    expect(onUpdate).toHaveBeenCalledWith({ item_ids: ['b1', 'b2'] })

    fireEvent.change(
      screen.getByLabelText('Владелец задачи спринта Подсказка этажа в расписании'),
      { target: { value: '1' } },
    )
    expect(onUpdateOther).toHaveBeenCalledWith('backlog', {
      items: [
        expect.objectContaining({ id: 'b1', assignee: 'Никита', assignee_id: 1 }),
        backlog.items[1],
      ],
    })
  })

  it('edits and saves sprint goal', () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined)
    render(
      <SprintView
        artifact={sprint}
        artifacts={{ backlog }}
        members={members}
        onUpdate={onUpdate}
      />,
    )

    fireEvent.click(screen.getByText('Изменить'))
    fireEvent.change(screen.getByLabelText('Цель спринта'), {
      target: { value: 'Новая цель спринта' },
    })
    fireEvent.click(screen.getByText('Сохранить'))
    expect(onUpdate).toHaveBeenCalledWith({ goal: 'Новая цель спринта' })
  })

  it('closes current sprint with carry-over and estimate unit options', () => {
    const onCloseSprint = vi.fn().mockResolvedValue(undefined)
    render(
      <SprintView
        artifact={sprint}
        artifacts={{ backlog }}
        members={members}
        onCloseSprint={onCloseSprint}
      />,
    )

    fireEvent.click(screen.getByText('Завершить спринт'))
    fireEvent.change(screen.getByLabelText('Единица оценки спринта'), {
      target: { value: 'SP' },
    })
    fireEvent.click(screen.getByText('Подтвердить закрытие'))
    expect(onCloseSprint).toHaveBeenCalledWith({
      estimate_unit: 'SP',
      carry_over_unfinished: true,
    })
  })
})

it('requires a verified owner and persists each check through the backlog', () => {
  const update = vi.fn().mockResolvedValue(undefined)
  const task = { ...backlog.items[0], assignee: 'Никита', user_story: 'Как студент, хочу найти этаж',
    acceptance_criteria: ['Этаж виден', 'Указан корпус'], dependencies: ['t1'] }
  const renderTask = (item: typeof task) => (
    <SprintView artifact={sprint} artifacts={{ backlog: { items: [item] } }} onUpdateOther={update} />
  )
  const { rerender } = render(renderTask(task))
  const done = () => screen.getByLabelText(/Статус задачи спринта/).querySelector('option[value="done"]')
  expect(done()?.hasAttribute('disabled')).toBe(true)
  fireEvent.click(screen.getByText('Бриф для ИИ-агента и чек-лист DoD'))
  expect(screen.getByText(/Как студент, хочу найти этаж/).textContent).toContain('2. Указан корпус')
  expect(screen.getByText(/Зависимости: t1/)).toBeTruthy()
  fireEvent.click(screen.getByLabelText(/Человек проверил diff/))
  expect(update).toHaveBeenCalledWith('backlog', { items: [expect.objectContaining({
    dod_checks: { diff_reviewed: true, tests_run: false, manual_check: false, no_secrets: false },
  })] })
  rerender(renderTask({ ...task, dod_checks: {
    diff_reviewed: true, tests_run: true, manual_check: true, no_secrets: true,
  } }))
  expect(done()?.hasAttribute('disabled')).toBe(false)
})
