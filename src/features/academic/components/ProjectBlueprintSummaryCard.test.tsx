import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HttpError } from '../../../services/http/http-client'
import * as api from '../api/academic-blueprints-api'
import { ProjectBlueprintSummaryCard } from './ProjectBlueprintSummaryCard'

vi.mock('../api/academic-blueprints-api')

describe('ProjectBlueprintSummaryCard', () => {
  afterEach(() => {
    cleanup()
  })

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders plain-language guidance and INT-* requirement for students when applied', async () => {
    vi.mocked(api.getProjectBlueprintSnapshot).mockResolvedValue({
      projectId: 3,
      isApplied: true,
      snapshotId: 9,
      blueprintId: 10,
      blueprintCode: 'BP-ITMKT-DEMO-01',
      blueprintName: 'Khung Liên ngành IT × MKT',
      blueprintVersion: 1,
      trackCode: 'IT_MKT',
      leadDepartmentId: 1,
      participatingDepartmentId: 2,
      appliedAt: '2026-12-01T06:30:00Z',
      config: {
        gateRules: [
          { code: 'G1', sequence: 1, title: 'Review Gate 1', objective: 'Init', submissionOffsetWorkingDays: 10, reviewDurationWorkingDays: 3, revisionDurationWorkingDays: 5 },
        ],
        sprintRules: [{ originId: 'SP-1', name: 'Sprint 1', startOffsetWorkingDays: 0, durationWorkingDays: 10 }],
        milestoneRules: [
          {
            originId: 'MS-1',
            title: 'G1',
            startOffsetWorkingDays: 0,
            dueOffsetWorkingDays: 10,
            sortOrder: 1,
            coreTasks: [{ originId: 'T1', title: 'Core G1', isCoreGateTask: true }],
          },
        ],
        integrationDeliverables: [{ code: 'INT-01', title: 'Website gắn tracking MKT', stages: ['G1', 'FINAL'] }],
      },
    })

    render(<ProjectBlueprintSummaryCard projectId={3} audience="student" />)

    await waitFor(() => expect(screen.getByText(/Khung Liên ngành IT × MKT/)).toBeTruthy())
    expect(screen.getByText(/INT-01 — Website gắn tracking MKT/)).toBeTruthy()
    expect(screen.getByText(/công việc lõi/)).toBeTruthy()
  })

  it('allows staff to dry-run and apply Blueprint manually on an ACTIVE project and handles 409 errors cleanly', async () => {
    vi.mocked(api.getProjectBlueprintSnapshot).mockResolvedValue({
      projectId: 7,
      isApplied: false,
    })
    vi.mocked(api.dryRunBlueprintPlan).mockResolvedValue({
      projectId: 7,
      blueprintId: 10,
      blueprintVersion: 1,
      trackCode: 'IT_MKT',
      executionPeriodId: 4,
      anchorDateUtc: '2026-12-01T00:00:00Z',
      alreadyApplied: false,
      gates: [
        { code: 'G1', title: 'Gate 1', action: 'CREATE', submissionDueAt: '2026-12-15T00:00:00Z', reviewWindowEndAt: '2026-12-18T00:00:00Z', revisionDueAt: '2026-12-25T00:00:00Z' },
      ],
      sprints: [{ entityType: 'SPRINT', originId: 'SP-1', title: 'Sprint 1', action: 'CREATE' }],
      milestones: [],
      coreTasks: [{ entityType: 'TASK', originId: 'T1', title: 'Core G1', action: 'CREATE', isCoreGateTask: true }],
      preservedCustomizedItems: [],
    })
    vi.mocked(api.applyBlueprintPlan).mockRejectedValueOnce(
      new HttpError('Only ACTIVE projects can apply', 409, { code: 'PROJECT_NOT_ACTIVE' }),
    )

    render(<ProjectBlueprintSummaryCard projectId={7} audience="staff" canApplyManually projectStatus="ACTIVE" />)

    await waitFor(() => expect(screen.getByRole('button', { name: 'Xem trước lộ trình (Dry-Run)' })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Xem trước lộ trình (Dry-Run)' }))
    await waitFor(() => expect(screen.getByTestId('governance-blueprint-dry-run')).toBeTruthy())

    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng Blueprint ngay' }))
    await waitFor(() => expect(screen.getByText(/Đồ án chưa chuyển sang trạng thái Đang thực hiện/)).toBeTruthy())
  })
})
