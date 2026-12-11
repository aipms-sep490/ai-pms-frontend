import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { DepartmentAcademicSetupPage } from './DepartmentAcademicSetupPage'
import { DepartmentStageReviewsPage } from './DepartmentStageReviewsPage'
import { DepartmentCouncilProposalsPage } from './DepartmentCouncilProposalsPage'
import { DepartmentStudentsUnifiedPage } from './DepartmentStudentsUnifiedPage'

const portalsMocks = vi.hoisted(() => ({
  upsertExternalPortal: vi.fn(),
  updateDefenseEligibility: vi.fn(),
  completeProjectDefense: vi.fn(),
  batchCompletePeriodDefense: vi.fn(),
  assignOrphanStudent: vi.fn(),
  previewDepartmentStudentImport: vi.fn(),
  commitDepartmentStudentImport: vi.fn(),
  exportDepartmentInterdisciplinaryRoster: vi.fn(),
}))

const stageReviewMocks = vi.hoisted(() => ({
  listStageReviewSessions: vi.fn(),
  saveStageReviewSession: vi.fn(),
  publishStageReviewSession: vi.fn(),
  autoSlotStageReviews: vi.fn(),
}))

const councilMocks = vi.hoisted(() => ({
  listCouncilProposals: vi.fn(),
  createCouncilProposal: vi.fn(),
  updateCouncilProposal: vi.fn(),
  nominateCouncilMember: vi.fn(),
  removeCouncilMember: vi.fn(),
  assignCouncilProject: vi.fn(),
  removeCouncilProject: vi.fn(),
  autoSolveCouncilProposals: vi.fn(),
  exportCouncilProposalsExcel: vi.fn(),
}))

vi.mock('../../../services/api/external-portals.api', () => portalsMocks)
vi.mock('../../../services/api/stage-reviews.api', () => stageReviewMocks)
vi.mock('../../../services/api/council-proposals.api', () => councilMocks)
const getProjectsMock = vi.hoisted(() => vi.fn())
vi.mock('../../../services/api/projects.api', () => ({
  getProjects: getProjectsMock,
}))

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

describe('V5.2 Department Business Core Pages', () => {
  it('DepartmentAcademicSetupPage saves FLM external portal configuration', async () => {
    portalsMocks.upsertExternalPortal.mockResolvedValue({
      id: 1,
      organizationId: 1,
      academicSemesterId: 60004,
      portalType: 'FLM',
      url: 'https://flm.fpt.edu.vn/fa26',
      label: 'FLM FA26',
      updatedBy: 5,
      updatedAt: '2026-12-11T00:00:00Z',
      concurrencyToken: 'tok-1',
    })

    render(<MemoryRouter><DepartmentAcademicSetupPage /></MemoryRouter>)
    fireEvent.change(screen.getByPlaceholderText(/Nhập mã số học kỳ/i), { target: { value: '60004' } })
    fireEvent.change(screen.getByLabelText(/Đường dẫn HTTPS/i), { target: { value: 'https://flm.fpt.edu.vn/fa26' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu cấu hình cổng' }))

    await waitFor(() => expect(portalsMocks.upsertExternalPortal).toHaveBeenCalledWith(expect.objectContaining({
      academicSemesterId: 60004,
      portalType: 'FLM',
      url: 'https://flm.fpt.edu.vn/fa26',
    })))
    expect(await screen.findByText(/Đã lưu cấu hình cổng FLM thành công/i)).toBeTruthy()
  })

  it('DepartmentStageReviewsPage loads sessions and passes concurrencyToken on publish', async () => {
    getProjectsMock.mockResolvedValue({ items: [], page: 1, pageSize: 100, totalCount: 0, totalPages: 0 })
    stageReviewMocks.listStageReviewSessions.mockResolvedValue([
      {
        id: 10,
        gateInstanceId: 501,
        projectId: 110020,
        gateCode: 'G1',
        sequence: 1,
        mode: 'ONLINE',
        scheduledStartAt: '2026-10-01T02:00:00Z',
        scheduledEndAt: '2026-10-01T02:30:00Z',
        meetingUrl: 'https://meet.google.com/abc',
        status: 'DRAFT',
        concurrencyToken: 'sr-tok-1',
      },
    ])
    stageReviewMocks.publishStageReviewSession.mockResolvedValue({ id: 10, status: 'PUBLISHED', concurrencyToken: 'sr-tok-2' })

    render(<MemoryRouter><DepartmentStageReviewsPage /></MemoryRouter>)
    fireEvent.change(screen.getByPlaceholderText(/Nhập mã số đồ án/i), { target: { value: '110020' } })
    fireEvent.click(screen.getByRole('button', { name: 'Tải lịch Chặng 1–3' }))

    expect(await screen.findByText(/Chặng 1 \(G1\)/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Công bố lịch' }))
    await waitFor(() => expect(stageReviewMocks.publishStageReviewSession).toHaveBeenCalledWith(10, 'sr-tok-1'))
  })

  it('DepartmentCouncilProposalsPage displays Conflict Explainer suggestion on Auto-Solve', async () => {
    councilMocks.autoSolveCouncilProposals.mockResolvedValue({
      academicSemesterId: 60004,
      overallStatus: 'HAS_CONFLICTS',
      proposalsEvaluated: 2,
      projectsScheduled: 1,
      conflicts: [
        {
          constraintCode: 'H3',
          proposalId: 9,
          councilCode: 'HD-01',
          message: 'GVHD đang ngồi trong hội đồng chấm nhóm mình hướng dẫn.',
          suggestion: 'Đổi giảng viên sang hội đồng HD-02.',
        },
      ],
    })
    councilMocks.listCouncilProposals.mockResolvedValue([])

    render(<MemoryRouter><DepartmentCouncilProposalsPage /></MemoryRouter>)
    fireEvent.change(screen.getByPlaceholderText(/VD: 60004/i), { target: { value: '60004' } })
    fireEvent.click(screen.getByRole('button', { name: 'Chạy Bộ giải chống trùng lịch' }))

    expect(await screen.findByText(/Đổi giảng viên sang hội đồng HD-02/i)).toBeTruthy()
  })

  it('DepartmentStudentsUnifiedPage hides raw technical API paths and assigns orphan student via typed API', async () => {
    portalsMocks.assignOrphanStudent.mockResolvedValue({
      teamId: 110028,
      studentUserId: 130080,
      activeMemberCount: 5,
      assignedAt: '2026-12-11T00:00:00Z',
    })

    const { container } = render(<MemoryRouter><DepartmentStudentsUnifiedPage /></MemoryRouter>)
    expect(container.textContent).not.toContain('POST /api/v1/')
    expect(container.textContent).not.toContain('403 SCOPE_ACCESS_DENIED')

    fireEvent.click(screen.getByRole('button', { name: 'Ghép SV lẻ sau hạn N1' }))
    fireEvent.change(screen.getByPlaceholderText(/VD: 110028/i), { target: { value: '110028' } })
    fireEvent.change(screen.getByPlaceholderText(/VD: 130080/i), { target: { value: '130080' } })
    fireEvent.change(screen.getByPlaceholderText(/Nhập quyết định hoặc lý do ghép/i), { target: { value: 'Ghép bổ sung theo quyết định Khoa' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ghép sinh viên vào nhóm' }))

    await waitFor(() =>
      expect(portalsMocks.assignOrphanStudent).toHaveBeenCalledWith(110028, {
        studentUserId: 130080,
        reason: 'Ghép bổ sung theo quyết định Khoa',
      }),
    )
    expect(await screen.findByText(/tổng 5 thành viên/i)).toBeTruthy()
  })
})
