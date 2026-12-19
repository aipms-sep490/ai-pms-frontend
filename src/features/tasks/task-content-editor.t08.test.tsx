import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProjectTimelineDataDto, TaskDto } from '../../types/backend'

const mocks = vi.hoisted(() => ({
  getTaskCriteria: vi.fn(),
  listProjectLabels: vi.fn(),
  getProjectSprints: vi.fn(),
}))

vi.mock('./task-criteria-api', async (importOriginal) => ({
  ...await importOriginal<typeof import('./task-criteria-api')>(),
  getTaskCriteria: mocks.getTaskCriteria,
}))

vi.mock('../../services/api/project-labels.api', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../services/api/project-labels.api')>(),
  listProjectLabels: mocks.listProjectLabels,
}))

vi.mock('../../services/service-gateway', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../services/service-gateway')>()
  return {
    ...original,
    services: {
      ...original.services,
      task: {
        ...original.services.task,
        getProjectSprints: mocks.getProjectSprints,
      },
    },
  }
})

import { TaskContentEditor } from './pages/TaskDetailPage'

const sampleTask: TaskDto = {
  id: 88,
  milestoneId: 5,
  parentTaskId: null,
  title: 'Hoàn thiện API',
  description: 'Mô tả ban đầu',
  status: 'IN_PROGRESS',
  priority: 'MEDIUM',
  startAt: '2026-11-01T08:00:00Z',
  dueAt: '2026-11-10T17:00:00Z',
  completedAt: null,
  createdBy: 1,
  createdByFullName: 'Nguyễn An',
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-02T00:00:00Z',
  concurrencyToken: 'tok-1',
  assignees: [],
  dependencies: [],
  sprintId: 10,
  storyPoints: 3,
  labels: ['backend'],
  taskCategory: 'Backend',
  disciplineSubStatus: 'CODING',
  handoffFlag: 'NONE',
}

const sampleTimeline: ProjectTimelineDataDto = {
  projectId: 7,
  milestones: [
    {
      id: 5,
      projectId: 7,
      title: 'Mốc 2',
      description: '',
      status: 'IN_PROGRESS',
      orderIndex: 2,
      startDate: '2026-11-01',
      dueDate: '2026-11-20',
      weight: 25,
      taskCount: 1,
      completedTaskCount: 0,
      tasks: [sampleTask],
    } as unknown as ProjectTimelineDataDto['milestones'][number],
  ],
}

