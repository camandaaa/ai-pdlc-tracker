import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Routes, Route, useNavigate } from 'react-router-dom'
import { Workspace } from './Workspace'
import { api } from '../api/client'
import type { ChatResponse, Message, Project } from '../api/types'
vi.mock('../api/client', () => ({
  api: {
    getProject: vi.fn(),
    getMessages: vi.fn(),
    chat: vi.fn(),
    nextStage: vi.fn(),
    gotoStage: vi.fn(),
    getSources: vi.fn(),
    getChanges: vi.fn(),
  },
}))
const project = (id = 1, stage = 'ikr'): Project => ({
  id,
  name: 'Проект ' + id,
  stage,
  substep: null,
  members: [],
  artifacts: {},
  stages: [
    { key: 'ikr', title: 'ИКР', status: 'current', substeps: [] },
    { key: 'goals', title: 'Цели', status: 'done', substeps: [] },
  ],
})
const reply = (text: string): ChatResponse => ({
  reply: text,
  stage: 'ikr',
  substep: null,
  artifact: null,
  ready_for_next: false,
  hint_level: 0,
})
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}
function OtherProject() {
  const navigate = useNavigate()
  return (
    <button onClick={() => navigate('/projects/2')}>
      Открыть другой проект
    </button>
  )
}
function mount() {
  render(
    <MemoryRouter initialEntries={['/projects/1']}>
      <OtherProject />
      <Routes>
        <Route path="/projects/:id" element={<Workspace />} />
      </Routes>
    </MemoryRouter>,
  )
}
async function send() {
  await waitFor(() =>
    expect(screen.queryByText('Загружаем историю…')).toBeNull(),
  )
  fireEvent.change(
    await screen.findByPlaceholderText('Сообщение (Enter — отправить)'),
    { target: { value: 'Помоги' } },
  )
  fireEvent.click(screen.getByText('Отправить'))
}
beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  vi.mocked(api.getProject).mockImplementation(async (id) => project(id))
  vi.mocked(api.getMessages).mockResolvedValue([])
  vi.mocked(api.getSources).mockResolvedValue([])
  vi.mocked(api.getChanges).mockResolvedValue([])
})
describe('Workspace request isolation', () => {
  it('locks stage navigation while a reply is pending', async () => {
    const pending = deferred<ChatResponse>()
    vi.mocked(api.chat).mockReturnValue(pending.promise)
    mount()
    await send()
    expect((screen.getByText('Дальше →') as HTMLButtonElement).disabled).toBe(
      true,
    )
    fireEvent.click(screen.getByText('Дальше →'))
    expect(api.nextStage).not.toHaveBeenCalled()
    await act(async () => pending.resolve(reply('Ответ в ИКР')))
    expect(await screen.findByText('Ответ в ИКР')).toBeTruthy()
    expect((screen.getByText('Дальше →') as HTMLButtonElement).disabled).toBe(
      false,
    )
  })
  it('ignores a late reply after opening another project', async () => {
    const pending = deferred<ChatResponse>()
    vi.mocked(api.chat).mockReturnValue(pending.promise)
    mount()
    await send()
    fireEvent.click(screen.getByText('Открыть другой проект'))
    await screen.findByText('Проект 2')
    await act(async () => pending.resolve(reply('Чужой ответ')))
    expect(screen.queryByText('Чужой ответ')).toBeNull()
  })
  it('ignores history from a stage already left', async () => {
    const pending = deferred<Message[]>()
    vi.mocked(api.getMessages).mockImplementation(async (_id, stage) =>
      stage === 'ikr' ? pending.promise : [],
    )
    vi.mocked(api.nextStage).mockResolvedValue(project(1, 'goals'))
    mount()
    fireEvent.click(await screen.findByText('Дальше →'))
    await screen.findByRole('heading', { name: 'Цели', level: 2 })
    await act(async () =>
      pending.resolve([
        {
          id: 1,
          stage: 'ikr',
          substep: null,
          role: 'assistant',
          content: 'Старая история',
          hint_level: 0,
        },
      ]),
    )
    expect(screen.queryByText('Старая история')).toBeNull()
  })
  it('does not send until initial history has loaded', async () => {
    const pending = deferred<Message[]>()
    vi.mocked(api.getMessages).mockReturnValue(pending.promise)
    mount()
    fireEvent.change(
      await screen.findByPlaceholderText('Сообщение (Enter — отправить)'),
      { target: { value: 'Вопрос' } },
    )
    fireEvent.click(screen.getByText('Отправить'))
    expect(api.chat).not.toHaveBeenCalled()
    await act(async () => pending.resolve([]))
    expect((screen.getByText('Отправить') as HTMLButtonElement).disabled).toBe(
      false,
    )
  })
  it('rejects a response with the wrong stage and retains the draft', async () => {
    vi.mocked(api.chat).mockResolvedValue({
      ...reply('Чужой этап'),
      stage: 'goals',
    })
    mount()
    await send()
    expect(await screen.findByText(/Этап проекта изменился/)).toBeTruthy()
    expect(screen.queryByText('Чужой этап')).toBeNull()
    expect(
      (
        screen.getByPlaceholderText(
          'Сообщение (Enter — отправить)',
        ) as HTMLTextAreaElement
      ).value,
    ).toBe('Помоги')
  })

  it('resizes chat and side panel via drag, keyboard, and double-click reset', async () => {
    mount()
    const sep = await screen.findByRole('separator', {
      name: 'Изменить ширину чата и панели задач',
    })
    expect(sep.getAttribute('aria-valuenow')).toBe('420')

    // Drag left by 100px -> right panel grows from 420 to 520
    fireEvent.mouseDown(sep, { clientX: 600 })
    fireEvent.mouseMove(window, { clientX: 500 })
    fireEvent.mouseUp(window)
    expect(sep.getAttribute('aria-valuenow')).toBe('520')
    expect(localStorage.getItem('sidePanelWidth')).toBe('520')

    // Keyboard ArrowRight shrinks right panel by 24px -> 496
    fireEvent.keyDown(sep, { key: 'ArrowRight' })
    expect(sep.getAttribute('aria-valuenow')).toBe('496')

    // Double-click resets back to default 420
    fireEvent.doubleClick(sep)
    expect(sep.getAttribute('aria-valuenow')).toBe('420')
    expect(localStorage.getItem('sidePanelWidth')).toBe('420')
  })
})
