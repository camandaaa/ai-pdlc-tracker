import { fireEvent, render, screen } from '@testing-library/react'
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
    fireEvent.click(screen.getByText('Закрыть ✕'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
