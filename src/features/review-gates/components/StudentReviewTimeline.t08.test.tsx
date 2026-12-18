import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { HttpError } from '../../../services/http/http-client'
import * as stageReviewsApi from '../../../services/api/stage-reviews.api'
import * as projectHubApi from '../../projects/api/project-hub-api'
import * as checklistsApi from '../api/project-checklists-api'
import { canUploadGateRequirement, StudentReviewTimeline } from './StudentReviewTimeline'
import type { StudentGateRequirement, StudentReviewTimelineDto } from '../types/review-gates.types'

vi.mock('../../../services/api/stage-reviews.api', () => ({
  listStageReviewSessions: vi.fn(),
}))

vi.mock('../../projects/api/project-hub-api', async (importOriginal) => {
  const actual = await importOriginal<typeof projectHubApi>()
  return {
    ...actual,
    listAnchoredComments: vi.fn(),
    createAnchoredComment: vi.fn(),
    resolveAnchoredComment: vi.fn(),
  }
})

vi.mock('../api/project-checklists-api', async (importOriginal) => {
  const actual = await importOriginal<typeof checklistsApi>()
  return {
    ...actual,
    getProjectGateChecklist: vi.fn(),
  }
})

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

const baseTimeline: StudentReviewTimelineDto = {
  projectId: '42',
  projectCode: 'PRJ-042',
  projectName: 'Nền tảng AI-PMS',
  projectMode: 'INTERDISCIPLINARY',
  major: 'SE + MKT',
  effectivePolicyVersion: '1.0',
  currentGateCode: 'G1',
  gates: [
    {
      gateInstanceId: '101',
      code: 'G1',
      title: 'Chặng 1 — Khởi động',
      objective: 'Hoàn thiện phạm vi & SRS',
      status: 'PLANNED',
      reviewEligibility: 'READY',
      isRequired: true,
      windowStart: '2026-10-01T00:00:00Z',
      windowEnd: '2026-10-15T23:59:00Z',
      blockingReasons: [],
      requirements: [
        {
          id: 'req-indiv-1',
          code: 'INDIV_102',
          title: 'Báo cáo phần việc cá nhân — SV B',
          type: 'FILE',
          scope: 'INDIVIDUAL',
          targetStudentId: 102,
          isMandatory: true,
          verificationStatus: 'PENDING',
        },
      ],
    },
  ],
  capabilities: {
    canSubmitPackage: true,
    canSubmitRevision: true,
    blockingReasons: [],
    isTeamLeader: true,
  },
}

