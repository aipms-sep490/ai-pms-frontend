import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { HttpError } from '../../services/http/http-client'
import * as checklistApi from '../review-gates/api/project-checklists-api'
import * as finalApi from './final-submission-api'
import { PreDefenseLockPanel } from './PreDefenseLockPanel'

vi.mock('../review-gates/api/project-checklists-api', () => ({
  getPreDefenseLockStatus: vi.fn(),
  supervisorDecideFinalLock: vi.fn(),
  forceLockFinal: vi.fn(),
  reopenFinalLock: vi.fn(),
  getProjectGateChecklist: vi.fn().mockRejectedValue(new HttpError('not found', 404)),
  updateProjectChecklistItem: vi.fn(),
  listChecklistTemplates: vi.fn().mockResolvedValue([]),
  createProjectChecklistFromTemplate: vi.fn(),
}))

vi.mock('./final-submission-api', () => ({
  mentorReviewFinalSubmission: vi.fn(),
}))

const mockedApi = vi.mocked(checklistApi)
const mockedFinalApi = vi.mocked(finalApi)

afterEach(() => { cleanup(); vi.clearAllMocks() })

const baseStatus: checklistApi.PreDefenseLockStatusDto = {
  projectId: 12,
  projectStatus: 'ACTIVE',
  lockWorkflowStatus: 'PENDING_SUPERVISOR_LOCK',
  lockRequestedAt: '2026-10-01T08:00:00Z',
  lockRequestedBy: 5,
  lockedBySupervisorId: null,
  forceLockedBy: null,
  forceLockReason: null,
  coldManifestSha256: null,
  draftConcurrencyToken: 'tok-1',
  finalSubmissionId: null,
  coldPackageId: null,
}

