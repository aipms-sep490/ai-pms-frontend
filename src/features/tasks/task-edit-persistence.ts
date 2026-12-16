import {
  saveTaskBoard as directSaveTaskBoard,
  type SaveTaskBoardPayload,
  type UpdateTaskPayload,
} from '../../services/api/tasks.api'
import {
  updateTaskTaxonomy as directUpdateTaskTaxonomy,
  type UpdateTaskTaxonomyRequest,
} from '../../services/api/project-labels.api'
import { services } from '../../services/service-gateway'
import type { TaskDto } from '../../types/backend'
import { replaceTaskCriteria as directReplaceTaskCriteria } from './task-criteria-api'

export const MAX_TASK_CRITERIA_ITEMS = 20

export type TaskEditPayload = Omit<UpdateTaskPayload, 'concurrencyToken'> & {
  /** Optional acceptance criteria entries carrying existing completion states for unchanged items. */
  initialCriteriaItems?: Array<{ title: string; isCompleted?: boolean }>
}

export interface SaveEditedTaskDeps {
  updateTask?: (id: number, payload: UpdateTaskPayload) => Promise<TaskDto>
  saveTaskBoard?: (taskId: number, payload: SaveTaskBoardPayload) => Promise<TaskDto>
  updateTaskTaxonomy?: (taskId: number, payload: UpdateTaskTaxonomyRequest) => Promise<{
    taskId: number
    taskCategory: string
    disciplineSubStatus?: string | null
    handoffFlag: string
    handoffFlaggedAt?: string | null
    labels: string[]
    concurrencyToken: string
  }>
  replaceTaskCriteria?: (taskId: number, items: Array<{ title: string; isCompleted?: boolean }>) => Promise<unknown>
  /** Called immediately after each committed step so callers retain the freshest concurrencyToken on partial failures. */
  onTaskProgress?: (latestTask: TaskDto) => void
}

function normalizeLabels(labels?: readonly string[] | null): string[] {
  if (!labels) return []
  return Array.from(
    new Set(
      labels
        .map((label) => label.trim().toLowerCase())
        .filter((label) => label.length > 0),
    ),
  ).sort()
}

function labelsEqual(a?: readonly string[] | null, b?: readonly string[] | null): boolean {
  const left = normalizeLabels(a)
  const right = normalizeLabels(b)
  if (left.length !== right.length) return false
  return left.every((value, idx) => value === right[idx])
}

function normalizeNullableString(value?: string | null): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

function normalizeHandoff(value?: string | null): string {
  const trimmed = value?.trim().toUpperCase()
  return trimmed || 'NONE'
}

/**
 * Expand-safe 7-field task edit persistence (T08):
 * 1. Calls PUT /tasks/:id with the base payload + current concurrencyToken.
 * 2. If sprintId / storyPoints / labels changed and weren't already persisted by PUT /tasks/:id,
 *    chains PUT /tasks/:id/board using the fresh concurrencyToken from step 1.
 * 3. If taskCategory / disciplineSubStatus / handoffFlag changed and weren't already persisted,
 *    chains PATCH /tasks/:id/taxonomy using the freshest concurrencyToken.
 * 4. If initialCriteria was explicitly edited, syncs acceptance criteria via PUT /tasks/:id/criteria.
 */
