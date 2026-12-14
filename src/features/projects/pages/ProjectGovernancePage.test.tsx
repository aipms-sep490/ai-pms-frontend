import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ProjectGovernancePage } from './ProjectGovernancePage'

const govApi = vi.hoisted(() => ({
  getReportingCycles: vi.fn(),
  getProjectActionItems: vi.fn(),
  getProjectEvidence: vi.fn(),
  getProjectGovernance: vi.fn(),
  canManageProjectGovernance: vi.fn(),
  governanceReadOnlyReason: vi.fn(),
}))
const projectApi = vi.hoisted(() => ({ getProject: vi.fn() }))
const meetingsApi = vi.hoisted(() => ({ getMeetings: vi.fn() }))
const reportsApi = vi.hoisted(() => ({
  getProgressReports: vi.fn(),
  getProjectReportingCycleTemplate: vi.fn(),
  getPeriodReportingCycleTemplate: vi.fn(),
  generateReportingCycles: vi.fn(),
  savePeriodReportingCycleTemplate: vi.fn(),
}))
const reviewGatesApi = vi.hoisted(() => ({ getStudentReviewTimeline: vi.fn() }))
const checklistsApi = vi.hoisted(() => ({ expandEachStudentRequirements: vi.fn() }))
const rubricsApi = vi.hoisted(() => ({ listRubrics: vi.fn() }))
const hubApi = vi.hoisted(() => ({
  getProjectAuditTimeline: vi.fn(),
  listEvidenceRubricLinks: vi.fn(),
  linkEvidenceToRubric: vi.fn(),
}))

vi.mock('../api/project-governance-api', () => govApi)
vi.mock('../../../services/api/projects.api', () => projectApi)
vi.mock('../../../services/api/meetings.api', () => meetingsApi)
vi.mock('../../../services/api/progress-reports.api', () => reportsApi)
vi.mock('../../review-gates/api/review-gates-api', () => reviewGatesApi)
vi.mock('../../review-gates/api/project-checklists-api', () => checklistsApi)
vi.mock('../../evaluations/rubrics-api', () => rubricsApi)
vi.mock('../api/project-hub-api', () => hubApi)
vi.mock('../components/DepartmentGovernanceOverview', () => ({ DepartmentGovernanceOverview: () => null }))
vi.mock('../../supervisors/components/AssignmentManagementPanel', () => ({ AssignmentManagementPanel: () => null }))

