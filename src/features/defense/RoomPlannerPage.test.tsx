import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { RoomPlannerPage } from './RoomPlannerPage'
import * as api from './room-planner-api'

vi.mock('./room-planner-api', () => ({
  getPlannerRooms: vi.fn(),
  previewGate3Schedule: vi.fn(),
  applyGate3Schedule: vi.fn(),
  getGate3Schedules: vi.fn(),
  formatScheduleConflictReason: vi.fn((reason: string) => `Formatted: ${reason}`),
}))
vi.mock('./RoomCatalogPanel', () => ({ RoomCatalogPanel: () => null }))
vi.mock('./PeriodCalendarPanel', () => ({ PeriodCalendarPanel: () => null }))

afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks() })
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-15T05:00:00.000Z') })
  vi.mocked(api.getGate3Schedules).mockResolvedValue([])
})

describe('RoomPlannerPage (V5.2 Live Gate 3 & Online Scheduler)', () => {
  it('blocks a past schedule range before calling Gate 3 preview', async () => {
    vi.mocked(api.getPlannerRooms).mockResolvedValue([
      { id: 7, code: 'A-201', building: 'Alpha', floor: 2, capacity: 40, status: 'ACTIVE', concurrencyToken: 'token' },
    ])
    render(<MemoryRouter initialEntries={['/academic/project-periods/5/room-planner']}><Routes>
      <Route path="/academic/project-periods/:periodId/room-planner" element={<RoomPlannerPage />} />
    </Routes></MemoryRouter>)
    await screen.findByRole('button', { name: /Phòng A-201/ })
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2000-01-01' } })
    fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2000-01-02' } })
    expect(screen.getByRole('button', { name: /Tự động xếp lịch Chặng 3/ }).matches(':disabled')).toBe(true)
    expect(screen.getByRole('alert').textContent).toContain('từ ngày mai')
    expect(api.previewGate3Schedule).not.toHaveBeenCalled()
    expect(screen.getByRole('link', { name: /Đề xuất Hội đồng bảo vệ/ }).getAttribute('href')).toBe('/department/council-proposals')
    expect(screen.queryByRole('link', { name: /Bản đồ Campus 3D/ })).toBeNull()
  })

  it('keeps preview inputs fixed while pending and discards a response from a previous period', async () => {
    vi.mocked(api.getPlannerRooms).mockResolvedValue([
      { id: 7, code: 'A-201', building: 'Alpha', floor: 2, capacity: 40, status: 'ACTIVE', concurrencyToken: 'token' },
    ])
    let resolvePreview!: (value: api.AutoSchedulePreview) => void
    vi.mocked(api.previewGate3Schedule).mockReturnValue(new Promise((resolve) => { resolvePreview = resolve }))
    render(<MemoryRouter initialEntries={['/academic/project-periods/5/room-planner']}>
      <Link to="/academic/project-periods/6/room-planner">Kỳ kế tiếp</Link>
      <Routes><Route path="/academic/project-periods/:periodId/room-planner" element={<RoomPlannerPage />} /></Routes>
    </MemoryRouter>)

    await screen.findByRole('button', { name: /Phòng A-201/ })
    fireEvent.click(screen.getByRole('button', { name: /Tự động xếp lịch Chặng 3/ }))
    expect(screen.getByLabelText('Từ ngày').matches(':disabled')).toBe(true)
    expect(screen.getByRole('button', { name: /Phòng A-201/ }).matches(':disabled')).toBe(true)

    fireEvent.click(screen.getByRole('link', { name: 'Kỳ kế tiếp' }))
    await act(async () => resolvePreview({
      scheduledCount: 1, unscheduledCount: 0, conflicts: [], concurrencyToken: 'previous-period',
      allocations: [{ projectId: 12, gateInstanceId: 301, roomId: 7, roomCode: 'A-201', date: '2026-12-01',
        slotNumber: 1, startAt: '2026-12-01T08:00:00+07:00', endAt: '2026-12-01T09:15:00+07:00' }],
    }))
    expect(screen.getByRole('heading', { name: /Xếp phòng & Lịch Chặng 3/ })).toBeTruthy()
    expect(api.getGate3Schedules).toHaveBeenCalledWith(6, expect.any(AbortSignal))
    expect(screen.queryByRole('button', { name: 'Duyệt và áp dụng lịch' })).toBeNull()
    expect(api.applyGate3Schedule).not.toHaveBeenCalled()
  })

  it('sends selected room and slot exclusions to Gate 3 preview and apply and requires confirmation when partial', async () => {
    vi.mocked(api.getPlannerRooms).mockResolvedValue([
      { id: 8, code: 'A-202', building: 'Alpha', floor: 2, capacity: 50, status: 'ACTIVE', concurrencyToken: 'token-b' },
    ])
    vi.mocked(api.previewGate3Schedule).mockResolvedValue({
      scheduledCount: 1,
      unscheduledCount: 1,
      conflicts: [{ projectId: 15, reason: 'REVIEW_GATE_2_NOT_PASSED' }],
      concurrencyToken: 'token-g3',
      allocations: [{ projectId: 14, gateInstanceId: 302, roomId: 8, roomCode: 'A-202', date: '2026-12-01',
        slotNumber: 2, startAt: '2026-12-01T09:30:00+07:00', endAt: '2026-12-01T10:45:00+07:00' }],
    })
    vi.mocked(api.applyGate3Schedule).mockResolvedValue([])
    vi.mocked(api.getGate3Schedules).mockResolvedValueOnce([]).mockResolvedValueOnce([{
      gateInstanceId: 302, projectId: 14, projectCode: 'P-14', projectTitle: 'Đồ án',
      roomId: 8, roomCode: 'A-202', startAt: '2026-12-01T09:30:00+07:00', endAt: '2026-12-01T10:45:00+07:00',
      publishedAt: '2026-11-16T00:00:00Z', publishedBy: 1, concurrencyToken: 'new-tok',
    }])
    render(<MemoryRouter initialEntries={['/academic/project-periods/5/room-planner']}><Routes>
      <Route path="/academic/project-periods/:periodId/room-planner" element={<RoomPlannerPage />} />
    </Routes></MemoryRouter>)

    await screen.findByRole('button', { name: /Phòng A-202/ })
    const dates = screen.getAllByLabelText(/ngày/i) as HTMLInputElement[]
    fireEvent.change(dates[0], { target: { value: '2026-12-01' } })
    fireEvent.change(dates[1], { target: { value: '2026-12-02' } })
    fireEvent.click(screen.getByRole('button', { name: /Phòng A-202/ }))
    fireEvent.click(screen.getByRole('button', { name: /Khóa ca 2/ }))
    fireEvent.click(screen.getByRole('button', { name: /Tự động xếp lịch Chặng 3/ }))

    await waitFor(() => expect(api.previewGate3Schedule).toHaveBeenCalledWith(5, expect.objectContaining({
      roomIds: [8],
      exclusions: [{ roomId: 8, date: '2026-12-01', slotNumber: 2 }],
    })))
    expect(await screen.findByText(/Formatted: REVIEW_GATE_2_NOT_PASSED/)).toBeDefined()

    const applyBtn = screen.getByRole('button', { name: 'Duyệt và áp dụng lịch' })
    expect(applyBtn.matches(':disabled')).toBe(true)
    fireEvent.click(screen.getByLabelText(/Tôi xác nhận chỉ công bố 1 phiên/))
    expect(applyBtn.matches(':disabled')).toBe(false)
    fireEvent.click(applyBtn)

    await waitFor(() => expect(api.applyGate3Schedule).toHaveBeenCalledOnce())
    expect(await screen.findByText(/Đã xác minh 1 phiên đánh giá Chặng 3/)).toBeTruthy()
  })

  it('does not claim publication when schedule readback fails after apply', async () => {
    vi.mocked(api.getPlannerRooms).mockResolvedValue([
      { id: 8, code: 'A-202', building: 'Alpha', floor: 2, capacity: 50, status: 'ACTIVE', concurrencyToken: 'room' },
    ])
    vi.mocked(api.previewGate3Schedule).mockResolvedValue({
      scheduledCount: 1, unscheduledCount: 0, conflicts: [], concurrencyToken: 'preview',
      allocations: [{ projectId: 14, gateInstanceId: 302, roomId: 8, roomCode: 'A-202', date: '2026-11-20',
        slotNumber: 2, startAt: '2026-11-20T09:30:00+07:00', endAt: '2026-11-20T10:45:00+07:00' }],
    })
    vi.mocked(api.applyGate3Schedule).mockResolvedValue([])
    vi.mocked(api.getGate3Schedules).mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('readback failed'))
    render(<MemoryRouter initialEntries={['/academic/project-periods/5/room-planner']}><Routes>
      <Route path="/academic/project-periods/:periodId/room-planner" element={<RoomPlannerPage />} />
    </Routes></MemoryRouter>)
    await screen.findByRole('button', { name: /Phòng A-202/ })
    fireEvent.click(screen.getByRole('button', { name: /Tự động xếp lịch Chặng 3/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Duyệt và áp dụng lịch' }))
    expect(await screen.findByText(/Đã gửi yêu cầu công bố nhưng chưa xác minh được lịch/)).toBeTruthy()
    expect(screen.queryByText(/Đã xác minh/)).toBeNull()
  })
})
