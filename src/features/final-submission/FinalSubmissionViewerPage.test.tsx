import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthSessionContext, type AuthSessionContextValue } from '../auth/context/auth-session-context'

const api = vi.hoisted(() => ({ getLockedFinalSubmission: vi.fn(), downloadLockedFile: vi.fn() }))
const checklistsApi = vi.hoisted(() => ({ getPreDefenseLockStatus: vi.fn() }))
vi.mock('./final-submission-api', () => api)
vi.mock('../review-gates/api/project-checklists-api', () => checklistsApi)

import { FinalSubmissionViewerPage } from './FinalSubmissionPage'

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('FinalSubmissionViewerPage', () => {
  it('uses configured V5.2 back navigation instead of legacy /evaluator/ redirects', async () => {
    api.getLockedFinalSubmission.mockResolvedValue(null)
    checklistsApi.getPreDefenseLockStatus.mockResolvedValue(null)
    render(
      <MemoryRouter initialEntries={['/supervisor/projects/9/final-submission']}>
        <Routes>
          <Route
            path="/supervisor/projects/:projectId/final-submission"
            element={<FinalSubmissionViewerPage backTo="/supervisor/projects/9/workspace" backLabel="Tổng quan đồ án" />}
          />
        </Routes>
      </MemoryRouter>,
    )
    await screen.findByText('Đồ án chưa hoàn tất xác nhận phiên bản cuối kỳ.')
    expect(screen.getByRole('link', { name: 'Tổng quan đồ án' }).getAttribute('href')).toBe('/supervisor/projects/9/workspace')
  })
  it('renders only the immutable package snapshot for an authorized reader', async () => {
    api.getLockedFinalSubmission.mockResolvedValue({ id: 7, projectId: 9, projectPeriodId: 3, status: 'LOCKED', isLocked: true, submittedBy: 2, submittedAt: '2026-09-28T00:00:00Z', deadline: '2026-09-29T00:00:00Z', notes: 'Final review complete', items: [{ deliverableVersionId: 11, deliverableId: 4, title: 'Báo cáo cuối', versionNumber: 2, statusAtSubmission: 'ACCEPTED', wasRequired: true, files: [{ id: 21, fileName: 'final.pdf', contentType: 'application/pdf', sizeBytes: 2048 }] }] })
    checklistsApi.getPreDefenseLockStatus.mockResolvedValue(null)
    render(<MemoryRouter initialEntries={['/evaluator/projects/9/final-submission']}><Routes><Route path="/evaluator/projects/:projectId/final-submission" element={<FinalSubmissionViewerPage backTo="/evaluator/evaluations" backLabel="Danh sách assignments" />} /></Routes></MemoryRouter>)

    expect(await screen.findByText('Hồ sơ cuối kỳ đã xác nhận')).toBeTruthy()
    expect(screen.getByText(/Xác nhận lúc/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /final.pdf/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Nộp và khóa gói' })).toBeNull()
    expect(api.getLockedFinalSubmission).toHaveBeenCalledWith(9)
  })

  it('does not invent a package when Backend returns no locked snapshot', async () => {
    api.getLockedFinalSubmission.mockResolvedValue(null)
    checklistsApi.getPreDefenseLockStatus.mockResolvedValue(null)
    render(<MemoryRouter initialEntries={['/department/projects/9/final-submission']}><Routes><Route path="/department/projects/:projectId/final-submission" element={<FinalSubmissionViewerPage />} /></Routes></MemoryRouter>)
    expect(await screen.findByText('Đồ án chưa hoàn tất xác nhận phiên bản cuối kỳ.')).toBeTruthy()
  })

  it('displays pending draft items and files for GVHD review when awaiting supervisor confirm', async () => {
    api.getLockedFinalSubmission.mockResolvedValue(null)
    checklistsApi.getPreDefenseLockStatus.mockResolvedValue({
      projectId: 9,
      projectStatus: 'ACTIVE',
      lockWorkflowStatus: 'PENDING_SUPERVISOR_LOCK',
      lockRequestedAt: '2026-12-02T08:23:32Z',
      draftNotes: 'Nhóm đã hoàn tất báo cáo V2',
      draftItems: [
        {
          deliverableVersionId: 30011,
          deliverableId: 50017,
          title: 'Báo cáo khóa luận & Hồ sơ cuối kỳ',
          versionNumber: 2,
          versionStatus: 'ACCEPTED',
          wasRequired: true,
          files: [
            { id: 901, fileName: 'BaoCaoKhoaLuan_v2.pdf', contentType: 'application/pdf', sizeBytes: 4096, scanStatus: 'READY' },
          ],
        },
      ],
    })
    render(<MemoryRouter initialEntries={['/supervisor/projects/9/final-submission']}><Routes><Route path="/supervisor/projects/:projectId/final-submission" element={<FinalSubmissionViewerPage />} /></Routes></MemoryRouter>)
    expect(await screen.findByText('Hồ sơ chờ GVHD chính xác nhận')).toBeTruthy()
    expect(screen.getByText(/Báo cáo khóa luận & Hồ sơ cuối kỳ · phiên bản v2/)).toBeTruthy()
    expect(screen.getByText('BaoCaoKhoaLuan_v2.pdf')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Xem trước/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Tải xuống/ })).toBeTruthy()
    expect(screen.queryByText('Chưa có hồ sơ bàn giao cuối đã xác nhận')).toBeNull()
  })

  it('displays dynamic Mentor discipline review panel when mentorReviewActions is enabled and PENDING_MENTOR_CHECK', async () => {
    api.getLockedFinalSubmission.mockResolvedValue(null)
    checklistsApi.getPreDefenseLockStatus.mockResolvedValue({
      projectId: 9,
      projectStatus: 'ACTIVE',
      lockWorkflowStatus: 'PENDING_MENTOR_CHECK',
      lockRequestedAt: '2026-12-02T08:23:32Z',
      draftConcurrencyToken: 'tok-m1',
      mentorReviews: [
        {
          reviewId: 101,
          reviewerUserId: 7,
          reviewerName: 'TS. Nguyễn SE',
          majorId: 1,
          majorCode: 'SE',
          majorName: 'Kỹ thuật phần mềm',
          decision: 'PENDING',
          concurrencyToken: 'rev-tok-101',
        },
      ],
      draftItems: [],
    })
    const mentorAuth: AuthSessionContextValue = {
      session: {
        accessToken: 'tok',
        tokenType: 'Bearer',
        expiresAtUtc: '2026-12-31T00:00:00Z',
        refreshToken: 'ref',
        refreshTokenExpiresAtUtc: '2026-12-31T00:00:00Z',
        user: { id: 7, email: 'se.mentor@fpt.edu.vn', fullName: 'TS. Nguyễn SE', roles: ['LECTURER'] },
      },
      status: 'authenticated',
      error: null,
      login: vi.fn(),
      refreshProfile: vi.fn(),
      logout: vi.fn(),
      restoreSession: vi.fn(),
    }
    render(
      <AuthSessionContext.Provider value={mentorAuth}>
        <MemoryRouter initialEntries={['/lecturer/projects/9/final-submission']}>
          <Routes>
            <Route path="/lecturer/projects/:projectId/final-submission" element={<FinalSubmissionViewerPage mentorReviewActions />} />
          </Routes>
        </MemoryRouter>
      </AuthSessionContext.Provider>,
    )
    expect(await screen.findByText('Kiểm tra phần Kỹ thuật phần mềm (Cố vấn chuyên ngành)')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Xác nhận phần Kỹ thuật phần mềm đạt' })).toBeTruthy()
    expect(api.getLockedFinalSubmission).not.toHaveBeenCalled()
  })

  it('deduplicates ColdManifest SHA-256 and override metadata when PreDefenseLockPanel is shown for a COMPLETED project', async () => {
    const sha = 'f'.repeat(64)
    api.getLockedFinalSubmission.mockResolvedValue({
      id: 7, projectId: 9, projectPeriodId: 3, status: 'LOCKED', isLocked: true,
      submittedBy: 2, submittedAt: '2026-09-28T00:00:00Z', deadline: '2026-09-29T00:00:00Z', notes: null,
      items: [{ deliverableVersionId: 11, deliverableId: 4, title: 'Báo cáo cuối', versionNumber: 2, statusAtSubmission: 'ACCEPTED', wasRequired: true, files: [] }],
    })
    checklistsApi.getPreDefenseLockStatus.mockResolvedValue({
      projectId: 9,
      projectStatus: 'COMPLETED',
      lockWorkflowStatus: 'LOCKED',
      coldManifestSha256: sha,
      forceLockReason: 'Xác nhận kịp tiến độ',
    })

    render(
      <MemoryRouter initialEntries={['/department/projects/9/final-submission']}>
        <Routes>
          <Route path="/department/projects/:projectId/final-submission" element={<FinalSubmissionViewerPage departmentLeadActions />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('Hồ sơ cuối kỳ đã xác nhận')).toBeTruthy()
    expect(screen.getAllByText(sha)).toHaveLength(1)
    expect(screen.getAllByText(/Xác nhận kịp tiến độ/)).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /Mở lại hồ sơ/i })).toBeNull()
  })
})