beforeEach(() => {
  vi.clearAllMocks()
  projectApi.getProject.mockResolvedValue({
    id: 9,
    code: 'PRJ-09',
    title: 'Đồ án điều phối',
    academicScope: { leadDepartmentId: 2, projectMode: 'INTERDISCIPLINARY' },
  })
  govApi.getProjectGovernance.mockResolvedValue({ projectStatus: 'ACTIVE', actorScope: { departmentId: 2 } })
  govApi.canManageProjectGovernance.mockReturnValue(true)
  govApi.governanceReadOnlyReason.mockReturnValue('')
  govApi.getReportingCycles.mockResolvedValue({
    items: [{ id: 1, reportType: 'WEEKLY', latePolicy: 'FLAG', periodStart: '2026-10-01T00:00:00Z', periodEnd: '2026-10-07T00:00:00Z', deadline: '2026-10-08T00:00:00Z', concurrencyToken: 't1' }],
    totalCount: 1,
    pageSize: 10,
  })
  govApi.getProjectActionItems.mockResolvedValue({
    items: [{ id: 2, title: 'Chốt đặc tả API', status: 'TODO', sourceType: 'MEETING', dueAt: '2026-10-12T00:00:00Z' }],
    totalCount: 1,
    pageSize: 10,
  })
  govApi.getProjectEvidence.mockImplementation((_id: number, query: { page: number }) => Promise.resolve({
    items: [{ id: 100 + query.page, sourceType: 'TASK', classification: 'DELIVERABLE', verificationStatus: 'VERIFIED', submittedAt: '2026-10-05T00:00:00Z', notes: `Minh chứng trang ${query.page}` }],
    totalCount: 25,
    pageSize: 10,
  }))
  meetingsApi.getMeetings.mockResolvedValue({ items: [], totalCount: 0, pageSize: 100 })
  reportsApi.getProgressReports.mockResolvedValue({ items: [], totalCount: 0, pageSize: 100 })
  reportsApi.getProjectReportingCycleTemplate.mockResolvedValue({
    hasExecutionPeriod: true,
    projectPeriodId: 50,
    projectPeriodName: 'Đợt thực hiện FA26',
    periodStartAt: '2026-11-29T00:00:00Z',
    periodEndAt: '2026-12-19T16:59:00Z',
    departmentId: 2,
    configured: true,
    template: {
      id: 7,
      projectPeriodId: 50,
      departmentId: 2,
      cadence: 'WEEKLY',
      reportDayOfWeek: 6,
      deadlineTimeVn: '23:59',
      latePolicy: 'FLAG',
      deadlineOffsetDays: 0,
      adjustForHolidayOrWeekend: false,
      autoApplyOnActivation: true,
      isActive: true,
      createdAt: '2026-12-05T09:00:00Z',
      updatedAt: '2026-12-05T09:00:00Z',
      concurrencyToken: 'tok-1',
    },
    activeProjectCount: 5,
    projectsWithCyclesCount: 5,
  })
  reportsApi.getPeriodReportingCycleTemplate.mockImplementation(() => reportsApi.getProjectReportingCycleTemplate())
  reviewGatesApi.getStudentReviewTimeline.mockResolvedValue(null)
  rubricsApi.listRubrics.mockResolvedValue({ items: [], page: 1, pageSize: 50, totalPages: 1, totalCount: 0 })
  hubApi.getProjectAuditTimeline.mockResolvedValue([])
  hubApi.listEvidenceRubricLinks.mockResolvedValue([])
  hubApi.linkEvidenceToRubric.mockResolvedValue({
    id: 1,
    projectId: 9,
    evidenceId: 501,
    rubricCriterionId: 802,
    createdBy: 3,
    createdAt: '2026-12-01T00:00:00Z',
  })
})

afterEach(cleanup)

