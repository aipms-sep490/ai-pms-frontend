import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ProjectDefenseManagementPage, ProjectDefensePage } from './ProjectDefensePage'
import { HttpError } from '../../services/http/http-client'
import type { DefenseSession } from './defense-types'

const mocks = vi.hoisted(() => ({
  journey: { project: { id: 9 } as { id: number } | null },
  env: { roomPlannerEnabled: false, defenseScheduleEnabled: true },
  getProjectDefenseSessions: vi.fn(),
  getDefenseCommittees: vi.fn(),
  getDefenseCommitteeCandidates: vi.fn(),
  getDefenseRoomSuggestions: vi.fn(),
  createDefenseCommittee: vi.fn(),
  confirmDefenseCommittee: vi.fn(),
  scheduleDefense: vi.fn(),
  cancelDefense: vi.fn(),
}))
vi.mock('../../app/config/env', () => ({ env: mocks.env }))
vi.mock('../../app/context', () => ({ useStudentJourney: () => mocks.journey }))
vi.mock('./defense-api', () => ({
  getProjectDefenseSessions: mocks.getProjectDefenseSessions,
  getDefenseCommittees: mocks.getDefenseCommittees,
  getDefenseCommitteeCandidates: mocks.getDefenseCommitteeCandidates,
  getDefenseRoomSuggestions: mocks.getDefenseRoomSuggestions,
  createDefenseCommittee: mocks.createDefenseCommittee,
  confirmDefenseCommittee: mocks.confirmDefenseCommittee,
  scheduleDefense: mocks.scheduleDefense,
  cancelDefense: mocks.cancelDefense,
}))

const scheduled: DefenseSession = {
  id: 1, projectId: 9, committeeId: 2, startAt: '2026-12-20T02:00:00Z', endAt: '2026-12-20T03:00:00Z',
  room: 'A1.01', status: 'SCHEDULED', concurrencyToken: 'defense-token', cancellationReason: null, canCancel: true,
}

const render_ = () => render(<MemoryRouter><ProjectDefensePage /></MemoryRouter>)
const renderManagement = () => render(<MemoryRouter initialEntries={['/department/projects/9/defense']}><ProjectDefenseManagementPage /></MemoryRouter>)
const renderSupervisor = () => render(<MemoryRouter initialEntries={['/supervisor/projects/9/defense']}><ProjectDefenseManagementPage /></MemoryRouter>)
const paged = (items: DefenseSession[]) => ({ items, page: 1, pageSize: 10, totalCount: items.length, totalPages: 1 })

beforeEach(() => {
  mocks.journey.project = { id: 9 }
  mocks.env.roomPlannerEnabled = false
  mocks.env.defenseScheduleEnabled = true
  mocks.getDefenseCommittees.mockResolvedValue({ items: [], page: 1, pageSize: 50, totalCount: 0, totalPages: 0 })
  mocks.getDefenseCommitteeCandidates.mockResolvedValue({ items: [
    { userId: 11, fullName: 'Giảng viên độc lập', majorId: 1, majorName: 'KTPM', canAssign: true, blockReason: null },
    { userId: 12, fullName: 'Giảng viên hướng dẫn', majorId: 1, majorName: 'KTPM', canAssign: false, blockReason: 'SUPERVISOR_CONFLICT' },
  ], page: 1, pageSize: 100, totalCount: 2 })
  mocks.getDefenseRoomSuggestions.mockResolvedValue({
    projectId: 9,
    isInterdisciplinary: true,
    requiredSeats: 8,
    windowStart: '2026-12-01T00:00:00Z',
    windowEnd: '2027-01-31T23:59:59Z',
    hasTimeFilter: false,
    committeeHasConflict: false,
    committeeConflictMessage: null,
    rooms: [],
  })
})
afterEach(() => { cleanup(); vi.resetAllMocks() })