beforeEach(() => {
  mocks.listProjectLabels.mockResolvedValue([])
  mocks.getProjectSprints.mockResolvedValue({ items: [] })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('TaskContentEditor acceptance criteria safety (T08)', () => {
  it('keeps criteria textarea disabled while loading and when canManage is false', async () => {
    let resolveCriteria!: (value: unknown) => void
    mocks.getTaskCriteria.mockReturnValueOnce(new Promise((resolve) => { resolveCriteria = resolve }))
    const onSubmit = vi.fn().mockResolvedValue(true)

    render(
      <TaskContentEditor
        projectId={7}
        task={sampleTask}
        timeline={sampleTimeline}
        busy={false}
        onCancel={vi.fn()}
        onSubmit={onSubmit}
      />,
    )

    const textarea = screen.getByLabelText(/Tiêu chí nghiệm thu/) as HTMLTextAreaElement
    expect(textarea.disabled).toBe(true)

    resolveCriteria({
      taskId: 88,
      totalCount: 1,
      completedCount: 0,
      canManage: false,
      canToggle: true,
      items: [{ id: 1, taskId: 88, title: 'Đạt chuẩn OpenAPI', isCompleted: false, sortOrder: 0, completedAt: null, completedBy: null, completedByName: null }],
    })

    await waitFor(() => expect(textarea.value).toBe('Đạt chuẩn OpenAPI'))
    expect(textarea.disabled).toBe(true)
    expect(screen.getByText(/chỉ có quyền xem tiêu chí/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Lưu nội dung' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce())
    expect(onSubmit.mock.calls[0][0].initialCriteria).toBeUndefined()
  })

  it('locks criteria editing on load failure with retry, while allowing other fields to save safely', async () => {
    mocks.getTaskCriteria.mockRejectedValueOnce(new Error('503'))
    const onSubmit = vi.fn().mockResolvedValue(true)

    render(
      <TaskContentEditor
        projectId={7}
        task={sampleTask}
        timeline={sampleTimeline}
        busy={false}
        onCancel={vi.fn()}
        onSubmit={onSubmit}
      />,
    )

    expect(await screen.findByText(/tạm khóa mục này để tránh ghi đè/)).toBeTruthy()
    const textarea = screen.getByLabelText(/Tiêu chí nghiệm thu/) as HTMLTextAreaElement
    expect(textarea.disabled).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Lưu nội dung' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce())
    expect(onSubmit.mock.calls[0][0].initialCriteria).toBeUndefined()
  })

  it('rejects >20 criteria lines inline and preserves user draft without submitting', async () => {
    mocks.getTaskCriteria.mockResolvedValueOnce({
      taskId: 88,
      totalCount: 0,
      completedCount: 0,
      canManage: true,
      canToggle: true,
      items: [],
    })
    const onSubmit = vi.fn().mockResolvedValue(true)

    render(
      <TaskContentEditor
        projectId={7}
        task={sampleTask}
        timeline={sampleTimeline}
        busy={false}
        onCancel={vi.fn()}
        onSubmit={onSubmit}
      />,
    )

    const textarea = screen.getByLabelText(/Tiêu chí nghiệm thu/) as HTMLTextAreaElement
    await waitFor(() => expect(textarea.disabled).toBe(false))

    const twentyOneLines = Array.from({ length: 21 }, (_, idx) => `Tiêu chí ${idx + 1}`).join('\n')
    fireEvent.change(textarea, { target: { value: twentyOneLines } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu nội dung' }))

    expect((await screen.findByRole('alert')).textContent).toMatch(/Tối đa 20 tiêu chí nghiệm thu/)
    expect(onSubmit).not.toHaveBeenCalled()
    expect(textarea.value).toBe(twentyOneLines)
  })

  it('preserves isCompleted flags for unchanged criteria when appending a new criterion', async () => {
    mocks.getTaskCriteria.mockResolvedValueOnce({
      taskId: 88,
      totalCount: 2,
      completedCount: 1,
      canManage: true,
      canToggle: true,
      items: [
        { id: 1, taskId: 88, title: 'Đạt chuẩn OpenAPI', isCompleted: true, sortOrder: 0, completedAt: '2026-11-02T00:00:00Z', completedBy: 1, completedByName: 'Nguyễn An' },
        { id: 2, taskId: 88, title: 'Có unit test', isCompleted: false, sortOrder: 1, completedAt: null, completedBy: null, completedByName: null },
      ],
    })
    const onSubmit = vi.fn().mockResolvedValue(true)

    render(
      <TaskContentEditor
        projectId={7}
        task={sampleTask}
        timeline={sampleTimeline}
        busy={false}
        onCancel={vi.fn()}
        onSubmit={onSubmit}
      />,
    )

    const textarea = screen.getByLabelText(/Tiêu chí nghiệm thu/) as HTMLTextAreaElement
    await waitFor(() => expect(textarea.disabled).toBe(false))

    fireEvent.change(textarea, {
      target: { value: 'Đạt chuẩn OpenAPI\nCó unit test\nCó tài liệu triển khai' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu nội dung' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce())
    expect(onSubmit.mock.calls[0][0].initialCriteriaItems).toEqual([
      { title: 'Đạt chuẩn OpenAPI', isCompleted: true },
      { title: 'Có unit test', isCompleted: false },
      { title: 'Có tài liệu triển khai', isCompleted: false },
    ])
  })
})
