import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { AuthSessionContext, type AuthSessionContextValue } from '../../features/auth/context/auth-session-context'
import { clearExplicitLogout, isExplicitLogout } from '../../features/auth/utils/intended-destination'
import * as actionApi from '../../features/calendar/action-aggregators-api'
import { AcademicWorkflowContext } from '../context/academic-workflow-context'
import { StudentJourneyContext, type StudentJourneyContextValue } from '../context/StudentJourneyContext'
import { Sidebar } from './Sidebar'

vi.mock('../../features/auth/components/SelfAvatarImage', () => ({ SelfAvatarImage: ({ initials }: { initials: string }) => <span>{initials}</span> }))
vi.mock('../../features/calendar/action-aggregators-api', () => ({
  getSupervisorTriageQueue: vi.fn(),
  getStudentNextActions: vi.fn(),
  getDepartmentUrgentActions: vi.fn(),
}))

beforeEach(() => {
  vi.mocked(actionApi.getSupervisorTriageQueue).mockResolvedValue({ asOfUtc: '', items: [], totalCount: 0, hasMore: false })
  vi.mocked(actionApi.getStudentNextActions).mockResolvedValue({ asOfUtc: '', projectId: 1, items: [], totalCount: 0, hasMore: false })
  vi.mocked(actionApi.getDepartmentUrgentActions).mockResolvedValue({ asOfUtc: '', departmentId: 1, items: [], totalCount: 0, hasMore: false })
})

afterEach(() => {
  cleanup()
  clearExplicitLogout()
  vi.clearAllMocks()
})

function mount(
  path = '/project/home',
  loading = false,
  roles: string[] = ['STUDENT'],
  projectStatus: string | null = 'ACTIVE',
  team: StudentJourneyContextValue['team'] = null,
) {
  const auth: AuthSessionContextValue = {
    session: {
      accessToken: 'unit-test',
      tokenType: 'Bearer',
      expiresAtUtc: '',
      refreshToken: '',
      refreshTokenExpiresAtUtc: '',
      user: {
        id: 1,
        fullName: roles.includes('DEPARTMENT_STAFF') ? 'Cán bộ Khoa' : roles.includes('LECTURER') ? 'Giảng viên' : roles.includes('ADMIN') ? 'Quản trị hệ thống' : 'Sinh viên kiểm thử',
        email: 'user@fpt.edu.vn',
        roles,
      },
    },
    status: 'authenticated',
    error: null,
    login: async () => { throw new Error('unused') },
    logout: async () => {},
    refreshProfile: async () => {},
    restoreSession: async () => {},
  }
  const journey: StudentJourneyContextValue = {
    journeyState: 'ACTIVE',
    profile: null,
    semester: null,
    period: null,
    team,
    project: projectStatus ? ({ id: 1, status: projectStatus } as NonNullable<StudentJourneyContextValue['project']>) : null,
    assignments: [],
    workflowContext: null,
    teamActions: null,
    projectActions: null,
    isLoading: loading,
    error: null,
    refreshAll: async () => {},
    setSimulatedJourneyState: () => {},
  }
  return render(
    <AuthSessionContext.Provider value={auth}>
      <AcademicWorkflowContext.Provider
        value={{
          currentUser: auth.session?.user ?? null,
          workflowContext: null,
          academic: null,
          authorization: { roles: [], permissions: [], departmentIds: roles.includes('DEPARTMENT_STAFF') ? [5] : [], majorIds: [] },
          status: 'ready',
          error: null,
          errorKind: null,
          refresh: async () => {},
        }}
      >
        <StudentJourneyContext.Provider value={journey}>
          <MemoryRouter initialEntries={[path]}>
            <Sidebar isOpen={false} onClose={() => {}} />
          </MemoryRouter>
        </StudentJourneyContext.Provider>
      </AcademicWorkflowContext.Provider>
    </AuthSessionContext.Provider>,
  )
}

