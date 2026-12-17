import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { HttpError } from '../../services/http/http-client'
import { AuthSessionContext, type AuthSessionContextValue } from '../auth/context/auth-session-context'
import * as checklistApi from '../review-gates/api/project-checklists-api'
import * as finalApi from './final-submission-api'
import { PreDefenseLockPanel } from './PreDefenseLockPanel'

vi.mock('../review-gates/api/project-checklists-api', () => ({
  getPreDefenseLockStatus: vi.fn(),
  supervisorDecideFinalLock: vi.fn(),
  forceLockFinal: vi.fn(),
  reopenFinalLock: vi.fn(),
  getProjectGateChecklist: vi.fn().mockRejectedValue(new HttpError('not found', 404)),
  updateProjectChecklistItem: vi.fn(),
  listChecklistTemplates: vi.fn().mockResolvedValue([]),
  createProjectChecklistFromTemplate: vi.fn(),
}))

vi.mock('./final-submission-api', () => ({
  mentorReviewFinalSubmission: vi.fn(),
}))

vi.mock('../../components/ui/EmbeddedDocumentViewer', () => ({
  EmbeddedDocumentViewer: ({ fileName, heading }: { fileName: string; heading?: string }) => (
    <section aria-label="Trình xem tài liệu bàn giao cuối kỳ" data-testid="mock-embedded-viewer">
      <span>{heading}</span>
      <span>{fileName}</span>
    </section>
  ),
}))

const mockedApi = vi.mocked(checklistApi)
const mockedFinalApi = vi.mocked(finalApi)

afterEach(() => { cleanup(); vi.clearAllMocks() })

const baseStatus: checklistApi.PreDefenseLockStatusDto = {
  projectId: 12,
  projectStatus: 'ACTIVE',
  lockWorkflowStatus: 'PENDING_SUPERVISOR_LOCK',
  lockRequestedAt: '2026-10-01T08:00:00Z',
  lockRequestedBy: 5,
  lockedBySupervisorId: null,
  forceLockedBy: null,
  forceLockReason: null,
  coldManifestSha256: null,
  draftConcurrencyToken: 'tok-1',
  finalSubmissionId: null,
  coldPackageId: null,
}

