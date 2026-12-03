export type BackendTaskStatus =
  | 'TODO'
  | 'IN_PROGRESS'
  | 'BLOCKED'
  | 'IN_REVIEW'
  | 'DONE'
  | 'CANCELLED'

export type BackendTaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'

export interface TaskAssigneeDto {
  id: number
  taskId: number
  userId: number
  userFullName: string
  assignedBy: number
  assignedAt: string
}

export interface TaskDependencyDto {
  id: number
  taskId: number
  dependsOnTaskId: number
  dependencyType: string
  createdAt: string
}

export interface TaskStatusHistoryDto {
  id: number
  taskId: number
  oldStatus?: string | null
  newStatus: string
  changedBy: number
  changedByFullName: string
  reason?: string | null
  changedAt: string
}

export interface TaskDto {
  id: number
  milestoneId: number
  parentTaskId?: number | null
  title: string
  description?: string | null
  status: BackendTaskStatus | string
  priority?: BackendTaskPriority | string | null
  startAt?: string | null // ISO DateTime
  dueAt?: string | null   // ISO DateTime
  completedAt?: string | null
  createdBy: number
  createdByFullName: string
  createdAt: string
  updatedAt: string
  concurrencyToken?: string
  assignees: TaskAssigneeDto[]
  dependencies: TaskDependencyDto[]
  /** Jira-style fields; optional until the backend ships sprint support. Absent renders as backlog, no points, no labels. */
  sprintId?: number | null
  storyPoints?: number | null
  labels?: string[]
  taskCode?: string | null
  /** MAP-11: Blocker reason/timestamp and Review Gate core-task protection flags from BE TaskDto. */
  blockerReason?: string | null
  blockedSinceAt?: string | null
  isCoreGateTask?: boolean
  gateRequirementId?: number | null
  /** V4 5-axis task taxonomy & cross-discipline handoff fields. */
  taskCategory?: string | null
  disciplineSubStatus?: string | null
  handoffFlag?: string | null
  handoffFlaggedAt?: string | null
}

export type SprintStatus = 'PLANNED' | 'ACTIVE' | 'COMPLETED'

export interface SprintDto {
  id: number
  projectId: number
  name: string
  startAt: string
  endAt: string
  startedAt?: string | null
  completedAt?: string | null
  status: SprintStatus | string
  concurrencyToken: string
  canEdit: boolean
  canStart: boolean
  canComplete: boolean
}

export interface SprintCarryover {
  taskId: number
  targetSprintId?: number | null
  taskConcurrencyToken: string
}

export interface SprintBurndownPointDto {
  at: string
  scopePoints: number
  remainingPoints: number
  unestimatedTasks: number
}

export interface SprintBurndownDto {
  sprintId: number
  historyStartsAt?: string | null
  points: SprintBurndownPointDto[]
  complete: boolean
}

export interface OverdueBlockedTasksDto {
  overdueTasks: TaskDto[]
  blockedTasks: TaskDto[]
}

// Timeline & Gantt Backend Contracts
export interface TimelineTaskAssigneeDto {
  userId: number
  fullName: string
}

export interface TimelineTaskDependencyDto {
  dependsOnTaskId: number
  dependencyType: string
}

export interface TimelineTaskDto {
  id: number
  parentTaskId?: number | null
  title: string
  description?: string | null
  status: BackendTaskStatus | string
  priority?: BackendTaskPriority | string | null
  startAt?: string | null // ISO DateTime
  dueAt?: string | null   // ISO DateTime
  completedAt?: string | null
  assignees: TimelineTaskAssigneeDto[]
  dependencies: TimelineTaskDependencyDto[]
}

export interface TimelineMilestoneDto {
  id: number
  title: string
  description?: string | null
  startDate?: string | null // ISO DateOnly
  dueDate?: string | null   // ISO DateOnly
  status: string
  sortOrder: number
  progressPercentage: number
  tasks: TimelineTaskDto[]
}

export interface ProjectTimelineDataDto {
  projectId: number
  milestones: TimelineMilestoneDto[]
}

export interface ProjectProgressSummaryDto {
  projectId: number
  totalTasks: number
  doneTasks: number
  blockedTasks: number
  overdueTasks: number
  totalMilestones: number
  completedMilestones: number
  progressPercentage: number
}
