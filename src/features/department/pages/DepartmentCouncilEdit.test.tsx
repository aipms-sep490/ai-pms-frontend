import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AcademicWorkflowContext } from '../../../app/context'
import * as councilApi from '../../../services/api/council-proposals.api'
import { DepartmentCouncilProposalsPage } from './DepartmentCouncilProposalsPage'

vi.mock('../../../services/api/council-proposals.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../services/api/council-proposals.api')>()
  return {
    ...actual,
    getOrCreateCouncilPlan: vi.fn().mockResolvedValue(null),
    listCouncilPlanCandidates: vi.fn().mockResolvedValue({ page: 1, pageSize: 20, totalCount: 0, coverage: { mandatoryTotal: 0, mandatoryScheduled: 0, mandatoryUnscheduled: 0, earlyDraftTotal: 0, earlyDraftScheduled: 0, pendingTotal: 0, excludedTotal: 0, availableRoomCount: 0, availableLecturerCount: 0 }, items: [] }),
    listCouncilProposals: vi.fn(),
    createCouncilProposal: vi.fn(),
    updateCouncilProposal: vi.fn(),
    nominateCouncilMember: vi.fn(),
    removeCouncilMember: vi.fn(),
    assignCouncilProject: vi.fn(),
    removeCouncilProject: vi.fn(),
    reorderCouncilProjects: vi.fn(),
    autoSolveCouncilProposals: vi.fn(),
    exportCouncilProposalsExcel: vi.fn(),
  }
})

vi.mock('../../../services/api/external-portals.api', () => ({
  completeProjectDefense: vi.fn(),
  batchCompletePeriodDefense: vi.fn(),
}))

const mockedCouncilApi = vi.mocked(councilApi)

afterEach(() => { cleanup(); vi.clearAllMocks() })

function mountPage() {
  return render(
    <AcademicWorkflowContext.Provider
      value={{
        currentUser: null,
        workflowContext: null,
        academic: {
          organization: null,
          currentSemesters: [{ id: 60004, code: 'FA26', name: 'Fall 2026', startDate: '2026-09-01', endDate: '2026-12-31', status: 'ACTIVE' }],
          selectedSemester: { id: 60004, code: 'FA26', name: 'Fall 2026', startDate: '2026-09-01', endDate: '2026-12-31', status: 'ACTIVE' },
          departments: [],
          majors: [],
          periods: [],
        } as unknown as NonNullable<React.ContextType<typeof AcademicWorkflowContext>>['academic'],
        authorization: { roles: ['DEPARTMENT_STAFF'], permissions: [], departmentIds: [1], majorIds: [] },
        status: 'ready',
        error: null,
        errorKind: null,
        refresh: async () => {},
      }}
    >
      <MemoryRouter>
        <DepartmentCouncilProposalsPage />
      </MemoryRouter>
    </AcademicWorkflowContext.Provider>,
  )
}

