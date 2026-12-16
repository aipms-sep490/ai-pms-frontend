import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { HttpError } from '../../../services/http/http-client'
import * as stageReviewsApi from '../../../services/api/stage-reviews.api'
import * as checklistsApi from '../api/project-checklists-api'
import { canUploadGateRequirement, StudentReviewTimeline } from './StudentReviewTimeline'
import type { StudentGateRequirement, StudentReviewTimelineDto } from '../types/review-gates.types'

vi.mock('../../../services/api/stage-reviews.api', () => ({
  listStageReviewSessions: vi.fn(),
}))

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

    expect(await screen.findByText(/Chưa có Bảng kiểm cho Chặng G1/)).toBeTruthy()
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
})
