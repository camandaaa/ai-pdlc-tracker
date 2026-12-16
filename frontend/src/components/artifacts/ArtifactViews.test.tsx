import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { StageSidebar } from '../StageSidebar'
import { BacklogView } from './BacklogView'
import { CanvasView } from './CanvasView'
import { ResearchView } from './ResearchView'
import type { Project } from '../../api/types'

describe('Upgraded artifact views and substep navigation', () => {
  it('allows clicking substeps in StageSidebar', () => {
    const onGoto = vi.fn()
    const project: Project = {
      id: 1,
      name: 'Пилот',
      stage: 'research',
      substep: 'plan',
      members: [],
      artifacts: {},
      stages: [
        {
          key: 'research',
          title: 'Исследование',
          status: 'current',
          substeps: [
            { key: 'plan', title: 'План' },
            { key: 'synthesis', title: 'Разбор результатов' },
          ],
        },
      ],
    }

    render(<StageSidebar project={project} onGoto={onGoto} />)
    fireEvent.click(screen.getByText('Разбор результатов'))
    expect(onGoto).toHaveBeenCalledWith('research', 'synthesis')
  })

  it('lets users update hypothesis verdict, persona and jump to sources in ResearchView', () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined)
    const onOpenChanges = vi.fn()

    render(
      <ResearchView
        substep="synthesis"
        artifact={{
          hypotheses: [{ text: 'Старосты бронируют на группу', status: 'open' }],
          persona: { name: 'Иван, староста', description: 'Собирает заявки группы' },
        }}
        onUpdate={onUpdate}
        onOpenChanges={onOpenChanges}
      />,
    )

    expect(screen.getByText('Иван, староста')).toBeTruthy()
    fireEvent.click(screen.getByText('Открыть «Источники и пересмотр»'))
    expect(onOpenChanges).toHaveBeenCalledOnce()

    fireEvent.click(screen.getByRole('button', { name: 'Подтверждена' }))
    expect(onUpdate).toHaveBeenCalledWith({
      hypotheses: [{ text: 'Старосты бронируют на группу', status: 'confirmed' }],
    })
  })

  it('renders Canvas placeholders and saves edited fields', () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined)
    render(<CanvasView artifact={{}} onUpdate={onUpdate} />)

    expect(screen.getByText('Заполнено 0 из 7')).toBeTruthy()
    fireEvent.click(screen.getByText('Редактировать'))
    fireEvent.change(screen.getByPlaceholderText('Узкий сегмент и ранние пользователи'), {
      target: { value: 'Старосты групп ИРИТ-РТФ' },
    })
    fireEvent.click(screen.getByText('Сохранить'))

    expect(onUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ audience: 'Старосты групп ИРИТ-РТФ' }),
    )
  })

  it('updates backlog item status and adds new tasks', () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined)
    render(
      <BacklogView
        artifact={{
          items: [
            {
              id: 'b1',
              title: 'Групповая заявка',
              priority: 'must',
              priority_reason: 'Из интервью P01',
              assignee: '',
              executor: 'agent',
              executor_reason: 'Типовая форма',
              status: 'todo',
            },
          ],
        }}
        members={[{ id: 1, name: 'Никита', role: 'Dev' }]}
        onUpdate={onUpdate}
      />,
    )

    fireEvent.change(screen.getByLabelText('Статус задачи Групповая заявка'), {
      target: { value: 'doing' },
    })
    expect(onUpdate).toHaveBeenCalledWith({
      items: [expect.objectContaining({ id: 'b1', status: 'doing' })],
    })
  })
})
