import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ProjectPeerContributionPage } from './ProjectPeerContributionPage'
import { AuthSessionContext, type AuthSessionContextValue } from '../auth/context/auth-session-context'
import { StudentJourneyContext, type StudentJourneyContextValue } from '../../app/context'

const apiMocks = vi.hoisted(() => ({
  getPeerRounds: vi.fn(),
  getBoxVotingSummary: vi.fn(),
  getMyPeerEvaluation: vi.fn(),
  savePeerEvaluationDraft: vi.fn(),
  submitPeerEvaluation: vi.fn(),
  openMilestone4BoxVotingRound: vi.fn(),
  overrideClosePeerRound: vi.fn(),
}))

vi.mock('./peer-eval-api', () => apiMocks)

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

function makeJourney(projectId: number | null, userId = 10): StudentJourneyContextValue {
  return {
    journeyState: 'ACTIVE',
    profile: { id: userId } as StudentJourneyContextValue['profile'],
    semester: null,
    period: null,
    team: null,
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
    expect(screen.queryByText(/Tab 2 · Đối chiếu Đóng góp 2 cột/i)).toBeNull()

    // Distribute evenly: 4 peers => 25 each, Peer 1 champion
    fireEvent.click(screen.getByRole('button', { name: 'Chia đều nháp' }))
    const submitBtn = screen.getByRole('button', { name: 'Gửi phiếu Đánh giá chéo' }) as HTMLButtonElement
    expect(submitBtn.disabled).toBe(false)

    // Set Peer 1 to 17 and Peer 2 to 33 (total still 100):
    // 17 * 4 = 68 < 70 => MUST require >= 30-char comment and disable submit!
    const pointInputs = screen.getAllByLabelText(/Phân bổ quỹ \(0–100\)/i)
    fireEvent.change(pointInputs[0], { target: { value: '17' } })
    fireEvent.change(pointInputs[1], { target: { value: '33' } })
    expect(submitBtn.disabled).toBe(true)
    expect(screen.getByText(/Bắt buộc ≥ 30 ký tự do phân bổ dưới 18 điểm/i)).toBeTruthy()

    // Provide >= 30 char comment -> submit re-enabled
    const commentBoxes = screen.getAllByPlaceholderText(/lý do khách quan|đóng góp của đồng đội/i)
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
})