describe('Sidebar Option A balanced role navigation', () => {
  it('renders 13 balanced student links in 4 open groups without nested accordions or bottom utility clutter', () => {
    mount('/project/stages', false, ['STUDENT'], 'FinalSubmission')
    const nav = screen.getByRole('navigation', { name: 'Danh mục chức năng' })
    // Option A: clean flat open groups (zero collapsible accordion buttons)
    expect(nav.querySelectorAll('button[aria-expanded]')).toHaveLength(0)
    const groupHeadings = Array.from(nav.querySelectorAll('.sidebar-group-heading')).map((el) => el.textContent?.trim())
    expect(groupHeadings).toEqual([
      'Tổng quan & Hồ sơ',
      'Tiến độ & Thực thi',
      'Tài liệu & Minh chứng',
      'Đánh giá & Bàn giao',
    ])
    expect(nav.querySelectorAll('a[href]')).toHaveLength(13)
    expect(screen.getByRole('link', { name: 'Tổng quan đồ án' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Hồ sơ & Thành viên' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Thẩm định Chặng 1–3' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Bảng công việc' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Mốc tiến độ & Lịch trình' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Đánh giá chéo thành viên' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Nộp hồ sơ cuối kỳ' })).toBeDefined()
    // Retired duplicate /project/workspace, pre-ACTIVE topics/periods, and TopHeader utilities are not in ACTIVE sidebar
    expect(screen.queryByRole('link', { name: 'Phối hợp nhóm' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Danh mục đề tài' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Tin nhắn' })).toBeNull()
  })

  it('renders 6 balanced lecturer links in 2 open groups with /profile?tab=lecturer', () => {
    mount('/lecturer/inbox', false, ['LECTURER'])
    const nav = screen.getByRole('navigation', { name: 'Danh mục chức năng' })
    expect(nav.querySelectorAll('a[href]')).toHaveLength(6)
    expect(screen.getByRole('link', { name: 'Việc cần xử lý' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Đồ án phụ trách' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Thẩm định Chặng' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Đề xuất đề tài' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Lịch làm việc & Lịch bận' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Hồ sơ & Định mức' }).getAttribute('href')).toBe('/profile?tab=lecturer')
  })

  it('renders 10 balanced department links in 3 open groups including 6-tab Academic Setup', () => {
    mount('/department/stage-reviews', false, ['DEPARTMENT_STAFF'])
    const nav = screen.getByRole('navigation', { name: 'Danh mục chức năng' })
    expect(nav.querySelectorAll('button[aria-expanded]')).toHaveLength(0)
    expect(nav.querySelectorAll('a[href]')).toHaveLength(10)
    const groupHeadings = Array.from(nav.querySelectorAll('.sidebar-group-heading')).map((el) => el.textContent?.trim())
    expect(groupHeadings).toEqual([
      'Điều hành & Sinh viên',
      'Đề tài & Phân công',
      'Chặng, Hội đồng & Cấu hình',
    ])
    expect(screen.getByRole('link', { name: 'Tổng quan bộ môn' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Sinh viên & Nhóm' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Thiết lập quy chế học vụ' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Điều phối Chặng 1–3' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Danh sách Hội đồng bảo vệ' })).toBeDefined()
  })

  it('renders 5 clean platform admin links isolated from academic governance menus', () => {
    mount('/admin/users', false, ['ADMIN'])
    const nav = screen.getByRole('navigation', { name: 'Danh mục chức năng' })
    expect(nav.querySelectorAll('a[href]')).toHaveLength(5)
    expect(screen.getByRole('link', { name: 'Quản trị tài khoản' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Tổ chức & Bộ môn' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Học kỳ & Cổng FPTU' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Kiểm toán & Quyền' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Giám sát tính năng AI' })).toBeDefined()
    expect(screen.queryByRole('link', { name: 'Duyệt đề cương' })).toBeNull()
  })

  it('shows navigation skeleton while student journey is loading', () => {
    mount('/project/home', true, ['STUDENT'])
    expect(screen.getByRole('status', { name: 'Đang tải điều hướng' })).toBeDefined()
  })

  it('sets aria-current="page" on merged/alias subroutes across roles', () => {
    mount('/supervisor/projects/7/workspace', false, ['LECTURER'])
    expect(screen.getByRole('link', { name: 'Đồ án phụ trách' }).getAttribute('aria-current')).toBe('page')
    cleanup()

    mount('/profile?tab=lecturer', false, ['LECTURER'])
    expect(screen.getByRole('link', { name: 'Hồ sơ & Định mức' }).getAttribute('aria-current')).toBe('page')
    cleanup()

    mount('/team', false, ['STUDENT'], 'ACTIVE')
    expect(screen.getByRole('link', { name: 'Hồ sơ & Thành viên' }).getAttribute('aria-current')).toBe('page')
    cleanup()

    mount('/project/gantt', false, ['STUDENT'], 'ACTIVE')
    expect(screen.getByRole('link', { name: 'Mốc tiến độ & Lịch trình' }).getAttribute('aria-current')).toBe('page')
    cleanup()

    mount('/project/result', false, ['STUDENT'], 'ACTIVE')
    expect(screen.getByRole('link', { name: 'Nộp hồ sơ cuối kỳ' }).getAttribute('aria-current')).toBe('page')
  })

  it('surfaces /topics and /project/periods prominently in Group 1 for pre-ACTIVE students', () => {
    mount('/project/home', false, ['STUDENT'], null)
    const nav = screen.getByRole('navigation', { name: 'Danh mục chức năng' })
    const groupHeadings = Array.from(nav.querySelectorAll('.sidebar-group-heading')).map((el) => el.textContent?.trim())
    expect(groupHeadings).toEqual(['Tổng quan & Hồ sơ', 'Tài liệu & Minh chứng'])
    expect(screen.getByRole('link', { name: 'Danh mục đề tài' }).getAttribute('href')).toBe('/topics')
    expect(screen.getByRole('link', { name: 'Kỳ đăng ký đồ án' }).getAttribute('href')).toBe('/project/periods')
  })

  it('marks explicit logout and navigates cleanly to /login without state.from (T07)', async () => {
    const logoutSpy = vi.fn().mockResolvedValue(undefined)
    function LoginSpy() {
      const loc = useLocation()
      return <p data-testid="sidebar-login-state">{JSON.stringify(loc.state ?? null)}</p>
    }
    const auth: AuthSessionContextValue = {
      session: {
        accessToken: 'unit-test',
        tokenType: 'Bearer',
        expiresAtUtc: '',
        refreshToken: '',
        refreshTokenExpiresAtUtc: '',
        user: { id: 1, fullName: 'Sinh viên', email: 'sv@fpt.edu.vn', roles: ['STUDENT'] },
      },
      status: 'authenticated',
      error: null,
      login: async () => { throw new Error('unused') },
      logout: logoutSpy,
      refreshProfile: async () => {},
      restoreSession: async () => {},
    }
    render(
      <AuthSessionContext.Provider value={auth}>
        <AcademicWorkflowContext.Provider
          value={{
            currentUser: auth.session?.user ?? null,
            workflowContext: null,
            academic: null,
            authorization: { roles: [], permissions: [], departmentIds: [], majorIds: [] },
            status: 'ready',
            error: null,
            errorKind: null,
            refresh: async () => {},
          }}
        >
          <MemoryRouter initialEntries={['/profile']}>
            <Routes>
              <Route path="/login" element={<LoginSpy />} />
              <Route path="*" element={<Sidebar isOpen={false} onClose={() => {}} />} />
            </Routes>
          </MemoryRouter>
        </AcademicWorkflowContext.Provider>
      </AuthSessionContext.Provider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }))
    expect(isExplicitLogout()).toBe(true)
    await waitFor(() => {
      expect(logoutSpy).toHaveBeenCalledTimes(1)
      expect(JSON.parse(screen.getByTestId('sidebar-login-state').textContent ?? 'null')).toEqual({ loggedOut: true })
    })
  })

  it('wires subtle live numeric action counters onto hot nav items for Lecturer, Student, and Department with silent fallback (T29)', async () => {
    vi.mocked(actionApi.getSupervisorTriageQueue).mockResolvedValueOnce({
      asOfUtc: '2026-10-10T00:00:00Z',
      totalCount: 6,
      hasMore: false,
      items: [
        { kind: 'GATE_REVIEW_ASSIGNMENT', id: 1, projectId: 9, title: 'Phản biện Chặng 2', status: 'PENDING', severity: 'HIGH', dueAt: null, deepLink: '/lecturer/stage-reviews' },
        { kind: 'REVIEWER_ASSIGNMENT', id: 2, projectId: 10, title: 'Phản biện Chặng 3', status: 'PENDING', severity: 'NORMAL', dueAt: null, deepLink: '/lecturer/stage-reviews' },
      ],
    })
    const lecturerView = mount('/lecturer/inbox', false, ['LECTURER'])
    expect((await screen.findByTestId('sidebar-badge-lecturer-inbox')).textContent).toBe('6')
    expect(screen.getByTestId('sidebar-badge-lecturer-stage-reviews').textContent).toBe('2')
    lecturerView.unmount()

    vi.mocked(actionApi.getStudentNextActions).mockResolvedValueOnce({
      asOfUtc: '2026-10-10T00:00:00Z',
      projectId: 1,
      totalCount: 3,
      hasMore: false,
      items: [
        { kind: 'PROGRESS_REPORT', id: 11, projectId: 1, title: 'Báo cáo tuần 6', status: 'DRAFT', severity: 'HIGH', dueAt: null, deepLink: '/project/reports' },
        { kind: 'PEER_VOTING_OPENED', id: 12, projectId: 1, title: 'Đánh giá chéo Mốc 4', status: 'OPEN', severity: 'HIGH', dueAt: null, deepLink: '/project/peer-contribution' },
      ],
    })
    const studentView = mount('/project/home', false, ['STUDENT'], 'ACTIVE')
    expect((await screen.findByTestId('sidebar-badge-student-reports')).textContent).toBe('1')
    expect(screen.getByTestId('sidebar-badge-student-peer-contribution').textContent).toBe('1')
    studentView.unmount()

    vi.mocked(actionApi.getDepartmentUrgentActions).mockResolvedValueOnce({
      asOfUtc: '2026-10-10T00:00:00Z',
      departmentId: 5,
      totalCount: 4,
      hasMore: false,
      items: [
        { kind: 'PROJECT_REVIEW', id: 21, projectId: 3, title: 'Đề cương chờ duyệt 1', status: 'SUBMITTED', severity: 'HIGH', dueAt: null, deepLink: '/department/projects/review/3' },
        { kind: 'PROJECT_REVIEW', id: 22, projectId: 4, title: 'Đề cương chờ duyệt 2', status: 'SUBMITTED', severity: 'NORMAL', dueAt: null, deepLink: '/department/projects/review/4' },
      ],
    })
    const deptView = mount('/department/control-tower', false, ['DEPARTMENT_STAFF'])
    expect((await screen.findByTestId('sidebar-badge-governance-review')).textContent).toBe('2')
    deptView.unmount()

    // Graceful silent fallback on API failure (zero alerts or spinners)
    vi.mocked(actionApi.getSupervisorTriageQueue).mockRejectedValueOnce(new Error('503 unavailable'))
    mount('/lecturer/inbox', false, ['LECTURER'])
    await waitFor(() => expect(actionApi.getSupervisorTriageQueue).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByTestId('sidebar-badge-lecturer-inbox')).toBeNull()
  })

  it('displays all 5 member avatars for a 5-member team and +N overflow chip when >5 members', () => {
    const fiveMembers = [
      { userId: 1, fullName: 'Võ Văn Đông', role: 'LEADER' },
      { userId: 2, fullName: 'Trần Bảo Ngọc', role: 'MEMBER' },
      { userId: 3, fullName: 'Nguyễn Minh Tuấn', role: 'MEMBER' },
      { userId: 4, fullName: 'Vũ Quang Vinh', role: 'MEMBER' },
      { userId: 5, fullName: 'Lê Gia Huy', role: 'MEMBER' },
    ]
    const fiveTeam = {
      id: 10,
      code: 'G01',
      name: 'GreenBite',
      members: fiveMembers,
    } as unknown as NonNullable<StudentJourneyContextValue['team']>

    const fiveView = mount('/project/home', false, ['STUDENT'], 'ACTIVE', fiveTeam)
    const fiveLink = screen.getByRole('link', { name: 'Xem nhóm đồ án (5 thành viên)' })
    const fiveDots = Array.from(fiveLink.querySelectorAll('.ui-avatar-dot')).map((el) => el.textContent?.trim())
    expect(fiveDots).toEqual(['VĐ', 'TN', 'NT', 'VV', 'LH'])
    expect(fiveLink.querySelector('.ui-avatar-dot--overflow')).toBeNull()
    expect(fiveLink.textContent).toContain('5 thành viên')
    fiveView.unmount()

    const sevenTeam = {
      id: 11,
      code: 'G02',
      name: 'GreenBite Plus',
      members: [
        ...fiveMembers,
        { userId: 6, fullName: 'Phạm Thùy Dương', role: 'MEMBER' },
        { userId: 7, fullName: 'Hoàng Gia Bảo', role: 'MEMBER' },
      ],
    } as unknown as NonNullable<StudentJourneyContextValue['team']>

    mount('/project/home', false, ['STUDENT'], 'ACTIVE', sevenTeam)
    const sevenLink = screen.getByRole('link', { name: 'Xem nhóm đồ án (7 thành viên)' })
    const sevenDots = Array.from(sevenLink.querySelectorAll('.ui-avatar-dot')).map((el) => el.textContent?.trim())
    expect(sevenDots).toEqual(['VĐ', 'TN', 'NT', 'VV', 'LH', '+2'])
    expect(sevenLink.querySelector('.ui-avatar-dot--overflow')?.textContent?.trim()).toBe('+2')
    expect(sevenLink.textContent).toContain('7 thành viên')
  })
})