export async function saveEditedTask(
  originalTask: TaskDto,
  payload: TaskEditPayload,
  deps: SaveEditedTaskDeps = {},
): Promise<TaskDto> {
  const initialToken = originalTask.concurrencyToken
  if (!initialToken) {
    throw new Error('Thiếu mã đồng bộ phiên bản công việc (concurrencyToken).')
  }

  let normalizedCriteriaItems: Array<{ title: string; isCompleted?: boolean }> | undefined
  if (payload.initialCriteriaItems !== undefined) {
    normalizedCriteriaItems = payload.initialCriteriaItems
      .map((item) => ({
        title: item.title.trim(),
        ...(item.isCompleted !== undefined ? { isCompleted: Boolean(item.isCompleted) } : {}),
      }))
      .filter((item) => item.title.length > 0)
  } else if (payload.initialCriteria !== undefined) {
    normalizedCriteriaItems = payload.initialCriteria
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((title) => ({ title }))
  }
  if (normalizedCriteriaItems && normalizedCriteriaItems.length > MAX_TASK_CRITERIA_ITEMS) {
    throw new Error(
      `Tối đa ${MAX_TASK_CRITERIA_ITEMS} tiêu chí nghiệm thu cho mỗi công việc (hiện có ${normalizedCriteriaItems.length} dòng). Vui lòng rút gọn trước khi lưu.`,
    )
  }

  const updateTaskFn = deps.updateTask ?? services.task.updateTask
  const saveTaskBoardFn = deps.saveTaskBoard ?? services.task.saveTaskBoard ?? directSaveTaskBoard
  const updateTaskTaxonomyFn = deps.updateTaskTaxonomy ?? directUpdateTaskTaxonomy
  const replaceTaskCriteriaFn = deps.replaceTaskCriteria ?? directReplaceTaskCriteria

  const { initialCriteriaItems: _ignoredCriteriaItems, ...baseTaskPayload } = payload
  void _ignoredCriteriaItems

  // 1. Base task update (also forwards extended fields for forward compatibility when BE unifies PUT /tasks/:id)
  const baseUpdated = await updateTaskFn(originalTask.id, {
    ...baseTaskPayload,
    concurrencyToken: initialToken,
  })
  let latestTask: TaskDto = baseUpdated ? { ...originalTask, ...baseUpdated } : originalTask
  let currentToken = baseUpdated?.concurrencyToken ?? initialToken
  deps.onTaskProgress?.({ ...latestTask, concurrencyToken: currentToken })

  // 2. Check board fields: sprintId, storyPoints, labels
  const nextSprintId = payload.sprintId !== undefined ? (payload.sprintId ?? null) : (originalTask.sprintId ?? null)
  const nextStoryPoints = payload.storyPoints !== undefined ? (payload.storyPoints ?? null) : (originalTask.storyPoints ?? null)
  const nextLabels = payload.labels !== undefined ? normalizeLabels(payload.labels) : normalizeLabels(originalTask.labels)

  const sprintChanged = payload.sprintId !== undefined && (originalTask.sprintId ?? null) !== nextSprintId
  const pointsChanged = payload.storyPoints !== undefined && (originalTask.storyPoints ?? null) !== nextStoryPoints
  const labelsChanged = payload.labels !== undefined && !labelsEqual(originalTask.labels, nextLabels)

  const basePersistedSprint = baseUpdated != null
    && Object.prototype.hasOwnProperty.call(baseUpdated, 'sprintId')
    && (baseUpdated.sprintId ?? null) === nextSprintId
  const basePersistedPoints = baseUpdated != null
    && Object.prototype.hasOwnProperty.call(baseUpdated, 'storyPoints')
    && (baseUpdated.storyPoints ?? null) === nextStoryPoints
  const basePersistedLabels = baseUpdated != null
    && Object.prototype.hasOwnProperty.call(baseUpdated, 'labels')
    && labelsEqual(baseUpdated.labels, nextLabels)

  const needsBoardSync =
    (sprintChanged && !basePersistedSprint)
    || (pointsChanged && !basePersistedPoints)
    || (labelsChanged && !basePersistedLabels)

  if (needsBoardSync) {
    const boardUpdated = await saveTaskBoardFn(originalTask.id, {
      sprintId: nextSprintId,
      storyPoints: nextStoryPoints,
      labels: nextLabels,
      concurrencyToken: currentToken,
    })
    if (boardUpdated) {
      latestTask = { ...latestTask, ...boardUpdated }
      currentToken = boardUpdated.concurrencyToken ?? currentToken
      deps.onTaskProgress?.({ ...latestTask, concurrencyToken: currentToken })
    }
  }

  // 3. Check taxonomy fields: taskCategory, disciplineSubStatus, handoffFlag
  const nextCategory = payload.taskCategory !== undefined
    ? normalizeNullableString(payload.taskCategory)
    : normalizeNullableString(originalTask.taskCategory)
  const nextSubStatus = payload.disciplineSubStatus !== undefined
    ? normalizeNullableString(payload.disciplineSubStatus)
    : normalizeNullableString(originalTask.disciplineSubStatus)
  const nextHandoff = payload.handoffFlag !== undefined
    ? normalizeHandoff(payload.handoffFlag)
    : normalizeHandoff(originalTask.handoffFlag)

  const categoryChanged = payload.taskCategory !== undefined
    && normalizeNullableString(originalTask.taskCategory) !== nextCategory
  const subStatusChanged = payload.disciplineSubStatus !== undefined
    && normalizeNullableString(originalTask.disciplineSubStatus) !== nextSubStatus
  const handoffChanged = payload.handoffFlag !== undefined
    && normalizeHandoff(originalTask.handoffFlag) !== nextHandoff

  const basePersistedCategory = baseUpdated != null
    && Object.prototype.hasOwnProperty.call(baseUpdated, 'taskCategory')
    && normalizeNullableString(baseUpdated.taskCategory) === nextCategory
  const basePersistedSubStatus = baseUpdated != null
    && Object.prototype.hasOwnProperty.call(baseUpdated, 'disciplineSubStatus')
    && normalizeNullableString(baseUpdated.disciplineSubStatus) === nextSubStatus
  const basePersistedHandoff = baseUpdated != null
    && Object.prototype.hasOwnProperty.call(baseUpdated, 'handoffFlag')
    && normalizeHandoff(baseUpdated.handoffFlag) === nextHandoff

  const needsTaxonomySync =
    (categoryChanged && !basePersistedCategory)
    || (subStatusChanged && !basePersistedSubStatus)
    || (handoffChanged && !basePersistedHandoff)

  if (needsTaxonomySync) {
    const taxonomyUpdated = await updateTaskTaxonomyFn(originalTask.id, {
      ...(categoryChanged ? { taskCategory: nextCategory } : {}),
      ...(subStatusChanged ? { disciplineSubStatus: nextSubStatus } : {}),
      ...(handoffChanged ? { handoffFlag: nextHandoff } : {}),
      concurrencyToken: currentToken,
    })
    if (taxonomyUpdated) {
      latestTask = {
        ...latestTask,
        taskCategory: taxonomyUpdated.taskCategory,
        disciplineSubStatus: taxonomyUpdated.disciplineSubStatus ?? null,
        handoffFlag: taxonomyUpdated.handoffFlag,
        handoffFlaggedAt: taxonomyUpdated.handoffFlaggedAt ?? null,
        concurrencyToken: taxonomyUpdated.concurrencyToken,
      }
      currentToken = taxonomyUpdated.concurrencyToken
      deps.onTaskProgress?.({ ...latestTask, concurrencyToken: currentToken })
    }
  }

  // 4. Sync acceptance criteria when explicitly edited (preserving existing completion states)
  if (normalizedCriteriaItems !== undefined) {
    await replaceTaskCriteriaFn(originalTask.id, normalizedCriteriaItems)
  }

  return { ...latestTask, concurrencyToken: currentToken }
}
