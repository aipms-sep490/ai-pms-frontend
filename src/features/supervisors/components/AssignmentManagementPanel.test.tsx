import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { HttpError } from '../../../services/http/http-client'
import { AssignmentManagementPanel } from './AssignmentManagementPanel'
const api = vi.hoisted(() => ({ getAssignments: vi.fn(), getReplacementCandidates: vi.fn(), getSupervisorAssignment: vi.fn(), replaceSupervisorAssignment: vi.fn(), endSupervisorAssignment: vi.fn(), getDirectSupervisorCandidates: vi.fn(), directAssignSupervisor: vi.fn() }))
vi.mock('../../../services/api/supervisors.api', () => api)
vi.mock('../api/assignment-management-api', () => api)
const assignment = { id: 4, supervisorName: 'Nguyễn An', supervisorProfileId: 8, isPrimary: false, majorId: 3, endedAt: null, allowedActions: [{ code: 'REPLACE', allowed: true }, { code: 'END', allowed: true }] }
const candidate = { candidate: { id: 9, fullName: 'Lê Bình', departmentName: 'IT', remainingSlots: 2, activeProjects: 1, semesterActiveProjects: 1, semesterLimit: 3 }, eligible: true, reasons: [], expertiseMatch: 'MATCHED', responsibleDepartmentId: 2 }
beforeEach(() => { api.getAssignments.mockResolvedValue({ items: [assignment] }); api.getReplacementCandidates.mockResolvedValue({ items: [candidate], totalCount: 21 }); api.getSupervisorAssignment.mockResolvedValue(assignment); api.endSupervisorAssignment.mockResolvedValue({}); api.replaceSupervisorAssignment.mockResolvedValue({}); api.getDirectSupervisorCandidates.mockResolvedValue({ items: [{ id: 12, fullName: 'TS. Phạm Minh', departmentName: 'CNTT', remainingSlots: 3 }] }); api.directAssignSupervisor.mockResolvedValue({}) })
afterEach(() => { cleanup(); vi.clearAllMocks() })
async function confirmEnd() { fireEvent.click(await screen.findByRole('button', { name: 'Kết thúc phân công' })); fireEvent.change(screen.getByLabelText('Lý do thay đổi'), { target: { value: 'Thay đổi kế hoạch' } }); fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Kết thúc phân công' })) }
it('honors participating mentor capability independently of broad governance props', async () => {
  render(<AssignmentManagementPanel projectId={2} canManage={false} canEnd={false} projectStatus="ACTIVE" />)
  await confirmEnd(); await waitFor(() => expect(api.endSupervisorAssignment).toHaveBeenCalledWith(4, 'Thay đổi kế hoạch'))
})
it('does not end an assignment when fresh capability was revoked', async () => {
  api.getSupervisorAssignment.mockResolvedValue({ ...assignment, allowedActions: [] })
  render(<AssignmentManagementPanel projectId={2} />)
  await confirmEnd(); await screen.findByRole('alert'); expect(api.endSupervisorAssignment).not.toHaveBeenCalled()
})
it('offers no writes for completed projects despite inconsistent action hints', async () => {
  render(<AssignmentManagementPanel projectId={2} canManage canEnd projectStatus="COMPLETED" />)
  await screen.findByText('Nguyễn An'); expect(screen.queryByRole('button', { name: 'Kết thúc phân công' })).toBeNull(); expect(screen.queryByRole('button', { name: 'Chọn người thay thế' })).toBeNull()
})
it('loads paginated assignment-specific candidates and confirms replacement', async () => {
  render(<AssignmentManagementPanel projectId={2} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Chọn người thay thế' }))
  fireEvent.change(await screen.findByLabelText('Giảng viên thay thế'), { target: { value: '9' } })
  expect(screen.getByText(/Còn 2 suất/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Ứng viên trang sau' }))
  await waitFor(() => expect(api.getReplacementCandidates).toHaveBeenLastCalledWith(4, 2, ''))
  fireEvent.change(await screen.findByLabelText('Giảng viên thay thế'), { target: { value: '9' } })
  fireEvent.click(screen.getByRole('button', { name: 'Thay giảng viên' }))
  fireEvent.change(screen.getByLabelText('Lý do thay đổi'), { target: { value: 'Bổ sung chuyên môn' } })
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Thay giảng viên' }))
  await waitFor(() => expect(api.replaceSupervisorAssignment).toHaveBeenCalledWith(4, 9, 'Bổ sung chuyên môn'))
})
it('refreshes a conflict without replaying the write', async () => {
  api.endSupervisorAssignment.mockRejectedValue(new HttpError('Changed', 409)); render(<AssignmentManagementPanel projectId={2} />)
  await confirmEnd(); await screen.findByRole('alert'); expect(api.endSupervisorAssignment).toHaveBeenCalledTimes(1); expect(api.getAssignments).toHaveBeenCalledTimes(2)
})
it('does not infer permission from canManage when server actions are absent', async () => {
  api.getAssignments.mockResolvedValue({ items: [{ ...assignment, allowedActions: null, reasons: ['ACADEMIC_SCOPE_UNKNOWN'] }] })
  render(<AssignmentManagementPanel projectId={2} canManage canEnd />)
  await screen.findByText('Chưa xác định được phạm vi học thuật của đồ án.'); expect(screen.queryByRole('button', { name: 'Chọn người thay thế' })).toBeNull()
})

it('explains the server scope denial without granting an action', async () => {
  api.getAssignments.mockResolvedValue({ items: [{ ...assignment, allowedActions: [], reasons: ['OUTSIDE_ASSIGNMENT_SCOPE'] }] })
  render(<AssignmentManagementPanel projectId={2} />)
  await screen.findByText('Phân công này nằm ngoài phạm vi khoa được phép xử lý.')
  expect(screen.queryByRole('button', { name: 'Kết thúc phân công' })).toBeNull()
})


it('shows exact Vietnamese role conflict detail when replacement hits SUPERVISOR_ROLE_CONFLICT', async () => {
  api.replaceSupervisorAssignment.mockRejectedValue(new HttpError('Role conflict', 409, {
    code: 'SUPERVISOR_ROLE_CONFLICT',
    detail: 'Giảng viên thay thế đang đảm nhận vai trò GVHD chính trong đồ án này nên không thể đồng thời làm Mentor chuyên ngành.',
  }))
  render(<AssignmentManagementPanel projectId={2} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Chọn người thay thế' }))
  fireEvent.change(await screen.findByLabelText('Giảng viên thay thế'), { target: { value: '9' } })
  fireEvent.click(screen.getByRole('button', { name: 'Thay giảng viên' }))
  fireEvent.change(screen.getByLabelText('Lý do thay đổi'), { target: { value: 'Điều chỉnh phân công' } })
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Thay giảng viên' }))
  expect((await screen.findByRole('alert')).textContent).toContain('đang đảm nhận vai trò GVHD chính')
})

it('uses project majors selector in direct assignment modal without internal codes', async () => {
  render(
    <AssignmentManagementPanel
      projectId={2}
      majors={[
        { majorId: 3, majorCode: 'SE', majorName: 'Kỹ thuật phần mềm' },
        { majorId: 7, majorCode: 'MKT', majorName: 'Marketing' },
      ]}
    />,
  )
  fireEvent.click(await screen.findByRole('button', { name: 'Gán trực tiếp GVHD / Mentor' }))
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).queryByText(/QD-08|D17|\(PRIMARY\)/)).toBeNull()
  fireEvent.change(within(dialog).getByLabelText('Vai trò hướng dẫn'), { target: { value: 'DISCIPLINE_MENTOR' } })
  const majorSelect = within(dialog).getByLabelText(/Chuyên ngành phụ trách/) as HTMLSelectElement
  expect(majorSelect.tagName).toBe('SELECT')
  fireEvent.change(majorSelect, { target: { value: '7' } })
  await waitFor(() => expect(api.getDirectSupervisorCandidates).toHaveBeenCalledWith(2, expect.objectContaining({ assignmentType: 'DISCIPLINE_MENTOR', majorId: 7 })))
  fireEvent.change(within(dialog).getByLabelText(/Chọn ứng viên đủ điều kiện/), { target: { value: '12' } })
  fireEvent.change(within(dialog).getByLabelText(/Lý do gán trực tiếp/), { target: { value: 'Phân công cân đối học kỳ' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận gán trực tiếp' }))
  await waitFor(() => expect(api.directAssignSupervisor).toHaveBeenCalledWith(2, expect.objectContaining({ supervisorProfileId: 12, assignmentType: 'DISCIPLINE_MENTOR', majorId: 7, reason: 'Phân công cân đối học kỳ' })))
})
