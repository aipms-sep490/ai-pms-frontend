import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { HttpError } from '../../../services/http/http-client'
import { TodayScheduleReadinessCard, pickNextScheduledMeeting } from './TodayScheduleReadinessCard'
import type { Meeting } from '../../meetings/meeting-types'

const mockMeetingsApi = vi.hoisted(() => ({
  getMeetings: vi.fn(),
}))

const mockCapabilities = vi.hoisted(() => ({
  useProjectExecutionCapabilities: vi.fn(),
}))

vi.mock('../../../services/api/meetings.api', () => mockMeetingsApi)
vi.mock('../../execution/hooks/useProjectExecutionCapabilities', () => mockCapabilities)

beforeEach(() => {
  mockCapabilities.useProjectExecutionCapabilities.mockReturnValue({
    status: 'ready',
    get: () => ({ state: 'allowed', allowed: true, reasons: [] }),
  })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const sampleMeeting: Meeting = {
  id: 42,
  projectId: 10,
  title: 'Họp chốt hồ sơ EduNext với GVHD',
  agenda: null,
  meetingNotes: null,
  startAt: '2099-12-17T08:00:00', // zone-less UTC datetime2 -> 15:00 Asia/Ho_Chi_Minh
  endAt: '2099-12-17T09:00:00',
  location: null,
  onlineUrl: 'https://meet.google.com/abc-defg-hij',
  status: 'SCHEDULED',
  createdBy: 1,
  createdByName: 'TS. Trần Văn B',
  participantCount: 5,
  createdAt: '2026-12-10T00:00:00Z',
  updatedAt: '2026-12-10T00:00:00Z',
}

describe('TodayScheduleReadinessCard', () => {
  it('parses zone-less UTC meeting timestamps, enforces HTTPS URLs, and uses backend-authoritative defense readiness', async () => {
    mockMeetingsApi.getMeetings.mockResolvedValue({
      items: [sampleMeeting],
      page: 1,
      pageSize: 10,
      totalCount: 1,
      totalPages: 1,
    })

    render(
      <MemoryRouter>
        <TodayScheduleReadinessCard
          projectId={10}
          projectStatus="ACTIVE"
          taskProgress={91}
          needsEdunextReceipt
          canUpdateEdunextReceipt
          reviewTimeline={{
            projectId: '10',
            projectCode: 'PRJ-10',
            projectName: 'GreenBite',
            projectMode: 'INTERDISCIPLINARY',
            major: 'SE & MKT',
            effectivePolicyVersion: '1.0',
            currentGateCode: 'G3',
            isDefenseReady: false,
            gates: [
              {
                gateInstanceId: 'g1',
                code: 'G1',
                title: 'Chặng 1',
                objective: '',
                status: 'PASSED',
                reviewEligibility: 'READY',
                isRequired: true,
                windowStart: null,
                windowEnd: null,
                blockingReasons: [],
                requirements: [
                  { id: 'r1', code: 'R1', title: 'SRS', type: 'FILE', scope: 'COMMON', isMandatory: true, verificationStatus: 'ACCEPTED' },
                ],
              },
              {
                gateInstanceId: 'g3',
                code: 'G3',
                title: 'Chặng 3',
                objective: '',
                status: 'PASSED',
                reviewEligibility: 'READY',
                isRequired: true,
                windowStart: null,
                windowEnd: null,
                blockingReasons: [],
                requirements: [
                  { id: 'r2', code: 'R2', title: 'Báo cáo', type: 'FILE', scope: 'COMMON', isMandatory: true, verificationStatus: 'ACCEPTED' },
                ],
              },
            ],
            capabilities: {
              canSubmitPackage: false,
              canSubmitRevision: false,
              blockingReasons: ['Thiếu xác nhận hội đồng phản biện'],
            },
          }}
        />
      </MemoryRouter>,
    )

    expect(mockMeetingsApi.getMeetings).toHaveBeenCalledWith(
      10,
      expect.objectContaining({ status: 'SCHEDULED', page: 1 }),
      expect.any(AbortSignal),
    )
    expect(await screen.findByText('Họp chốt hồ sơ EduNext với GVHD')).toBeTruthy()
    // 08:00 UTC zone-less datetime2 -> 15:00 VN time
    expect(screen.getByText(/15:00/)).toBeTruthy()
    expect(screen.getByText('Google Meet')).toBeTruthy()
    expect(screen.getByText('5 thành viên tham gia')).toBeTruthy()

    const joinLink = screen.getByRole('link', { name: 'Tham gia cuộc họp trực tuyến' })
    expect(joinLink.getAttribute('href')).toBe('https://meet.google.com/abc-defg-hij')

    // Backend explicitly reports isDefenseReady: false with 1 blocking reason -> MUST NOT claim ready!
    expect(screen.getByText('Còn 1 điều kiện chặn')).toBeTruthy()
    expect(screen.queryByText('Đủ điều kiện bảo vệ')).toBeNull()
    expect(screen.getByText('Chặng 1')).toBeTruthy()
    expect(screen.getByText('Chặng 3')).toBeTruthy()
    expect(screen.getByText('2/2 Minh chứng')).toBeTruthy()
    expect(screen.getByText('91%')).toBeTruthy()
    expect(screen.getByText('Biên nhận EduNext')).toBeTruthy()
    expect(screen.queryByText(/Defense Readiness/i)).toBeNull()
  })

  it('rejects insecure HTTP/spoofed meeting URLs and falls back to meeting detail link', async () => {
    mockMeetingsApi.getMeetings.mockResolvedValue({
      items: [
        {
          ...sampleMeeting,
          id: 99,
          onlineUrl: 'http://meet.google.com.example.org/phish',
          location: null,
        },
      ],
      page: 1,
      pageSize: 10,
      totalCount: 1,
      totalPages: 1,
    })

    render(
      <MemoryRouter>
        <TodayScheduleReadinessCard projectId={10} projectStatus="ACTIVE" />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Họp chốt hồ sơ EduNext với GVHD')).toBeTruthy()
    expect(screen.queryByText('Google Meet')).toBeNull()
    const detailLink = screen.getByRole('link', { name: 'Mở chi tiết cuộc họp' })
    expect(detailLink.getAttribute('href')).toBe('/project/meetings/99')
  })

  it('distinguishes fetch failure with retry button from genuine empty schedule and respects schedule_meeting capability', async () => {
    mockCapabilities.useProjectExecutionCapabilities.mockReturnValue({
      status: 'ready',
      get: () => ({ state: 'denied', allowed: false, reasons: ['FORBIDDEN'] }),
    })
    mockMeetingsApi.getMeetings
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ items: [], page: 1, pageSize: 10, totalCount: 0, totalPages: 0 })

    render(
      <MemoryRouter>
        <TodayScheduleReadinessCard projectId={10} projectStatus="ACTIVE" />
      </MemoryRouter>,
    )

    // Network failure shows explicit error alert & retry (NOT empty state!)
    expect(await screen.findByText('Không thể tải lịch họp sắp tới.')).toBeTruthy()
    expect(screen.queryByText('Không có lịch họp sắp tới')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Thử tải lại lịch họp' }))

    // After retry resolves empty, shows empty state with read-only list link (since schedule_meeting is denied)
    expect(await screen.findByText('Không có lịch họp sắp tới')).toBeTruthy()
    const listLink = screen.getByRole('link', { name: 'Xem lịch họp đồ án' })
    expect(listLink.getAttribute('href')).toBe('/project/meetings')
    expect(screen.queryByRole('link', { name: 'Đặt lịch họp mới' })).toBeNull()
  })

  it('shows permission denied notice on 403 instead of empty schedule', async () => {
    mockMeetingsApi.getMeetings.mockRejectedValue(new HttpError('Forbidden', 403))

    render(
      <MemoryRouter>
        <TodayScheduleReadinessCard projectId={10} projectStatus="ACTIVE" />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Bạn không có quyền xem lịch họp của đồ án.')).toBeTruthy()
    expect(screen.queryByText('Không có lịch họp sắp tới')).toBeNull()
  })

  it('excludes finished same-day and past meetings instead of returning expired records', () => {
    const now = new Date('2026-12-17T06:00:00Z') // 13:00 VN
    const finishedThisMorning: Meeting = {
      ...sampleMeeting,
      id: 1,
      startAt: '2026-12-17T02:00:00', // 09:00 VN
      endAt: '2026-12-17T03:00:00',   // 10:00 VN (ended!)
    }
    const upcomingAfternoon: Meeting = {
      ...sampleMeeting,
      id: 2,
      startAt: '2026-12-17T08:00:00', // 15:00 VN
      endAt: '2026-12-17T09:00:00',   // 16:00 VN
    }

    expect(pickNextScheduledMeeting([finishedThisMorning, upcomingAfternoon], now)?.id).toBe(2)
    expect(pickNextScheduledMeeting([finishedThisMorning], now)).toBeNull()
  })

  it('shows up to 2 real upcoming/overdue milestones when no upcoming meetings exist, prioritizing overdue first', async () => {
    mockMeetingsApi.getMeetings.mockResolvedValue({ items: [], page: 1, pageSize: 10, totalCount: 0, totalPages: 0 })

    render(
      <MemoryRouter>
        <TodayScheduleReadinessCard
          projectId={10}
          projectStatus="ACTIVE"
          milestones={[
            { id: 1, code: 'Mốc 3', title: 'Hoàn thiện báo cáo tổng kết', dueDate: '2026-12-30', isOverdue: false, href: '/project/milestones/1' },
            { id: 2, code: 'Mốc 1', title: 'Chốt đặc tả kiến trúc', dueDate: '2026-12-10', isOverdue: true, href: '/project/milestones/2' },
            { id: 3, code: 'Mốc 2', title: 'Demo MVP vòng 1', dueDate: '2026-12-22', isOverdue: false, href: '/project/milestones/3' },
          ]}
        />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Mốc sắp tới')).toBeTruthy()
    expect(screen.getByText('Chốt đặc tả kiến trúc')).toBeTruthy()
    expect(screen.getByText('Demo MVP vòng 1')).toBeTruthy()
    expect(screen.queryByText('Hoàn thiện báo cáo tổng kết')).toBeNull()
    expect(screen.queryByText('Không có lịch họp sắp tới')).toBeNull()
  })
})
