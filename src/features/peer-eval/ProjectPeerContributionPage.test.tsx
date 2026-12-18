import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ProjectPeerContributionPage } from './ProjectPeerContributionPage'
import { AuthSessionContext, type AuthSessionContextValue } from '../auth/context/auth-session-context'
import { ExecutionAccessProvider } from '../execution/context/ExecutionAccessProvider'
import type { ExecutionAccess } from '../execution/context/ExecutionAccessContext'
import { StudentJourneyContext, type StudentJourneyContextValue } from '../../app/context'
import { HttpError } from '../../services/http/http-client'

const apiMocks = vi.hoisted(() => ({
  getPeerRounds: vi.fn(),
  getBoxVotingSummary: vi.fn(),
  getMyPeerEvaluation: vi.fn(),
  savePeerEvaluationDraft: vi.fn(),
  submitPeerEvaluation: vi.fn(),
  openMilestone4BoxVotingRound: vi.fn(),
  overrideClosePeerRound: vi.fn(),
}))
const reviewGatesMocks = vi.hoisted(() => ({
  getStudentReviewTimeline: vi.fn(),
}))

vi.mock('./peer-eval-api', () => apiMocks)
vi.mock('../review-gates/api/review-gates-api', () => reviewGatesMocks)

function makeAuth(roles: string[], id = 10): AuthSessionContextValue {
  return {
    session: {
      accessToken: 'tok',
      tokenType: 'Bearer',
      expiresAtUtc: '2026-12-31T00:00:00Z',
      refreshToken: 'ref',
      refreshTokenExpiresAtUtc: '2026-12-31T00:00:00Z',
      user: { id, email: 'u@fpt.edu.vn', fullName: 'Nguyễn Văn A', roles },
    },
    status: 'authenticated',
    error: null,
    login: vi.fn(),
    refreshProfile: vi.fn(),
    logout: vi.fn(),
    restoreSession: vi.fn(),
  }
}

function makeJourney(projectId: number | null, userId = 10, isLeader = false): StudentJourneyContextValue {
  return {
    journeyState: 'ACTIVE',
    profile: { id: userId } as StudentJourneyContextValue['profile'],
    semester: null,
    period: null,
    team: projectId ? ({ id: 1, members: [{ userId, isLeader }] } as unknown as StudentJourneyContextValue['team']) : null,
    project: projectId ? ({ id: projectId, title: 'Đồ án AI-PMS' } as StudentJourneyContextValue['project']) : null,
    assignments: [],
    workflowContext: null,
    teamActions: null,
    projectActions: null,
    isLoading: false,
    error: null,
    refreshAll: vi.fn(),
    setSimulatedJourneyState: vi.fn(),
  }
}

const fiveMemberRound = {
  id: 50,
  projectId: 77,
  title: 'Đánh giá chéo Mốc 4',
  status: 'OPEN' as const,
  opensAt: '2026-12-01T00:00:00Z',
  closesAt: '2026-12-15T00:00:00Z',
  concurrencyToken: 'round-tok-1',
  memberCount: 5,
  canManage: false,
  canSubmit: true,
  reasons: [],
  roster: [
    { userId: 10, majorId: 1, fullName: 'SV Self' },
    { userId: 11, majorId: 1, fullName: 'SV Peer 1' },
    { userId: 12, majorId: 1, fullName: 'SV Peer 2' },
    { userId: 13, majorId: 1, fullName: 'SV Peer 3' },
    { userId: 14, majorId: 1, fullName: 'SV Peer 4' },
  ],
}

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

