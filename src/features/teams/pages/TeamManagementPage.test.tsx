import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { TeamManagementPage } from './TeamManagementPage'

const mocks = vi.hoisted(() => ({ useTeamManagement: vi.fn(), getMajors: vi.fn(), qualification: vi.fn(() => null) }))
vi.mock('../hooks/useTeamManagement', () => ({ useTeamManagement: mocks.useTeamManagement }))
vi.mock('../../../services/service-gateway', () => ({ services: { academic: { getMajors: mocks.getMajors } } }))
vi.mock('../../qualifications/components/StudentQualificationCard', () => ({ StudentQualificationCard: mocks.qualification }))
afterEach(() => { cleanup(); vi.clearAllMocks() })

const locked = {
  team: { id: 2, name: 'Nhóm đồ án', code: 'SE-2', status: 'LOCKED', members: [{ userId: 9, fullName: 'Mai Anh', majorId: 3, isLeader: true, isEligibleStudent: true }], eligibility: { canRegister: false, rosterLocked: true, reasons: ['ROSTER_LOCKED'] } },
  profile: { id: 9, fullName: 'Mai Anh', studentCode: 'SE123' }, semester: { name: 'Fall 2026' }, period: null,
  workflowContext: { academic: { organization: { id: 1 } } }, isLoading: false, currentUserId: 9, rosterLocked: true, permissions: {},
  sentInvitations: [], receivedInvitations: [], leaderChangeRequests: [], isMutationPending: () => false,
}
describe('Team workspace cleanup', () => {
  it.each([
    [[5, 5], 5, '5'],
    [[1, 1], 5, '2'],
    [[], 5, '5'],
    [[5, 5], null, '—'],
  ])('bounds the displayed roster by policy and major quotas %j / %s', async (quotas, periodMaximum, expected) => {
    mocks.getMajors.mockResolvedValue([])
    mocks.useTeamManagement.mockReturnValue({
      ...locked,
      period: periodMaximum === null ? null : { maxTeamSize: periodMaximum },
      team: { ...locked.team, academicScope: { requirements: (quotas as number[]).map(maxMembers => ({ maxMembers })) } },
    })
    render(<MemoryRouter><TeamManagementPage /></MemoryRouter>)
    expect(await screen.findByText(`1 / ${expected} thành viên`)).toBeTruthy()
  })
  it('shows a sent-invitation failure without replacing the member workspace error state', async () => {
    mocks.getMajors.mockResolvedValue([{ id: 3, name: 'Kỹ thuật phần mềm' }])
    mocks.useTeamManagement.mockReturnValue({ ...locked, sentInvitationError: { kind: 'forbidden', message: 'Bạn không có quyền thực hiện thao tác này trong phạm vi nhóm hiện tại.' }, retry: vi.fn() })
    render(<MemoryRouter><TeamManagementPage /></MemoryRouter>)
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', expect.stringContaining('Chưa tải được lời mời đã gửi'))
    expect(screen.getByText('Danh sách thành viên đã được chốt theo hồ sơ đồ án.')).toBeTruthy()
  })
  it('shows a finalized roster without a failed registration banner or empty invitation panels', async () => {
    mocks.getMajors.mockResolvedValue([{ id: 3, name: 'Kỹ thuật phần mềm' }])
    mocks.useTeamManagement.mockReturnValue(locked)
    render(<MemoryRouter><TeamManagementPage /></MemoryRouter>)
    expect(await screen.findByText('Kỹ thuật phần mềm')).toBeTruthy()
    expect(screen.queryByText(/FAIL|Nhóm cần hoàn thiện điều kiện đăng ký|Backend|Major #/)).toBeNull()
    expect(screen.queryByRole('button', { name: /Lời mời đã gửi/ })).toBeNull()
    expect(mocks.qualification).not.toHaveBeenCalled()
    expect(screen.getByText('Danh sách thành viên đã được chốt theo hồ sơ đồ án.')).toBeTruthy()
  })
  it('keeps loading neutral while team context is unknown', () => {
    mocks.useTeamManagement.mockReturnValue({ ...locked, isLoading: true, team: null, workflowContext: null })
    render(<MemoryRouter><TeamManagementPage /></MemoryRouter>)
    expect(screen.getByRole('status', { name: 'Đang tải…' })).toBeTruthy()
    expect(screen.queryByRole('heading')).toBeNull()
    expect(mocks.qualification).not.toHaveBeenCalled()
  })
  it('renders plain Vietnamese forming status instead of Đang kiện toàn', async () => {
    mocks.getMajors.mockResolvedValue([{ id: 3, name: 'Kỹ thuật phần mềm' }])
    mocks.useTeamManagement.mockReturnValue({
      ...locked,
      rosterLocked: false,
      team: {
        ...locked.team,
        status: 'FORMING',
        eligibility: { canRegister: false, rosterLocked: false, reasons: ['TOO_FEW_MEMBERS'] },
      },
    })
    render(<MemoryRouter><TeamManagementPage /></MemoryRouter>)
    expect(await screen.findByText('Đang lập nhóm')).toBeTruthy()
    expect(screen.queryByText(/kiện toàn/i)).toBeNull()
  })

  it('hides "Bắt đầu tạo nhóm ngay" when permissions.canCreateTeam is false (N1 registration window locked — T05)', async () => {
    mocks.getMajors.mockResolvedValue([])
    const noTeamBase = {
      ...locked,
      team: null,
      rosterLocked: false,
      candidates: { items: [], page: 1, pageSize: 12, totalCount: 0, totalPages: 0 },
      candidateSearch: '',
      isLoadingCandidates: false,
      setCandidateSearch: vi.fn(),
      setCandidatePage: vi.fn(),
      retryCandidates: vi.fn(),
    }
    mocks.useTeamManagement.mockReturnValue({
      ...noTeamBase,
      permissions: { canCreateTeam: false },
      teamActions: { actions: [{ code: 'create_team', allowed: false, reasons: ['REGISTRATION_WINDOW_CLOSED'] }] },
    })

    const { unmount } = render(<MemoryRouter><TeamManagementPage /></MemoryRouter>)
    expect(await screen.findByText('Bạn chưa tham gia nhóm đồ án nào')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Bắt đầu tạo nhóm ngay/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /Thành lập Nhóm Mới/i })).toBeNull()
    expect(screen.getByText(/Đợt đăng ký nhóm \(N1\) hiện chưa mở hoặc đã khóa/i)).toBeTruthy()
    unmount()

    mocks.useTeamManagement.mockReturnValue({
      ...noTeamBase,
      permissions: { canCreateTeam: false },
      teamActions: { actions: [{ code: 'create_team', allowed: false, reasons: ['QUALIFICATION_NOT_VERIFIED'] }] },
    })
    const { unmount: unmountQual } = render(<MemoryRouter><TeamManagementPage /></MemoryRouter>)
    expect(await screen.findByText(/đủ điều kiện làm đồ án của bạn chưa được xác minh/i)).toBeTruthy()
    expect(screen.queryByText(/Đợt đăng ký nhóm \(N1\)/i)).toBeNull()
    unmountQual()

    mocks.useTeamManagement.mockReturnValue({
      ...noTeamBase,
      permissions: { canCreateTeam: true },
    })
    render(<MemoryRouter><TeamManagementPage /></MemoryRouter>)
    expect(await screen.findByRole('button', { name: /Bắt đầu tạo nhóm ngay/i })).toBeTruthy()
  })
})