describe('PreDefenseLockPanel (V5.2 Mentor MKT + GVHD + Department)', () => {
  it('allows Mentor MKT to approve or return when lockWorkflowStatus is PENDING_MENTOR_CHECK', async () => {
    mockedApi.getPreDefenseLockStatus.mockResolvedValue({
      ...baseStatus,
      lockWorkflowStatus: 'PENDING_MENTOR_CHECK',
    })
    mockedFinalApi.mentorReviewFinalSubmission.mockResolvedValue({
      ...baseStatus,
      lockWorkflowStatus: 'PENDING_SUPERVISOR_LOCK',
    })

    const onChanged = vi.fn()
    render(<PreDefenseLockPanel projectId={12} mode="mentor" onChanged={onChanged} />)

    expect(await screen.findByText(/Chờ Cố vấn Marketing kiểm tra/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận phần Marketing đạt' }))

    await waitFor(() =>
      expect(mockedFinalApi.mentorReviewFinalSubmission).toHaveBeenCalledWith(12, {
        decision: 'APPROVE_MENTOR_CHECK',
        notes: null,
        concurrencyToken: 'tok-1',
      }),
    )
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it('disables GVHD confirm button while PENDING_MENTOR_CHECK and keeps Return enabled', async () => {
    mockedApi.getPreDefenseLockStatus.mockResolvedValue({
      ...baseStatus,
      lockWorkflowStatus: 'PENDING_MENTOR_CHECK',
    })

    render(<PreDefenseLockPanel projectId={12} mode="supervisor" />)

    expect(await screen.findByText(/Đang chờ Cố vấn Marketing kiểm tra phần Marketing/i)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Xác nhận phiên bản cuối' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Trả về chỉnh sửa' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('allows primary supervisor to confirm final version with confirmation and shows SHA-256 manifest', async () => {
    mockedApi.getPreDefenseLockStatus.mockResolvedValue(baseStatus)
    mockedApi.supervisorDecideFinalLock.mockResolvedValue({
      ...baseStatus,
      projectStatus: 'FINAL_SUBMISSION',
      lockWorkflowStatus: 'LOCKED',
      lockedBySupervisorId: 9,
      coldManifestSha256: 'a'.repeat(64),
    })

    const onChanged = vi.fn()
    render(<PreDefenseLockPanel projectId={12} mode="supervisor" onChanged={onChanged} />)

    expect(await screen.findByText(/Chờ GVHD chính xác nhận/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận phiên bản cuối' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận phiên bản cuối' }))

    await waitFor(() => expect(mockedApi.supervisorDecideFinalLock).toHaveBeenCalledWith(12, {
      decision: 'LOCK',
      notes: undefined,
      concurrencyToken: 'tok-1',
    }))
    expect(onChanged).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('a'.repeat(64))).toBeTruthy()
  })

  it('requires notes before returning package to OPEN and surfaces GATE_3_NOT_PASSED conflict clearly', async () => {
    mockedApi.getPreDefenseLockStatus.mockResolvedValue(baseStatus)
    mockedApi.supervisorDecideFinalLock.mockRejectedValue(
      new HttpError('Gate 3 not passed', 409, { code: 'GATE_3_NOT_PASSED', detail: 'Gate 3 must pass.' }),
    )

    render(<PreDefenseLockPanel projectId={12} mode="supervisor" />)
    await screen.findByText(/Chờ GVHD chính xác nhận/i)

    fireEvent.click(screen.getByRole('button', { name: 'Trả về chỉnh sửa' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Vui lòng nhập ghi chú lý do')
    expect(mockedApi.supervisorDecideFinalLock).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận phiên bản cuối' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận phiên bản cuối' }))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Chặng 3'))
  })

  it('allows lead department to override confirm (Quá hạn) with ImpactDiffSheet', async () => {
    mockedApi.getPreDefenseLockStatus.mockResolvedValue({
      ...baseStatus,
      activeMemberCount: 5,
      draftItems: [
        {
          deliverableVersionId: 1,
          deliverableId: 10,
          title: 'SRS',
          versionNumber: 1,
          versionStatus: 'SUBMITTED',
          wasRequired: true,
          files: [{ id: 1, fileName: 'srs.pdf', contentType: 'application/pdf', sizeBytes: 1000 }],
        },
      ],
    })
    mockedApi.forceLockFinal.mockResolvedValue({
      ...baseStatus,
      projectStatus: 'FINAL_SUBMISSION',
      lockWorkflowStatus: 'LOCKED',
      forceLockReason: 'Quá hạn nộp cuối',
      coldManifestSha256: 'c'.repeat(64),
    })

    render(<PreDefenseLockPanel projectId={12} mode="department" />)
    await screen.findByText(/Chờ GVHD chính xác nhận/i)

    fireEvent.change(screen.getByLabelText(/Lý do nghiệp vụ/i), { target: { value: 'Quá hạn nộp cuối' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận thay (Quá hạn)' }))
    const dialog = await screen.findByRole('dialog', { name: 'Xác nhận thay hồ sơ (Quá hạn)?' })
    expect(dialog.textContent).toContain('5 sinh viên hoạt động')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận thay (Quá hạn)' }))

    await waitFor(() => expect(mockedApi.forceLockFinal).toHaveBeenCalledWith(12, 'Quá hạn nộp cuối', 'tok-1'))
  })

  it('renders InlineAlert with retry button when initial 500 error occurs', async () => {
    mockedApi.getPreDefenseLockStatus
      .mockRejectedValueOnce(new HttpError('Server error', 500))
      .mockResolvedValueOnce(baseStatus)

    render(<PreDefenseLockPanel projectId={12} mode="supervisor" />)

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))

    expect(await screen.findByText(/Chờ GVHD chính xác nhận/i)).toBeTruthy()
    expect(mockedApi.getPreDefenseLockStatus).toHaveBeenCalledTimes(2)
  })

  it('hides override/reopen controls when project is COMPLETED', async () => {
    mockedApi.getPreDefenseLockStatus.mockResolvedValue({
      ...baseStatus,
      projectStatus: 'COMPLETED',
      lockWorkflowStatus: 'LOCKED',
      forceLockReason: 'OK',
      coldManifestSha256: 'd'.repeat(64),
    })

    render(
      <MemoryRouter>
        <PreDefenseLockPanel projectId={12} mode="department" projectStatus="COMPLETED" />
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Đồ án đã hoàn thành/i)).toBeTruthy()
    expect(screen.queryByLabelText(/Lý do nghiệp vụ/i)).toBeNull()
    expect(screen.queryByRole('button', { name: /Mở lại hồ sơ/i })).toBeNull()
  })
})
