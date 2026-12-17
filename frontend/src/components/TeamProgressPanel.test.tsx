import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TeamModal } from './TeamModal'
import { TeamProgressPanel } from './TeamProgressPanel'
import { buildProjectReportMarkdown } from '../exportReport'
import type { Project, ProjectMetrics } from '../api/types'

const sampleProject: Project = {
  id: 1,
  name: 'Бронирование оборудования',
  stage: 'sprint',
  substep: null,
  members: [
    { id: 1, name: 'Никита', role: 'Backend' },
    { id: 2, name: 'Аня', role: 'PM' },
  ],
  stages: [
    { key: 'ikr', title: 'ИКР', status: 'done', substeps: [] },
    { key: 'goals', title: 'Цели SMARTER', status: 'done', substeps: [] },
    { key: 'canvas', title: 'Canvas', status: 'done', substeps: [] },
    { key: 'research', title: 'Исследование', status: 'done', substeps: [] },
    { key: 'usm', title: 'User Story Map', status: 'done', substeps: [] },
    { key: 'backlog', title: 'Бэклог', status: 'done', substeps: [] },
    { key: 'sprint', title: 'Спринт', status: 'current', substeps: [] },
  ],
  artifacts: {
    ikr: { problem: 'Очереди', ikr: 'Без очередей', idea: 'Бот' },
    backlog: {
      items: [
        {
          id: 'b1',
          title: 'Форма заявки',
          story_id: 'st1',
          priority: 'must',
          priority_reason: 'MVP',
          estimate: 5,
          assignee: '',
          executor: 'agent',
          executor_reason: 'Типовой UI',
          status: 'doing',
        },
        {
          id: 'b2',
          title: 'Пилот с 5 студентами',
          priority: 'must',
          priority_reason: 'Проверка цели',
          estimate: 3,
          assignee: 'Аня',
          executor: 'human',
          executor_reason: 'Живые тесты',
          status: 'done',
        },
      ],
    },
    sprint: {
      goal: 'Проверить сквозное бронирование к пятнице',
      item_ids: ['b1', 'b2'],
    },
  },
}

const sampleMetrics: ProjectMetrics = {
  current_sprint_number: 2,
  current_sprint: {
    goal: 'Проверить сквозное бронирование к пятнице',
    total: 2,
    todo: 0,
    doing: 1,
    done: 1,
    human_count: 1,
    agent_count: 1,
    unowned_agent_ids: ['b1'],
    has_estimates: true,
    done_estimate: 3,
    total_estimate: 8,
  },
  cycle_time: {
    completed_samples: [{ item_id: 'b2', title: 'Пилот с 5 студентами', hours: 4.5, from_doing: true }],
    median_hours: 4.5,
    in_progress_ages: [{ item_id: 'b1', title: 'Форма заявки', hours: 2.1 }],
    note: 'Медианный cycle time: 4.5 ч.',
  },
  burndown: {
    points: [
      { date: '2026-12-12', remaining_tasks: 2, done_tasks: 0, total_tasks: 2 },
      { date: '2026-12-13', remaining_tasks: 1, done_tasks: 1, total_tasks: 2 },
    ],
    has_enough_days: true,
    note: 'Динамика за 2 дн.',
  },
  velocity: {
    sprints: [
      {
        id: 1,
        number: 1,
        goal: 'Первый пилот',
        estimate_unit: 'SP',
        planned_count: 3,
        completed_count: 2,
        planned_estimate: 10,
        completed_estimate: 7,
        human_completed: 1,
        agent_completed: 1,
        closed_at: '2026-12-11T12:00:00Z',
      },
    ],
    trend_ready: false,
    note: 'Завершён 1 спринт — на одном спринте тренда velocity нет.',
  },
  retro_actions: {
    open_count: 1,
    done_count: 0,
    items: [
      {
        id: 10,
        sprint_number: 1,
        action: 'Выделить окно ревью PR в 18:00',
        owner: 'Никита',
        due_date: 'Спринт 2',
        effect_signal: 'PR проверяются за <= 1 день',
        status: 'open',
        outcome_note: '',
        created_at: '2026-12-11T12:00:00Z',
      },
    ],
  },
  status_events_count: 4,
}