describe('ProjectPeerContributionPage (V5.2 Champion Box Voting)', () => {
  it('resolves student projectId from StudentJourneyContext, never calls /summary (anonymity), and enforces exact 70% threshold', async () => {
    apiMocks.getPeerRounds.mockResolvedValue({ items: [fiveMemberRound], page: 1, pageSize: 20, totalCount: 1, totalPages: 1 })
    apiMocks.getMyPeerEvaluation.mockResolvedValue({ roundId: 50, status: 'NOT_STARTED', submission: null })
    apiMocks.savePeerEvaluationDraft.mockResolvedValue({ id: 9, roundId: 50, authorId: 10, status: 'DRAFT', concurrencyToken: 'sub-1', updatedAt: '2026-12-11T00:00:00Z', items: [] })
    apiMocks.submitPeerEvaluation.mockResolvedValue({ id: 9, roundId: 50, authorId: 10, status: 'SUBMITTED', concurrencyToken: 'sub-2', updatedAt: '2026-12-11T00:00:00Z', items: [] })

    render(
      <MemoryRouter initialEntries={['/project/peer-contribution']}>
        <AuthSessionContext.Provider value={makeAuth(['STUDENT'], 10)}>
          <StudentJourneyContext.Provider value={makeJourney(77, 10)}>
            <ProjectPeerContributionPage />
          </StudentJourneyContext.Provider>
        </AuthSessionContext.Provider>
      </MemoryRouter>,
    )

    expect(await screen.findByText('SV Peer 1')).toBeTruthy()
    // Must NEVER call summary as student (BE enforces 403 for student anonymity)
    expect(apiMocks.getBoxVotingSummary).not.toHaveBeenCalled()
    expect(screen.queryByText(/Tab 1 · Champion Box Voting/i)).toBeNull()
    expect(screen.queryByText(/Đối chiếu Đóng góp 2 cột/i)).toBeNull()

    // Distribute evenly: 4 peers => 25 each, Peer 1 champion
    // Champion note >= 10 chars is required, so submit stays disabled until provided!
    fireEvent.click(screen.getByRole('button', { name: 'Chia đều nháp' }))
    const submitBtn = screen.getByRole('button', { name: 'Gửi phiếu Đánh giá chéo' }) as HTMLButtonElement
    expect(submitBtn.disabled).toBe(true)
    expect(screen.getByText(/Thiếu lời ghi nhận Champion \(>=10 ký tự\)/i)).toBeTruthy()

    const commentBoxes = screen.getAllByPlaceholderText(/lý do khách quan|Ghi nhận điểm nổi bật|đóng góp của đồng đội/i)
    fireEvent.change(commentBoxes[0], { target: { value: 'Đóng góp tích cực và hỗ trợ cả nhóm hoàn thành đúng tiến độ.' } })
    expect(submitBtn.disabled).toBe(false)

    // Set Peer 1 to 17 and Peer 2 to 33 (total still 100):
    // 17 * 4 = 68 < 70 => MUST require >= 30-char comment and disable submit if shorter!
    const pointInputs = screen.getAllByLabelText(/Phân bổ quỹ \(0–100\)/i)
    fireEvent.change(pointInputs[0], { target: { value: '17' } })
    fireEvent.change(pointInputs[1], { target: { value: '33' } })
    fireEvent.change(commentBoxes[0], { target: { value: 'Ngắn hơn 30 ký tự' } })
    expect(submitBtn.disabled).toBe(true)
    expect(screen.getByText(/Bắt buộc ≥ 30 ký tự do phân bổ dưới 18 điểm/i)).toBeTruthy()

    // Provide >= 30 char comment -> submit re-enabled
    fireEvent.change(commentBoxes[0], { target: { value: 'Bạn chưa hoàn thành 2 đầu việc quan trọng đúng hạn trong sprint 3.' } })
    expect(submitBtn.disabled).toBe(false)

    fireEvent.click(submitBtn)
    await waitFor(() => expect(apiMocks.submitPeerEvaluation).toHaveBeenCalledWith(77, 50, 'sub-1'))
  })

  it('loads 2-column comparison summary and override-close action for lecturer/staff route with :projectId', async () => {
    apiMocks.getPeerRounds.mockResolvedValue({
      items: [{ ...fiveMemberRound, canManage: true }],
      page: 1,
      pageSize: 20,
      totalCount: 1,
      totalPages: 1,
    })
    apiMocks.getBoxVotingSummary.mockResolvedValue({
      roundId: 50,
      projectId: 77,
      triggerStage: 'MILESTONE_4',
      votingMode: 'BOX_CONSTANT_SUM_100',
      status: 'OPEN',
      submittedCount: 3,
      activeMemberCount: 5,
      pendingVoterNames: ['SV Peer 3', 'SV Peer 4'],
      championUserIds: [11],
      members: [
        {
          userId: 11,
          fullName: 'SV Peer 1',
          majorCode: 'SE',
          isWaived: false,
          systemMetrics: { tasksDone: 10, tasksTotal: 10, evidenceCount: 6, weeklyReportsSubmitted: 8, meetingAttendancePercent: 100 },
          boxVoting: { avgAllocationPoints: 32, championVotesReceived: 3, avgScheduleScore: 5, avgQualityScore: 5, avgCollabScore: 5, anomalyFlags: [] },
        },
      ],
    })
    apiMocks.overrideClosePeerRound.mockResolvedValue({ ...fiveMemberRound, status: 'CLOSED_BY_OVERRIDE' })

    render(
      <MemoryRouter initialEntries={['/supervisor/projects/77/peer-contribution']}>
        <AuthSessionContext.Provider value={makeAuth(['LECTURER'], 2)}>
          <Routes>
            <Route path="/supervisor/projects/:projectId/peer-contribution" element={<ProjectPeerContributionPage />} />
          </Routes>
        </AuthSessionContext.Provider>
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Bảng đối chiếu 2 cột/i)).toBeTruthy()
    expect(apiMocks.getBoxVotingSummary).toHaveBeenCalledWith(77, 50)
    expect(apiMocks.getMyPeerEvaluation).not.toHaveBeenCalled()

    const reasonInput = screen.getByPlaceholderText(/Nhập lý do đóng đợt ngoại lệ/i)
    fireEvent.change(reasonInput, { target: { value: 'Quá hạn nộp phiếu 48 giờ, mở khóa bàn giao' } })
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận thay \(Quá hạn\)/i }))
    await waitFor(() =>
      expect(apiMocks.overrideClosePeerRound).toHaveBeenCalledWith(
        77,
        50,
        'round-tok-1',
        'Quá hạn nộp phiếu 48 giờ, mở khóa bàn giao',
      ),
    )
  })

  it('hides "Mở đợt Đánh giá chéo thành viên" completely from regular student members (non-leader) even when G3 is PASSED (T05)', async () => {
    apiMocks.getPeerRounds.mockResolvedValue({ items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 })
    apiMocks.getMyPeerEvaluation.mockResolvedValue({ roundId: null, status: 'NOT_STARTED', submission: null })
    reviewGatesMocks.getStudentReviewTimeline.mockResolvedValue({
      projectId: '77',
      gates: [{ code: 'G3', status: 'PASSED' }],
      capabilities: { canSubmitPackage: false, canSubmitRevision: false, blockingReasons: [], isTeamLeader: false },
    })

    render(
      <MemoryRouter initialEntries={['/project/peer-contribution']}>
        <AuthSessionContext.Provider value={makeAuth(['STUDENT'], 12)}>
          <StudentJourneyContext.Provider value={makeJourney(77, 12, false)}>
            <ProjectPeerContributionPage />
          </StudentJourneyContext.Provider>
        </AuthSessionContext.Provider>
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Chưa mở đợt Đánh giá chéo thành viên/)).toBeTruthy()
    expect(screen.queryByText(/Mốc 4/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Mở đợt Đánh giá chéo thành viên' })).toBeNull()
  })

  it('shows "Mở đợt Đánh giá chéo thành viên" to Team Leader ONLY when G3 is PASSED (T05)', async () => {
    apiMocks.getPeerRounds.mockResolvedValue({ items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 })
    apiMocks.getMyPeerEvaluation.mockResolvedValue({ roundId: null, status: 'NOT_STARTED', submission: null })
    reviewGatesMocks.getStudentReviewTimeline.mockResolvedValueOnce({
      projectId: '77',
      gates: [{ code: 'G3', status: 'IN_REVIEW' }],
      capabilities: { canSubmitPackage: true, canSubmitRevision: true, blockingReasons: [], isTeamLeader: true },
    })

    const { unmount } = render(
      <MemoryRouter initialEntries={['/project/peer-contribution']}>
        <AuthSessionContext.Provider value={makeAuth(['STUDENT'], 10)}>
          <StudentJourneyContext.Provider value={makeJourney(77, 10, true)}>
            <ProjectPeerContributionPage />
          </StudentJourneyContext.Provider>
        </AuthSessionContext.Provider>
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Chặng 3 \(G3\) chưa đạt điều kiện/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Mở đợt Đánh giá chéo thành viên' })).toBeNull()
    unmount()

    reviewGatesMocks.getStudentReviewTimeline.mockResolvedValueOnce({
      projectId: '77',
      gates: [{ code: 'G3', status: 'PASSED' }],
      capabilities: { canSubmitPackage: true, canSubmitRevision: true, blockingReasons: [], isTeamLeader: true },
    })
    apiMocks.openMilestone4BoxVotingRound.mockResolvedValue(fiveMemberRound)

    render(
      <MemoryRouter initialEntries={['/project/peer-contribution']}>
        <AuthSessionContext.Provider value={makeAuth(['STUDENT'], 10)}>
          <StudentJourneyContext.Provider value={makeJourney(77, 10, true)}>
            <ProjectPeerContributionPage />
          </StudentJourneyContext.Provider>
        </AuthSessionContext.Provider>
      </MemoryRouter>,
    )

    const openBtn = await screen.findByRole('button', { name: 'Mở đợt Đánh giá chéo thành viên' })
    fireEvent.click(openBtn)
    await waitFor(() => expect(apiMocks.openMilestone4BoxVotingRound).toHaveBeenCalledWith(77))
  })

  it('allows Primary Supervisor to open Milestone 4 when G3 is PASSED, but hides it from Discipline Mentor (T05)', async () => {
    apiMocks.getPeerRounds.mockResolvedValue({ items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 })
    reviewGatesMocks.getStudentReviewTimeline.mockResolvedValue({
      projectId: '77',
      gates: [{ code: 'G3', status: 'PASSED' }],
      capabilities: { canSubmitPackage: false, canSubmitRevision: false, blockingReasons: [] },
    })

    const mentorAccess: ExecutionAccess = {
      project: { id: 77, title: 'Đồ án AI-PMS' } as ExecutionAccess['project'],
      actor: 'mentor',
      supervisor: {
        id: 2,
        projectId: 77,
        supervisorProfileId: 2,
        supervisorUserId: 9,
        supervisorName: 'Mentor SE',
        supervisorRequestId: 1,
        isPrimary: false,
        assignmentType: 'DISCIPLINE_MENTOR',
        majorId: 1,
        assignedAt: '',
      },
      canManageStructure: false,
      routeBase: '/mentor/projects/77/majors/1',
    }

    const { unmount } = render(
      <MemoryRouter initialEntries={['/mentor/projects/77/majors/1/peer-contribution']}>
        <AuthSessionContext.Provider value={makeAuth(['LECTURER'], 9)}>
          <ExecutionAccessProvider value={mentorAccess}>
            <Routes>
              <Route path="/mentor/projects/:projectId/majors/:majorId/peer-contribution" element={<ProjectPeerContributionPage />} />
            </Routes>
          </ExecutionAccessProvider>
        </AuthSessionContext.Provider>
      </MemoryRouter>,
    )

    fireEvent.click(await screen.findByRole('button', { name: /Trạng thái đợt bình chọn/i }))
    expect(await screen.findByText(/Chưa mở đợt Đánh giá chéo thành viên/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Mở đợt Đánh giá chéo thành viên' })).toBeNull()
    unmount()

    const primaryAccess: ExecutionAccess = {
      ...mentorAccess,
      actor: 'supervisor',
      supervisor: { ...mentorAccess.supervisor!, isPrimary: true, assignmentType: 'PRIMARY' },
      routeBase: '/supervisor/projects/77',
    }

    render(
      <MemoryRouter initialEntries={['/supervisor/projects/77/peer-contribution']}>
        <AuthSessionContext.Provider value={makeAuth(['LECTURER'], 2)}>
          <ExecutionAccessProvider value={primaryAccess}>
            <Routes>
              <Route path="/supervisor/projects/:projectId/peer-contribution" element={<ProjectPeerContributionPage />} />
            </Routes>
          </ExecutionAccessProvider>
        </AuthSessionContext.Provider>
      </MemoryRouter>,
    )

    fireEvent.click(await screen.findByRole('button', { name: /Trạng thái đợt bình chọn/i }))
    expect(await screen.findByRole('button', { name: 'Mở đợt Đánh giá chéo thành viên' })).toBeTruthy()
  })

  it('shows warning with retry instead of claiming G3 failed when review timeline lookup errors (T05)', async () => {
    apiMocks.getPeerRounds.mockResolvedValue({ items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 })
    apiMocks.getMyPeerEvaluation.mockResolvedValue({ roundId: null, status: 'NOT_STARTED', submission: null })
    reviewGatesMocks.getStudentReviewTimeline
      .mockRejectedValueOnce(new HttpError('Service unavailable', 503))
      .mockResolvedValueOnce({
        projectId: '77',
        gates: [{ code: 'G3', status: 'PASSED' }],
        capabilities: { canSubmitPackage: true, canSubmitRevision: true, blockingReasons: [], isTeamLeader: true },
      })

    render(
      <MemoryRouter initialEntries={['/project/peer-contribution']}>
        <AuthSessionContext.Provider value={makeAuth(['STUDENT'], 10)}>
          <StudentJourneyContext.Provider value={makeJourney(77, 10, true)}>
            <ProjectPeerContributionPage />
          </StudentJourneyContext.Provider>
        </AuthSessionContext.Provider>
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Chưa thể xác minh điều kiện Chặng 3 \(G3\)/)).toBeTruthy()
    expect(screen.queryByText(/Chặng 3 \(G3\) chưa đạt điều kiện/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Mở đợt Đánh giá chéo thành viên' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Thử tải lại' }))
    expect(await screen.findByRole('button', { name: 'Mở đợt Đánh giá chéo thành viên' })).toBeTruthy()
  })

  it('honors explicit timeline capabilities.isTeamLeader === false over a stale cached journey leader flag', async () => {
    apiMocks.getPeerRounds.mockResolvedValue({ items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 })
    apiMocks.getMyPeerEvaluation.mockResolvedValue({ roundId: null, status: 'NOT_STARTED', submission: null })
    reviewGatesMocks.getStudentReviewTimeline.mockResolvedValue({
      projectId: '77',
      gates: [{ code: 'G3', status: 'PASSED' }],
      capabilities: { canSubmitPackage: false, canSubmitRevision: false, blockingReasons: [], isTeamLeader: false },
    })

    render(
      <MemoryRouter initialEntries={['/project/peer-contribution']}>
        <AuthSessionContext.Provider value={makeAuth(['STUDENT'], 10)}>
          <StudentJourneyContext.Provider value={makeJourney(77, 10, true)}>
            <ProjectPeerContributionPage />
          </StudentJourneyContext.Provider>
        </AuthSessionContext.Provider>
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Chưa mở đợt Đánh giá chéo thành viên/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Mở đợt Đánh giá chéo thành viên' })).toBeNull()
  })

  it('renders Anonymous Champion Result Card after round closes with affectsOfficialResult transparency and never exposes 2-column matrix to students (T21)', async () => {
    apiMocks.getPeerRounds.mockResolvedValue({
      items: [
        {
          ...fiveMemberRound,
          status: 'CLOSED',
        },
      ],
      page: 1,
      pageSize: 20,
      totalCount: 1,
      totalPages: 1,
    })
    apiMocks.getMyPeerEvaluation.mockResolvedValue({
      roundId: 50,
      status: 'SUBMITTED',
      submission: {
        id: 9,
        roundId: 50,
        authorId: 10,
        status: 'SUBMITTED',
        affectsOfficialResult: false,
        concurrencyToken: 'sub-2',
        updatedAt: '2026-12-11T00:00:00Z',
        items: [
          {
            targetUserId: 11,
            allocationPoints: 40,
            isChampionVote: true,
            scheduleScore: 5,
            qualityScore: 5,
            collabScore: 5,
            comment: 'Đóng góp nổi bật trong toàn bộ quá trình triển khai.',
          },
        ],
      },
    })

    render(
      <MemoryRouter initialEntries={['/project/peer-contribution']}>
        <AuthSessionContext.Provider value={makeAuth(['STUDENT'], 10)}>
          <StudentJourneyContext.Provider value={makeJourney(77, 10)}>
            <ProjectPeerContributionPage />
          </StudentJourneyContext.Provider>
        </AuthSessionContext.Provider>
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Kết quả Đánh giá chéo \(Bảo mật ẩn danh\)/i)).toBeTruthy()
    expect(screen.getByText(/KHÔNG ảnh hưởng đến điểm số tốt nghiệp chính thức trên cổng FAP/i)).toBeTruthy()
    expect(screen.getByText('SV Peer 1')).toBeTruthy()
    expect(apiMocks.getBoxVotingSummary).not.toHaveBeenCalled()
    expect(screen.queryByText(/Bảng đối chiếu 2 cột/i)).toBeNull()
  })

  it('honors affectsOfficialResult=true in the page header without contradicting backend grading policy', async () => {
    apiMocks.getPeerRounds.mockResolvedValue({
      items: [{ ...fiveMemberRound, status: 'CLOSED' }],
      page: 1,
      pageSize: 20,
      totalCount: 1,
      totalPages: 1,
    })
    apiMocks.getMyPeerEvaluation.mockResolvedValue({
      roundId: 50,
      status: 'SUBMITTED',
      submission: {
        id: 9,
        roundId: 50,
        authorId: 10,
        status: 'SUBMITTED',
        affectsOfficialResult: true,
        concurrencyToken: 'sub-2',
        updatedAt: '2026-12-11T00:00:00Z',
        items: [],
      },
    })

    render(
      <MemoryRouter initialEntries={['/project/peer-contribution']}>
        <AuthSessionContext.Provider value={makeAuth(['STUDENT'], 10)}>
          <StudentJourneyContext.Provider value={makeJourney(77, 10)}>
            <ProjectPeerContributionPage />
          </StudentJourneyContext.Provider>
        </AuthSessionContext.Provider>
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Kết quả Đánh giá chéo \(Bảo mật ẩn danh\)/i)).toBeTruthy()
    expect(screen.queryByText(/không ảnh hưởng điểm học phần/i)).toBeNull()
    expect(screen.queryByText(/KHÔNG ảnh hưởng đến điểm số tốt nghiệp/i)).toBeNull()
    expect(screen.getAllByText(/theo quy chế học kỳ hiện tại\./i)).toHaveLength(2)
  })

  it('keeps header and result card consistent when affectsOfficialResult is omitted after override close', async () => {
    apiMocks.getPeerRounds.mockResolvedValue({
      items: [{ ...fiveMemberRound, status: 'CLOSED_BY_OVERRIDE' }],
      page: 1,
      pageSize: 20,
      totalCount: 1,
      totalPages: 1,
    })
    apiMocks.getMyPeerEvaluation.mockResolvedValue({
      roundId: 50,
      status: 'NOT_STARTED',
      submission: null,
    })

    render(
      <MemoryRouter initialEntries={['/project/peer-contribution']}>
        <AuthSessionContext.Provider value={makeAuth(['STUDENT'], 10)}>
          <StudentJourneyContext.Provider value={makeJourney(77, 10)}>
            <ProjectPeerContributionPage />
          </StudentJourneyContext.Provider>
        </AuthSessionContext.Provider>
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Kết quả Đánh giá chéo \(Bảo mật ẩn danh\)/i)).toBeTruthy()
    expect(screen.queryByText(/không ảnh hưởng/i)).toBeNull()
    expect(screen.getAllByText(/theo quy chế học kỳ hiện tại\./i)).toHaveLength(2)
  })

  it('asks confirmation before discarding unsaved peer edits when clicking refresh', async () => {
    apiMocks.getPeerRounds.mockResolvedValue({
      items: [fiveMemberRound],
      page: 1,
      pageSize: 20,
      totalCount: 1,
      totalPages: 1,
    })
    apiMocks.getMyPeerEvaluation.mockResolvedValue({
      roundId: 50,
      status: 'NOT_STARTED',
      submission: null,
    })

    render(
      <MemoryRouter initialEntries={['/project/peer-contribution']}>
        <AuthSessionContext.Provider value={makeAuth(['STUDENT'], 10)}>
          <StudentJourneyContext.Provider value={makeJourney(77, 10)}>
            <ProjectPeerContributionPage />
          </StudentJourneyContext.Provider>
        </AuthSessionContext.Provider>
      </MemoryRouter>,
    )

    await screen.findByRole('heading', { level: 2, name: 'Đánh giá chéo thành viên' })
    expect(screen.queryByText(/Mốc 4/)).toBeNull()
    expect(apiMocks.getPeerRounds).toHaveBeenCalledTimes(1)

    // Modify draft locally without saving
    fireEvent.click(screen.getByRole('button', { name: 'Chia đều nháp' }))
    expect(screen.getByText('100/100')).toBeTruthy()

    // Clicking refresh should warn instead of silently discarding edits
    fireEvent.click(screen.getByRole('button', { name: 'Làm mới' }))
    expect(await screen.findByText('Tải lại dữ liệu và bỏ thay đổi chưa lưu?')).toBeTruthy()
    expect(apiMocks.getPeerRounds).toHaveBeenCalledTimes(1)

    // Canceling keeps local draft intact
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }))
    expect(screen.getByText('100/100')).toBeTruthy()
    expect(apiMocks.getPeerRounds).toHaveBeenCalledTimes(1)

    // Confirming reloads fresh server state
    fireEvent.click(screen.getByRole('button', { name: 'Làm mới' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Tải lại' }))
    await waitFor(() => {
      expect(apiMocks.getPeerRounds).toHaveBeenCalledTimes(2)
    })
  })
})