describe('StudentReviewTimeline (T08 Stage Review Sessions, Leader INDIVIDUAL & 403 Checklist)', () => {
  it('displays published Stage Review Sessions with external meetingUrl opening safely in a new tab', async () => {
    vi.mocked(stageReviewsApi.listStageReviewSessions).mockResolvedValue([
      {
        id: 501,
        gateInstanceId: 101,
        projectId: 42,
        gateCode: 'G1',
        sequence: 1,
        mode: 'ONLINE',
        scheduledStartAt: '2026-10-14T02:00:00Z',
        scheduledEndAt: '2026-10-14T03:00:00Z',
        roomId: null,
        roomCode: 'MEET-G1',
        meetingUrl: 'https://meet.google.com/abc-defg-hij',
        status: 'PUBLISHED',
        publishedAt: '2026-10-10T01:00:00Z',
        concurrencyToken: 'tok-session-1',
      },
      {
        id: 502,
        gateInstanceId: 101,
        projectId: 42,
        gateCode: 'G1',
        sequence: 1,
        mode: 'OFFLINE',
        scheduledStartAt: '2026-10-15T02:00:00Z',
        scheduledEndAt: '2026-10-15T03:00:00Z',
        roomId: 9,
        roomCode: 'BE-401',
        meetingUrl: null,
        status: 'DRAFT',
        publishedAt: null,
        concurrencyToken: 'tok-session-draft',
      },
      {
        id: 503,
        gateInstanceId: 101,
        projectId: 42,
        gateCode: 'G1',
        sequence: 2,
        mode: 'ONLINE',
        scheduledStartAt: '2026-10-16T02:00:00Z',
        scheduledEndAt: '2026-10-16T03:00:00Z',
        roomId: null,
        roomCode: 'CANCELLED-RM',
        meetingUrl: 'https://meet.google.com/cancelled-link',
        status: 'CANCELLED',
        publishedAt: '2026-10-09T01:00:00Z',
        concurrencyToken: 'tok-session-cancelled',
      },
    ])
    vi.mocked(checklistsApi.getProjectGateChecklist).mockRejectedValue(new HttpError('Not published', 403))

    render(
      <MemoryRouter>
        <StudentReviewTimeline
          timeline={baseTimeline}
          isLeader
          isAuthenticated
          viewerRole="student"
          currentUserId={101}
          onSubmitRevision={vi.fn()}
        />
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Lịch đánh giá Chặng trực tuyến · G1/)).toBeTruthy()
    expect(screen.getByText(/Phòng MEET-G1/)).toBeTruthy()
    const meetLink = screen.getByRole('link', { name: /Mở liên kết họp trực tuyến/ })
    expect(meetLink.getAttribute('href')).toBe('https://meet.google.com/abc-defg-hij')
    expect(meetLink.getAttribute('target')).toBe('_blank')
    expect(meetLink.getAttribute('rel')).toBe('noopener noreferrer')
    // Draft and Cancelled sessions (even with historical publishedAt) must NOT be displayed
    expect(screen.queryByText(/BE-401/)).toBeNull()
    expect(screen.queryByText(/CANCELLED-RM/)).toBeNull()
  })

  it('surfaces Stage Review Session loading failures with retry without hiding the rest of the timeline', async () => {
    vi.mocked(stageReviewsApi.listStageReviewSessions)
      .mockRejectedValueOnce(new HttpError('Temporary outage', 503))
      .mockResolvedValueOnce([
        {
          id: 601,
          gateInstanceId: 101,
          projectId: 42,
          gateCode: 'G1',
          sequence: 1,
          mode: 'ONLINE',
          scheduledStartAt: '2026-10-14T02:00:00Z',
          scheduledEndAt: '2026-10-14T03:00:00Z',
          roomId: null,
          roomCode: 'MEET-RETRY',
          meetingUrl: 'https://meet.google.com/retry-ok',
          status: 'PUBLISHED',
          publishedAt: '2026-10-10T01:00:00Z',
          concurrencyToken: 'tok-session-retry',
        },
      ])
    vi.mocked(checklistsApi.getProjectGateChecklist).mockRejectedValue(new HttpError('Not published', 403))

    render(
      <MemoryRouter>
        <StudentReviewTimeline
          timeline={baseTimeline}
          isLeader
          isAuthenticated
          viewerRole="student"
          currentUserId={101}
          onSubmitRevision={vi.fn()}
        />
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Báo cáo phần việc cá nhân — SV B/)).toBeTruthy()
    const retryBtn = await screen.findByRole('button', { name: 'Thử tải lại lịch' })
    fireEvent.click(retryBtn)
    expect(await screen.findByText(/Phòng MEET-RETRY/)).toBeTruthy()
  })

  it('handles HTTP 403 unpublished checklist gracefully as a calm info state without any red alert', async () => {
    vi.mocked(stageReviewsApi.listStageReviewSessions).mockResolvedValue([])
    vi.mocked(checklistsApi.getProjectGateChecklist).mockRejectedValue(
      new HttpError('Checklist not published yet', 403, { code: 'FORBIDDEN' }),
    )

    render(
      <MemoryRouter>
        <StudentReviewTimeline
          timeline={baseTimeline}
          isLeader
          isAuthenticated
          viewerRole="student"
          currentUserId={101}
          onSubmitRevision={vi.fn()}
        />
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Chưa có Bảng kiểm cho Chặng 1/)).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('allows Team Leader to submit INDIVIDUAL gate requirements while blocking unrelated regular members', () => {
    const individualReq: StudentGateRequirement = {
      id: 'req-indiv-1',
      code: 'INDIV_102',
      title: 'Minh chứng cá nhân SV 102',
      type: 'FILE',
      scope: 'INDIVIDUAL',
      targetStudentId: 102,
      isMandatory: true,
      verificationStatus: 'PENDING',
    }

    expect(
      canUploadGateRequirement(individualReq, {
        isAuthenticated: true,
        isLeader: true,
        currentUserId: 101,
        gateStatus: 'PLANNED',
        isCurrentGate: true,
      }),
    ).toEqual({ allowed: true, reason: null })

    expect(
      canUploadGateRequirement(individualReq, {
        isAuthenticated: true,
        isLeader: false,
        currentUserId: 102,
        gateStatus: 'PLANNED',
        isCurrentGate: true,
      }),
    ).toEqual({ allowed: true, reason: null })

    expect(
      canUploadGateRequirement(individualReq, {
        isAuthenticated: true,
        isLeader: false,
        currentUserId: 103,
        gateStatus: 'PLANNED',
        isCurrentGate: true,
      }).allowed,
    ).toBe(false)
  })

  it('isolates anchored comments & drafts per gate, reconciles mutations via authoritative readback, and restores clear-all filter + accessible verdict/disabled labels', async () => {
    vi.mocked(stageReviewsApi.listStageReviewSessions).mockResolvedValue([])
    vi.mocked(checklistsApi.getProjectGateChecklist).mockRejectedValue(new HttpError('Not published', 403))

    const g1Comment: projectHubApi.AnchoredComment = {
      id: 1,
      projectId: 42,
      gateInstanceId: 101,
      evidenceId: null,
      anchorRef: 'Mục 1.1',
      severity: 'WARNING',
      content: 'Góp ý riêng của G1',
      status: 'OPEN',
      createdBy: 101,
      resolvedBy: null,
      createdAt: '2026-10-10T01:00:00Z',
      resolvedAt: null,
    }
    const g2Created: projectHubApi.AnchoredComment = {
      id: 2,
      projectId: 42,
      gateInstanceId: 102,
      evidenceId: null,
      anchorRef: 'Mục 2.4',
      severity: 'INFO',
      content: 'Góp ý mới của G2',
      status: 'OPEN',
      createdBy: 101,
      resolvedBy: null,
      createdAt: '2026-10-12T01:00:00Z',
      resolvedAt: null,
    }
    let g2Stored: projectHubApi.AnchoredComment[] = []
    vi.mocked(projectHubApi.listAnchoredComments).mockImplementation(async (_pid, gateCode) => (
      gateCode === 'G1' ? [g1Comment] : [...g2Stored]
    ))
    vi.mocked(projectHubApi.createAnchoredComment).mockImplementation(async () => {
      g2Stored = [g2Created]
      return g2Created
    })
    const onReload = vi.fn().mockResolvedValue(undefined)

    const multiGateTimeline: StudentReviewTimelineDto = {
      ...baseTimeline,
      gates: [
        {
          ...baseTimeline.gates[0],
          requirements: [
            {
              id: 'req-mixed',
              code: 'DOC_SRS',
              title: 'Đặc tả hệ thống SRS',
              type: 'FILE',
              scope: 'COMMON',
              isMandatory: true,
              verificationStatus: 'REJECTED',
              reviewerFeedback: 'Bổ sung sơ đồ triển khai tổng thể',
              verifications: [
                {
                  assignmentId: 1,
                  reviewerId: 301,
                  reviewerName: 'TS. Trần An',
                  decision: 'ACCEPTED',
                  feedback: 'Phần nghiệp vụ đạt',
                  verifiedAt: '2026-10-10T02:00:00Z',
                },
                {
                  assignmentId: 2,
                  reviewerId: 302,
                  reviewerName: 'ThS. Lê Bình',
                  decision: 'REJECTED',
                  feedback: 'Thiếu kiểm thử bảo mật',
                  verifiedAt: '2026-10-10T03:00:00Z',
                },
              ],
            },
            {
              id: 'req-blocked-member',
              code: 'COMMON_PLAN',
              title: 'Kế hoạch chung dự án',
              type: 'DOCUMENT',
              scope: 'COMMON',
              isMandatory: false,
              verificationStatus: 'PENDING',
            },
          ],
        },
        {
          gateInstanceId: '102',
          code: 'G2',
          title: 'Chặng 2 — Hiện thực',
          objective: 'Hoàn thiện MVP',
          status: 'PLANNED',
          reviewEligibility: 'READY',
          isRequired: true,
          windowStart: null,
          windowEnd: null,
          blockingReasons: [],
          requirements: [],
        },
      ],
    }

    render(
      <MemoryRouter>
        <StudentReviewTimeline
          timeline={multiGateTimeline}
          isLeader={false}
          isAuthenticated
          viewerRole="student"
          currentUserId={101}
          enableAnchoredComments
          canCreateComment
          canResolveComments
          onReload={onReload}
          onSubmitRevision={vi.fn()}
        />
      </MemoryRouter>,
    )

    // Distinct requirement-level feedback AND accessible reviewer decision labels are both rendered
    expect(await screen.findByText('Góp ý riêng của G1')).toBeTruthy()
    expect(screen.getByText('Bổ sung sơ đồ triển khai tổng thể')).toBeTruthy()
    const verdictList = screen.getByRole('list', { name: 'Nhận xét của từng phản biện' })
    expect(within(verdictList).getByText('Đã duyệt')).toBeTruthy()
    expect(within(verdictList).getByText('Yêu cầu sửa')).toBeTruthy()

    // Disabled upload button exposes accessible aria-describedby pointing to visible reason text
    const disabledUpload = screen.getByRole('button', { name: 'Nộp tài liệu' }) as HTMLButtonElement
    expect(disabledUpload.disabled).toBe(true)
    const describedById = disabledUpload.getAttribute('aria-describedby')
    expect(describedById).toBeTruthy()
    expect(document.getElementById(describedById!)?.textContent).toContain('Chỉ Trưởng nhóm')

    // Filter + search empty state exposes Xóa bộ lọc which clears BOTH search and filter
    fireEvent.change(screen.getByLabelText('Tìm minh chứng'), { target: { value: 'khong-khop' } })
    expect(screen.getByText('Không có yêu cầu minh chứng khớp bộ lọc.')).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Xóa bộ lọc' })[0])
    expect(screen.getByText('Đặc tả hệ thống SRS')).toBeTruthy()

    // Type a draft on G1, then switch to G2 -> G1 comments & draft MUST NOT leak into G2
    fireEvent.change(screen.getByLabelText('Vị trí neo góp ý'), { target: { value: 'Mục G1' } })
    fireEvent.change(screen.getByLabelText('Nội dung góp ý neo'), { target: { value: 'Bản nháp G1' } })

    fireEvent.click(screen.getByRole('button', { name: /G2/ }))
    await waitFor(() => {
      expect(screen.queryByText('Góp ý riêng của G1')).toBeNull()
    })
    expect((screen.getByLabelText('Vị trí neo góp ý') as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('Nội dung góp ý neo') as HTMLInputElement).value).toBe('')

    // Submit on G2 triggers authoritative readback + onReload timeline sync
    fireEvent.change(screen.getByLabelText('Vị trí neo góp ý'), { target: { value: 'Mục 2.4' } })
    fireEvent.change(screen.getByLabelText('Nội dung góp ý neo'), { target: { value: 'Góp ý mới của G2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }))

    expect(await screen.findByText('Góp ý mới của G2')).toBeTruthy()
    expect(onReload).toHaveBeenCalledTimes(1)
  })

  it('replaces raw English Review Gate 1/2/3 titles with Vietnamese stage names and suppresses trivial verdict/artifact notes (V7)', async () => {
    vi.mocked(stageReviewsApi.listStageReviewSessions).mockResolvedValue([])
    vi.mocked(checklistsApi.getProjectGateChecklist).mockRejectedValue(new HttpError('Not published', 403))

    const stagingTimeline: StudentReviewTimelineDto = {
      ...baseTimeline,
      currentGateCode: 'G1',
      gates: [
        {
          gateInstanceId: '201',
          code: 'G1',
          title: 'Review Gate 1',
          objective: 'Hoàn thiện phạm vi và đề cương chi tiết.',
          status: 'PASSED',
          reviewEligibility: 'READY',
          isRequired: true,
          windowStart: null,
          windowEnd: null,
          blockingReasons: [],
          requirements: [
            {
              id: 'req-v7-1',
              code: 'DOC_SRS',
              title: 'Báo cáo Đặc tả Yêu cầu (SRS)',
              type: 'FILE',
              scope: 'COMMON',
              isMandatory: true,
              verificationStatus: 'ACCEPTED',
              requiredReviewerCount: 2,
              latestArtifact: {
                version: 1,
                filename: 'SRS_v1.pdf',
                submittedAt: '2026-10-10T01:00:00Z',
                submittedBy: '101',
                submittedByName: 'Nguyễn Minh Quân',
                notes: '1',
              },
              reviewerFeedback: '[TS. Nguyễn Thu Trang] Đạt | [TS. Vũ Đức Minh] đạt',
              verifications: [
                {
                  assignmentId: 1,
                  reviewerId: 301,
                  reviewerName: 'TS. Nguyễn Thu Trang',
                  decision: 'ACCEPTED',
                  feedback: 'đạt',
                  verifiedAt: '2026-10-10T02:00:00Z',
                },
                {
                  assignmentId: 2,
                  reviewerId: 302,
                  reviewerName: 'TS. Vũ Đức Minh',
                  decision: 'ACCEPTED',
                  feedback: 'Đạt',
                  verifiedAt: '2026-10-10T03:00:00Z',
                },
              ],
            },
          ],
          reviewerFeedbacks: [
            {
              reviewerId: 301,
              reviewerName: 'TS. Nguyễn Thu Trang',
              scope: 'COMMON',
              decision: 'PASSED',
              notes: 'Đạt',
              roundNumber: 1,
              decidedAt: '2026-10-10T04:00:00Z',
            },
          ],
        },
        {
          gateInstanceId: '202',
          code: 'G2',
          title: 'Review Gate 2',
          objective: '',
          status: 'IN_REVIEW',
          reviewEligibility: 'READY',
          isRequired: true,
          windowStart: null,
          windowEnd: null,
          blockingReasons: [],
          requirements: [],
        },
        {
          gateInstanceId: '203',
          code: 'G3',
          title: 'Review Gate 3',
          objective: '',
          status: 'LOCKED',
          reviewEligibility: 'NOT_READY',
          isRequired: true,
          windowStart: null,
          windowEnd: null,
          blockingReasons: [],
          requirements: [],
        },
      ],
    }

    const { container } = render(
      <MemoryRouter>
        <StudentReviewTimeline
          timeline={stagingTimeline}
          isLeader={false}
          isAuthenticated
          viewerRole="student"
          currentUserId={101}
          onSubmitRevision={vi.fn()}
        />
      </MemoryRouter>,
    )

    // ZERO "Review Gate" English anywhere in rendered UI
    expect(container.textContent).not.toMatch(/Review\s+Gate/i)
    expect(screen.getAllByText(/Khởi tạo & Đề cương/).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Hiện thực & Thử nghiệm')).toBeTruthy()
    expect(screen.getByText('Tiền bảo vệ & Kiểm định')).toBeTruthy()

    // Verification chips show uniform "Đã duyệt" with ZERO trivial "đạt"/"Đạt" echo
    const verdictList = screen.getByRole('list', { name: 'Nhận xét của từng phản biện' })
    expect(within(verdictList).getAllByText('Đã duyệt')).toHaveLength(2)
    expect(verdictList.textContent).not.toMatch(/đạt/i)

    // Trivial 1-char submission note "1" is suppressed under the file pill
    expect(container.querySelector('.srt-artifact-notes')).toBeNull()
    // Redundant trivial requirement-level feedback is suppressed
    expect(screen.queryByText('Nhận xét:')).toBeNull()
  })

  it('preserves free-text reviewerFeedback with pipes/brackets and keeps verdict notes when decision is omitted', () => {
    vi.mocked(stageReviewsApi.listStageReviewSessions).mockResolvedValue([])
    vi.mocked(checklistsApi.getProjectGateChecklist).mockRejectedValue(new HttpError('Not published', 403))

    const edgeTimeline: StudentReviewTimelineDto = {
      ...baseTimeline,
      currentGateCode: 'G1',
      gates: [
        {
          ...baseTimeline.gates[0],
          requirements: [
            {
              id: 'req-pipe',
              code: 'REQ_PIPE',
              title: 'Kiểm thử logic',
              type: 'FILE',
              scope: 'COMMON',
              isMandatory: true,
              verificationStatus: 'REJECTED',
              reviewerFeedback: 'Sửa điều kiện A || B',
            },
            {
              id: 'req-bracket',
              code: 'REQ_BRACKET',
              title: 'Kiến trúc triển khai',
              type: 'FILE',
              scope: 'COMMON',
              isMandatory: true,
              verificationStatus: 'REJECTED',
              reviewerFeedback: '[Bổ sung sơ đồ triển khai]',
            },
          ],
          reviewerFeedbacks: [
            {
              reviewerId: 401,
              reviewerName: 'TS. Phạm Minh',
              scope: 'COMMON',
              decision: null,
              notes: 'Đạt',
              roundNumber: 1,
              decidedAt: '2026-10-10T04:00:00Z',
            },
          ],
        },
      ],
    }

    render(
      <MemoryRouter>
        <StudentReviewTimeline
          timeline={edgeTimeline}
          isLeader={false}
          isAuthenticated
          viewerRole="student"
          currentUserId={101}
          onSubmitRevision={vi.fn()}
        />
      </MemoryRouter>,
    )

    expect(screen.getByText('Sửa điều kiện A || B')).toBeTruthy()
    expect(screen.getByText('[Bổ sung sơ đồ triển khai]')).toBeTruthy()
    const feedbackRegion = screen.getByRole('region', { name: /Phản hồi và nhận xét Chặng G1/ })
    expect(within(feedbackRegion).getByText('Đạt')).toBeTruthy()
    expect(within(feedbackRegion).queryByText('Không có nhận xét bổ sung.')).toBeNull()
  })

  it('preserves unmatched requirement feedback, authored objective filenames, multiline PASSED notes, and custom Review Gateway gate titles', () => {
    vi.mocked(stageReviewsApi.listStageReviewSessions).mockResolvedValue([])
    vi.mocked(checklistsApi.getProjectGateChecklist).mockRejectedValue(new HttpError('Not published', 403))

    const fidelityTimeline: StudentReviewTimelineDto = {
      ...baseTimeline,
      currentGateCode: 'G2',
      gates: [
        {
          ...baseTimeline.gates[0],
          code: 'G2',
          title: 'Review Gateway Integration',
          objective: 'Nộp tệp Review Gate 1.pdf kèm sơ đồ kết nối.',
          requirements: [
            {
              id: 'req-unmatched',
              code: 'REQ_UNMATCHED',
              title: 'Bản nháp kiến trúc',
              type: 'FILE',
              scope: 'COMMON',
              isMandatory: true,
              verificationStatus: 'SUBMITTED',
              reviewerFeedback: '[TS. Minh] Đạt',
              verifications: [],
            },
            {
              id: 'req-filename',
              code: 'REQ_FILENAME',
              title: 'Biên bản nộp bài',
              type: 'FILE',
              scope: 'COMMON',
              isMandatory: true,
              verificationStatus: 'REJECTED',
              reviewerFeedback: 'Đổi tên tệp Review Gate 1.pdf',
              verifications: [],
            },
          ],
          reviewerFeedbacks: [
            {
              reviewerId: 402,
              reviewerName: 'TS. Lan',
              scope: 'COMMON',
              decision: 'PASSED',
              notes: '1. Kiến trúc rõ ràng\n2. Giữ tên tệp Review Gate 1.pdf',
              roundNumber: 1,
              decidedAt: '2026-10-10T04:00:00Z',
            },
          ],
        },
      ],
    }

    const { container } = render(
      <MemoryRouter>
        <StudentReviewTimeline
          timeline={fidelityTimeline}
          isLeader={false}
          isAuthenticated
          viewerRole="student"
          currentUserId={101}
          onSubmitRevision={vi.fn()}
        />
      </MemoryRouter>,
    )

    // Custom gate title starting with "Review Gateway..." stays intact
    expect(screen.getAllByText(/Review Gateway Integration/).length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByText(/^way Integration$/)).toBeNull()
    // Authored gate objective filename stays intact
    expect(screen.getByText('Nộp tệp Review Gate 1.pdf kèm sơ đồ kết nối.')).toBeTruthy()
    // Unmatched reviewer feedback without a rendered ACCEPTED verdict stays intact
    expect(screen.getByText('[TS. Minh] Đạt')).toBeTruthy()
    // Reviewer-authored literal text referencing "Review Gate 1.pdf" is never rewritten
    expect(screen.getByText('Đổi tên tệp Review Gate 1.pdf')).toBeTruthy()
    // Multiline PASSED reviewer notes preserve newlines intact
    const noteBody = container.querySelector('.srt-stream-entry__body')
    expect(noteBody?.textContent).toBe('1. Kiến trúc rõ ràng\n2. Giữ tên tệp Review Gate 1.pdf')
  })

  it('keeps revision counts consistent when one of two reviewers approved trivially and preserves unverified bracketed pipe feedback', () => {
    vi.mocked(stageReviewsApi.listStageReviewSessions).mockResolvedValue([])
    vi.mocked(checklistsApi.getProjectGateChecklist).mockRejectedValue(new HttpError('Not published', 403))

    const mixedTimeline: StudentReviewTimelineDto = {
      ...baseTimeline,
      currentGateCode: 'G3',
      gates: [
        {
          ...baseTimeline.gates[0],
          code: 'G3',
          title: 'Review Gate 3',
          requirements: [
            {
              id: 'req-two-reviewer-submitted',
              code: 'REQ_TWO_REV',
              title: 'Báo cáo thử nghiệm liên ngành',
              type: 'FILE',
              scope: 'COMMON',
              isMandatory: true,
              verificationStatus: 'SUBMITTED',
              reviewerFeedback: '[TS. Trang] Đạt',
              verifications: [
                {
                  assignmentId: 901,
                  reviewerId: 301,
                  reviewerName: 'TS. Trang',
                  decision: 'ACCEPTED',
                  feedback: 'Đạt',
                  verifiedAt: '2026-10-10T04:00:00Z',
                },
              ],
            },
            {
              id: 'req-bracket-pipe',
              code: 'REQ_BRACKET_PIPE',
              title: 'Đặc tả giao diện & API',
              type: 'FILE',
              scope: 'COMMON',
              isMandatory: true,
              verificationStatus: 'SUBMITTED',
              reviewerFeedback: '[API] GET /items | [UI] Hiển thị danh sách',
              verifications: [],
            },
          ],
          reviewerFeedbacks: [],
        },
      ],
    }

    render(
      <MemoryRouter>
        <StudentReviewTimeline
          timeline={mixedTimeline}
          isLeader={false}
          isAuthenticated
          viewerRole="student"
          currentUserId={101}
          onSubmitRevision={vi.fn()}
        />
      </MemoryRouter>,
    )

    // Unverified bracketed pipe-separated feedback keeps its original pipe delimiter
    expect(screen.getByText('[API] GET /items | [UI] Hiển thị danh sách')).toBeTruthy()
    // Only the requirement with substantive feedback counts under "Cần chỉnh sửa (1)", not the trivially accepted one
    const revisionTab = screen.getByRole('tab', { name: /Cần chỉnh sửa/i })
    expect(revisionTab.textContent).toContain('1')
  })

  it('renders fixed-column CSS Grid evidence list without nested card pills and normalizes lowercase dạt/dat verdicts (V9)', () => {
    vi.mocked(stageReviewsApi.listStageReviewSessions).mockResolvedValue([])
    vi.mocked(checklistsApi.getProjectGateChecklist).mockRejectedValue(new HttpError('Not published', 403))

    const v9Timeline: StudentReviewTimelineDto = {
      ...baseTimeline,
      currentGateCode: 'G3',
      gates: [
        {
          ...baseTimeline.gates[0],
          code: 'G3',
          title: 'Tiền bảo vệ & Kiểm định',
          status: 'PASSED',
          requirements: [
            {
              id: 'req-v9-1',
              code: 'DELIVERY_MKT_SE_07',
              title: 'Báo cáo kết quả chiến dịch và triển khai tích hợp',
              type: 'FILE',
              scope: 'COMMON',
              isMandatory: true,
              verificationStatus: 'ACCEPTED',
              requiredReviewerCount: 2,
              latestArtifact: {
                version: 1,
                filename: 'DELIVERY_MKT_SE_MKT_07.docx',
                submittedAt: '2026-12-07T09:25:00Z',
                submittedBy: '101',
                submittedByName: 'Võ Văn Đông',
                downloadUrl: '/api/v1/evidence/1',
              },
              reviewerFeedback: '[TS. Nguyễn Thu Trang] dạt | [TS. Vũ Đức Minh] dat',
              verifications: [
                {
                  assignmentId: 1,
                  reviewerId: 301,
                  reviewerName: 'TS. Nguyễn Thu Trang',
                  decision: 'ACCEPTED',
                  feedback: 'dạt',
                  verifiedAt: '2026-12-07T10:00:00Z',
                },
                {
                  assignmentId: 2,
                  reviewerId: 302,
                  reviewerName: 'TS. Vũ Đức Minh',
                  decision: 'ACCEPTED',
                  feedback: 'dat',
                  verifiedAt: '2026-12-07T10:05:00Z',
                },
              ],
            },
          ],
          reviewerFeedbacks: [
            {
              reviewerId: 301,
              reviewerName: 'TS. Nguyễn Thu Trang',
              scope: 'COMMON',
              decision: null,
              notes: 'dạt',
              roundNumber: 1,
              decidedAt: '2026-12-07T10:10:00Z',
            },
          ],
        },
      ],
    }

    const { container } = render(
      <MemoryRouter>
        <StudentReviewTimeline
          timeline={v9Timeline}
          isLeader={false}
          isAuthenticated
          viewerRole="student"
          currentUserId={101}
          onSubmitRevision={vi.fn()}
        />
      </MemoryRouter>,
    )

    // Fixed-column grid header with all 5 clear column titles (ZERO raw <table>)
    expect(container.querySelector('table')).toBeNull()
    const head = container.querySelector('.srt-evidence-head')
    expect(head?.textContent).toContain('Hạng mục minh chứng')
    expect(head?.textContent).toContain('Phạm vi')
    expect(head?.textContent).toContain('Bản nộp mới nhất')
    expect(head?.textContent).toContain('Thẩm định')
    expect(head?.textContent).toContain('Thao tác')

    // Zero nested gray artifact pill cards or nested green verdict chips
    expect(container.querySelector('.srt-artifact-pill')).toBeNull()
    expect(container.querySelector('.srt-verdict-chip')).toBeNull()

    // Fixed columns exist inside the row
    const row = screen.getByRole('listitem', { name: /Báo cáo kết quả chiến dịch/ })
    expect(row.querySelector('.srt-ev-col--scope')?.textContent).toBe('Chung toàn nhóm')
    expect(row.querySelector('.srt-ev-col--artifact')?.textContent).toContain('DELIVERY_MKT_SE_MKT_07.docx')
    expect(row.querySelector('.srt-ev-col--artifact')?.textContent).toContain('Võ Văn Đông')

    // Accepted reviewer lines suppress redundant "dạt"/"dat" echoes cleanly
    const verdictList = within(row).getByRole('list', { name: 'Nhận xét của từng phản biện' })
    expect(within(verdictList).getAllByText('Đã duyệt')).toHaveLength(2)
    expect(verdictList.textContent).not.toMatch(/dạt|\bdat\b/i)

    // Standalone note "dạt" (when decision is omitted) normalizes cleanly to "Đạt"
    const feedbackRegion = screen.getByRole('region', { name: /Phản hồi và nhận xét Chặng G3/ })
    expect(within(feedbackRegion).getByText('Đạt')).toBeTruthy()
    expect(within(feedbackRegion).getByText('Hội đồng thẩm định')).toBeTruthy()
    expect(within(feedbackRegion).queryByText('Không có nhận xét bổ sung.')).toBeNull()
  })
})
