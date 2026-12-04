import { describe, it, expect } from 'vitest'
import {
  mapGanttTimeline,
  calculateSemesterWeek,
  calculateDurationWeeks,
  calculateDurationDays,
  computeCriticalPath,
} from '../gantt.mapper'
import type {
  ProjectTimelineDataDto,
  ProjectProgressSummaryDto,
  OverdueBlockedTasksDto,
} from '../../../../types/backend'

describe('gantt.mapper', () => {
  describe('week and duration calculations', () => {
    const semesterStart = '2026-08-15'

    it('calculates semester week accurately', () => {
      // 2026-08-15 is day 0 -> week 1
      expect(calculateSemesterWeek('2026-08-15', semesterStart)).toBe(1)
      // 2026-08-22 is day 7 -> week 2
      expect(calculateSemesterWeek('2026-08-22', semesterStart)).toBe(2)
      // 2026-08-29 is day 14 -> week 3
      expect(calculateSemesterWeek('2026-08-29', semesterStart)).toBe(3)
      // Dates before start clamp to week 1
      expect(calculateSemesterWeek('2026-08-01', semesterStart)).toBe(1)
      // Missing date defaults to week 1
      expect(calculateSemesterWeek(null, semesterStart)).toBe(1)
    })

    it('calculates duration in weeks properly', () => {
      // 14 days difference -> 2 weeks
      expect(calculateDurationWeeks('2026-08-15', '2026-08-29')).toBe(2)
      // 7 days difference -> 1 week
      expect(calculateDurationWeeks('2026-08-15', '2026-08-22')).toBe(1)
      // Same day -> minimum 1 week
      expect(calculateDurationWeeks('2026-08-15', '2026-08-15')).toBe(1)
      // Missing dates -> minimum 1 week
      expect(calculateDurationWeeks(null, null)).toBe(1)
    })
  })

  describe('mapGanttTimeline', () => {
    const mockTimeline: ProjectTimelineDataDto = {
      projectId: 10,
      milestones: [
        {
          id: 1,
          title: 'Khởi tạo đề cương & Lập nhóm',
          startDate: '2026-08-15',
          dueDate: '2026-08-25',
          status: 'COMPLETED',
          sortOrder: 1,
          progressPercentage: 100,
          tasks: [
            {
              id: 101,
              title: 'Thiết lập Repository Monorepo',
              status: 'DONE',
              priority: 'MEDIUM',
              startAt: '2026-08-15T00:00:00Z',
              dueAt: '2026-08-20T00:00:00Z',
              assignees: [{ userId: 1, fullName: 'Nguyễn Văn A' }],
              dependencies: [],
            },
          ],
        },
        {
          id: 3,
          title: 'Kiến trúc hệ thống & Prototype',
          startDate: '2026-08-28',
          dueDate: '2026-09-18',
          status: 'IN_PROGRESS',
          sortOrder: 3,
          progressPercentage: 67,
          tasks: [
            {
              id: 108,
              title: 'Xử lý JWT Token & ProblemDetails API',
              status: 'IN_PROGRESS',
              priority: 'CRITICAL',
              startAt: '2026-08-28T00:00:00Z',
              dueAt: '2026-09-10T00:00:00Z',
              assignees: [{ userId: 2, fullName: 'Trần Thị B' }],
              dependencies: [{ dependsOnTaskId: 101, dependencyType: 'FinishToStart' }],
            },
          ],
        },
      ],
    }

    const mockSummary: ProjectProgressSummaryDto = {
      projectId: 10,
      totalTasks: 2,
      doneTasks: 1,
      blockedTasks: 0,
      overdueTasks: 0,
      totalMilestones: 2,
      completedMilestones: 1,
      progressPercentage: 67,
    }

    const mockOverdueBlocked: OverdueBlockedTasksDto = {
      overdueTasks: [],
      blockedTasks: [],
    }

    it('maps timeline DTO to WbsGroup array and GanttTelemetry', () => {
      const { wbsGroups, telemetry } = mapGanttTimeline(
        mockTimeline,
        mockSummary,
        mockOverdueBlocked,
        {
          semesterStartDate: '2026-08-15',
          currentDate: new Date('2026-09-10'),
        },
      )

      expect(wbsGroups).toHaveLength(2)
      expect(wbsGroups[0].id).toBe('wbs-1')
      expect(wbsGroups[0].wbsCode).toBe('1.0')
      expect(wbsGroups[0].progress).toBe(100)
      expect(wbsGroups[0].tasks).toHaveLength(1)
      expect(wbsGroups[0].tasks[0].id).toBe('SEP-101')
      expect(wbsGroups[0].tasks[0].progress).toBe(100)
      expect(wbsGroups[0].tasks[0].wbsCode).toBe('1.1')

      expect(wbsGroups[1].id).toBe('wbs-3')
      expect(wbsGroups[1].wbsCode).toBe('3.0')
      expect(wbsGroups[1].tasks[0].id).toBe('SEP-108')
      expect(wbsGroups[1].tasks[0].isCritical).toBe(true)
      expect(wbsGroups[1].tasks[0].dependencies).toEqual(['SEP-101'])

      expect(telemetry.totalTasks).toBe(2)
      expect(telemetry.completedTasksCount).toBe(1)
      expect(telemetry.overallProgress).toBe(67)
      // Real CPM: 101 (5d) -> 108 (13d) = 18d critical chain (both tasks on critical path)
      expect(telemetry.criticalTasksCount).toBe(2)
      expect(telemetry.criticalPathDays).toBe(18)
      expect(telemetry.bottleneckWarning).toContain('bám sát kế hoạch')
    })

    it('computes real DAG critical path across parallel branches and returns 0 when empty', () => {
      expect(computeCriticalPath([])).toEqual({
        criticalPathDays: 0,
        criticalTaskIds: new Set(),
        orderedPathIds: [],
        hasCycle: false,
      })

      const parallelResult = computeCriticalPath([
        { id: 1, title: 'Design', status: 'DONE', startAt: '2026-08-01T00:00:00Z', dueAt: '2026-08-06T00:00:00Z', assignees: [], dependencies: [] }, // 5d
        { id: 2, title: 'Backend', status: 'IN_PROGRESS', startAt: '2026-08-06T00:00:00Z', dueAt: '2026-08-20T00:00:00Z', assignees: [], dependencies: [{ dependsOnTaskId: 1, dependencyType: 'FINISH_TO_START' }] }, // 14d
        { id: 3, title: 'Copywriting', status: 'TODO', priority: 'CRITICAL', startAt: '2026-08-01T00:00:00Z', dueAt: '2026-08-05T00:00:00Z', assignees: [], dependencies: [] }, // 4d (not on longest path despite CRITICAL priority!)
      ])
      expect(parallelResult.criticalPathDays).toBe(19)
      expect(parallelResult.orderedPathIds).toEqual([1, 2])
      expect(parallelResult.criticalTaskIds.has(3)).toBe(false)
      expect(parallelResult.hasCycle).toBe(false)
    })

    it('detects dependency cycles and computes critical path strictly over acyclic visited nodes (CL-17)', () => {
      // Pure cycle: 1 <-> 2
      const pureCycle = computeCriticalPath([
        { id: 1, title: 'A', status: 'TODO', startAt: '2026-08-01T00:00:00Z', dueAt: '2026-08-11T00:00:00Z', assignees: [], dependencies: [{ dependsOnTaskId: 2, dependencyType: 'FINISH_TO_START' }] },
        { id: 2, title: 'B', status: 'TODO', startAt: '2026-08-01T00:00:00Z', dueAt: '2026-08-11T00:00:00Z', assignees: [], dependencies: [{ dependsOnTaskId: 1, dependencyType: 'FINISH_TO_START' }] },
      ])
      expect(pureCycle.hasCycle).toBe(true)
      expect(pureCycle.criticalPathDays).toBe(0)
      expect(pureCycle.orderedPathIds).toEqual([])
      expect(pureCycle.criticalTaskIds.size).toBe(0)

      // Partial cycle: acyclic 1 (3d) -> 2 (4d) = 7d, plus longer cyclic island 3 (20d) <-> 4 (20d)
      const partialCycle = computeCriticalPath([
        { id: 1, title: 'Init', status: 'DONE', startAt: '2026-08-01T00:00:00Z', dueAt: '2026-08-04T00:00:00Z', assignees: [], dependencies: [] },
        { id: 2, title: 'Build', status: 'IN_PROGRESS', startAt: '2026-08-04T00:00:00Z', dueAt: '2026-08-08T00:00:00Z', assignees: [], dependencies: [{ dependsOnTaskId: 1, dependencyType: 'FINISH_TO_START' }] },
        { id: 3, title: 'Cycle A', status: 'TODO', startAt: '2026-08-01T00:00:00Z', dueAt: '2026-08-21T00:00:00Z', assignees: [], dependencies: [{ dependsOnTaskId: 4, dependencyType: 'FINISH_TO_START' }] },
        { id: 4, title: 'Cycle B', status: 'TODO', startAt: '2026-08-01T00:00:00Z', dueAt: '2026-08-21T00:00:00Z', assignees: [], dependencies: [{ dependsOnTaskId: 3, dependencyType: 'FINISH_TO_START' }] },
      ])
      expect(partialCycle.hasCycle).toBe(true)
      expect(partialCycle.criticalPathDays).toBe(7)
      expect(partialCycle.orderedPathIds).toEqual([1, 2])
      expect(partialCycle.criticalTaskIds.has(3)).toBe(false)
      expect(partialCycle.criticalTaskIds.has(4)).toBe(false)
    })

    it('treats dateless tasks as 0 days duration instead of fabricating 1 day (CL-17)', () => {
      expect(calculateDurationDays(null, null)).toBe(0)
      expect(calculateDurationDays('2026-08-01T00:00:00Z', null)).toBe(0)
      expect(calculateDurationDays(null, '2026-08-05T00:00:00Z')).toBe(0)

      const dateless = computeCriticalPath([
        { id: 10, title: 'No dates A', status: 'TODO', startAt: null, dueAt: null, assignees: [], dependencies: [] },
        { id: 11, title: 'No dates B', status: 'TODO', startAt: null, dueAt: null, assignees: [], dependencies: [{ dependsOnTaskId: 10, dependencyType: 'FINISH_TO_START' }] },
      ])
      expect(dateless.hasCycle).toBe(false)
      expect(dateless.criticalPathDays).toBe(0)
      expect(dateless.orderedPathIds).toEqual([])
    })

    it('generates dynamic bottleneck warning when overdue or blocked tasks exist', () => {
      const blockedPayload: OverdueBlockedTasksDto = {
        overdueTasks: [
          {
            id: 108,
            milestoneId: 3,
            title: 'JWT Task',
            status: 'IN_PROGRESS',
            priority: 'CRITICAL',
            createdBy: 1,
            createdByFullName: 'Admin',
            createdAt: '2026-08-28T00:00:00Z',
            updatedAt: '2026-09-02T00:00:00Z',
            assignees: [],
            dependencies: [],
          },
        ],
        blockedTasks: [],
      }

      const { telemetry } = mapGanttTimeline(mockTimeline, mockSummary, blockedPayload)
      expect(telemetry.bottleneckChain).toContain('SEP-108')
      expect(telemetry.bottleneckWarning).toContain('Phát hiện 1 nhiệm vụ có nguy cơ tắc nghẽn')
    })
  })
})
