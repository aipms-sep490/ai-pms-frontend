import { cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { LecturerWorkspacePage } from './LecturerWorkspacePage'

const inbox = vi.hoisted(() => ({ useSupervisorInbox: vi.fn() }))
const summaries = vi.hoisted(() => ({ useSupervisorProjectSummaries: vi.fn() }))
vi.mock('../hooks/useSupervisorInbox', () => inbox)
vi.mock('../hooks/useSupervisorProjectSummaries', () => summaries)
afterEach(() => { cleanup(); vi.clearAllMocks() })

const request = { id: 8, projectId: 9, supervisorProfileId: 4, requestedBy: 2, status: 'PENDING', requestedAt: '2026-09-15', requestMessage: 'Please supervise' }
const state = (overrides: Record<string, unknown> = {}) => ({ requests: [request], assignments: [], projects: { 9: { id: 9, title: 'Project', status: 'ACTIVE' } }, loading: false, acceptPending: null, rejectPending: null, error: null, refresh: vi.fn(), respond: vi.fn().mockResolvedValue(true), ...overrides })

describe('LecturerWorkspacePage', () => {
  beforeEach(() => { summaries.useSupervisorProjectSummaries.mockReturnValue({}) })
  it('waits for the in-app confirmation modal before sending an accept decision with optional response', async () => {
    const hook = state()
    inbox.useSupervisorInbox.mockReturnValue(hook)
    vi.stubGlobal('confirm', vi.fn(() => true))
    render(<MemoryRouter><LecturerWorkspacePage /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: 'Hướng dẫn đồ án' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Nhận hướng dẫn' }))
    expect(hook.respond).not.toHaveBeenCalled()
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Phản hồi (tùy chọn)'), { target: { value: 'Accepted' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Nhận hướng dẫn' }))
    await waitFor(() => expect(hook.respond).toHaveBeenCalledWith(request, 'accept', 'Accepted'))
    expect(globalThis.confirm).not.toHaveBeenCalled()
  })

  it('uses the project major name for request members instead of exposing the major id', () => {
    inbox.useSupervisorInbox.mockReturnValue(state({
      projects: { 9: { id: 9, title: 'Project', status: 'ACTIVE', teamId: 21, majors: [{ majorId: 3, majorName: 'V5 Information Technology' }] } },
      teams: { 21: { id: 21, name: 'Nhóm 1', code: 'SE28', members: [{ userId: 2, fullName: 'Leader', majorId: 3, isLeader: true }] } },
    }))
    render(<MemoryRouter><LecturerWorkspacePage /></MemoryRouter>)
    expect(screen.getAllByText(/V5 Information Technology/).length).toBeGreaterThan(0)
    expect(screen.queryByText(/Chuyên ngành #3/)).toBeNull()
  })

  it('shows an empty Backend inbox and a distinct forbidden response', () => {
    inbox.useSupervisorInbox.mockReturnValue(state({ requests: [], error: { kind: 'forbidden', message: 'Backend từ chối quyền Inbox hoặc request scope.' } }))
    render(<MemoryRouter><LecturerWorkspacePage /></MemoryRouter>)
    expect(screen.getByRole('alert').textContent).toContain('Inbox')
    expect(screen.getByText('Chưa có yêu cầu hướng dẫn.')).toBeTruthy()
  })

  it('offers an ACTIVE workspace only for a current primary assignment', () => {
    inbox.useSupervisorInbox.mockReturnValue(state({ requests: [], assignments: [{ id: 3, projectId: 9, isPrimary: true, assignedAt: '2026-09-15' }] }))
    render(<MemoryRouter><LecturerWorkspacePage /></MemoryRouter>)
    expect(screen.getByRole('link', { name: 'Tổng quan đồ án' }).getAttribute('href')).toBe('/supervisor/projects/9/workspace')
    for (const [name, path] of [['Công việc', 'tasks'], ['Báo cáo tiến độ', 'reports'], ['Lịch họp', 'meetings'], ['Hạng mục cần nộp', 'deliverables']]) {
      expect(screen.getByRole('link', { name }).getAttribute('href')).toBe('/supervisor/projects/9/' + path)
    }
  })

  it('shows the roster only for a project assigned to this supervisor', () => {
    inbox.useSupervisorInbox.mockReturnValue(state({ requests: [], assignments: [{ id: 3, projectId: 9, isPrimary: true, assignedAt: '2026-09-15' }], projects: { 9: { id: 9, title: 'Project', teamId: 21, status: 'ACTIVE' } }, teams: { 21: { id: 21, name: 'Nhóm 1', members: [{ userId: 2, fullName: 'Nguyễn An', isLeader: true }] }, 22: { id: 22, name: 'Nhóm khác', members: [{ userId: 3, fullName: 'Nguyễn Bình', isLeader: false }] } } }))
    render(<MemoryRouter><LecturerWorkspacePage /></MemoryRouter>)
    expect(screen.getByText('Nhóm sinh viên:', { exact: false }).textContent).toContain('1 thành viên')
    fireEvent.click(screen.getByText('Thành viên nhóm được phân công'))
    expect(screen.getByText('Nguyễn An')).toBeTruthy()
    expect(screen.queryByText('Nguyễn Bình')).toBeNull()
  })

  it('shows one project card for primary and discipline mentor assignments on the same project', () => {
    inbox.useSupervisorInbox.mockReturnValue(state({ requests: [], assignments: [
      { id: 3, projectId: 9, isPrimary: true, assignedAt: '2026-09-15' },
      { id: 4, projectId: 9, isPrimary: false, assignmentType: 'DISCIPLINE_MENTOR', majorId: 3, assignedAt: '2026-09-16' },
    ], projects: { 9: { id: 9, title: 'Project', code: 'PRJ-9', teamId: 21, status: 'ACTIVE', majors: [{ majorId: 3, majorName: 'Công nghệ thông tin' }] } } }))
    render(<MemoryRouter><LecturerWorkspacePage /></MemoryRouter>)
    expect(screen.getAllByRole('heading', { name: 'Project' })).toHaveLength(1)
    expect(screen.getByText('2 phạm vi hướng dẫn', { exact: false })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Tổng quan đồ án' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Mở hướng dẫn chuyên ngành' }).getAttribute('href')).toBe('/mentor/projects/9/majors/3/workspace')
  })

  it('does not synthesize an ACTIVE route from an assignment when the refreshed project is not ACTIVE', () => {
    inbox.useSupervisorInbox.mockReturnValue(state({ requests: [], projects: { 9: { id: 9, title: 'Project', status: 'SUPERVISOR_PENDING' } }, assignments: [{ id: 3, projectId: 9, isPrimary: true, assignedAt: '2026-09-15' }] }))
    render(<MemoryRouter><LecturerWorkspacePage /></MemoryRouter>)
    expect(screen.queryByRole('link', { name: 'Tổng quan đồ án' })).toBeNull()
  })

  it('explains an unreadable project without falsely saying the assignment ended', () => {
    inbox.useSupervisorInbox.mockReturnValue(state({ requests: [], projects: {}, assignments: [{ id: 3, projectId: 9, isPrimary: true, assignedAt: '2026-09-15', endedAt: null }] }))
    render(<MemoryRouter><LecturerWorkspacePage /></MemoryRouter>)
    expect(screen.getByText(/Chưa tải được trạng thái đồ án/)).toBeTruthy()
    expect(screen.queryByText('Phân công hướng dẫn đã kết thúc.')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Tổng quan đồ án' })).toBeNull()
  })

  it('keeps a project card usable when an individual summary resource fails', () => {
    summaries.useSupervisorProjectSummaries.mockReturnValue({ 9: { progress: { state: 'error', message: 'Chưa tải được tiến độ.' }, attention: { state: 'ready', data: { overdue: 1, blocked: 2 } }, meetings: { state: 'loading' }, reports: { state: 'ready', data: { count: 3 } } } })
    inbox.useSupervisorInbox.mockReturnValue(state({ requests: [], assignments: [{ id: 3, projectId: 9, isPrimary: true, assignedAt: '2026-09-15' }] }))
    render(<MemoryRouter><LecturerWorkspacePage /></MemoryRouter>)
    expect(screen.getByText('Chưa tải được tiến độ.')).toBeTruthy()
    expect(screen.getByText('1 quá hạn · 2 vướng mắc')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Tổng quan đồ án' })).toBeTruthy()
  })

  it('clearly distinguishes GVHD chính vs Mentor chuyên ngành requests on cards and in confirmation modal', () => {
    const primaryReq = { id: 10, projectId: 9, supervisorProfileId: 4, requestedBy: 2, status: 'PENDING', requestedAt: '2026-09-15', assignmentType: 'PRIMARY', majorId: null }
    const mentorReq = { id: 11, projectId: 9, supervisorProfileId: 4, requestedBy: 2, status: 'PENDING', requestedAt: '2026-09-16', assignmentType: 'DISCIPLINE_MENTOR', majorId: 3 }
    inbox.useSupervisorInbox.mockReturnValue(state({
      requests: [primaryReq, mentorReq],
      projects: { 9: { id: 9, title: 'Interdisciplinary Project', code: 'PRJ-9', status: 'DRAFT', teamId: 21, majors: [{ majorId: 3, majorName: 'Kỹ thuật phần mềm' }] } },
    }))
    render(<MemoryRouter><LecturerWorkspacePage /></MemoryRouter>)
    expect(screen.getAllByText('GVHD chính').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Mentor chuyên ngành · Kỹ thuật phần mềm').length).toBeGreaterThan(0)
    const acceptButtons = screen.getAllByRole('button', { name: 'Nhận hướng dẫn' })
    fireEvent.click(acceptButtons[0])
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Nhận làm Mentor chuyên ngành (Kỹ thuật phần mềm)?')).toBeTruthy()
  })

  it('shows proposal description inline and opens full proposal detail modal before accepting or rejecting', () => {
    const req = { id: 12, projectId: 9, supervisorProfileId: 4, requestedBy: 2, status: 'PENDING', requestedAt: '2026-09-15', requestMessage: 'Mong thầy hướng dẫn nhóm em' }
    inbox.useSupervisorInbox.mockReturnValue(state({
      requests: [req],
      projects: {
        9: {
          id: 9,
          title: 'Nền tảng phân tích hành vi người dùng',
          code: 'PRJ-09',
          status: 'DRAFT',
          teamId: 21,
          description: 'Xây dựng hệ thống thu thập sự kiện và A/B testing cho landing page.',
          problemStatement: 'Landing page hiện tối ưu theo cảm tính, thiếu dữ liệu.',
          objectives: 'Thu thập sự kiện và thống kê hiệu quả chiến dịch.',
          expectedOutput: 'Web app analytics + báo cáo A/B test.',
          majors: [{ majorId: 3, majorCode: 'SE', majorName: 'Kỹ thuật phần mềm' }],
          tags: [{ tagType: 'DOMAIN', name: 'Martech' }, { tagType: 'TECHNOLOGY', name: 'React' }],
        },
      },
      teams: { 21: { id: 21, name: 'Nhóm SE18', code: 'SE18', members: [{ userId: 2, fullName: 'Nguyễn An', majorId: 3, isLeader: true }] } },
    }))
    render(<MemoryRouter><LecturerWorkspacePage /></MemoryRouter>)
    expect(screen.getByText(/Xây dựng hệ thống thu thập sự kiện/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Xem chi tiết đề cương/ }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/Landing page hiện tối ưu theo cảm tính/)).toBeTruthy()
    expect(within(dialog).getByText(/Web app analytics \+ báo cáo A\/B test/)).toBeTruthy()
    expect(within(dialog).getByText('Martech')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Nhận hướng dẫn' }))
    expect(screen.getByRole('dialog').textContent).toContain('Nhận làm GVHD chính?')
  })

  it('shows pending-request alert on active projects tab and displays academic scope requirements in detail modal', () => {
    const req = { id: 12, projectId: 10, supervisorProfileId: 4, requestedBy: 2, status: 'PENDING', requestedAt: '2026-09-15' }
    inbox.useSupervisorInbox.mockReturnValue(state({
      assignments: [{ id: 3, projectId: 9, isPrimary: true, assignedAt: '2026-09-15' }],
      requests: [req],
      projects: {
        9: { id: 9, title: 'Đồ án đang chạy', code: 'PRJ-09', status: 'SUPERVISOR_PENDING', teamId: 21 },
        10: {
          id: 10,
          title: 'Đồ án liên ngành AI x MKT',
          code: 'PRJ-10',
          status: 'DRAFT',
          teamId: 22,
          academicScope: {
            projectMode: 'INTERDISCIPLINARY',
            requirements: [
              { majorId: 3, minMembers: 2, maxMembers: 3, responsibility: 'Xây dựng hệ thống backend' },
              { majorId: 7, minMembers: 1, maxMembers: 2, responsibility: 'Nghiên cứu chiến dịch tăng trưởng' },
            ],
          },
          majors: [
            { majorId: 3, majorCode: 'SE', majorName: 'Kỹ thuật phần mềm' },
            { majorId: 7, majorCode: 'MKT', majorName: 'Marketing' },
          ],
          tags: [
            { tagType: 'DOMAIN', name: 'Martech' },
            { tagType: 'TECHNOLOGY', name: 'React' },
            { tagType: 'KEYWORD', name: 'A/B Testing' },
          ],
        },
      },
      teams: { 21: { id: 21, name: 'Nhóm 1', code: 'G1', members: [] }, 22: { id: 22, name: 'Nhóm 2', code: 'G2', members: [{ userId: 2, fullName: 'Trần An', majorId: 3, isLeader: true }] } },
    }))
    render(<MemoryRouter><LecturerWorkspacePage /></MemoryRouter>)
    expect(screen.getByText(/Đề cương đã được phê duyệt — đang chờ nhóm hoàn tất Cam kết làm việc/)).toBeTruthy()
    expect(screen.getByText(/Bạn có 1 yêu cầu hướng dẫn đang chờ phản hồi/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Xem yêu cầu hướng dẫn' }))
    fireEvent.click(screen.getByRole('button', { name: /Xem chi tiết đề cương/ }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Quy mô thực hiện')).toBeTruthy()
    expect(within(dialog).getByText('1 thành viên · 2 chuyên ngành')).toBeTruthy()
    expect(within(dialog).getByText('React')).toBeTruthy()
    expect(within(dialog).getByText('A/B Testing')).toBeTruthy()
    expect(within(dialog).getByText('Phân bổ vai trò & sĩ số theo chuyên ngành')).toBeTruthy()
    expect(within(dialog).getByText(/Xây dựng hệ thống backend/)).toBeTruthy()
    expect(within(dialog).getByText(/Nghiên cứu chiến dịch tăng trưởng/)).toBeTruthy()
  })
})
