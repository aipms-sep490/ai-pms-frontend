import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HttpError } from '../../../services/http/http-client'
import * as teamsApi from '../../../services/api/teams.api'
import * as checklistApi from '../../review-gates/api/project-checklists-api'
import { TeamLeaderGovernancePanel } from './TeamLeaderGovernancePanel'

vi.mock('../../../services/api/teams.api', () => ({
  getTeam: vi.fn(),
  getLeaderChangeRequests: vi.fn(),
  respondToLeaderChange: vi.fn(),
  forceTeamLeader: vi.fn(),
  unlockTeam: vi.fn(),
}))

vi.mock('../../review-gates/api/project-checklists-api', () => ({
  withdrawProjectMember: vi.fn(),
}))

const mockTeam = {
  id: 12,
  academicSemesterId: 1,
  code: 'GRP-12',
  name: 'Nhóm 12',
  status: 'LOCKED',
  members: [
    { userId: 101, fullName: 'Nguyễn Văn A', isEligibleStudent: true, isLeader: true },
    { userId: 102, fullName: 'Trần Thị B', isEligibleStudent: true, isLeader: false },
  ],
  eligibility: { canRegister: true, rosterLocked: true, reasons: [] },
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(teamsApi.getTeam).mockResolvedValue(mockTeam)
  vi.mocked(teamsApi.getLeaderChangeRequests).mockResolvedValue({
    items: [],
    page: 1,
    pageSize: 20,
    totalCount: 0,
    totalPages: 0,
  })
})

afterEach(cleanup)

describe('TeamLeaderGovernancePanel (CL-06 mid-semester withdrawal)', () => {
  it('validates >= 10 char reason, confirms via ImpactDiffSheet, calls withdrawProjectMember, and invokes onChanged', async () => {
    const onChanged = vi.fn()
    vi.mocked(checklistApi.withdrawProjectMember).mockResolvedValue({
      projectId: 55,
      studentUserId: 102,
      waivedGateRequirements: 3,
      waivedColdChecklistItems: 2,
      withdrawnAt: '2026-12-03T09:00:00Z',
    })

    render(
      <TeamLeaderGovernancePanel
        projectId={55}
        teamId={12}
        projectStatus="ACTIVE"
        canManage
        onChanged={onChanged}
      />,
    )

    const withdrawBtn = await screen.findByRole('button', {
      name: 'Đánh dấu rút học (Miễn trừ Chặng & Hồ sơ cuối kỳ) cho Trần Thị B',
    })
    fireEvent.click(withdrawBtn)

    // Negative check: reason < 10 chars blocks confirmation & API
    const reasonInput = screen.getByLabelText('Lý do rút học giữa kỳ')
    fireEvent.change(reasonInput, { target: { value: 'Ngắn quá' } })
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục xác nhận rút học' }))
    expect(screen.getByRole('alert').textContent).toContain('tối thiểu 10 ký tự')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(checklistApi.withdrawProjectMember).not.toHaveBeenCalled()

    // Positive flow: valid reason >= 10 chars -> ImpactDiffSheet -> API call
    fireEvent.change(reasonInput, {
      target: { value: 'Sinh viên có quyết định bảo lưu học kỳ QĐ-2026-112.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục xác nhận rút học' }))

    const dialog = await screen.findByRole('dialog', { name: 'Xác nhận đánh dấu rút học giữa kỳ?' })
    expect(dialog.textContent).toContain('Trần Thị B')
    expect(dialog.textContent).toContain('Miễn nộp (SV đã rút)')
    expect(dialog.textContent).toContain('Ghi nhận rời nhóm')
    expect(dialog.textContent).not.toContain('WAIVED_WITHDRAWN')
    expect(dialog.textContent).not.toContain('Gate & Cold')

    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đánh dấu rút học' }))

    await waitFor(() => {
      expect(checklistApi.withdrawProjectMember).toHaveBeenCalledWith(55, {
        studentUserId: 102,
        reason: 'Sinh viên có quyết định bảo lưu học kỳ QĐ-2026-112.',
      })
    })
    expect(await screen.findByRole('status')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('3 mục Chặng đánh giá')
    expect(screen.getByRole('status').textContent).toContain('2 mục bàn giao cuối kỳ')
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it('hides withdrawal controls when canManage is false (Admin or Participating department)', async () => {
    vi.mocked(teamsApi.getLeaderChangeRequests).mockResolvedValue({
      items: [
        {
          id: 9,
          teamId: 12,
          projectId: 55,
          requestedBy: 101,
          currentLeaderUserId: 101,
          newLeaderUserId: 102,
          status: 'PENDING',
          requestedAt: '2026-12-01T00:00:00Z',
        },
      ],
      page: 1,
      pageSize: 20,
      totalCount: 1,
      totalPages: 1,
    })

    render(
      <TeamLeaderGovernancePanel
        projectId={55}
        teamId={12}
        projectStatus="ACTIVE"
        canManage={false}
      />,
    )

    await screen.findByText(/Đề cử:/)
    expect(screen.queryByRole('button', { name: /Đánh dấu rút học/ })).toBeNull()
    expect(screen.queryByLabelText('Quản lý thành viên rút học giữa kỳ')).toBeNull()
  })

  it('surfaces a humanized error when withdrawProjectMember rejects with 403', async () => {
    const onChanged = vi.fn()
    vi.mocked(checklistApi.withdrawProjectMember).mockRejectedValue(
      new HttpError('Forbidden', 403, { code: 'SCOPE_ACCESS_DENIED' }),
    )

    render(
      <TeamLeaderGovernancePanel
        projectId={55}
        teamId={12}
        projectStatus="ACTIVE"
        canManage
        onChanged={onChanged}
      />,
    )

    fireEvent.click(await screen.findByRole('button', {
      name: 'Đánh dấu rút học (Miễn trừ Chặng & Hồ sơ cuối kỳ) cho Trần Thị B',
    }))
    fireEvent.change(screen.getByLabelText('Lý do rút học giữa kỳ'), {
      target: { value: 'Sinh viên rút môn hợp lệ theo quyết định Khoa.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục xác nhận rút học' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Xác nhận đánh dấu rút học' }))

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('ngoài phạm vi')
    expect(onChanged).not.toHaveBeenCalled()
  })
})
