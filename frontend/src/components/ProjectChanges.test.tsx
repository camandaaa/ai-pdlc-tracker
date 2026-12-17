import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { ProjectChanges } from './ProjectChanges'
import { api } from '../api/client'
import type { ChangeSet } from '../api/types'
vi.mock('../api/client', () => ({
  api: { getSources: vi.fn(), getChanges: vi.fn(), changeAction: vi.fn() },
}))
const change: ChangeSet = {
  id: 1,
  status: 'pending',
  summary: 'Проверить групповой сценарий',
  base_revision: 3,
  changes: [
    {
      artifact_type: 'canvas',
      before: { audience: 'Студенты' },
      after: { audience: 'Старосты' },
      reason: 'Групповая заявка',
      citations: [{ source_id: 1, quote: 'Бронирую для группы' }],
    },
  ],
}
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.getSources).mockResolvedValue([
    { id: 1, title: 'P01', text: 'Бронирую для группы', kind: 'real' },
    { id: 2, title: 'Учебное', text: 'Симуляция', kind: 'simulation' },
  ])
  vi.mocked(api.getChanges).mockResolvedValue([change])
})
it('previews without applying and excludes simulated sources', async () => {
  render(
    <ProjectChanges
      projectId={1}
      busy={false}
      onBusy={vi.fn()}
      onUpdated={vi.fn()}
    />,
  )
  expect(await screen.findByText('Старосты')).toBeTruthy()
  expect(screen.getByText('Студенты')).toBeTruthy()
  expect(api.changeAction).not.toHaveBeenCalled()
  const checkboxes = screen.getAllByRole('checkbox') as HTMLInputElement[]
  expect(checkboxes[0].disabled).toBe(false)
  expect(checkboxes[1].disabled).toBe(true)
})
it('shows stale-version error and leaves proposal pending', async () => {
  vi.mocked(api.changeAction).mockRejectedValue(
    new Error('Проект изменился. Пересчитайте предложение.'),
  )
  render(
    <ProjectChanges
      projectId={1}
      busy={false}
      onBusy={vi.fn()}
      onUpdated={vi.fn()}
    />,
  )
  fireEvent.click(await screen.findByText('Принять весь пакет'))
  expect(await screen.findByRole('alert')).toBeTruthy()
  expect(screen.getByText(/Ожидает решения/)).toBeTruthy()
})
it('refreshes project only after explicit acceptance and offers undo', async () => {
  const updated = vi.fn().mockResolvedValue(undefined)
  vi.mocked(api.changeAction).mockResolvedValue({
    ...change,
    status: 'applied',
  })
  render(
    <ProjectChanges
      projectId={1}
      busy={false}
      onBusy={vi.fn()}
      onUpdated={updated}
    />,
  )
  fireEvent.click(await screen.findByText('Принять весь пакет'))
  await waitFor(() => expect(updated).toHaveBeenCalledOnce())
  expect(await screen.findByText('Отменить применение')).toBeTruthy()
  expect(api.changeAction).toHaveBeenCalledWith(1, 1, 'apply')
})

it('renders USM steps/stories and backlog acceptance criteria in diff preview', async () => {
  vi.mocked(api.getChanges).mockResolvedValue([
    {
      id: 2,
      status: 'pending',
      summary: 'Обновить USM и бэклог',
      base_revision: 4,
      changes: [
        {
          artifact_type: 'usm',
          before: { activities: [] },
          after: {
            activities: [
              {
                id: 'a1',
                title: 'Бронирование',
                steps: [
                  {
                    id: 's1',
                    title: 'Оформляет заявку',
                    stories: [{ id: 'st4', title: 'Групповая заявка', release: 1 }],
                  },
                ],
              },
            ],
          },
          reason: 'По интервью',
          citations: [{ source_id: 1, quote: 'Бронирую для группы' }],
        },
        {
          artifact_type: 'backlog',
          before: { items: [] },
          after: {
            items: [
              {
                id: 'b2',
                title: 'Групповая заявка',
                acceptance_criteria: ['Староста отправляет одну заявку'],
              },
            ],
          },
          reason: 'Новая задача',
          citations: [{ source_id: 1, quote: 'Бронирую для группы' }],
        },
      ],
    },
  ])
  render(
    <ProjectChanges
      projectId={1}
      busy={false}
      onBusy={vi.fn()}
      onUpdated={vi.fn()}
    />,
  )
  expect(await screen.findByText('Оформляет заявку')).toBeTruthy()
  expect(screen.getAllByText(/Групповая заявка/)).toHaveLength(2)
  expect(screen.getByText('Релиз 1')).toBeTruthy()
  expect(screen.getByText(/Староста отправляет одну заявку/)).toBeTruthy()
})
