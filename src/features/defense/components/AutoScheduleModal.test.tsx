import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { HttpError } from '../../../services/http/http-client'
import * as defenseApi from '../defense-api'
import { AutoScheduleModal } from './AutoScheduleModal'
import type { RoomInfo } from './DefenseTimetableGrid'

vi.mock('../defense-api', () => ({
  previewAutoSchedule: vi.fn(),
  applyAutoSchedule: vi.fn(),
}))

const sampleRooms: RoomInfo[] = [
  { id: 1, code: 'A-201', building: 'A', floor: 2, capacity: 35, status: 'ACTIVE' },
  { id: 2, code: 'A-202', building: 'A', floor: 2, capacity: 40, status: 'ACTIVE' },
]

beforeEach(() => {
  // 2026-11-15T18:30:00.000Z is 2026-11-16 01:30 in Asia/Ho_Chi_Minh (+07:00),
  // so Vietnam next day is 2026-11-17 (whereas UTC next day would wrongly be 2026-11-16).
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-15T18:30:00.000Z') })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('AutoScheduleModal', () => {
  it('computes default dates in Asia/Ho_Chi_Minh, uses accessible Modal dialog, associates labels, and omits raw entity names', () => {
    const onClose = vi.fn()
    render(
      <AutoScheduleModal
        isOpen
        periodId={5}
        rooms={sampleRooms}
        onClose={onClose}
        onApplySchedule={vi.fn()}
      />,
    )

    const dialog = screen.getByRole('dialog')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect((screen.getByLabelText('Ngày bắt đầu đợt bảo vệ') as HTMLInputElement).value).toBe('2026-11-17')
    expect((screen.getByLabelText('Ngày kết thúc') as HTMLInputElement).value).toBe('2026-11-21')
    expect(screen.queryByText(/ProjectPeriodCalendar/)).toBeNull()
    expect(screen.getByText(/Lịch làm việc của đợt/)).toBeTruthy()

    // Escape triggers dialog cancel -> onClose
    fireEvent(dialog, new Event('cancel', { cancelable: true }))
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('previews and applies auto-schedule on happy path', async () => {
    vi.mocked(defenseApi.previewAutoSchedule).mockResolvedValue({
      scheduledCount: 2,
      unscheduledCount: 0,
      conflicts: [],
      concurrencyToken: 'tok-preview',
      allocations: [
        {
          projectId: 101,
          committeeId: 10,
          roomId: 1,
          roomCode: 'A-201',
          date: '2026-11-17',
          slotNumber: 1,
          startAt: '2026-11-17T08:00:00+07:00',
          endAt: '2026-11-17T09:00:00+07:00',
        },
      ],
    })
    vi.mocked(defenseApi.applyAutoSchedule).mockResolvedValue({ success: true, createdSessionsCount: 2 })
    const onApply = vi.fn()
    const onClose = vi.fn()

    render(
      <AutoScheduleModal
        isOpen
        periodId={5}
        rooms={sampleRooms}
        onClose={onClose}
        onApplySchedule={onApply}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Chạy xem trước xếp lịch' }))
    await waitFor(() => expect(defenseApi.previewAutoSchedule).toHaveBeenCalledWith(5, {
      startDate: '2026-11-17',
      endDate: '2026-11-21',
      roomIds: [1, 2],
    }))

    fireEvent.click(await screen.findByRole('button', { name: /Phê duyệt & Áp dụng lịch/ }))
    await waitFor(() => expect(defenseApi.applyAutoSchedule).toHaveBeenCalledWith(5, expect.objectContaining({
      concurrencyToken: 'tok-preview',
    })))
    expect(onApply).toHaveBeenCalledWith(2)
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('rejects invalid date range and surfaces humanized API error when preview fails', async () => {
    vi.mocked(defenseApi.previewAutoSchedule).mockRejectedValue(
      new HttpError('Conflict', 409, { code: 'STALE_CONCURRENCY_TOKEN', detail: 'Dữ liệu thay đổi' }),
    )
    render(
      <AutoScheduleModal
        isOpen
        periodId={5}
        rooms={sampleRooms}
        onClose={vi.fn()}
        onApplySchedule={vi.fn()}
      />,
    )

    fireEvent.change(screen.getByLabelText('Ngày kết thúc'), { target: { value: '2026-11-10' } })
    fireEvent.click(screen.getByRole('button', { name: 'Chạy xem trước xếp lịch' }))
    expect(screen.getByRole('alert').textContent).toContain('Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu')
    expect(defenseApi.previewAutoSchedule).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Ngày kết thúc'), { target: { value: '2026-11-20' } })
    fireEvent.click(screen.getByRole('button', { name: 'Chạy xem trước xếp lịch' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
  })
})
