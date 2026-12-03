import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { RoomPlannerPage } from './RoomPlannerPage'
import * as api from './room-planner-api'
import * as v4Api from './defense-v4-api'

vi.mock('./room-planner-api', () => ({
  getPlannerRooms: vi.fn(),
  previewDefenseSchedule: vi.fn(),
  applyDefenseSchedule: vi.fn(),
  previewGate3Schedule: vi.fn(),
  applyGate3Schedule: vi.fn(),
  getGate3Schedules: vi.fn(),
  getPeriodDefenseSessions: vi.fn(),
  formatScheduleConflictReason: vi.fn((reason: string) => `Formatted: ${reason}`),
}))
vi.mock('./defense-v4-api', () => ({
  listStandbyPool: vi.fn(),
  addStandbyPoolMember: vi.fn(),
  listTechChecks: vi.fn(),
  recordTechCheck: vi.fn(),
  standbySwapEvaluator: vi.fn(),
}))
vi.mock('./DefenseChangeRequestsPanel', () => ({ DefenseChangeRequestsPanel: () => null }))
vi.mock('./RoomCatalogPanel', () => ({ RoomCatalogPanel: () => null }))
vi.mock('./PeriodCalendarPanel', () => ({ PeriodCalendarPanel: () => null }))

afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks() })
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-15T05:00:00.000Z') })
  vi.mocked(api.getGate3Schedules).mockResolvedValue([])
  vi.mocked(api.getPeriodDefenseSessions).mockResolvedValue([])
  vi.mocked(v4Api.listStandbyPool).mockResolvedValue([])
  vi.mocked(v4Api.listTechChecks).mockResolvedValue([])
})

