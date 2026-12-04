import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { GoalsView } from './GoalsView'
import type { GoalCriteria } from '../../api/types'
it('does not paint old unverified model flags green', () => {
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
    />,
  )
  expect(screen.getByText('0/7')).toBeTruthy()
  expect(
    screen.getByTitle('Specific — конкретная: нужна проверка').className,
  ).not.toContain('bg-emerald')
})
