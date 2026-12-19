import { describe, expect, it, vi } from 'vitest'
import type { TaskDto } from '../../types/backend'
import { saveEditedTask } from './task-edit-persistence'

const baseTask: TaskDto = {
  id: 42,
  milestoneId: 5,
  parentTaskId: null,
  title: 'Thiết kế API',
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
  concurrencyToken: 'tok-v1',
  assignees: [],
  dependencies: [],
  sprintId: 10,
  storyPoints: 3,
  labels: ['backend'],
  taskCategory: 'Backend',
  disciplineSubStatus: 'CODING',
  handoffFlag: 'NONE',
}

describe('saveEditedTask (T08 7-field token chaining)', () => {
  it('calls only updateTask when none of the 7 extended fields changed', async () => {
    const updateTask = vi.fn().mockResolvedValue({ ...baseTask, title: 'Tên mới', concurrencyToken: 'tok-v2' })
    const saveTaskBoard = vi.fn()
    const updateTaskTaxonomy = vi.fn()
    const replaceTaskCriteria = vi.fn()

    const result = await saveEditedTask(
      baseTask,
      {
        milestoneId: 5,
        parentTaskId: null,
        title: 'Tên mới',
        description: 'Mô tả ban đầu',
        priority: 'HIGH',
        startAt: baseTask.startAt,
        dueAt: baseTask.dueAt,
        sprintId: 10,
        storyPoints: 3,
        labels: ['backend'],
        taskCategory: 'Backend',
        disciplineSubStatus: 'CODING',
        handoffFlag: 'NONE',
      },
      { updateTask, saveTaskBoard, updateTaskTaxonomy, replaceTaskCriteria },
    )

    expect(updateTask).toHaveBeenCalledTimes(1)
    expect(saveTaskBoard).not.toHaveBeenCalled()
    expect(updateTaskTaxonomy).not.toHaveBeenCalled()
    expect(replaceTaskCriteria).not.toHaveBeenCalled()
    expect(result.concurrencyToken).toBe('tok-v2')
  })

  it('chains fresh concurrencyTokens across updateTask -> saveTaskBoard -> updateTaskTaxonomy -> replaceTaskCriteria when BE 571f3668 drops extended fields', async () => {
    // Simulate BE 571f3668: PUT /tasks/:id updates base fields + rotates token, leaving extended fields untouched.
    const updateTask = vi.fn().mockResolvedValue({
      ...baseTask,
      title: 'Cập nhật toàn bộ 7 trường',
      concurrencyToken: 'tok-v2',
    })
    const saveTaskBoard = vi.fn().mockResolvedValue({
      ...baseTask,
      title: 'Cập nhật toàn bộ 7 trường',
      sprintId: 12,
      storyPoints: 8,
      labels: ['backend', 'urgent'],
      concurrencyToken: 'tok-v3',
    })
    const updateTaskTaxonomy = vi.fn().mockResolvedValue({
      taskId: 42,
      taskCategory: 'Integration/External API',
      disciplineSubStatus: 'PR_OPENED',
      handoffFlag: 'WAITING_FOR_MKT',
      handoffFlaggedAt: '2026-11-05T10:00:00Z',
      labels: ['backend', 'urgent'],
      concurrencyToken: 'tok-v4',
    })
    const replaceTaskCriteria = vi.fn().mockResolvedValue({
      taskId: 42,
      totalCount: 2,
      completedCount: 0,
      canManage: true,
      canToggle: true,
      items: [],
    })

    const result = await saveEditedTask(
      baseTask,
      {
        milestoneId: 5,
        parentTaskId: null,
        title: 'Cập nhật toàn bộ 7 trường',
        description: 'Mô tả mới',
        priority: 'HIGH',
        startAt: baseTask.startAt,
        dueAt: baseTask.dueAt,
        sprintId: 12,
        storyPoints: 8,
        labels: ['urgent', 'backend'],
        taskCategory: 'Integration/External API',
        disciplineSubStatus: 'PR_OPENED',
        handoffFlag: 'WAITING_FOR_MKT',
        initialCriteria: ['Có unit test', 'Có tài liệu Swagger'],
      },
      { updateTask, saveTaskBoard, updateTaskTaxonomy, replaceTaskCriteria },
    )

    expect(updateTask).toHaveBeenCalledWith(42, expect.objectContaining({
      title: 'Cập nhật toàn bộ 7 trường',
      concurrencyToken: 'tok-v1',
    }))
    expect(saveTaskBoard).toHaveBeenCalledWith(42, {
      sprintId: 12,
      storyPoints: 8,
      labels: ['backend', 'urgent'],
      concurrencyToken: 'tok-v2',
    })
    expect(updateTaskTaxonomy).toHaveBeenCalledWith(42, {
      taskCategory: 'Integration/External API',
      disciplineSubStatus: 'PR_OPENED',
      handoffFlag: 'WAITING_FOR_MKT',
      concurrencyToken: 'tok-v3',
    })
    expect(replaceTaskCriteria).toHaveBeenCalledWith(42, [
      { title: 'Có unit test' },
      { title: 'Có tài liệu Swagger' },
    ])
    expect(result.concurrencyToken).toBe('tok-v4')
    expect(result.sprintId).toBe(12)
    expect(result.storyPoints).toBe(8)
    expect(result.taskCategory).toBe('Integration/External API')
    expect(result.handoffFlag).toBe('WAITING_FOR_MKT')
  })

  it('skips redundant board/taxonomy calls when a future BE already persists them on PUT /tasks/:id', async () => {
    const updateTask = vi.fn().mockResolvedValue({
      ...baseTask,
      sprintId: 12,
      storyPoints: 5,
      labels: ['api'],
      taskCategory: 'Frontend',
      disciplineSubStatus: 'QA_TESTING',
      handoffFlag: 'WAITING_FOR_IT',
      concurrencyToken: 'tok-unified',
    })
    const saveTaskBoard = vi.fn()
    const updateTaskTaxonomy = vi.fn()

    const result = await saveEditedTask(
      baseTask,
      {
        milestoneId: 5,
        parentTaskId: null,
        title: baseTask.title,
        description: baseTask.description,
        priority: baseTask.priority,
        startAt: baseTask.startAt,
        dueAt: baseTask.dueAt,
        sprintId: 12,
        storyPoints: 5,
        labels: ['api'],
        taskCategory: 'Frontend',
        disciplineSubStatus: 'QA_TESTING',
        handoffFlag: 'WAITING_FOR_IT',
      },
      { updateTask, saveTaskBoard, updateTaskTaxonomy },
    )

    expect(updateTask).toHaveBeenCalledTimes(1)
    expect(saveTaskBoard).not.toHaveBeenCalled()
    expect(updateTaskTaxonomy).not.toHaveBeenCalled()
    expect(result.concurrencyToken).toBe('tok-unified')
  })

  it('reports latest concurrencyToken via onTaskProgress before throwing on partial save failure so retry avoids 409', async () => {
    let latestObserved: TaskDto = baseTask
    const updateTask = vi.fn()
      .mockResolvedValueOnce({ ...baseTask, title: 'Tiêu đề mới', concurrencyToken: 'tok-v2' })
      .mockResolvedValueOnce({ ...baseTask, title: 'Tiêu đề mới', concurrencyToken: 'tok-v3' })
    const saveTaskBoard = vi.fn()
      .mockRejectedValueOnce(new Error('Network glitch on board step'))
      .mockResolvedValueOnce({ ...baseTask, title: 'Tiêu đề mới', sprintId: 12, storyPoints: 8, labels: ['backend'], concurrencyToken: 'tok-v4' })

    const draft = {
      milestoneId: 5,
      parentTaskId: null,
      title: 'Tiêu đề mới',
      description: baseTask.description,
      priority: baseTask.priority,
      startAt: baseTask.startAt,
      dueAt: baseTask.dueAt,
      sprintId: 12,
      storyPoints: 8,
      labels: ['backend'],
    }

    await expect(
      saveEditedTask(latestObserved, draft, {
        updateTask,
        saveTaskBoard,
        onTaskProgress: (next) => { latestObserved = next },
      }),
    ).rejects.toThrow('Network glitch on board step')

    expect(latestObserved.concurrencyToken).toBe('tok-v2')

    const retried = await saveEditedTask(latestObserved, draft, {
      updateTask,
      saveTaskBoard,
      onTaskProgress: (next) => { latestObserved = next },
    })

    expect(updateTask).toHaveBeenNthCalledWith(2, 42, expect.objectContaining({ concurrencyToken: 'tok-v2' }))
    expect(saveTaskBoard).toHaveBeenNthCalledWith(2, 42, expect.objectContaining({ concurrencyToken: 'tok-v3', sprintId: 12, storyPoints: 8 }))
    expect(retried.concurrencyToken).toBe('tok-v4')
  })

  it('rejects >20 acceptance criteria before issuing any mutation instead of silently truncating', async () => {
    const updateTask = vi.fn()
    const replaceTaskCriteria = vi.fn()
    const tooMany = Array.from({ length: 21 }, (_, idx) => `Tiêu chí ${idx + 1}`)

    await expect(
      saveEditedTask(
        baseTask,
        {
          milestoneId: 5,
          parentTaskId: null,
          title: baseTask.title,
          description: baseTask.description,
          priority: baseTask.priority,
          startAt: baseTask.startAt,
          dueAt: baseTask.dueAt,
          initialCriteria: tooMany,
        },
        { updateTask, replaceTaskCriteria },
      ),
    ).rejects.toThrow(/Tối đa 20 tiêu chí nghiệm thu/)

    expect(updateTask).not.toHaveBeenCalled()
    expect(replaceTaskCriteria).not.toHaveBeenCalled()
  })
})
