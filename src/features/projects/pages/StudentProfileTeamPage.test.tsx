import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { StudentProfileTeamPage } from './StudentProfileTeamPage'

const journeyMock = vi.hoisted(() => ({ useStudentJourney: vi.fn() }))
const navigateMock = vi.hoisted(() => vi.fn())
const historyMock = vi.hoisted(() => ({ getHistory: vi.fn() }))
const authMock = vi.hoisted(() => ({ useAuthSession: vi.fn() }))
const workflowMock = vi.hoisted(() => ({ useAcademicWorkflow: vi.fn() }))
const discoveryMock = vi.hoisted(() => ({ useTopicDiscovery: vi.fn() }))

vi.mock('../../../app/context', () => journeyMock)
vi.mock('../../../app/context/useStudentJourney', () => journeyMock)
vi.mock('../../../app/context/useAcademicWorkflow', () => workflowMock)
vi.mock('../../../features/auth/context/useAuthSession', () => authMock)
vi.mock('../../../services/service-gateway', () => ({ services: { project: { getHistory: historyMock.getHistory } } }))
vi.mock('../api/discipline-governance-api', () => ({
  getProjectResponsibilities: vi.fn().mockResolvedValue({ items: [], isSnapshot: true, isAvailable: true, concurrencyToken: null }),
}))
vi.mock('../../registration/hooks/useTopicDiscovery', () => discoveryMock)
vi.mock('../../teams/pages/TeamManagementPage', () => ({ TeamManagementPage: () => <div>TeamPanel</div> }))
vi.mock('../../working-agreement/ProjectWorkingAgreementPage', () => ({ ProjectWorkingAgreementPage: () => <div>AgreementPanel</div> }))
vi.mock('../../academic/pages/ProjectPeriodCatalogPage', () => ({ ProjectPeriodCatalogPage: () => <div>PeriodsPanel</div> }))
vi.mock('react-router-dom', async () => ({
  ...(await vi.importActual<typeof import('react-router-dom')>('react-router-dom')),
  useNavigate: () => navigateMock,
}))

const refreshAll = vi.fn().mockResolvedValue(undefined)

beforeEach(() => {
  vi.clearAllMocks()
  refreshAll.mockResolvedValue(undefined)
  historyMock.getHistory.mockResolvedValue([])
  authMock.useAuthSession.mockReturnValue({ session: { accessToken: 'tok' } })
  workflowMock.useAcademicWorkflow.mockReturnValue({
    academic: {
      selectedSemester: { id: 1, code: 'FA26', name: 'Fall 2026' },
      periods: [{ id: 2, periodType: 'REGISTRATION', isOpen: true }],
      majors: [{ id: 3, code: 'SE', name: 'Kỹ thuật phần mềm' }],
    },
  })
  discoveryMock.useTopicDiscovery.mockReturnValue({
    topics: [
      {
        id: 11,
        code: 'TOP-11',
        status: 'PUBLISHED',
        projectPeriodId: 2,
        academicSemesterId: 1,
        leadDepartmentId: 1,
        leadDepartmentName: 'Kỹ thuật phần mềm',
        title: 'Nền tảng thương mại xanh',
        description: 'Xây dựng hệ sinh thái kết nối nông sản sạch và quản lý đơn hàng thông minh.',
        problemStatement: null,
        objectives: null,
        expectedOutput: null,
        domain: null,
        technologies: [],
        keywords: [],
        projectMode: 'INTERDISCIPLINARY',
        primaryMajorId: 3,
        requirements: [],
        concurrencyToken: 'tok',
        closeReason: null,
        maxTeams: 2,
        selectedTeamCount: 0,
      },
    ],
    totalCount: 1,
    isLoading: false,
    error: null,
    errorKind: null,
    retry: vi.fn(),
  })
  journeyMock.useStudentJourney.mockReturnValue({
    isLoading: false,
    error: null,
    profile: { id: 9, fullName: 'Nguyễn Minh Khang', majorId: 3 },
    semester: { id: 1, name: 'Fall 2026' },
    project: {
      id: 2,
      teamId: 2,
      teamName: 'GreenBite',
      code: 'SEP490-FA26-GB',
      title: 'GreenBite Platform',
      status: 'ACTIVE',
      registeredAt: '2026-08-20',
      createdBy: 9,
      createdByName: 'Nguyễn Minh Khang',
      createdAt: '2026-08-20',
      updatedAt: '2026-09-12',
      concurrencyToken: 'token',
      objectives: 'Xây dựng nền tảng nông sản sạch.',
      expectedOutput: 'Ứng dụng web và tài liệu đặc tả.',
      majors: [{ id: 1, majorId: 3, majorCode: 'SE', majorName: 'Kỹ thuật phần mềm' }],
      tags: [],
    },
    team: {
      id: 2,
      academicSemesterId: 1,
      code: 'SEP490_G01',
      name: 'GreenBite',
      status: 'LOCKED',
      members: [{ userId: 9, fullName: 'Nguyễn Minh Khang', majorId: 3, isEligibleStudent: true, isLeader: true }],
      eligibility: { canRegister: false, rosterLocked: true, reasons: ['ROSTER_LOCKED'] },
    },
    assignments: [],
    refreshAll,
  })
})