describe('ProjectGovernancePage', () => {
  it('keeps independent pagination state for cycles, actions, and evidence tabs', async () => {
    render(
      <MemoryRouter initialEntries={['/department/projects/9/governance']}>
        <Routes>
          <Route path="/department/projects/:projectId/governance" element={<ProjectGovernancePage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('Báo cáo hàng tuần')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: /Sổ minh chứng đồ án/ }))
    expect(await screen.findByText('Minh chứng trang 1')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }))
    await waitFor(() => {
      expect(govApi.getProjectEvidence).toHaveBeenLastCalledWith(9, { page: 2, pageSize: 10 })
      expect(govApi.getReportingCycles).toHaveBeenLastCalledWith(9, undefined, 1)
      expect(govApi.getProjectActionItems).toHaveBeenLastCalledWith(9, undefined, 1)
    })
    expect(await screen.findByText('Minh chứng trang 2')).toBeTruthy()

    // Switching back to cycles still shows page 1 cycle data (not blank page 2)
    fireEvent.click(screen.getByRole('tab', { name: /Lịch báo cáo/ }))
    expect(screen.getByText('Báo cáo hàng tuần')).toBeTruthy()
  })

  it('populates GateEvidence.Id options from gateTimeline and flattened PUBLISHED rubric criteria dropdown (CL-02)', async () => {
    reviewGatesApi.getStudentReviewTimeline.mockResolvedValue({
      projectId: '9',
      projectCode: 'PRJ-09',
      projectName: 'Đồ án điều phối',
      projectMode: 'INTERDISCIPLINARY',
      major: 'SE + MKT',
      effectivePolicyVersion: '1',
      currentGateCode: 'G1',
      capabilities: { canSubmitPackage: false, canSubmitRevision: false, blockingReasons: [] },
      gates: [
        {
          gateInstanceId: '1',
          code: 'G1',
          title: 'Gate 1',
          objective: 'Khởi động',
          status: 'IN_REVIEW',
          reviewEligibility: 'READY',
          isRequired: true,
          windowStart: null,
          windowEnd: null,
          blockingReasons: [],
          requirements: [
            {
              id: 'r1',
              code: 'G1_SRS',
              title: 'Đặc tả SRS',
              type: 'DOCUMENT',
              scope: 'COMMON',
              isMandatory: true,
              verificationStatus: 'ACCEPTED',
              latestArtifact: {
                evidenceId: 501,
                version: 2,
                filename: 'srs-v2.pdf',
                submittedAt: '2026-12-01T00:00:00Z',
                submittedBy: 'SV',
              },
            },
            {
              id: 'r2',
              code: 'G1_EMPTY',
              title: 'Chưa nộp',
              type: 'FILE',
              scope: 'COMMON',
              isMandatory: false,
              verificationStatus: 'PENDING',
              latestArtifact: null,
            },
          ],
        },
      ],
    })
    rubricsApi.listRubrics.mockResolvedValue({
      items: [
        {
          id: 30,
          code: 'RUB-DEF',
          name: 'Rubric Bảo vệ',
          status: 'PUBLISHED',
          version: 1,
          departmentId: 2,
          academicSemesterId: 1,
          description: null,
          concurrencyToken: 'r-tok',
          canEdit: false,
          criteria: [
            {
              id: 801,
              criterionCode: 'C1',
              name: 'Kiến trúc hệ thống',
              description: null,
              weightPercent: 30,
              maxScore: 10,
              sortOrder: 1,
              isRequired: true,
              children: [
                {
                  id: 802,
                  criterionCode: 'C1.1',
                  name: 'Thiết kế CSDL',
                  description: null,
                  weightPercent: 15,
                  maxScore: 10,
                  sortOrder: 1,
                  isRequired: true,
                  children: [],
                },
              ],
            },
          ],
        },
      ],
      page: 1,
      pageSize: 50,
      totalPages: 1,
      totalCount: 1,
    })

    render(
      <MemoryRouter initialEntries={['/department/projects/9/governance']}>
        <Routes>
          <Route path="/department/projects/:projectId/governance" element={<ProjectGovernancePage />} />
        </Routes>
      </MemoryRouter>,
    )

    await screen.findByText('Báo cáo hàng tuần')
    fireEvent.click(screen.getByRole('tab', { name: /Kiểm toán & Rubric/ }))

    const evidenceSelect = await screen.findByLabelText('Chọn minh chứng') as HTMLSelectElement
    const criterionSelect = await screen.findByLabelText('Chọn tiêu chí đánh giá') as HTMLSelectElement
    const submitBtn = screen.getByRole('button', { name: 'Gắn liên kết' }) as HTMLButtonElement
    expect(submitBtn.disabled).toBe(true)

    await waitFor(() => {
      expect(Array.from(evidenceSelect.options).map(o => o.text)).toContain('[G1] G1_SRS · srs-v2.pdf (v2)')
      expect(Array.from(criterionSelect.options).map(o => o.text)).toEqual(
        expect.arrayContaining(['[C1] Kiến trúc hệ thống (30%)', '[C1.1] Thiết kế CSDL (15%)']),
      )
    })

    // Ensure ProjectEvidence #101 is NOT offered in GateEvidence dropdown
    expect(Array.from(evidenceSelect.options).some(o => o.value === '101')).toBe(false)

    fireEvent.change(evidenceSelect, { target: { value: '501' } })
    fireEvent.change(criterionSelect, { target: { value: '802' } })
    expect(submitBtn.disabled).toBe(false)

    fireEvent.click(submitBtn)
    await waitFor(() => {
      expect(hubApi.linkEvidenceToRubric).toHaveBeenCalledWith(9, {
        evidenceId: 501,
        rubricCriterionId: 802,
      })
    })
    expect(rubricsApi.listRubrics).toHaveBeenCalledWith(1, 'PUBLISHED', 50, {
      academicSemesterId: undefined,
      departmentId: 2,
      projectMode: 'INTERDISCIPLINARY',
    })
  })

  it('expands EACH_STUDENT requirements for selected gate G1|G2|G3 and reloads governance data (CL-06)', async () => {
    checklistsApi.expandEachStudentRequirements.mockResolvedValue({
      projectId: 9,
      gateCode: 'G2',
      createdRequirementCount: 4,
      activeStudentCount: 4,
    })

    render(
      <MemoryRouter initialEntries={['/department/projects/9/governance']}>
        <Routes>
          <Route path="/department/projects/:projectId/governance" element={<ProjectGovernancePage />} />
        </Routes>
      </MemoryRouter>,
    )

    await screen.findByText('Báo cáo hàng tuần')
    const gateSelect = screen.getByLabelText('Chọn cổng đồng bộ EACH_STUDENT') as HTMLSelectElement
    fireEvent.change(gateSelect, { target: { value: 'G2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Đồng bộ mục nộp từng sinh viên (EACH_STUDENT)' }))

    await waitFor(() => {
      expect(checklistsApi.expandEachStudentRequirements).toHaveBeenCalledWith(9, 'G2')
    })
    expect(await screen.findByText(/tạo mới 4 mục trên tổng 4 sinh viên/)).toBeTruthy()
    expect(projectApi.getProject.mock.calls.length).toBeGreaterThanOrEqual(2)
  })

  it('hides EACH_STUDENT expansion control when actor cannot manage governance (CL-06 negative)', async () => {
    govApi.canManageProjectGovernance.mockReturnValue(false)
    govApi.governanceReadOnlyReason.mockReturnValue('Chế độ chỉ xem cho bộ môn phối hợp.')

    render(
      <MemoryRouter initialEntries={['/department/projects/9/governance']}>
        <Routes>
          <Route path="/department/projects/:projectId/governance" element={<ProjectGovernancePage />} />
        </Routes>
      </MemoryRouter>,
    )

    await screen.findByText('Báo cáo hàng tuần')
    expect(screen.queryByRole('button', { name: /Đồng bộ mục nộp từng sinh viên/ })).toBeNull()
  })

  it('localizes audit timeline action, outcome, entityType, and actor label into Vietnamese (CL-20)', async () => {
    hubApi.getProjectAuditTimeline.mockResolvedValue([
      {
        id: 1,
        action: 'FORCE_ACTIVATE_PROJECT',
        outcome: 'SUCCESS',
        entityType: 'PROJECT',
        entityId: 9,
        actorUserId: 7,
        occurredAt: '2026-12-01T10:00:00Z',
      },
      {
        id: 2,
        action: 'DELETE',
        outcome: 'DENIED',
        entityType: 'RUBRIC',
        entityId: 12,
        actorUserId: 8,
        occurredAt: '2026-12-02T10:00:00Z',
      },
    ])

    render(
      <MemoryRouter initialEntries={['/department/projects/9/governance']}>
        <Routes>
          <Route path="/department/projects/:projectId/governance" element={<ProjectGovernancePage />} />
        </Routes>
      </MemoryRouter>,
    )

    await screen.findByText('Báo cáo hàng tuần')
    fireEvent.click(screen.getByRole('tab', { name: /Kiểm toán & Rubric/ }))

    expect(await screen.findByText('Kích hoạt cưỡng chế đồ án')).toBeTruthy()
    expect(screen.getByText('Thành công')).toBeTruthy()
    expect(screen.getByText('Bị từ chối')).toBeTruthy()
    expect(screen.getByText(/Đồ án #9 · Người thực hiện #7/)).toBeTruthy()
    expect(screen.getByText(/Bộ tiêu chí #12 · Người thực hiện #8/)).toBeTruthy()
    expect(screen.queryByText(/Actor #/)).toBeNull()
  })
})