describe('RoomPlannerPage', () => {
  it('blocks a past defense range before calling preview', async () => {
    vi.mocked(api.getPlannerRooms).mockResolvedValue([
      { id: 7, code: 'A-201', building: 'Alpha', floor: 2, capacity: 40, status: 'ACTIVE', concurrencyToken: 'token' },
    ])
    render(<MemoryRouter initialEntries={['/academic/project-periods/5/room-planner']}><Routes>
      <Route path="/academic/project-periods/:periodId/room-planner" element={<RoomPlannerPage />} />
    </Routes></MemoryRouter>)
    await screen.findByRole('button', { name: /Phòng A-201/ })
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2000-01-01' } })
    fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2000-01-02' } })
    expect(screen.getByRole('button', { name: /Tự động xếp lịch R4/ }).matches(':disabled')).toBe(true)
    expect(screen.getByRole('alert').textContent).toContain('từ ngày mai')
    expect(api.previewDefenseSchedule).not.toHaveBeenCalled()
  })
  it('keeps preview inputs fixed while pending and discards a response from a previous period', async () => {
    vi.mocked(api.getPlannerRooms).mockResolvedValue([
      { id: 7, code: 'A-201', building: 'Alpha', floor: 2, capacity: 40, status: 'ACTIVE', concurrencyToken: 'token' },
    ])
    let resolvePreview!: (value: api.AutoSchedulePreview) => void
    vi.mocked(api.previewDefenseSchedule).mockReturnValue(new Promise((resolve) => { resolvePreview = resolve }))
    render(<MemoryRouter initialEntries={['/academic/project-periods/5/room-planner']}>
      <Link to="/academic/project-periods/6/room-planner">Kỳ kế tiếp</Link>
      <Routes><Route path="/academic/project-periods/:periodId/room-planner" element={<RoomPlannerPage />} /></Routes>
    </MemoryRouter>)

    await screen.findByRole('button', { name: /Phòng A-201/ })
    fireEvent.click(screen.getByRole('button', { name: /Tự động xếp lịch R4/ }))
    expect(screen.getByRole('button', { name: /Gate 3 ·/ }).matches(':disabled')).toBe(true)
    expect(screen.getByLabelText('Từ ngày').matches(':disabled')).toBe(true)
    expect(screen.getByRole('button', { name: /Phòng A-201/ }).matches(':disabled')).toBe(true)

    fireEvent.click(screen.getByRole('link', { name: 'Kỳ kế tiếp' }))
    await act(async () => resolvePreview({
      scheduledCount: 1, unscheduledCount: 0, conflicts: [], concurrencyToken: 'previous-period',
      allocations: [{ projectId: 12, committeeId: 3, roomId: 7, roomCode: 'A-201', date: '2026-12-01',
        slotNumber: 1, startAt: '2026-12-01T08:00:00+07:00', endAt: '2026-12-01T09:15:00+07:00' }],
    }))
    expect(screen.getByText('Điều phối phòng và lịch trình')).toBeTruthy()
    expect(api.getPeriodDefenseSessions).toHaveBeenCalledWith(6, undefined, expect.any(AbortSignal))
    expect(screen.queryByRole('button', { name: 'Duyệt và áp dụng lịch' })).toBeNull()
    expect(api.applyDefenseSchedule).not.toHaveBeenCalled()
    expect(api.applyGate3Schedule).not.toHaveBeenCalled()
  })

  it('sends selected room and slot exclusions to preview and apply for Gate 4', async () => {
    vi.mocked(api.getPlannerRooms).mockResolvedValue([
      { id: 7, code: 'A-201', building: 'Alpha', floor: 2, capacity: 40, status: 'ACTIVE', concurrencyToken: 'token' },
    ])
    vi.mocked(api.previewDefenseSchedule).mockResolvedValue({
      scheduledCount: 1, unscheduledCount: 0, conflicts: [], concurrencyToken: 'revision',
      allocations: [{ projectId: 12, committeeId: 3, roomId: 7, roomCode: 'A-201', date: '2026-12-01',
        slotNumber: 1, startAt: '2026-12-01T08:00:00+07:00', endAt: '2026-12-01T09:15:00+07:00' }],
    })
    vi.mocked(api.applyDefenseSchedule).mockResolvedValue({ success: true, createdSessionsCount: 1 })
    vi.mocked(api.getPeriodDefenseSessions).mockResolvedValueOnce([]).mockResolvedValueOnce([{
      id: 40, projectId: 12, projectCode: 'P-12', projectTitle: 'Đồ án', committeeId: 3,
      committeeName: 'Hội đồng', roomId: 7, roomCode: 'A-201', slotNumber: 1,
      startAt: '2026-12-01T08:00:00+07:00', endAt: '2026-12-01T09:15:00+07:00',
      status: 'SCHEDULED', concurrencyToken: 'new', canCancel: true,
    }])
    render(<MemoryRouter initialEntries={['/academic/project-periods/5/room-planner']}><Routes>
      <Route path="/academic/project-periods/:periodId/room-planner" element={<RoomPlannerPage />} />
    </Routes></MemoryRouter>)

    await screen.findByRole('button', { name: /Phòng A-201/ })
    const dates = screen.getAllByLabelText(/ngày/i) as HTMLInputElement[]
    fireEvent.change(dates[0], { target: { value: '2026-12-01' } })
    fireEvent.change(dates[1], { target: { value: '2026-12-02' } })
    fireEvent.click(screen.getByRole('button', { name: /Phòng A-201/ }))
    fireEvent.click(screen.getByRole('button', { name: /Khóa ca 2/ }))
    fireEvent.click(screen.getByRole('button', { name: /Tự động xếp lịch R4/ }))
    await waitFor(() => expect(api.previewDefenseSchedule).toHaveBeenCalledWith(5, expect.objectContaining({
      exclusions: [{ roomId: 7, date: '2026-12-01', slotNumber: 2 }],
    })))
    fireEvent.click(await screen.findByRole('button', { name: 'Duyệt và áp dụng lịch' }))
    await waitFor(() => expect(api.applyDefenseSchedule).toHaveBeenCalledWith(5, expect.objectContaining({
      concurrencyToken: 'revision', exclusions: [{ roomId: 7, date: '2026-12-01', slotNumber: 2 }],
    })))
    expect(await screen.findByText(/Đã xác minh 1 phiên bảo vệ Gate 4/)).toBeTruthy()
    expect(api.getPeriodDefenseSessions).toHaveBeenCalledTimes(2)
  })

  it('switches to Gate 3 and sends exclusions to Gate 3 preview and apply', async () => {
    vi.mocked(api.getPlannerRooms).mockResolvedValue([
      { id: 8, code: 'A-202', building: 'Alpha', floor: 2, capacity: 50, status: 'ACTIVE', concurrencyToken: 'token-b' },
    ])
    vi.mocked(api.previewGate3Schedule).mockResolvedValue({
      scheduledCount: 1,
      unscheduledCount: 1,
      conflicts: [{ projectId: 15, reason: 'REVIEW_GATE_2_NOT_PASSED' }],
      concurrencyToken: 'token-g3',
      allocations: [{ projectId: 14, gateInstanceId: 302, roomId: 8, roomCode: 'A-202', date: '2026-11-20',
        slotNumber: 2, startAt: '2026-11-20T09:30:00+07:00', endAt: '2026-11-20T10:45:00+07:00' }],
    })
    render(<MemoryRouter initialEntries={['/academic/project-periods/5/room-planner']}><Routes>
      <Route path="/academic/project-periods/:periodId/room-planner" element={<RoomPlannerPage />} />
    </Routes></MemoryRouter>)

    await screen.findByRole('button', { name: /Phòng A-202/ })
    fireEvent.click(screen.getByRole('button', { name: /Gate 3/ }))
    fireEvent.click(screen.getByRole('button', { name: /Tự động xếp lịch R3/ }))

    await waitFor(() => expect(api.previewGate3Schedule).toHaveBeenCalledWith(5, expect.objectContaining({
      roomIds: [8],
    })))

    // Formatted conflict should appear
    expect(await screen.findByText(/Formatted: REVIEW_GATE_2_NOT_PASSED/)).toBeDefined()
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
    fireEvent.click(screen.getByRole('button', { name: /Gate 3/ }))
    fireEvent.click(screen.getByRole('button', { name: /Tự động xếp lịch R3/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Duyệt và áp dụng lịch' }))
    expect(await screen.findByText(/Đã gửi yêu cầu công bố nhưng chưa xác minh được lịch/)).toBeTruthy()
    expect(screen.queryByText(/Đã xác minh/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Duyệt và áp dụng lịch' })).toBeNull()
  })

  it('requires explicit confirmation before publishing only the eligible allocations', async () => {
    vi.mocked(api.getPlannerRooms).mockResolvedValue([
      { id: 7, code: 'A-201', building: 'A', floor: 2, capacity: 40, status: 'ACTIVE', concurrencyToken: 'room' },
    ])
    vi.mocked(api.previewDefenseSchedule).mockResolvedValue({
      scheduledCount: 1, unscheduledCount: 1, conflicts: [{ projectId: 13, reason: 'REVIEW_GATE_3_NOT_PASSED' }],
      concurrencyToken: 'preview', allocations: [{ projectId: 12, committeeId: 5, roomId: 7, roomCode: 'A-201',
        date: '2026-12-01', slotNumber: 1, startAt: '2026-12-01T08:00:00+07:00', endAt: '2026-12-01T09:15:00+07:00' }],
    })
    vi.mocked(api.applyDefenseSchedule).mockResolvedValue({ success: true, createdSessionsCount: 1 })
    vi.mocked(api.getPeriodDefenseSessions).mockResolvedValueOnce([]).mockResolvedValueOnce([{
      id: 40, projectId: 12, projectCode: 'P12', projectTitle: 'Đồ án', committeeId: 5,
      committeeName: 'Hội đồng', roomId: 7, roomCode: 'A-201', slotNumber: 1,
      startAt: '2026-12-01T08:00:00+07:00', endAt: '2026-12-01T09:15:00+07:00',
      status: 'SCHEDULED', concurrencyToken: 'session', canCancel: true,
    }])
    render(<MemoryRouter initialEntries={['/academic/project-periods/5/room-planner']}><Routes>
      <Route path="/academic/project-periods/:periodId/room-planner" element={<RoomPlannerPage />} />
    </Routes></MemoryRouter>)
    await screen.findByRole('button', { name: /Phòng A-201/ })
    fireEvent.click(screen.getByRole('button', { name: /Tự động xếp lịch R4/ }))
    const apply = await screen.findByRole('button', { name: 'Duyệt và áp dụng lịch' })
    expect(apply.matches(':disabled')).toBe(true)
    fireEvent.click(screen.getByLabelText(/Tôi xác nhận chỉ công bố 1 phiên/))
    expect(apply.matches(':disabled')).toBe(false)
    fireEvent.click(apply)
    expect(await screen.findByText(/1 nhóm chưa được xếp lịch/)).toBeTruthy()
    expect(api.applyDefenseSchedule).toHaveBeenCalledOnce()
  })

  it('renders localized Tech-Check badge on published session rows and renders all tech checks without slicing at 10', async () => {
    vi.mocked(api.getPlannerRooms).mockResolvedValue([
      { id: 7, code: 'A-201', building: 'Alpha', floor: 2, capacity: 40, status: 'ACTIVE', concurrencyToken: 'room' },
    ])
    vi.mocked(api.getPeriodDefenseSessions).mockResolvedValue([
      {
        id: 40, projectId: 12, projectCode: 'P-12', projectTitle: 'Hệ thống AI', committeeId: 5,
        committeeName: 'HĐ 1', roomId: 7, roomCode: 'A-201', slotNumber: 1,
        startAt: '2026-12-01T08:00:00+07:00', endAt: '2026-12-01T09:00:00+07:00',
        status: 'SCHEDULED', concurrencyToken: 's1', canCancel: true,
      },
      {
        id: 41, projectId: 13, projectCode: 'P-13', projectTitle: 'Chiến dịch MKT', committeeId: 6,
        committeeName: 'HĐ 2', roomId: 7, roomCode: 'A-201', slotNumber: 2,
        startAt: '2026-12-01T09:15:00+07:00', endAt: '2026-12-01T10:15:00+07:00',
        status: 'SCHEDULED', concurrencyToken: 's2', canCancel: true,
      },
    ])
    vi.mocked(v4Api.listTechChecks).mockResolvedValue(
      Array.from({ length: 12 }, (_, idx) => ({
        id: idx + 1,
        projectId: idx === 0 ? 12 : 100 + idx,
        roomId: 7,
        checkedBy: 1,
        status: idx === 0 ? 'PASSED' : idx === 1 ? 'FAILED' : 'PENDING',
        notes: `Ghi chú kiểm tra #${idx + 1}`,
        checkedAt: '2026-11-30T10:00:00Z',
      })),
    )

    render(<MemoryRouter initialEntries={['/academic/project-periods/5/room-planner']}><Routes>
      <Route path="/academic/project-periods/:periodId/room-planner" element={<RoomPlannerPage />} />
    </Routes></MemoryRouter>)

    await screen.findByRole('button', { name: /Phòng A-201/ })
    fireEvent.click(screen.getByRole('tab', { name: /Lịch đã công bố/ }))

    expect(await screen.findByText('Ghi chú kiểm tra #12', { exact: false })).toBeTruthy()
    expect(screen.getAllByText('Đạt kiểm tra kỹ thuật').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('Chưa kiểm tra')).toBeTruthy()
    expect(screen.queryByText(/\(PASSED\)|\(FAILED\)|\(PENDING\)/)).toBeNull()
  })
})
