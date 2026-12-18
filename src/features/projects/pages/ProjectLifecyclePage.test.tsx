import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { EmbeddedWorkspaceProvider } from '../../../components/ui/EmbeddedWorkspaceContext'
import { ProjectLifecyclePage } from './ProjectLifecyclePage'

const mocks = vi.hoisted(() => ({
  useProjectLifecycle: vi.fn(),
  useStudentJourney: vi.fn(),
  getHistory: vi.fn(),
}))

vi.mock('../hooks/useProjectLifecycle', () => ({ useProjectLifecycle: mocks.useProjectLifecycle }))
vi.mock('../../../app/context', () => ({ useStudentJourney: mocks.useStudentJourney }))
vi.mock('../../../services/service-gateway', () => ({ services: { project: { getHistory: mocks.getHistory } } }))
vi.mock('../api/discipline-governance-api', () => ({ getProjectResponsibilities: vi.fn().mockResolvedValue({ items: [], isSnapshot: true, isAvailable: true, concurrencyToken: null }) }))

const journey = {
  project: {
    id: 2, teamId: 2, teamName: 'AI-PMS', code: 'SEP490-FA26-AIPMS', title: 'AI-PMS thật',
    status: 'ACTIVE', registeredAt: '2026-08-20', createdBy: 9, createdByName: 'Nguyễn Minh Khang',
    createdAt: '2026-08-20', updatedAt: '2026-09-12', concurrencyToken: 'token',
    objectives: 'Theo dõi tiến độ thật', expectedOutput: 'Web platform',
    majors: [{ id: 1, majorId: 3, majorCode: 'SE', majorName: 'Software Engineering' }], tags: [],
  },
  team: {
    id: 2, academicSemesterId: 2, code: 'SEP490_G01', name: 'AI-PMS', status: 'LOCKED',
    members: [{ userId: 9, fullName: 'Nguyễn Minh Khang', majorId: 3, isEligibleStudent: true, isLeader: true }],
    eligibility: { canRegister: false, rosterLocked: true, reasons: ['ROSTER_LOCKED'] },
  },
  assignments: [{ id: 1, projectId: 2, supervisorProfileId: 2, supervisorUserId: 3, supervisorName: 'Nguyễn Hoàng Minh', supervisorRequestId: 1, isPrimary: true, assignedAt: '2026-09-12' }],
  semester: { name: 'Fall 2026' },
  isLoading: false,
  error: null,
}

beforeEach(() => {
  mocks.useStudentJourney.mockReturnValue(journey)
  mocks.getHistory.mockResolvedValue([])
  mocks.useProjectLifecycle.mockReturnValue({ data: { states: [] }, error: null, isLoading: false, isForbidden: false, isEmpty: true, retry: vi.fn() })
})

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('ProjectLifecyclePage', () => {
  it('renders only backend-backed project, team and supervisor data', async () => {
    render(<ProjectLifecyclePage />, { wrapper: MemoryRouter })
    expect(screen.getByText(/AI-PMS thật/)).toBeDefined()
    expect(screen.getAllByText('Nguyễn Minh Khang').length).toBeGreaterThan(0)
    expect(screen.getByText('Nguyễn Hoàng Minh')).toBeDefined()
    expect(screen.queryByText(/Mô phỏng/)).toBeNull()
  })

  it('does not render the API and state-machine debug section', async () => {
    render(<ProjectLifecyclePage />, { wrapper: MemoryRouter })
    expect(await screen.findByText('Chưa có lịch sử đồ án.')).toBeDefined()
    expect(screen.queryByText(/GET \/api|Domain workflow|backend hỗ trợ/)).toBeNull()
    expect(screen.getByText('Đang thực hiện')).toBeDefined()
  })

  it('keeps a history error distinct from an empty history', async () => {
    mocks.getHistory.mockRejectedValue(new Error('SQL details'))
    render(<ProjectLifecyclePage />, { wrapper: MemoryRouter })
    expect((await screen.findByRole('alert')).textContent).toContain('Chưa tải được lịch sử đồ án')
    expect(screen.queryByText('Chưa có lịch sử đồ án.')).toBeNull()
    expect(screen.queryByText('SQL details')).toBeNull()
  })

  it('shows revision feedback and edit/resubmit link on REVISION_REQUIRED for team leader', async () => {
    mocks.useStudentJourney.mockReturnValue({
      ...journey,
      profile: { id: 9, fullName: 'Nguyễn Minh Khang' },
      project: { ...journey.project, status: 'REVISION_REQUIRED' },
      projectActions: {
        actions: [{ code: 'edit_project_draft', allowed: true, reasons: [] }],
      },
    })
    mocks.getHistory.mockResolvedValue([
      { id: 10, projectId: 2, oldStatus: 'UNDER_REVIEW', newStatus: 'REVISION_REQUIRED', changedBy: 1, changedByName: 'Trưởng bộ môn IT', reason: 'Bổ sung sơ đồ kiến trúc tích hợp.', changedAt: '2026-11-29T10:00:00Z' },
    ])
    render(<ProjectLifecyclePage />, { wrapper: MemoryRouter })
    expect(screen.getByText('Bộ môn yêu cầu chỉnh sửa đề cương')).toBeDefined()
    expect((await screen.findAllByText(/Bổ sung sơ đồ kiến trúc tích hợp/)).length).toBeGreaterThan(0)
    const editLink = screen.getByRole('link', { name: /Chỉnh sửa & Nộp lại đề cương/ })
    expect(editLink.getAttribute('href')).toBe('/project/edit')
  })

  it('shows leader-only guidance without edit link on REVISION_REQUIRED for non-leader member', async () => {
    mocks.useStudentJourney.mockReturnValue({
      ...journey,
      profile: { id: 12, fullName: 'Thành viên MKT' },
      project: { ...journey.project, status: 'REVISION_REQUIRED' },
      projectActions: {
        actions: [{ code: 'edit_project_draft', allowed: false, reasons: ['TEAM_LEADER_REQUIRED'] }],
      },
    })
    render(<ProjectLifecyclePage />, { wrapper: MemoryRouter })
    expect(screen.getByText(/Chỉ Trưởng nhóm mới có quyền chỉnh sửa và nộp lại đề cương/)).toBeDefined()
    expect(screen.queryByRole('link', { name: /Chỉnh sửa & Nộp lại đề cương/ })).toBeNull()
    expect(screen.getByRole('link', { name: 'Xem tiến trình thẩm định' }).getAttribute('href')).toBe('/project/status')
  })

  it('renders compact summary strip, structured objectives/output prose, and hides duplicate Refresh button when embedded', () => {
    mocks.useStudentJourney.mockReturnValue({
      ...journey,
      project: {
        ...journey.project,
        objectives: 'Xây dựng hệ thống quản lý đồ án.\n- Hỗ trợ phân quyền đa ngành\n- Theo dõi thẩm định Chặng 1–3',
        expectedOutput: 'Ứng dụng web React + API .NET.\n- Báo cáo SRS/SDD hoàn chỉnh',
      },
    })

    const { container } = render(
      <MemoryRouter>
        <EmbeddedWorkspaceProvider>
          <ProjectLifecyclePage />
        </EmbeddedWorkspaceProvider>
      </MemoryRouter>,
    )

    expect(container.querySelector('.ws-metric-strip--unified')).not.toBeNull()
    expect(container.querySelector('.lifecycle-summary-strip')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Làm mới' })).toBeNull()
    expect(screen.getByText('Hỗ trợ phân quyền đa ngành')).toBeTruthy()
    expect(screen.getByText('Báo cáo SRS/SDD hoàn chỉnh')).toBeTruthy()
  })
})
