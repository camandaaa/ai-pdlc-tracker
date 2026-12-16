import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TeamModal } from './TeamModal'
import { TeamProgressPanel } from './TeamProgressPanel'
import { buildProjectReportMarkdown } from '../exportReport'
import type { Project } from '../api/types'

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

describe('Ceremonies, TeamModal, and Report Export', () => {
  it('renders TeamProgressPanel metrics, triggers quick prompt and updates task status', () => {
    const onQuickPrompt = vi.fn()
    const onUpdateOther = vi.fn().mockResolvedValue(undefined)

    render(
      <TeamProgressPanel
        project={sampleProject}
        ceremony="daily"
        onQuickPrompt={onQuickPrompt}
        onUpdateOther={onUpdateOther}
      />,
    )

    expect(screen.getByText('Daily · Синхронизация')).toBeTruthy()
    expect(screen.getByText('Done SP: 3/8')).toBeTruthy()
    expect(screen.getByText(/Риск ревью: задачи ИИ-агента без владельца — b1/)).toBeTruthy()

    fireEvent.click(screen.getByText('Начать Daily по спринту'))
    expect(onQuickPrompt).toHaveBeenCalledOnce()

    fireEvent.change(screen.getByLabelText('Статус на церемонии Форма заявки'), {
      target: { value: 'done' },
    })
    expect(onUpdateOther).toHaveBeenCalledWith('backlog', {
      items: [
        expect.objectContaining({ id: 'b1', status: 'done' }),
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
      { name: 'Никита', role: 'Backend' },
      { name: 'Аня', role: 'PM' },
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
    )
    expect(md).toContain('# Проект «Бронирование оборудования»')
    expect(md).toContain('## Сводка готовности этапов PDLC')
    expect(md).toContain('| ИКР | Готов по критериям |')
    expect(md).toContain('| Цели SMARTER | ⚠ Пропущен без полной готовности |')
    expect(md).toContain('## 6. Бэклог продукта')
    expect(md).toContain('| b1 | Форма заявки | must | ИИ-агент |')
    expect(md).toContain('## 8. Принятые пересмотры проекта')
    expect(md).toContain('«Бронирую для группы»')
  })
})