describe('Ceremonies, TeamModal, and Report Export', () => {
  it('renders TeamProgressPanel real metrics, sessions, retro actions and updates task status', () => {
    const onQuickPrompt = vi.fn()
    const onUpdateOther = vi.fn().mockResolvedValue(undefined)
    const onCreateSession = vi.fn().mockResolvedValue(undefined)
    const onAddRetroAction = vi.fn().mockResolvedValue(undefined)

    render(
      <TeamProgressPanel
        project={sampleProject}
        ceremony="retro"
        metrics={sampleMetrics}
        sessions={[{ id: 7, ceremony: 'retro', title: 'Retro · 13.12 (Спринт 2)', created_at: '2026-12-13T10:00:00Z' }]}
        activeSessionId={7}
        onCreateSession={onCreateSession}
        onAddRetroAction={onAddRetroAction}
        onQuickPrompt={onQuickPrompt}
        onUpdateOther={onUpdateOther}
      />,
    )

    expect(screen.getByText('Retro · Анализ и улучшения')).toBeTruthy()
    expect(screen.getByText('Оценки (Done): 3/8')).toBeTruthy()
    expect(screen.getByText(/Cycle Time: медиана 4\.5 ч/)).toBeTruthy()
    expect(screen.getByText('WIP b1: 2.1 ч')).toBeTruthy()
    expect(screen.getByText('Выделить окно ревью PR в 18:00')).toBeTruthy()
    expect(screen.getByText(/Риск ревью: задачи ИИ-агента без владельца — b1/)).toBeTruthy()

    fireEvent.click(screen.getByText('+ Новая встреча'))
    expect(onCreateSession).toHaveBeenCalledOnce()

    fireEvent.click(screen.getByText('+ Зафиксировать'))
    fireEvent.change(screen.getByLabelText('Улучшение процесса'), {
      target: { value: 'Писать чек-лист приёмки до запуска агента' },
    })
    fireEvent.click(screen.getByText('Сохранить улучшение'))
    expect(onAddRetroAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'Писать чек-лист приёмки до запуска агента' }),
    )

    const status = screen.getByLabelText('Статус на церемонии Форма заявки')
    expect(status.querySelector('option[value="done"]')?.hasAttribute('disabled')).toBe(true)
    fireEvent.change(status, {
      target: { value: 'todo' },
    })
    expect(onUpdateOther).toHaveBeenCalledWith('backlog', {
      items: [
        expect.objectContaining({ id: 'b1', status: 'todo' }),
        expect.objectContaining({ id: 'b2', status: 'done' }),
      ],
    })
  })

  it('edits and saves team members in TeamModal', () => {
    const onSave = vi.fn().mockResolvedValue(undefined)
    const onClose = vi.fn()
    render(<TeamModal members={sampleProject.members} onSave={onSave} onClose={onClose} />)

    fireEvent.click(screen.getByText('+ Добавить участника'))
    fireEvent.change(screen.getByLabelText('Имя участника 3'), { target: { value: 'Паша' } })
    fireEvent.change(screen.getByLabelText('Роль участника 3'), { target: { value: 'Frontend' } })
    fireEvent.click(screen.getByText('Сохранить команду'))

    expect(onSave).toHaveBeenCalledWith([
      { id: 1, name: 'Никита', role: 'Backend' },
      { id: 2, name: 'Аня', role: 'PM' },
      { name: 'Паша', role: 'Frontend' },
    ])
  })

  it('exports full Markdown report with team, artifacts, and applied changes', () => {
    const md = buildProjectReportMarkdown(
      sampleProject,
      [{ id: 1, title: 'P01', text: 'Бронирую для группы', kind: 'real' }],
      [
        {
          id: 1,
          status: 'applied',
          summary: 'Уточнили групповой сценарий',
          base_revision: 1,
          changes: [
            {
              artifact_type: 'canvas',
              before: {},
              after: { audience: 'Старосты' },
              reason: 'Из интервью P01',
              citations: [{ source_id: 1, quote: 'Бронирую для группы' }],
            },
          ],
        },
      ],
      sampleMetrics,
    )
    expect(md).toContain('# Проект «Бронирование оборудования»')
    expect(md).toContain('## Сводка готовности этапов PDLC')
    expect(md).toContain('| ИКР | Готов по критериям |')
    expect(md).toContain('| Цели SMARTER | ⚠ Пропущен без полной готовности |')
    expect(md).toContain('## 6. Бэклог продукта')
    expect(md).toContain('| b1 | Форма заявки | must | ИИ-агент |')
    expect(md).toContain('## 8. Принятые пересмотры проекта')
    expect(md).toContain('«Бронирую для группы»')
    expect(md).toContain('## 9. История спринтов и улучшения Retro')
    expect(md).toContain('Выделить окно ревью PR в 18:00')
  })
})
