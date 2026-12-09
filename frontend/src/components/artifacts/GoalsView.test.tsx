import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { GoalsView } from './GoalsView'
import { mockApi } from '../../api/mock'
import type { GoalCriteria } from '../../api/types'

it('does not paint old unverified model flags green and offers SMARTER check button', () => {
  const onQuickPrompt = vi.fn()
  const criteria: GoalCriteria = {
    specific: true,
    measurable: true,
    achievable: true,
    relevant: true,
    time_bound: true,
    evaluated: true,
    reviewed: true,
  }
  render(
    <GoalsView
      artifact={{ goals: [{ text: 'Успех', criteria, comment: '' }] }}
      onQuickPrompt={onQuickPrompt}
    />,
  )
  expect(screen.getByText('0/7')).toBeTruthy()
  expect(
    screen.getByTitle('Specific — конкретная: нужна проверка').className,
  ).not.toContain('bg-emerald')
  fireEvent.click(screen.getByText('Проверить цели по SMARTER'))
  expect(onQuickPrompt).toHaveBeenCalledOnce()
})

it('mockApi.putArtifact persists artifacts inside project snapshot', async () => {
  const created = await mockApi.createProject({ name: 'Мок тест', members: [] })
  await mockApi.putArtifact(created.id, 'ikr', { problem: 'Очереди' })
  const reloaded = await mockApi.getProject(created.id)
  expect(reloaded.artifacts.ikr).toEqual({ problem: 'Очереди' })
})
