import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import * as councilApi from '../../../services/api/council-proposals.api'
import { CouncilPlanWorkspacePanel } from './CouncilPlanWorkspacePanel'

vi.mock('../../../services/api/council-proposals.api', () => ({
  getOrCreateCouncilPlan: vi.fn(),
  listCouncilPlanCandidates: vi.fn(),
  updateCouncilPlan: vi.fn(),
  setCouncilPlanRooms: vi.fn(),
  validateCouncilPlan: vi.fn(),
  previewAutoSchedule: vi.fn(),
  applyAutoSchedule: vi.fn(),
  moveProjectBetweenCouncils: vi.fn(),
  replaceOrSwapCouncilMember: vi.fn(),
  reorderCouncilProjects: vi.fn(),
  toggleCouncilLock: vi.fn(),
  createCouncilPlanExport: vi.fn(),
  downloadCouncilPlanExport: vi.fn(),
  createCouncilPlanRevision: vi.fn(),
  upsertSecondDefenseRegistration: vi.fn(),
}))

const api = vi.mocked(councilApi)

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const basePlan: councilApi.CouncilPlanDetailDto = {
  id: 10,
  academicSemesterId: 1,
  leadDepartmentId: 10,
  leadDepartmentCode: 'IT',
  defenseRound: 'MAIN',
  versionNumber: 1,
  status: 'DRAFT',
  minutesPerProject: 45,
  roomSwitchBufferMinutes: 15,
  allowEarlyDraft: false,
  workingWindows: [],
  sourceDataVersion: 1,
  concurrencyToken: 'tok-plan-1',
  canEdit: true,
  canNominate: true,
  canExport: false,
  exportBlockReasons: ['Nhóm bắt buộc PRJ-125 chưa được xếp vào hội đồng nào.'],
  coverage: {
    mandatoryTotal: 130,
    mandatoryScheduled: 0,
    mandatoryUnscheduled: 130,
    earlyDraftTotal: 0,
    earlyDraftScheduled: 0,
    pendingTotal: 2,
    excludedTotal: 1,
    availableRoomCount: 3,
    availableLecturerCount: 8,
  },
  nominations: [],
  rooms: [],
  proposals: [],
  exportVersions: [],
}