describe('ProjectDefensePage', () => {
  it('renders the scheduled session time range, room and status without any committee roster', async () => {
    mocks.getProjectDefenseSessions.mockResolvedValue(paged([scheduled]))
    render_()
    expect(await screen.findByText(/A1\.01/)).toBeTruthy()
    expect(screen.getByText('Đã lên lịch')).toBeTruthy()
    expect(screen.queryByText(/Chủ tịch|Thư ký/)).toBeNull()
  })

  it('shows the cancellation reason for a cancelled session', async () => {
    mocks.getProjectDefenseSessions.mockResolvedValue(paged([{ ...scheduled, status: 'CANCELLED', cancellationReason: 'Trùng lịch phòng', canCancel: false }]))
    render_()
    expect(await screen.findByText('Đã hủy')).toBeTruthy()
    expect(screen.getByText(/Trùng lịch phòng/)).toBeTruthy()
  })

  it('shows a not-scheduled message when there are no sessions yet', async () => {
    mocks.getProjectDefenseSessions.mockResolvedValue(paged([]))
    render_()
    expect(await screen.findByText(/chưa được xếp lịch bảo vệ/)).toBeTruthy()
  })

  it('shows a distinct message when access is denied', async () => {
    mocks.getProjectDefenseSessions.mockRejectedValue(new HttpError('forbidden', 403))
    render_()
    expect((await screen.findByRole('alert')).textContent).toContain('chưa có quyền')
  })

  it('does not expose the sample coordinator or management actions after a backend denial', async () => {
    mocks.getProjectDefenseSessions.mockRejectedValue(new HttpError('forbidden', 403))
    renderManagement()
    expect((await screen.findByRole('alert')).textContent).toContain('không có quyền quản lý')
    expect(screen.queryByRole('button', { name: /Sơ đồ phòng|Lưới bảo vệ/ })).toBeNull()
    expect(screen.queryByText(/PRJ-2026-012|K18 Fall 2026/)).toBeNull()
    expect(mocks.getDefenseCommittees).not.toHaveBeenCalled()
  })

  it('handles no active project', async () => {
    mocks.journey.project = null
    render_()
    expect(await screen.findByText(/Không tìm thấy đồ án đang hoạt động/)).toBeTruthy()
    expect(mocks.getProjectDefenseSessions).not.toHaveBeenCalled()
  })

  it('allows cancelling a scheduled session with cancellation reason and token', async () => {
    const { fireEvent, waitFor } = await import('@testing-library/react')
    mocks.getProjectDefenseSessions.mockResolvedValue(paged([scheduled]))
    mocks.cancelDefense.mockResolvedValue({ ...scheduled, status: 'CANCELLED', cancellationReason: 'Thay đổi phòng' })
    render_()

    expect(await screen.findByText(/A1\.01/)).toBeTruthy()
    const cancelBtn = screen.getByRole('button', { name: 'Hủy lịch' })
    fireEvent.click(cancelBtn)

    const reasonInput = screen.getByPlaceholderText(/Điều chỉnh phòng/)
    fireEvent.change(reasonInput, { target: { value: 'Thay đổi phòng' } })

    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận hủy lịch' }))
    await waitFor(() => {
      expect(mocks.cancelDefense).toHaveBeenCalledWith(1, {
        concurrencyToken: 'defense-token',
        reason: 'Thay đổi phòng',
      })
    })
  })

  it('allows creating a defense committee and scheduling a defense session', async () => {
    const { fireEvent, waitFor } = await import('@testing-library/react')
    mocks.getProjectDefenseSessions.mockResolvedValue(paged([]))
    mocks.getDefenseCommittees.mockResolvedValue({
      items: [{ id: 5, projectId: 9, name: 'Hội đồng KTPM 01', members: [{ userId: 10, majorId: 1 }], status: 'CONFIRMED', version: 1, concurrencyToken: 'v1' }],
      page: 1, pageSize: 50, totalCount: 1, totalPages: 1,
    })
    mocks.createDefenseCommittee.mockResolvedValue({
      id: 6, projectId: 9, name: 'Hội đồng mới', members: [{ userId: 11, majorId: 1 }], status: 'DRAFT', version: 2, concurrencyToken: 'v2',
    })
    mocks.scheduleDefense.mockResolvedValue({ ...scheduled, id: 2, committeeId: 5 })

    renderManagement()
    expect(await screen.findByText('Quản lý hội đồng & Lịch bảo vệ (Khoa / Quản trị)')).toBeTruthy()

    // Check loaded committee
    expect((await screen.findAllByText(/Hội đồng KTPM 01/)).length).toBeGreaterThan(0)

    // Create committee
    fireEvent.change(screen.getByPlaceholderText(/Hội đồng bảo vệ/), { target: { value: 'Hội đồng mới' } })
    const candidate = await screen.findByLabelText('Giảng viên và chuyên ngành 1') as HTMLSelectElement
    expect((candidate.querySelector('option[value="12:1"]') as HTMLOptionElement).disabled).toBe(true)
    fireEvent.change(candidate, { target: { value: '11:1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Tạo hội đồng' }))

    await waitFor(() => {
      expect(mocks.createDefenseCommittee).toHaveBeenCalledWith(9, {
        name: 'Hội đồng mới',
        members: [{ userId: 11, majorId: 1, role: 'MEMBER' }],
      })
    })

    // Schedule defense
    fireEvent.change(screen.getByLabelText(/Chọn hội đồng/), { target: { value: '5' } })
    fireEvent.change(screen.getByLabelText(/Phòng bảo vệ/), { target: { value: 'B2.02' } })
    fireEvent.change(screen.getByLabelText(/Thời gian bắt đầu/), { target: { value: '2026-12-25T08:00' } })
    fireEvent.change(screen.getByLabelText(/Thời gian kết thúc/), { target: { value: '2026-12-25T10:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận xếp lịch bảo vệ' }))

    await waitFor(() => {
      expect(mocks.scheduleDefense).toHaveBeenCalledWith(9, {
        committeeId: 5,
        startAt: '2026-12-25T01:00:00.000Z',
        endAt: '2026-12-25T03:00:00.000Z',
        room: 'B2.02',
      })
    })
    expect(await screen.findByText('Xếp lịch bảo vệ thành công.')).toBeTruthy()
  })

  it('keeps the supervisor route read-only and does not load committee candidates', async () => {
    mocks.getProjectDefenseSessions.mockResolvedValue(paged([scheduled]))
    renderSupervisor()
    expect(await screen.findByText('Lịch bảo vệ đồ án')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Tạo hội đồng' })).toBeNull()
    expect(mocks.getDefenseCommitteeCandidates).not.toHaveBeenCalled()
  })
  it('rejects past and non-increasing defense times before calling the API', async () => {
    const { fireEvent } = await import('@testing-library/react')
    mocks.getProjectDefenseSessions.mockResolvedValue(paged([]))
    mocks.getDefenseCommittees.mockResolvedValue({
      items: [{ id: 5, projectId: 9, name: 'Hội đồng', members: [{ userId: 10, majorId: 1 }], status: 'CONFIRMED', version: 1, concurrencyToken: 'v1' }],
      page: 1, pageSize: 50, totalCount: 1, totalPages: 1,
    })
    renderManagement()
    await screen.findByText('Quản lý hội đồng & Lịch bảo vệ (Khoa / Quản trị)')
    await screen.findByRole('option', { name: /Hội đồng · v1/ })
    fireEvent.change(screen.getByLabelText(/Chọn hội đồng/), { target: { value: '5' } })
    fireEvent.change(screen.getByLabelText(/Phòng bảo vệ/), { target: { value: 'A1.01' } })
    fireEvent.change(screen.getByLabelText(/Thời gian bắt đầu/), { target: { value: '2000-01-01T08:00' } })
    fireEvent.change(screen.getByLabelText(/Thời gian kết thúc/), { target: { value: '2000-01-01T10:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận xếp lịch bảo vệ' }))
    expect(await screen.findByText(/thời điểm hợp lệ trong tương lai/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText(/Thời gian bắt đầu/), { target: { value: '2099-01-01T08:00' } })
    fireEvent.change(screen.getByLabelText(/Thời gian kết thúc/), { target: { value: '2099-01-01T08:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận xếp lịch bảo vệ' }))
    expect(await screen.findByText('Thời gian kết thúc phải sau thời gian bắt đầu.')).toBeTruthy()
    expect(mocks.scheduleDefense).not.toHaveBeenCalled()
  })
  it('keeps a draft committee out of scheduling until the lead confirms it', async () => {
    const { fireEvent, waitFor } = await import('@testing-library/react')
    mocks.getProjectDefenseSessions.mockResolvedValue(paged([]))
    const draft = { id: 5, projectId: 9, name: 'Hội đồng nháp', members: [{ userId: 11, majorId: 1 }], status: 'DRAFT', version: 1, concurrencyToken: 'draft-token' }
    mocks.getDefenseCommittees.mockResolvedValue({ items: [draft], page: 1, pageSize: 50, totalCount: 1, totalPages: 1 })
    mocks.confirmDefenseCommittee.mockResolvedValue({ ...draft, status: 'CONFIRMED', concurrencyToken: 'confirmed-token' })
    renderManagement()
    expect(await screen.findByText(/Hội đồng nháp/)).toBeTruthy()
    expect((screen.getByLabelText(/Chọn hội đồng/) as HTMLSelectElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận hội đồng để phân công chấm nguội' }))
    await waitFor(() => expect(mocks.confirmDefenseCommittee).toHaveBeenCalledWith(5, 'draft-token'))
    expect((screen.getByLabelText(/Chọn hội đồng/) as HTMLSelectElement).disabled).toBe(false)
    expect(screen.getByRole('option', { name: /Hội đồng nháp/ })).toBeTruthy()
  })
  it('displays a conflict warning and identity strip when sessions overlap in time', async () => {
    const session1 = { ...scheduled, id: 1, startAt: '2026-12-20T08:00:00Z', endAt: '2026-12-20T10:00:00Z' }
    const session2 = { ...scheduled, id: 2, startAt: '2026-12-20T09:00:00Z', endAt: '2026-12-20T11:00:00Z' }
    mocks.getProjectDefenseSessions.mockResolvedValue(paged([session1, session2]))
    render_()
    expect(await screen.findByText(/Trùng khoảng thời gian/i)).toBeTruthy()
    expect(screen.getByRole('list', { name: 'Thông tin định danh' })).toBeTruthy()
    expect(screen.getByText('Đủ điều kiện hủy lịch bảo vệ')).toBeTruthy()
  })

  it('normalizes room code spaces and format when scheduling (e.g. a - 201 to A-201)', async () => {
    const { fireEvent, waitFor } = await import('@testing-library/react')
    mocks.getProjectDefenseSessions.mockResolvedValue(paged([]))
    mocks.getDefenseCommittees.mockResolvedValue({
      items: [{ id: 5, projectId: 9, name: 'Hội đồng KTPM 01', members: [{ userId: 10, majorId: 1 }], status: 'CONFIRMED', version: 1, concurrencyToken: 'v1' }],
      page: 1, pageSize: 50, totalCount: 1, totalPages: 1,
    })
    mocks.scheduleDefense.mockResolvedValue({ ...scheduled, id: 2, committeeId: 5 })

    renderManagement()
    expect(await screen.findByText('Quản lý hội đồng & Lịch bảo vệ (Khoa / Quản trị)')).toBeTruthy()
    expect((await screen.findAllByText(/Hội đồng KTPM 01/)).length).toBeGreaterThan(0)

    fireEvent.change(screen.getByLabelText(/Chọn hội đồng/), { target: { value: '5' } })
    fireEvent.change(screen.getByLabelText(/Phòng bảo vệ/), { target: { value: ' a - 201 ' } })
    fireEvent.change(screen.getByLabelText(/Thời gian bắt đầu/), { target: { value: '2026-12-25T08:00' } })
    fireEvent.change(screen.getByLabelText(/Thời gian kết thúc/), { target: { value: '2026-12-25T10:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận xếp lịch bảo vệ' }))

    await waitFor(() => {
      expect(mocks.scheduleDefense).toHaveBeenCalledWith(9, expect.objectContaining({
        room: 'A-201',
      }))
    })
  })
  it('hides staff-only cancel verdict on student page when canCancel is false', async () => {
    mocks.getProjectDefenseSessions.mockResolvedValue(paged([{ ...scheduled, canCancel: false }]))
    render_()
    expect(await screen.findByText(/A1\.01/)).toBeTruthy()
    expect(screen.queryByText(/Không thể hủy lịch bảo vệ|Đủ điều kiện hủy lịch bảo vệ/)).toBeNull()
  })

  it('mounts DefenseScheduleView on department route so staff can inspect and cancel an open session', async () => {
    mocks.getProjectDefenseSessions.mockResolvedValue(paged([scheduled]))
    renderManagement()
    expect(await screen.findByText(/A1\.01/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Hủy lịch' })).toBeTruthy()
  })

  it('keeps committee creation active while hiding optional room scheduling when POL-06 flags are disabled', async () => {
    mocks.env.roomPlannerEnabled = false
    mocks.env.defenseScheduleEnabled = false
    mocks.getProjectDefenseSessions.mockResolvedValue(paged([]))
    renderManagement()
    expect(await screen.findByText('Chia phòng bảo vệ đang tắt (Tùy chọn)')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Tạo hội đồng' })).toBeTruthy()
    expect(screen.queryByLabelText(/Chọn hội đồng/)).toBeNull()
  })

  it('creates and confirms a committee in one click, shows available room suggestions, and attaches the chosen room', async () => {
    const { fireEvent, waitFor } = await import('@testing-library/react')
    mocks.getProjectDefenseSessions.mockResolvedValue(paged([]))
    mocks.createDefenseCommittee.mockResolvedValue({
      id: 21, projectId: 9, name: 'Hội đồng Liên ngành 01', members: [{ userId: 11, majorId: 1, role: 'CHAIR' }], status: 'DRAFT', version: 1, concurrencyToken: 'tok-draft',
    })
    mocks.confirmDefenseCommittee.mockResolvedValue({
      id: 21, projectId: 9, name: 'Hội đồng Liên ngành 01', members: [{ userId: 11, majorId: 1, role: 'CHAIR' }], status: 'CONFIRMED', version: 1, concurrencyToken: 'tok-confirmed', grantsEvaluatorAuthority: true,
    })
    mocks.getDefenseRoomSuggestions.mockResolvedValue({
      projectId: 9,
      isInterdisciplinary: true,
      requiredSeats: 8,
      windowStart: '2026-12-01T00:00:00Z',
      windowEnd: '2027-01-31T23:59:59Z',
      hasTimeFilter: true,
      committeeHasConflict: false,
      committeeConflictMessage: null,
      rooms: [
        {
          roomId: 10003,
          code: 'AL-301',
          building: 'ALPHA',
          floor: 3,
          capacity: 24,
          roomClusterType: 'INTERDISCIPLINARY',
          equipmentTags: ['projector_4k', 'audio_system'],
          isAvailable: true,
          isRecommended: true,
          matchReason: 'Còn trống · Phù hợp đồ án liên ngành',
          conflictReason: null,
        },
        {
          roomId: 10004,
          code: 'AL-302',
          building: 'ALPHA',
          floor: 3,
          capacity: 20,
          roomClusterType: 'IT',
          equipmentTags: [],
          isAvailable: false,
          isRecommended: false,
          matchReason: null,
          conflictReason: 'Phòng đã có lịch bảo vệ trùng khung giờ',
        },
      ],
    })
    mocks.scheduleDefense.mockResolvedValue({ ...scheduled, id: 99, committeeId: 21, room: 'AL-301' })

    renderManagement()
    fireEvent.change(await screen.findByPlaceholderText(/Hội đồng bảo vệ/), { target: { value: 'Hội đồng Liên ngành 01' } })
    fireEvent.change(await screen.findByLabelText('Giảng viên và chuyên ngành 1'), { target: { value: '11:1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Tạo & xác nhận ngay để xếp phòng' }))

    await waitFor(() => expect(mocks.confirmDefenseCommittee).toHaveBeenCalledWith(21, 'tok-draft'))
    expect((screen.getByLabelText(/Chọn hội đồng/) as HTMLSelectElement).value).toBe('21')

    // Setting start time auto-populates end time (+60m for interdisciplinary) and clicking suggested room selects AL-301
    fireEvent.change(screen.getByLabelText(/Thời gian bắt đầu/), { target: { value: '2026-12-25T08:00' } })
    expect((screen.getByLabelText(/Thời gian kết thúc/) as HTMLInputElement).value).toBe('2026-12-25T09:00')

    const suggestedCard = await screen.findByRole('button', { name: /AL-301/ })
    fireEvent.click(suggestedCard)
    expect((screen.getByLabelText(/Phòng bảo vệ/) as HTMLInputElement).value).toBe('AL-301')
    expect(screen.getByText(/1 phòng đang bận trong khung giờ này/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận xếp lịch bảo vệ' }))
    await waitFor(() => expect(mocks.scheduleDefense).toHaveBeenCalledWith(9, {
      committeeId: 21,
      startAt: '2026-12-25T01:00:00.000Z',
      endAt: '2026-12-25T02:00:00.000Z',
      room: 'AL-301',
    }))
  })
});