describe('DepartmentCouncilProposalsPage (Phase 3.2 Edit Council + Conflict Suggestion)', () => {
  it('opens Edit Council modal and calls updateCouncilProposal with concurrencyToken', async () => {
    const proposal: councilApi.CouncilProposalDto = {
      id: 42,
      academicSemesterId: 60004,
      leadDepartmentId: 1,
      councilCode: 'HD-SE-01',
      name: 'Hội đồng CNTT 01',
      defenseRound: 'MAIN',
      scheduledStartAt: '2026-12-20T08:00:00+07:00',
      scheduledEndAt: '2026-12-20T11:30:00+07:00',
      roomCode: 'AL-401',
      status: 'DRAFT',
      concurrencyToken: 'tok-council-1',
      members: [],
      projects: [],
    }
    mockedCouncilApi.listCouncilProposals.mockResolvedValue([proposal])
    mockedCouncilApi.updateCouncilProposal.mockResolvedValue({
      ...proposal,
      name: 'Hội đồng CNTT 01 (Cập nhật)',
      roomCode: 'BE-302',
      concurrencyToken: 'tok-council-2',
    })

    mountPage()
    fireEvent.click(screen.getByRole('button', { name: 'Tải danh sách' }))
    expect(await screen.findByText(/HD-SE-01 — Hội đồng CNTT 01/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Sửa hội đồng' }))
    const nameInput = await screen.findByDisplayValue('Hội đồng CNTT 01')
    fireEvent.change(nameInput, { target: { value: 'Hội đồng CNTT 01 (Cập nhật)' } })
    const roomInput = screen.getByDisplayValue('AL-401')
    fireEvent.change(roomInput, { target: { value: 'BE-302' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))

    await waitFor(() =>
      expect(mockedCouncilApi.updateCouncilProposal).toHaveBeenCalledWith(42, expect.objectContaining({
        name: 'Hội đồng CNTT 01 (Cập nhật)',
        roomCode: 'BE-302',
        concurrencyToken: 'tok-council-1',
      })),
    )
    expect(await screen.findByText(/Hội đồng CNTT 01 \(Cập nhật\)/)).toBeTruthy()
  })

  it('displays conflict.suggestion clearly after running auto-solve', async () => {
    mockedCouncilApi.listCouncilProposals.mockResolvedValue([])
    mockedCouncilApi.autoSolveCouncilProposals.mockResolvedValue({
      academicSemesterId: 60004,
      overallStatus: 'HAS_CONFLICTS',
      proposalsEvaluated: 2,
      projectsScheduled: 4,
      conflicts: [
        {
          constraintCode: 'ROOM_SWITCH_BUFFER',
          proposalId: 42,
          councilCode: 'HD-SE-01',
          message: 'Giảng viên trùng khoảng đệm đổi phòng dưới 15 phút',
          suggestion: 'Dời phiên HD-SE-02 lùi 20 phút hoặc chuyển cùng tầng nhà Alpha',
        },
      ],
    })

    mountPage()
    fireEvent.click(screen.getByRole('button', { name: 'Chạy Bộ giải chống trùng lịch' }))
    expect(await screen.findByText(/Dời phiên HD-SE-02 lùi 20 phút hoặc chuyển cùng tầng nhà Alpha/)).toBeTruthy()
  })

  it('allows moving start date to a later day without max-lock and auto-shifts end date', async () => {
    const proposal: councilApi.CouncilProposalDto = {
      id: 43,
      academicSemesterId: 60004,
      leadDepartmentId: 1,
      councilCode: 'HD-SE-02',
      name: 'Hội đồng CNTT 02',
      defenseRound: 'MAIN',
      scheduledStartAt: '2026-12-25T08:00:00+07:00',
      scheduledEndAt: '2026-12-25T11:30:00+07:00',
      roomCode: 'AL-302',
      status: 'DRAFT',
      concurrencyToken: 'tok-council-2',
      members: [],
      projects: [],
    }
    mockedCouncilApi.listCouncilProposals.mockResolvedValue([proposal])
    mockedCouncilApi.updateCouncilProposal.mockResolvedValue({
      ...proposal,
      scheduledStartAt: '2026-12-28T09:00:00+07:00',
      scheduledEndAt: '2026-12-28T12:30:00+07:00',
      concurrencyToken: 'tok-council-3',
    })

    mountPage()
    fireEvent.click(screen.getByRole('button', { name: 'Tải danh sách' }))
    expect(await screen.findByText(/HD-SE-02 — Hội đồng CNTT 02/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Sửa hội đồng' }))
    const dialog = await screen.findByRole('dialog')
    const startInput = dialog.querySelector('input[value="2026-12-25T08:00"]') as HTMLInputElement
    expect(startInput).toBeTruthy()
    fireEvent.change(startInput, { target: { value: '2026-12-28T09:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))

    await waitFor(() =>
      expect(mockedCouncilApi.updateCouncilProposal).toHaveBeenCalledWith(43, expect.objectContaining({
        scheduledStartAt: '2026-12-28T09:00:00+07:00',
        scheduledEndAt: '2026-12-28T12:30:00+07:00',
      })),
    )
  })

  it('applies afternoon session preset and resyncs project slots via reorderCouncilProjects when editing a council with projects', async () => {
    const proposal: councilApi.CouncilProposalDto = {
      id: 44,
      academicSemesterId: 60004,
      leadDepartmentId: 1,
      councilCode: 'HD02',
      name: 'Hội đồng bảo vệ HD02',
      defenseRound: 'MAIN',
      scheduledStartAt: '2026-12-25T08:00:00+07:00',
      scheduledEndAt: '2026-12-25T09:45:00+07:00',
      roomCode: 'AL-302',
      status: 'DRAFT',
      concurrencyToken: 'tok-hd02-1',
      members: [],
      projects: [
        {
          id: 1,
          projectId: 130019,
          projectCode: 'PRJ-1',
          projectTitle: 'EcoStay AI',
          slotOrder: 1,
          slotStartAt: '2026-12-25T08:00:00+07:00',
          slotEndAt: '2026-12-25T08:45:00+07:00',
        },
        {
          id: 2,
          projectId: 160019,
          projectCode: 'PRJ-2',
          projectTitle: 'TravelSync AI',
          slotOrder: 2,
          slotStartAt: '2026-12-25T09:00:00+07:00',
          slotEndAt: '2026-12-25T09:45:00+07:00',
        },
      ],
    }
    const updatedProposal: councilApi.CouncilProposalDto = {
      ...proposal,
      scheduledStartAt: '2026-12-25T13:30:00+07:00',
      scheduledEndAt: '2026-12-25T15:15:00+07:00',
      concurrencyToken: 'tok-hd02-2',
    }
    const syncedProposal: councilApi.CouncilProposalDto = {
      ...updatedProposal,
      concurrencyToken: 'tok-hd02-3',
      projects: [
        { ...proposal.projects[0], slotStartAt: '2026-12-25T13:30:00+07:00', slotEndAt: '2026-12-25T14:15:00+07:00' },
        { ...proposal.projects[1], slotStartAt: '2026-12-25T14:30:00+07:00', slotEndAt: '2026-12-25T15:15:00+07:00' },
      ],
    }

    mockedCouncilApi.listCouncilProposals.mockResolvedValue([proposal])
    mockedCouncilApi.updateCouncilProposal.mockResolvedValue(updatedProposal)
    mockedCouncilApi.reorderCouncilProjects.mockResolvedValue(syncedProposal)

    mountPage()
    fireEvent.click(screen.getByRole('button', { name: 'Tải danh sách' }))
    expect(await screen.findByText(/HD02 — Hội đồng bảo vệ HD02/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Sửa hội đồng' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ca chiều (13:30)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))

    await waitFor(() =>
      expect(mockedCouncilApi.updateCouncilProposal).toHaveBeenCalledWith(44, expect.objectContaining({
        scheduledStartAt: '2026-12-25T13:30:00+07:00',
        scheduledEndAt: '2026-12-25T15:15:00+07:00',
        concurrencyToken: 'tok-hd02-1',
      })),
    )
    await waitFor(() =>
      expect(mockedCouncilApi.reorderCouncilProjects).toHaveBeenCalledWith(44, [130019, 160019], 'tok-hd02-2'),
    )
  })
})
