import { waitFor, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { UsmView } from './UsmView'
import type { UsmArtifact } from '../../api/types'

const sample: UsmArtifact = {
  mvp_release: 1,
  activities: [
    {
      id: 'a1',
      title: 'Поиск аудитории',
      steps: [
        {
          id: 's1',
          title: 'Открывает расписание',
          stories: [
            { id: 'st1', title: 'Видит ближайшую пару', release: 1 },
            { id: 'st2', title: 'Выбирает другую дату', release: 2 },
          ],
        },
        {
          id: 's2',
          title: 'Находит этаж',
          stories: [{ id: 'st3', title: 'Видит ориентир от входа', release: 2 }],
        },
      ],
    },
  ],
}

describe('UsmView', () => {
  it('renders 2D map, MVP divider, and highlights missing MVP step', () => {
    render(<UsmView artifact={sample} />)
    expect(screen.getByText('Поиск аудитории')).toBeTruthy()
    expect(screen.getByText('Открывает расписание')).toBeTruthy()
    expect(screen.getByText('Видит ближайшую пару')).toBeTruthy()
    expect(screen.getByText(/Пробел в MVP.*Находит этаж/)).toBeTruthy()
    expect(screen.getByText(/Линия MVP/)).toBeTruthy()
  })

  it('moves story between releases and changes MVP release line', () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined)
    render(<UsmView artifact={sample} onUpdate={onUpdate} />)

    fireEvent.click(
      screen.getByLabelText('Поднять историю Видит ориентир от входа в более ранний релиз'),
    )
    expect(onUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        mvp_release: 1,
        activities: [
          expect.objectContaining({
            steps: [
              expect.anything(),
              expect.objectContaining({
                id: 's2',
                stories: [{ id: 'st3', title: 'Видит ориентир от входа', release: 1 }],
              }),
            ],
          }),
        ],
      }),
    )

    fireEvent.change(screen.getByLabelText('Релиз MVP'), { target: { value: '2' } })
    expect(onUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ mvp_release: 2 }))
  })

  it('opens and closes fullscreen board modal', () => {
    render(<UsmView artifact={sample} />)
    fireEvent.click(screen.getByText('Развернуть карту ⤢'))
    expect(screen.getByRole('dialog', { name: 'User Story Map — полный экран' })).toBeTruthy()
    expect(screen.getAllByRole('table')).toHaveLength(1)
    fireEvent.click(screen.getByText('Закрыть ✕'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

it('moves across steps and releases immediately and rolls back a failed save', async () => {
  let fail!: () => void
  const onUpdate = () => new Promise<void>((_, reject) => { fail = reject })
  render(<UsmView artifact={sample} onUpdate={onUpdate} />)
  const story = () => screen.getByText('Видит ближайшую пару').closest('td')
  const original = story()
  const destination = screen.getByText('Видит ориентир от входа').closest('td')!
  const card = screen.getByText('Видит ближайшую пару').closest('[role="button"]')!
  vi.spyOn(destination, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 100, 200, 200))
  // jsdom 26 lacks PointerEvent. Keep real dnd-kit sensors and supply the primary pointer.
  function pointer(type: string, pos: number) {
    return Object.assign(new MouseEvent(type, { bubbles: true, clientX: pos, clientY: pos }), {
      pointerId: 1, isPrimary: true,
    })
  }
  fireEvent(card, pointer('pointerdown', 1))
  fireEvent(document, pointer('pointermove', 30))
  fireEvent(document, pointer('pointermove', 140))
  fireEvent(document, pointer('pointerup', 140))
  await waitFor(() => expect(story()).toBe(destination))
  fail()
  expect(await screen.findByRole('alert')).toBeTruthy()
  expect(story()).toBe(original)
  // Let dnd-kit PointerSensor's 50ms document click-suppressor detach before subsequent tests
  await new Promise((resolve) => setTimeout(resolve, 60))
})

it('renames and deletes steps and activities inline', async () => {
  const onUpdate = vi.fn().mockResolvedValue(undefined)
  render(<UsmView artifact={sample} onUpdate={onUpdate} />)

  // Rename step s1
  fireEvent.click(screen.getByLabelText('Переименовать шаг Открывает расписание'))
  fireEvent.change(screen.getByLabelText('Новое название шага s1'), {
    target: { value: 'Проверяет пары на сегодня' },
  })
  fireEvent.click(screen.getByLabelText('Сохранить название шага s1'))
  await waitFor(() =>
    expect(onUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        activities: [
          expect.objectContaining({
            steps: expect.arrayContaining([
              expect.objectContaining({ id: 's1', title: 'Проверяет пары на сегодня' }),
            ]),
          }),
        ],
      }),
    ),
  )

  // Delete step s2
  fireEvent.click(screen.getByLabelText('Удалить шаг Находит этаж'))
  await waitFor(() =>
    expect(onUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        activities: [
          expect.objectContaining({
            steps: [expect.objectContaining({ id: 's1' })],
          }),
        ],
      }),
    ),
  )

  // Rename activity a1
  fireEvent.click(screen.getByLabelText('Переименовать активность Поиск аудитории'))
  fireEvent.change(screen.getByLabelText('Новое название активности a1'), {
    target: { value: 'Навигация по корпусу' },
  })
  fireEvent.click(screen.getByLabelText('Сохранить название активности a1'))
  await waitFor(() =>
    expect(onUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        activities: [expect.objectContaining({ id: 'a1', title: 'Навигация по корпусу' })],
      }),
    ),
  )

  // Delete activity a1
  fireEvent.click(screen.getByLabelText('Удалить активность Навигация по корпусу'))
  await waitFor(() =>
    expect(onUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ activities: [] })),
  )
})