describe('CouncilPlanWorkspacePanel (T07-T08)', () => {
  it('supports server-side search for group #125 and displays export block reasons', async () => {
    api.getOrCreateCouncilPlan.mockResolvedValue(basePlan)
    api.listCouncilPlanCandidates.mockImplementation(async (_planId, params) => ({
      page: params.page ?? 1,
      pageSize: 20,
      totalCount: params.search === 'PRJ-125' ? 1 : 130,
      coverage: basePlan.coverage,
      items: [
        {
          projectId: 1125,
          projectCode: 'PRJ-125',
          projectTitle: 'Capstone 125',
          teamCode: 'TM-125',
          projectStatus: 'FINAL_SUBMISSION',
          defenseEligibility: 'ELIGIBLE',
          bucket: 'MANDATORY',
          reason: 'Đủ điều kiện bắt buộc đợt chính',
          projectMode: 'IT_ONLY',
          majorIds: [100],
          majorCodes: ['SE'],
          studentCount: 4,
          historicalSupervisorUserIds: [201],
          assignedProposalId: null,
          assignedCouncilCode: null,
          secondDefense: null,
        },
      ],
    }))

    render(<CouncilPlanWorkspacePanel semesterId={1} defenseRound="MAIN" allRooms={[]} />)

    expect(await screen.findByText(/Nhóm bắt buộc PRJ-125 chưa được xếp/)).toBeTruthy()
    const exportBtn = screen.getByRole('button', { name: 'Tạo phiên bản & Xuất Excel' }) as HTMLButtonElement
    expect(exportBtn.disabled).toBe(true)

    const searchInput = screen.getByPlaceholderText(/Tìm mã nhóm/)
    fireEvent.change(searchInput, { target: { value: 'PRJ-125' } })

    await waitFor(() =>
      expect(api.listCouncilPlanCandidates).toHaveBeenCalledWith(
        10,
        expect.objectContaining({ search: 'PRJ-125', page: 1 }),
        expect.any(AbortSignal),
      ),
    )
    expect(await screen.findByText('Capstone 125')).toBeTruthy()
    expect(screen.getByText('PRJ-125')).toBeTruthy()
  })

  it('runs preview -> diff -> apply flow and passes idempotencyKey', async () => {
    api.getOrCreateCouncilPlan.mockResolvedValue(basePlan)
    api.listCouncilPlanCandidates.mockResolvedValue({
      page: 1,
      pageSize: 20,
      totalCount: 0,
      coverage: basePlan.coverage,
      items: [],
    })
    api.previewAutoSchedule.mockResolvedValue({
      previewId: 'prev-123',
      planId: 10,
      sourceFingerprint: 'fp-abc',
      expiresAt: '2026-12-22T16:00:00Z',
      timedOut: false,
      elapsedMs: 42,
      totalCandidates: 3,
      scheduledCount: 3,
      proposedCouncils: [],
      diff: [{ changeType: 'CREATED', councilCode: 'HD01', summary: 'Tạo mới HD01: 3 nhóm tại A101' }],
      unscheduledProjects: [],
      alternativesByProject: {},
      conflicts: [],
    })
    api.applyAutoSchedule.mockResolvedValue({ ...basePlan, status: 'CONFLICT_FREE', canExport: true, exportBlockReasons: [] })

    render(<CouncilPlanWorkspacePanel semesterId={1} defenseRound="MAIN" allRooms={[]} />)
    const previewBtn = await screen.findByRole('button', { name: 'Tự động đề xuất (Xem trước)' })
    fireEvent.click(previewBtn)

    expect(await screen.findByText(/Tạo mới HD01: 3 nhóm tại A101/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng phương án' }))

    await waitFor(() =>
      expect(api.applyAutoSchedule).toHaveBeenCalledWith(
        10,
        expect.objectContaining({
          sourceFingerprint: 'fp-abc',
          planConcurrencyToken: 'tok-plan-1',
          idempotencyKey: 'apply-prev-123',
        }),
      ),
    )
  })

  it('configures afternoon working windows via preset and repairs mismatched council slots in 1 click', async () => {
    const mismatchedProposal: councilApi.CouncilProposalDto = {
      id: 77,
      academicSemesterId: 1,
      leadDepartmentId: 10,
      councilCode: 'HD02',
      name: 'Hội đồng bảo vệ HD02',
      defenseRound: 'MAIN',
      scheduledStartAt: '2026-12-25T06:30:00Z', // 13:30 VN
      scheduledEndAt: '2026-12-25T10:15:00Z', // 17:15 VN
      roomCode: 'AL-302',
      status: 'HAS_CONFLICTS',
      concurrencyToken: 'tok-p77',
      members: [],
      projects: [
        {
          id: 1,
          projectId: 130019,
          projectCode: 'PRJ-A',
          projectTitle: 'EcoStay AI',
          slotOrder: 1,
          slotStartAt: '2026-12-25T01:00:00Z', // stale 08:00 VN
          slotEndAt: '2026-12-25T01:45:00Z',
        },
      ],
    }
    const planWithMismatch: councilApi.CouncilPlanDetailDto = {
      ...basePlan,
      proposals: [mismatchedProposal],
    }
    api.getOrCreateCouncilPlan.mockResolvedValue(planWithMismatch)
    api.listCouncilPlanCandidates.mockResolvedValue({
      page: 1,
      pageSize: 20,
      totalCount: 0,
      coverage: basePlan.coverage,
      items: [],
    })
    api.updateCouncilPlan.mockResolvedValue({ ...planWithMismatch, concurrencyToken: 'tok-plan-2' })
    api.setCouncilPlanRooms.mockResolvedValue({ ...planWithMismatch, concurrencyToken: 'tok-plan-3' })
    api.reorderCouncilProjects.mockResolvedValue(mismatchedProposal)

    render(<CouncilPlanWorkspacePanel semesterId={1} defenseRound="MAIN" allRooms={[]} />)

    const syncBtn = await screen.findByRole('button', { name: 'Đồng bộ ca theo giờ HĐ' })
    fireEvent.click(syncBtn)
    await waitFor(() =>
      expect(api.reorderCouncilProjects).toHaveBeenCalledWith(77, [130019], 'tok-p77'),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Chỉ ca chiều (13:30–17:30)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Lưu cấu hình kế hoạch' }))

    await waitFor(() =>
      expect(api.updateCouncilPlan).toHaveBeenCalledWith(
        10,
        expect.objectContaining({
          workingWindows: expect.arrayContaining([
            expect.objectContaining({
              date: '2026-12-25',
              startTime: '13:30',
              endTime: '17:30',
              breakStart: null,
              breakEnd: null,
            }),
          ]),
        }),
      ),
    )
  })
})
