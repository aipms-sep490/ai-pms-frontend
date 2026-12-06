import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HttpError } from '../../../services/http/http-client'
import * as rubricApi from '../../evaluations/rubrics-api'
import * as milestoneTplApi from '../../milestones/milestone-templates-api'
import * as gateApi from '../../review-gates/api/review-gates-api'
import * as api from '../api/academic-blueprints-api'
import { AcademicBlueprintPanel } from './AcademicBlueprintPanel'

vi.mock('../api/academic-blueprints-api')
vi.mock('../../review-gates/api/review-gates-api', () => ({
  getReviewGateTemplates: vi.fn(),
}))
vi.mock('../../evaluations/rubrics-api', () => ({
  listRubrics: vi.fn(),
}))
vi.mock('../../milestones/milestone-templates-api', () => ({
  getMilestoneTemplates: vi.fn(),
}))

describe('AcademicBlueprintPanel', () => {
  afterEach(() => {
    cleanup()
  })

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(gateApi.getReviewGateTemplates).mockResolvedValue([
      {
        id: '3',
        code: 'PILOT-GATE-IT-MKT',
        name: 'Review Gate chuẩn IT_MKT',
        mode: 'INTERDISCIPLINARY',
        major: 'IT_MKT',
        gatesCount: 3,
        status: 'PUBLISHED',
        version: '1',
        concurrencyToken: 'gt-tok',
        gates: [],
      },
    ])
    vi.mocked(rubricApi.listRubrics).mockResolvedValue({
      items: [
        {
          id: 3,
          departmentId: 1,
          academicSemesterId: 1,
          code: 'PILOT-RUB-ITMKT',
          name: 'Rubric chuẩn IT_MKT',
          description: null,
          status: 'PUBLISHED',
          version: 1,
          concurrencyToken: 'rub-tok',
          canEdit: false,
          criteria: [],
        },
      ],
      page: 1,
      pageSize: 100,
      totalCount: 1,
      totalPages: 1,
    })
    vi.mocked(milestoneTplApi.getMilestoneTemplates).mockResolvedValue([
      {
        id: 2,
        name: 'Đồ án tốt nghiệp 16 tuần',
        description: '4 mốc chuẩn',
        status: 'ACTIVE',
        versions: [
          {
            id: 2,
            versionNumber: 1,
            status: 'PUBLISHED',
            items: [
              { id: 1, title: 'Khởi động và đề xuất đề tài', description: null, startOffsetDays: 0, dueOffsetDays: 21, sortOrder: 0 },
              { id: 2, title: 'Phân tích và thiết kế', description: null, startOffsetDays: 22, dueOffsetDays: 56, sortOrder: 1 },
            ],
          },
        ],
      },
    ])
  })

  it('displays readiness issues, executes Dry-Run Diff preserving customized tasks, and handles dual approval', async () => {
    vi.mocked(api.listAcademicBlueprints).mockResolvedValue([
      {
        id: 10,
        academicSemesterId: 1,
        trackCode: 'IT_MKT',
        code: 'BP-ITMKT',
        name: 'Blueprint Liên ngành IT×MKT',
        version: 1,
        status: 'PUBLISHED',
        leadDepartmentId: 1,
        participatingDepartmentId: 2,
        config: {
          gateRules: [
            { code: 'G1', sequence: 1, title: 'Review 1', objective: 'Init', submissionOffsetWorkingDays: 10, reviewDurationWorkingDays: 3, revisionDurationWorkingDays: 5 },
          ],
          sprintRules: [{ originId: 'SP-1', name: 'Sprint 1', startOffsetWorkingDays: 0, durationWorkingDays: 10 }],
          integrationDeliverables: [{ code: 'INT-01', title: 'Tracking Bridge', stages: ['G1', 'FINAL'] }],
        },
        concurrencyToken: 'tok1',
        createdBy: 1,
        createdAt: '2026-09-01T00:00:00Z',
        updatedAt: '2026-09-01T00:00:00Z',
        publishedAt: '2026-09-02T00:00:00Z',
        approvals: [
          { departmentId: 1, scopeRole: 'LEAD', decision: 'APPROVED' },
          { departmentId: 2, scopeRole: 'PARTICIPATING', decision: 'APPROVED' },
        ],
      },
    ])
    vi.mocked(api.getSemesterBlueprintReadiness).mockResolvedValue({
      academicSemesterId: 1,
      isReadyForRegistration: true,
      presentPeriodTypes: ['REGISTRATION', 'EXECUTION'],
      missingPeriodTypes: [],
      publishedTracks: ['IT_MKT'],
      missingOrUnpublishedTracks: [],
      blockingIssues: [],
    })
    vi.mocked(api.dryRunBlueprintPlan).mockResolvedValue({
      projectId: 50,
      blueprintId: 10,
      blueprintVersion: 1,
      trackCode: 'IT_MKT',
      executionPeriodId: 5,
      anchorDateUtc: '2026-09-10T00:00:00Z',
      alreadyApplied: false,
      gates: [
        { code: 'G1', title: 'Review 1', action: 'CREATE', submissionDueAt: '2026-09-24T00:00:00Z', reviewWindowEndAt: '2026-09-29T00:00:00Z', revisionDueAt: '2026-10-06T00:00:00Z' },
      ],
      sprints: [],
      milestones: [],
      coreTasks: [{ entityType: 'TASK', originId: 'T1', title: 'Core G1', action: 'CREATE', isCoreGateTask: true }],
      preservedCustomizedItems: ['TASK:TASK-CUSTOM:Custom Task'],
    })

    render(
      <AcademicBlueprintPanel
        semesterId={1}
        projectId={50}
        actorDepartmentId={1}
        departments={[
          { id: 1, code: 'IT', name: 'Khoa CNTT' },
          { id: 2, code: 'MKT', name: 'Khoa Marketing' },
        ]}
      />,
    )

    await waitFor(() => expect(screen.getByText(/Blueprint Liên ngành IT×MKT/)).toBeTruthy())
    expect(screen.getByText('Sẵn sàng mở Đăng ký')).toBeTruthy()
    expect(screen.getByText(/Tích hợp: INT-01/)).toBeTruthy()

    // Toggle plain-Vietnamese guide
    fireEvent.click(screen.getByRole('button', { name: 'Cách hoạt động?' }))
    expect(screen.getByText(/Quy trình 3 bước dễ hiểu/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Xem trước Dry-Run Diff' }))
    await waitFor(() => expect(screen.getByTestId('blueprint-dry-run-diff')).toBeTruthy())
    expect(screen.getByText(/Bảo toàn mục đã tùy chỉnh \(1\)/)).toBeTruthy()
  })

  it('renders Gate Template & Rubric name dropdowns in modal and shows clear Vietnamese error on dual-approval block', async () => {
    vi.mocked(api.listAcademicBlueprints).mockResolvedValue([
      {
        id: 22,
        academicSemesterId: 1,
        trackCode: 'IT_MKT',
        code: 'BP-DRAFT',
        name: 'Khung IT×MKT Chờ Duyệt',
        version: 1,
        status: 'IN_REVIEW',
        leadDepartmentId: 1,
        participatingDepartmentId: 2,
        config: {},
        concurrencyToken: 'tok22',
        createdBy: 1,
        createdAt: '2026-09-01T00:00:00Z',
        updatedAt: '2026-09-01T00:00:00Z',
        publishedAt: null,
        approvals: [
          { departmentId: 1, scopeRole: 'LEAD', decision: 'PENDING' },
          { departmentId: 2, scopeRole: 'PARTICIPATING', decision: 'PENDING' },
        ],
      },
    ])
    vi.mocked(api.getSemesterBlueprintReadiness).mockResolvedValue({
      academicSemesterId: 1,
      isReadyForRegistration: false,
      presentPeriodTypes: ['REGISTRATION'],
      missingPeriodTypes: ['EXECUTION'],
      publishedTracks: [],
      missingOrUnpublishedTracks: ['IT_MKT'],
      blockingIssues: ['Tracks without a PUBLISHED AcademicBlueprint: IT_MKT.'],
    })
    vi.mocked(api.publishAcademicBlueprint).mockRejectedValue(
      new HttpError('Interdisciplinary (IT_MKT) blueprint requires APPROVED sign-off', 422, { code: 'BLUEPRINT_DUAL_APPROVAL_REQUIRED' }),
    )

    render(
      <AcademicBlueprintPanel
        semesterId={1}
        actorDepartmentId={1}
        departments={[
          { id: 1, code: 'IT', name: 'Khoa CNTT' },
          { id: 2, code: 'MKT', name: 'Khoa Marketing' },
        ]}
      />,
    )

    await waitFor(() => expect(screen.getByText('Khung IT×MKT Chờ Duyệt')).toBeTruthy())

    // Negative test: Publish opens ImpactDiffSheet confirmation -> confirming triggers BE 422 -> humanized Vietnamese alert
    fireEvent.click(screen.getByRole('button', { name: 'Công bố' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Xác nhận công bố Blueprint' }))
    await waitFor(() => expect(screen.getByText(/bắt buộc phải có cả Khoa chủ trì và Khoa phối hợp/)).toBeTruthy())

    // Positive test: Create modal loads named dropdowns for Gate Template & Rubric and supports adding Sprints
    fireEvent.click(screen.getByRole('button', { name: 'Tạo Blueprint' }))
    await waitFor(() => expect(screen.getByLabelText('Chọn Mẫu cổng kiểm duyệt (Gate Template)')).toBeTruthy())
    expect(screen.getByText(/Review Gate chuẩn IT_MKT/)).toBeTruthy()
    expect(screen.getByText(/Rubric chuẩn IT_MKT/)).toBeTruthy()
    expect(screen.queryByText(/Công việc lõi bắt buộc \(khóa xóa\)/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '+ Thêm Sprint mẫu' }))
    expect(screen.getByDisplayValue('Sprint 3')).toBeTruthy()
  })

  it('displays linked milestone template name and submits blueprint drafts with zero pre-created tasks', async () => {
    vi.mocked(api.listAcademicBlueprints).mockResolvedValue([
      {
        id: 10005,
        academicSemesterId: 1,
        trackCode: 'IT_MKT',
        code: 'BP-ITMKT-60004',
        name: 'Khung kế hoạch Học vụ Liên ngành IT × Marketing (V4.0)',
        version: 1,
        status: 'PUBLISHED',
        leadDepartmentId: 1,
        participatingDepartmentId: 2,
        milestoneTemplateId: 2,
        config: {
          gateRules: [
            { code: 'G1', sequence: 1, title: 'Review 1', objective: 'Init', submissionOffsetWorkingDays: 10, reviewDurationWorkingDays: 3, revisionDurationWorkingDays: 5 },
          ],
          sprintRules: [{ originId: 'SP-1', name: 'Sprint 1', startOffsetWorkingDays: 0, durationWorkingDays: 10 }],
          milestoneRules: [],
          integrationDeliverables: [{ code: 'INT-01', title: 'Bridge', stages: ['G1', 'FINAL'] }],
        },
        concurrencyToken: 'tok10005',
        createdBy: 1,
        createdAt: '2026-12-04T00:00:00Z',
        updatedAt: '2026-12-06T00:00:00Z',
        publishedAt: '2026-12-04T00:00:00Z',
        approvals: [
          { departmentId: 1, scopeRole: 'LEAD', decision: 'APPROVED' },
          { departmentId: 2, scopeRole: 'PARTICIPATING', decision: 'APPROVED' },
        ],
      },
    ])
    vi.mocked(api.getSemesterBlueprintReadiness).mockResolvedValue({
      academicSemesterId: 1,
      isReadyForRegistration: true,
      presentPeriodTypes: ['REGISTRATION', 'EXECUTION'],
      missingPeriodTypes: [],
      publishedTracks: ['IT_MKT'],
      missingOrUnpublishedTracks: [],
      blockingIssues: [],
    })
    vi.mocked(api.createAcademicBlueprint).mockResolvedValue({
      id: 99,
      academicSemesterId: 1,
      trackCode: 'IT_ONLY',
      code: 'BP-IT-1',
      name: 'Khung IT không task sẵn',
      version: 1,
      status: 'DRAFT',
      leadDepartmentId: 1,
      milestoneTemplateId: 2,
      config: { gateRules: [], sprintRules: [], milestoneRules: [] },
      concurrencyToken: 'tok99',
      createdBy: 1,
      createdAt: '2026-12-06T00:00:00Z',
      updatedAt: '2026-12-06T00:00:00Z',
      publishedAt: null,
      approvals: [],
    })

    render(
      <AcademicBlueprintPanel
        semesterId={1}
        actorDepartmentId={1}
        departments={[
          { id: 1, code: 'IT', name: 'Khoa CNTT' },
          { id: 2, code: 'MKT', name: 'Khoa Marketing' },
        ]}
      />,
    )

    expect(await screen.findByText(/Mẫu mốc: Đồ án tốt nghiệp 16 tuần/)).toBeTruthy()
    expect(screen.queryByText(/công việc lõi khóa xóa/)).toBeNull()

    // Published blueprint can be inspected in read-only detail mode
    fireEvent.click(screen.getByRole('button', { name: 'Xem chi tiết' }))
    expect(await screen.findByText('Chi tiết Khung kế hoạch BP-ITMKT-60004 v1')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Lưu thay đổi' })).toBeNull()
    expect(screen.queryByRole('button', { name: '+ Thêm Sprint mẫu' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }))

    fireEvent.click(screen.getByRole('button', { name: 'Tạo Blueprint' }))
    await waitFor(() => expect(screen.getByLabelText('Chọn mẫu mốc tiến độ')).toBeTruthy())
    fireEvent.change(screen.getByPlaceholderText(/VD: Khung kế hoạch/), { target: { value: 'Khung IT không task sẵn' } })
    fireEvent.change(screen.getByLabelText('Chọn mẫu mốc tiến độ'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Tạo bản nháp' }))

    await waitFor(() => expect(api.createAcademicBlueprint).toHaveBeenCalledTimes(1))
    const payload = vi.mocked(api.createAcademicBlueprint).mock.calls[0][0]
    expect(payload.milestoneTemplateId).toBe(2)
    for (const ms of payload.config.milestoneRules ?? []) {
      expect(ms.coreTasks ?? []).toHaveLength(0)
    }
  })

  it('shows accurate calendar badge, localizes structured blockingRequirements, and triggers 1-click onOpenCalendar (CL-10)', async () => {
    const onOpenCalendar = vi.fn()
    vi.mocked(api.listAcademicBlueprints).mockResolvedValue([])
    vi.mocked(api.getSemesterBlueprintReadiness).mockResolvedValue({
      academicSemesterId: 1,
      isReadyForRegistration: false,
      presentPeriodTypes: ['REGISTRATION', 'EXECUTION'],
      missingPeriodTypes: [],
      publishedTracks: ['IT_ONLY', 'MKT_ONLY', 'IT_MKT'],
      missingOrUnpublishedTracks: [],
      blockingIssues: ['PeriodCalendar is not configured for EXECUTION period.'],
      blockingRequirements: [
        {
          code: 'PERIOD_CALENDAR_NOT_CONFIGURED',
          message: 'PeriodCalendar is not configured for EXECUTION period.',
          target: 'EXECUTION',
        },
      ],
    })

    render(
      <AcademicBlueprintPanel
        semesterId={1}
        actorDepartmentId={1}
        onOpenCalendar={onOpenCalendar}
      />,
    )

    expect(await screen.findByText('Chưa cấu hình Lịch làm việc')).toBeTruthy()
    expect(screen.queryByText('Chưa đủ Blueprint PUBLISHED')).toBeNull()
    expect(screen.getByText(/Chưa cấu hình Lịch làm việc & Ngày nghỉ lễ \(PeriodCalendar\) cho giai đoạn Thực hiện/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Cấu hình Lịch làm việc & Nạp ngày nghỉ lễ VN/ }))
    expect(onOpenCalendar).toHaveBeenCalledWith('EXECUTION')
  })

  it('shows combined badge when both Blueprint and PeriodCalendar blockers are present (CL-10)', async () => {
    vi.mocked(api.listAcademicBlueprints).mockResolvedValue([])
    vi.mocked(api.getSemesterBlueprintReadiness).mockResolvedValue({
      academicSemesterId: 1,
      isReadyForRegistration: false,
      presentPeriodTypes: ['REGISTRATION', 'EXECUTION'],
      missingPeriodTypes: [],
      publishedTracks: [],
      missingOrUnpublishedTracks: ['IT_MKT'],
      blockingIssues: [],
      blockingRequirements: [
        { code: 'BLUEPRINT_NOT_PUBLISHED', message: 'Missing blueprint for IT_MKT', target: 'IT_MKT' },
        { code: 'PERIOD_CALENDAR_NOT_CONFIGURED', message: 'Missing calendar for REGISTRATION', target: 'REGISTRATION' },
      ],
    })

    render(<AcademicBlueprintPanel semesterId={1} actorDepartmentId={1} />)

    expect(await screen.findByText('Thiếu Blueprint & Lịch làm việc')).toBeTruthy()
    expect(screen.getByText(/Liên ngành CNTT × Marketing/)).toBeTruthy()
    expect(screen.getByText(/giai đoạn Đăng ký \(REGISTRATION\)/)).toBeTruthy()
  })

  it('shows loading skeleton while initial fetch is pending instead of flashing empty state', async () => {
    let resolveList!: (value: api.AcademicBlueprintDto[]) => void
    let resolveReady!: (value: api.SemesterReadinessDto) => void
    vi.mocked(api.listAcademicBlueprints).mockReturnValue(new Promise(res => { resolveList = res }))
    vi.mocked(api.getSemesterBlueprintReadiness).mockReturnValue(new Promise(res => { resolveReady = res }))

    render(<AcademicBlueprintPanel semesterId={1} actorDepartmentId={1} />)

    expect(screen.getByRole('status', { name: 'Đang tải khung kế hoạch học vụ' })).toBeTruthy()
    expect(screen.queryByText(/Chưa có Khung kế hoạch học vụ nào/)).toBeNull()

    resolveList([])
    resolveReady({
      academicSemesterId: 1,
      isReadyForRegistration: true,
      presentPeriodTypes: ['REGISTRATION', 'EXECUTION'],
      missingPeriodTypes: [],
      publishedTracks: ['IT_ONLY'],
      missingOrUnpublishedTracks: [],
      blockingIssues: [],
    })

    expect(await screen.findByText(/Chưa có Khung kế hoạch học vụ nào/)).toBeTruthy()
  })
})