afterEach(cleanup)

describe('StudentProfileTeamPage (V7 Header, Inline Refresh & Compact Topics Bar)', () => {
  it('renders H1 "Hồ sơ & Thành viên" with a single inline Refresh button in the header and no orphan Refresh row', () => {
    render(
      <MemoryRouter initialEntries={['/project/profile-team']}>
        <StudentProfileTeamPage />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { level: 1, name: 'Hồ sơ & Thành viên' })).toBeTruthy()
    const refreshButtons = screen.getAllByRole('button', { name: 'Làm mới' })
    expect(refreshButtons).toHaveLength(1)

    fireEvent.click(refreshButtons[0])
    expect(refreshAll).toHaveBeenCalledTimes(1)
  })

  it('hides the propose-topic action when the project is already active (read-only lookup mode)', () => {
    render(
      <MemoryRouter initialEntries={['/project/profile-team?tab=topics-periods']}>
        <StudentProfileTeamPage />
      </MemoryRouter>,
    )

    // Both bulky stacked alert boxes are gone
    expect(screen.queryByText(/Chế độ tra cứu \(chỉ xem\):/)).toBeNull()
    expect(screen.queryByText(/Tham khảo các đề tài đã công bố/)).toBeNull()
    // Header Refresh button is scoped to lifecycle tab so non-lifecycle tabs never show a deceptive stale refresh
    expect(screen.queryByRole('button', { name: 'Làm mới' })).toBeNull()

    // Compact inline read-only pill is shown and proposing a new custom topic is hidden
    expect(screen.getByText('Chỉ xem · Tra cứu')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Đề xuất đề tài riêng/ })).toBeNull()

    // Sleek Topic Card footer shows department + compact detail button
    expect(screen.getByText('Chi tiết')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Xem chi tiết' })).toBeTruthy()
  })

  it('shows the inline propose-topic action when the student does not yet have an active project', () => {
    const current = journeyMock.useStudentJourney.mock.results[0]?.value ?? journeyMock.useStudentJourney()
    journeyMock.useStudentJourney.mockReturnValue({
      ...current,
      project: null,
    })

    render(
      <MemoryRouter initialEntries={['/project/profile-team?tab=topics-periods']}>
        <StudentProfileTeamPage />
      </MemoryRouter>,
    )

    expect(screen.queryByText('Chỉ xem · Tra cứu')).toBeNull()
    const proposeButtons = screen.getAllByRole('button', { name: /Đề xuất đề tài riêng/ })
    expect(proposeButtons).toHaveLength(1)

    fireEvent.click(proposeButtons[0])
    expect(navigateMock).toHaveBeenCalledWith('/project/source')
  })
})