describe('PreDefenseLockPanel (V5.2 Mentor + GVHD + Department)', () => {
  it('sends myReview.concurrencyToken (not draftConcurrencyToken) and renders dynamic major name for active SE Mentor', async () => {
    mockedApi.getPreDefenseLockStatus.mockResolvedValue({
      ...baseStatus,
      lockWorkflowStatus: 'PENDING_MENTOR_CHECK',
      draftConcurrencyToken: 'draft-tok-wrong',
      mentorReviews: [
        {
          reviewId: 501,
          reviewerUserId: 77,
          reviewerName: 'TS. Nguyễn SE',
          majorId: 2,
          majorCode: 'SE',
          majorName: null,
          decision: 'PENDING',
          concurrencyToken: 'review-tok-se-501',
        },
        {
          reviewId: 502,
          reviewerUserId: 88,
          reviewerName: 'ThS. Trần MKT',
          majorId: 3,
          majorCode: 'MKT',
          majorName: 'Marketing',
          decision: 'PENDING',
          concurrencyToken: 'review-tok-mkt-502',
        },
      ],
    })
    mockedFinalApi.mentorReviewFinalSubmission.mockResolvedValue({
      ...baseStatus,
      lockWorkflowStatus: 'PENDING_SUPERVISOR_LOCK',
    })

    const authValue = {
      session: {
        accessToken: 'tok',
        tokenType: 'Bearer',
        expiresAtUtc: '2026-12-31T00:00:00Z',
        refreshToken: 'ref',
        refreshTokenExpiresAtUtc: '2026-12-31T00:00:00Z',
        user: { id: 77, email: 'se.mentor@fpt.edu.vn', fullName: 'TS. Nguyễn SE', roles: ['LECTURER'] },
      },
      status: 'authenticated',
      error: null,
      login: vi.fn(),
      refreshProfile: vi.fn(),
      logout: vi.fn(),
      restoreSession: vi.fn(),
    } satisfies AuthSessionContextValue

    const onChanged = vi.fn()
    render(
      <AuthSessionContext.Provider value={authValue}>
        <PreDefenseLockPanel projectId={12} mode="mentor" mentorMajorId={2} onChanged={onChanged} />
      </AuthSessionContext.Provider>,
    )

    expect(await screen.findByText(/Kiểm tra phần Kỹ thuật phần mềm \(Cố vấn chuyên ngành\)/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận phần Kỹ thuật phần mềm đạt' }))

    await waitFor(() =>
      expect(mockedFinalApi.mentorReviewFinalSubmission).toHaveBeenCalledWith(12, {
        decision: 'APPROVE_MENTOR_CHECK',
        notes: null,
        concurrencyToken: 'review-tok-se-501',
      }),
    )
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it('disables GVHD confirm button while PENDING_MENTOR_CHECK and renders dynamic pending major name', async () => {
    mockedApi.getPreDefenseLockStatus.mockResolvedValue({
      ...baseStatus,
      lockWorkflowStatus: 'PENDING_MENTOR_CHECK',
      mentorReviews: [
        {
          reviewId: 601,
          reviewerUserId: 88,
          reviewerName: 'ThS. Trần MKT',
          majorId: 3,
          majorCode: 'MKT',
          majorName: 'Marketing',
          decision: 'PENDING',
          concurrencyToken: 'review-tok-601',
        },
      ],
    })

    render(<PreDefenseLockPanel projectId={12} mode="supervisor" />)

    expect(await screen.findByText(/Đang chờ Cố vấn Marketing kiểm tra phần Marketing/i)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Xác nhận phiên bản cuối' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Trả về chỉnh sửa' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('allows primary supervisor to confirm final version with confirmation and shows SHA-256 manifest', async () => {
    mockedApi.getPreDefenseLockStatus.mockResolvedValue(baseStatus)
    mockedApi.supervisorDecideFinalLock.mockResolvedValue({
      ...baseStatus,
      projectStatus: 'FINAL_SUBMISSION',
      lockWorkflowStatus: 'LOCKED',
      lockedBySupervisorId: 9,
      coldManifestSha256: 'a'.repeat(64),
    })

    const onChanged = vi.fn()
    render(<PreDefenseLockPanel projectId={12} mode="supervisor" onChanged={onChanged} />)

    expect(await screen.findByText(/Chờ GVHD chính xác nhận/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận phiên bản cuối' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận phiên bản cuối' }))

    await waitFor(() => expect(mockedApi.supervisorDecideFinalLock).toHaveBeenCalledWith(12, {
      decision: 'LOCK',
      notes: undefined,
      concurrencyToken: 'tok-1',
    }))
    expect(onChanged).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('a'.repeat(64))).toBeTruthy()
  })

  it('requires notes before returning package to OPEN and surfaces GATE_3_NOT_PASSED conflict clearly', async () => {
    mockedApi.getPreDefenseLockStatus.mockResolvedValue(baseStatus)
    mockedApi.supervisorDecideFinalLock.mockRejectedValue(
      new HttpError('Gate 3 not passed', 409, { code: 'GATE_3_NOT_PASSED', detail: 'Gate 3 must pass.' }),
    )

    render(<PreDefenseLockPanel projectId={12} mode="supervisor" />)
    await screen.findByText(/Chờ GVHD chính xác nhận/i)

    fireEvent.click(screen.getByRole('button', { name: 'Trả về chỉnh sửa' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Vui lòng nhập ghi chú lý do')
    expect(mockedApi.supervisorDecideFinalLock).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận phiên bản cuối' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận phiên bản cuối' }))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Chặng 3'))
  })

  it('allows lead department to override confirm (Quá hạn) with ImpactDiffSheet', async () => {
    mockedApi.getPreDefenseLockStatus.mockResolvedValue({
      ...baseStatus,
      activeMemberCount: 5,
      draftItems: [
        {
          deliverableVersionId: 1,
          deliverableId: 10,
          title: 'SRS',
          versionNumber: 1,
          versionStatus: 'SUBMITTED',
          wasRequired: true,
          files: [{ id: 1, fileName: 'srs.pdf', contentType: 'application/pdf', sizeBytes: 1000 }],
        },
      ],
    })
    mockedApi.forceLockFinal.mockResolvedValue({
      ...baseStatus,
      projectStatus: 'FINAL_SUBMISSION',
      lockWorkflowStatus: 'LOCKED',
      forceLockReason: 'Quá hạn nộp cuối',
      coldManifestSha256: 'c'.repeat(64),
    })

    render(<PreDefenseLockPanel projectId={12} mode="department" />)
    await screen.findByText(/Chờ GVHD chính xác nhận/i)

    fireEvent.change(screen.getByLabelText(/Lý do nghiệp vụ/i), { target: { value: 'Quá hạn nộp cuối' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận thay (Quá hạn)' }))
    const dialog = await screen.findByRole('dialog', { name: 'Xác nhận thay hồ sơ (Quá hạn)?' })
    expect(dialog.textContent).toContain('5 sinh viên hoạt động')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận thay (Quá hạn)' }))

    await waitFor(() => expect(mockedApi.forceLockFinal).toHaveBeenCalledWith(12, 'Quá hạn nộp cuối', 'tok-1'))
  })

  it('renders InlineAlert with retry button when initial 500 error occurs', async () => {
    mockedApi.getPreDefenseLockStatus
      .mockRejectedValueOnce(new HttpError('Server error', 500))
      .mockResolvedValueOnce(baseStatus)

    render(<PreDefenseLockPanel projectId={12} mode="supervisor" />)

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))

    expect(await screen.findByText(/Chờ GVHD chính xác nhận/i)).toBeTruthy()
    expect(mockedApi.getPreDefenseLockStatus).toHaveBeenCalledTimes(2)
  })

  it('hides override/reopen controls when project is COMPLETED', async () => {
    mockedApi.getPreDefenseLockStatus.mockResolvedValue({
      ...baseStatus,
      projectStatus: 'COMPLETED',
      lockWorkflowStatus: 'LOCKED',
      forceLockReason: 'OK',
      coldManifestSha256: 'd'.repeat(64),
    })

    render(
      <MemoryRouter>
        <PreDefenseLockPanel projectId={12} mode="department" projectStatus="COMPLETED" />
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Đồ án đã hoàn thành/i)).toBeTruthy()
    expect(screen.queryByLabelText(/Lý do nghiệp vụ/i)).toBeNull()
    expect(screen.queryByRole('button', { name: /Mở lại hồ sơ/i })).toBeNull()
  })

  it('maps PEER_VOTING_REQUIRED and MENTOR_MKT_REVIEW_REQUIRED error codes cleanly', async () => {
    mockedApi.getPreDefenseLockStatus.mockResolvedValue(baseStatus)
    mockedApi.supervisorDecideFinalLock
      .mockRejectedValueOnce(new HttpError('Peer voting required', 422, { code: 'PEER_VOTING_REQUIRED' }))
      .mockRejectedValueOnce(new HttpError('Mentor check required', 422, { code: 'MENTOR_MKT_REVIEW_REQUIRED' }))

    render(<PreDefenseLockPanel projectId={12} mode="supervisor" />)
    await screen.findByText(/Chờ GVHD chính xác nhận/i)

    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận phiên bản cuối' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Xác nhận phiên bản cuối' }))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Đánh giá chéo nội bộ Mốc 4'))

    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận phiên bản cuối' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Xác nhận phiên bản cuối' }))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Cố vấn chuyên ngành kiểm tra'))
  })

  it('validates reopen reason >= 10 characters inline in Vietnamese before calling reopenFinalLock', async () => {
    mockedApi.getPreDefenseLockStatus.mockResolvedValue({
      ...baseStatus,
      projectStatus: 'FINAL_SUBMISSION',
      lockWorkflowStatus: 'LOCKED',
      coldManifestSha256: 'e'.repeat(64),
    })
    mockedApi.reopenFinalLock.mockResolvedValue({
      ...baseStatus,
      projectStatus: 'ACTIVE',
      lockWorkflowStatus: 'OPEN',
    })

    render(
      <MemoryRouter>
        <PreDefenseLockPanel projectId={12} mode="department" projectStatus="FINAL_SUBMISSION" />
      </MemoryRouter>,
    )

    const input = await screen.findByLabelText(/Lý do nghiệp vụ/i)
    fireEvent.change(input, { target: { value: 'Ngắn quá' } })
    expect(screen.getByText(/Cần tối thiểu 10 ký tự/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Mở lại hồ sơ' }))
    expect((await screen.findByRole('alert')).textContent).toContain('tối thiểu 10 ký tự')
    expect(mockedApi.reopenFinalLock).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: 'Nhóm nộp nhầm bản cũ, cần bổ sung file cuối' } })
    fireEvent.click(screen.getByRole('button', { name: 'Mở lại hồ sơ' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Xác nhận mở lại' }))
    await waitFor(() =>
      expect(mockedApi.reopenFinalLock).toHaveBeenCalledWith(12, {
        reason: 'Nhóm nộp nhầm bản cũ, cần bổ sung file cuối',
        concurrencyToken: 'tok-1',
      }),
    )
  })

  it('shows read-only state when authenticated mentor has no matching review assignment instead of borrowing another review token', async () => {
    mockedApi.getPreDefenseLockStatus.mockResolvedValue({
      ...baseStatus,
      lockWorkflowStatus: 'PENDING_MENTOR_CHECK',
      mentorReviews: [
        {
          reviewId: 502,
          reviewerUserId: 88,
          reviewerName: 'ThS. Trần MKT',
          majorId: 3,
          majorCode: 'MKT',
          majorName: 'Marketing',
          decision: 'PENDING',
          concurrencyToken: 'review-tok-other-mentor',
        },
      ],
    })
    const otherMentorAuth: AuthSessionContextValue = {
      session: {
        accessToken: 'tok',
        tokenType: 'Bearer',
        expiresAtUtc: '2026-12-31T00:00:00Z',
        refreshToken: 'ref',
        refreshTokenExpiresAtUtc: '2026-12-31T00:00:00Z',
        user: { id: 99, email: 'unassigned@fpt.edu.vn', fullName: 'TS. Không phụ trách', roles: ['LECTURER'] },
      },
      status: 'authenticated',
      error: null,
      login: vi.fn(),
      refreshProfile: vi.fn(),
      logout: vi.fn(),
      restoreSession: vi.fn(),
    }

    render(
      <AuthSessionContext.Provider value={otherMentorAuth}>
        <PreDefenseLockPanel projectId={12} mode="mentor" mentorMajorId={3} />
      </AuthSessionContext.Provider>,
    )

    expect(await screen.findByText(/không có phân công kiểm tra chuyên ngành đang chờ/i)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Xác nhận phần/i })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Trả về chỉnh sửa' })).toBeNull()
  })

  it('retains server manifestFileCount in department override confirmation when draftItems is omitted', async () => {
    mockedApi.getPreDefenseLockStatus.mockResolvedValue({
      ...baseStatus,
      lockWorkflowStatus: 'PENDING_SUPERVISOR_LOCK',
      manifestFileCount: 7,
      draftItems: undefined,
    })

    render(
      <MemoryRouter>
        <PreDefenseLockPanel projectId={12} mode="department" />
      </MemoryRouter>,
    )

    const reasonInput = await screen.findByLabelText(/Lý do nghiệp vụ/i)
    fireEvent.change(reasonInput, { target: { value: 'GVHD chính vắng mặt quá hạn nộp bài' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận thay (Quá hạn)' }))
    expect(await screen.findByText(/Chốt bất biến 7 tệp \(SHA-256\)/i)).toBeTruthy()
  })

  it('renders side-by-side Split-Pane EmbeddedDocumentViewer and auto-focuses Mentor major pill on IT_MKT drafts (T28/T29)', async () => {
    mockedApi.getPreDefenseLockStatus.mockResolvedValue({
      ...baseStatus,
      lockWorkflowStatus: 'PENDING_MENTOR_CHECK',
      mentorReviews: [
        {
          reviewId: 701,
          reviewerUserId: 88,
          reviewerName: 'ThS. Trần MKT',
          majorId: 3,
          majorCode: 'MKT',
          majorName: 'Marketing',
          decision: 'PENDING',
          concurrencyToken: 'rev-tok-mkt-701',
        },
      ],
      draftItems: [
        {
          deliverableVersionId: 11,
          deliverableId: 101,
          title: 'Báo cáo chiến dịch Marketing & GTM',
          versionNumber: 2,
          versionStatus: 'ACCEPTED',
          wasRequired: true,
          files: [{ id: 801, fileName: 'Marketing_Campaign_v2.pdf', contentType: 'application/pdf', sizeBytes: 4096 }],
        },
        {
          deliverableVersionId: 12,
          deliverableId: 102,
          title: 'Tài liệu kiến trúc hệ thống SRS',
          versionNumber: 1,
          versionStatus: 'ACCEPTED',
          wasRequired: true,
          files: [{ id: 802, fileName: 'SRS_Architecture_v1.docx', contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', sizeBytes: 8192 }],
        },
      ],
    })

    const mktMentorAuth: AuthSessionContextValue = {
      session: {
        accessToken: 'tok',
        tokenType: 'Bearer',
        expiresAtUtc: '2026-12-31T00:00:00Z',
        refreshToken: 'ref',
        refreshTokenExpiresAtUtc: '2026-12-31T00:00:00Z',
        user: { id: 88, email: 'mkt.mentor@fpt.edu.vn', fullName: 'ThS. Trần MKT', roles: ['LECTURER'] },
      },
      status: 'authenticated',
      error: null,
      login: vi.fn(),
      refreshProfile: vi.fn(),
      logout: vi.fn(),
      restoreSession: vi.fn(),
    }

    render(
      <AuthSessionContext.Provider value={mktMentorAuth}>
        <PreDefenseLockPanel projectId={12} mode="mentor" mentorMajorId={3} />
      </AuthSessionContext.Provider>,
    )

    expect(await screen.findByTestId('final-check-split-pane')).toBeTruthy()
    expect(screen.getByTestId('mock-embedded-viewer').textContent).toContain('Marketing_Campaign_v2.pdf')
    const filterGroup = screen.getByRole('group', { name: 'Lọc chuyên ngành hồ sơ cuối kỳ' })
    expect(within(filterGroup).getByRole('button', { name: 'Marketing' }).getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(within(filterGroup).getByRole('button', { name: 'CNTT' }))
    expect(screen.getByTestId('mock-embedded-viewer').textContent).toContain('SRS_Architecture_v1.docx')
  })
})
