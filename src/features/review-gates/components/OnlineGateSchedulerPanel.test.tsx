import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../api/online-gate-schedule-api'
import { OnlineGateSchedulerPanel } from './OnlineGateSchedulerPanel'

vi.mock('../api/online-gate-schedule-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/online-gate-schedule-api')>()
  return {
    ...actual,
    previewOnlineGateSchedule: vi.fn(),
    applyOnlineGateSchedule: vi.fn(),
    listOnlineGateSchedules: vi.fn(),
    changeOnlineGateSchedule: vi.fn(),
    cancelOnlineGateSchedule: vi.fn(),
  }
})

describe('OnlineGateSchedulerPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.listOnlineGateSchedules).mockResolvedValue([])
  })

  it('previews and publishes online review gate schedule with reviewer workloads and conflict reasons', async () => {
    vi.mocked(api.previewOnlineGateSchedule).mockResolvedValue({
      gateSequence: 1,
      gateCode: 'G1',
      scheduledCount: 1,
      unscheduledCount: 1,
      alreadyScheduledCount: 0,
      concurrencyToken: 'tok-123',
      allocations: [
        {
          projectId: 501,
          projectCode: 'PRJ-01',
          projectTitle: 'Nền tảng AI',
          teamName: 'Alpha',
          gateInstanceId: 601,
          gateCode: 'G1',
          gateSequence: 1,
          isInterdisciplinary: false,
          date: '2026-12-08',
          slotNumber: 1,
          sessionPeriod: 'MORNING',
          startAt: '2026-12-08T01:00:00Z',
          endAt: '2026-12-08T01:30:00Z',
          durationMinutes: 30,
          reviewers: [
            { userId: 201, fullName: 'TS. Nguyễn A', sessionRole: 'CHAIR' },
            { userId: 202, fullName: 'ThS. Trần B', sessionRole: 'SECRETARY' },
          ],
        },
      ],
      reviewerWorkloads: [
        {
          reviewerId: 201,
          fullName: 'TS. Nguyễn A',
          totalSessions: 1,
          byDate: [{ date: '2026-12-08', sessionCount: 1, morningCount: 1, afternoonCount: 0, eveningCount: 0 }],
        },
      ],
      conflicts: [
        { projectId: 503, projectCode: 'PRJ-03', projectTitle: 'Nhóm thiếu phản biện', reason: 'REVIEW_GATE_REVIEWERS_REQUIRED' },
      ],
    })

    vi.mocked(api.applyOnlineGateSchedule).mockResolvedValue([
      {
        scriptId: 901,
        gateInstanceId: 601,
        gateCode: 'G1',
        gateSequence: 1,
        projectId: 501,
        projectCode: 'PRJ-01',
        projectTitle: 'Nền tảng AI',
        teamName: 'Alpha',
        meetingId: 88,
        meetingStatus: 'SCHEDULED',
        startAt: '2026-12-08T01:00:00Z',
        endAt: '2026-12-08T01:30:00Z',
        reviewers: [
          { userId: 201, fullName: 'TS. Nguyễn A', sessionRole: 'CHAIR' },
          { userId: 202, fullName: 'ThS. Trần B', sessionRole: 'SECRETARY' },
        ],
        publishedAt: '2026-12-06T06:00:00Z',
        publishedBy: 10,
        concurrencyToken: 'tok-applied',
        canReschedule: true,
        canCancel: true,
      },
    ])

    render(
      <MemoryRouter>
        <OnlineGateSchedulerPanel periodId={50} periodLabel="FA26 · Kỳ Thực thi" />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', { name: /Tự động xếp lịch Chặng 1/i }))

    await waitFor(() => expect(screen.getByText(/Kết quả xem trước lịch họp trực tuyến/i)).toBeTruthy())
    expect(screen.getByText(/Chưa phân công đủ 2 giảng viên phản biện đang hoạt động/i)).toBeTruthy()
    expect(screen.getAllByText(/TS\. Nguyễn A/).length).toBeGreaterThanOrEqual(1)

    // Must confirm partial before applying when unscheduledCount > 0
    const applyBtn = screen.getByRole('button', { name: /Duyệt & Công bố 1 phiên họp trực tuyến/i }) as HTMLButtonElement
    expect(applyBtn.disabled).toBe(true)
    fireEvent.click(screen.getByRole('checkbox', { name: /Tôi xác nhận công bố 1 nhóm đã xếp/i }))
    expect(applyBtn.disabled).toBe(false)

    fireEvent.click(applyBtn)
    await waitFor(() => expect(api.applyOnlineGateSchedule).toHaveBeenCalledWith(50, expect.objectContaining({
      gateSequence: 1,
      concurrencyToken: 'tok-123',
    })))
    await waitFor(() => expect(screen.getByText(/Đã công bố thành công 1 phiên họp trực tuyến cho Chặng 1/i)).toBeTruthy())
  })
})
