import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../academic/api/academic-blueprints-api'
import { DepartmentDeadlineRequestsPanel } from './DepartmentDeadlineRequestsPanel'
import { GateDeadlineChangePanel } from './GateDeadlineChangePanel'

vi.mock('../../academic/api/academic-blueprints-api')

describe('Q-X-18 GateDeadlineChangePanel & DepartmentDeadlineRequestsPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  it('hides PASSED gates, validates strict deadline order inline, and allows cancelling PENDING requests', async () => {
    vi.mocked(api.listGateDeadlineChangeRequests).mockResolvedValue([
      {
        id: 77,
        projectId: 10,
        gateInstanceId: 202,
        gateCode: 'G2',
        requestedSubmissionDueAt: '2026-12-15T10:00:00Z',
        requestedReviewEndAt: '2026-12-17T10:00:00Z',
        requestedRevisionDueAt: '2026-12-20T10:00:00Z',
        currentSubmissionDueAt: '2026-12-10T10:00:00Z',
        currentReviewEndAt: '2026-12-12T10:00:00Z',
        currentRevisionDueAt: '2026-12-14T10:00:00Z',
        reason: 'Cần thêm thời gian khảo sát',
        status: 'PENDING',
        requestedBy: 31,
        requestedByName: 'Nguyễn Minh Khoa',
        createdAt: '2026-12-01T08:00:00Z',
        concurrencyToken: 'tok-77',
      },
    ])
    vi.mocked(api.cancelGateDeadlineChangeRequest).mockResolvedValue(undefined)

    render(
      <GateDeadlineChangePanel
        projectId={10}
        canRequest
        gates={[
          { code: 'G1', title: 'Cổng 1', status: 'PASSED', submissionDueAt: '2026-11-20T10:00:00Z' },
          { code: 'G2', title: 'Cổng 2', status: 'PLANNED', submissionDueAt: '2026-12-10T10:00:00Z', reviewWindowEndAt: '2026-12-12T10:00:00Z', revisionDueAt: '2026-12-14T10:00:00Z' },
          { code: 'G3', title: 'Cổng 3', status: 'LOCKED', submissionDueAt: '2026-12-22T10:00:00Z', reviewWindowEndAt: '2026-12-24T10:00:00Z', revisionDueAt: '2026-12-26T10:00:00Z' },
        ]}
      />,
    )

    await screen.findByText('Cần thêm thời gian khảo sát')

    // Open form: G1 (PASSED) must be absent; G2 is disabled because it already has a PENDING request; G3 is auto-selected
    fireEvent.click(screen.getByRole('button', { name: 'Đề nghị dời hạn Chặng' }))
    const select = screen.getByLabelText('Chọn Chặng đánh giá') as HTMLSelectElement
    const optionTexts = Array.from(select.options).map(o => o.text)
    expect(optionTexts.some(t => t.includes('G1'))).toBe(false)
    expect(select.value).toBe('G3')
    expect(select.options[0].disabled).toBe(true)

    // Invalid strict order triggers inline validation (submission >= review)
    fireEvent.change(screen.getByLabelText('Hạn nộp mới (giờ VN)'), { target: { value: '2026-12-25T17:00' } })
    fireEvent.change(screen.getByLabelText('Hạn chấm mới (giờ VN)'), { target: { value: '2026-12-25T17:00' } })
    fireEvent.change(screen.getByLabelText('Hạn sửa mới (giờ VN)'), { target: { value: '2026-12-28T17:00' } })
    expect(screen.getByText(/bắt buộc Hạn nộp < Hạn chấm < Hạn sửa/i)).toBeTruthy()

    // Cancel PENDING request with confirmation dialog
    fireEvent.click(screen.getByRole('button', { name: 'Hủy đề nghị' }))
    const confirmBtn = await screen.findByRole('button', { name: 'Xác nhận hủy' })
    fireEvent.click(confirmBtn)
    await waitFor(() => {
      expect(api.cancelGateDeadlineChangeRequest).toHaveBeenCalledWith(10, 77)
    })
  })

  it('renders DepartmentDeadlineRequestsPanel with old vs new VN timestamps and approves request', async () => {
    vi.mocked(api.reviewGateDeadlineChangeRequest).mockResolvedValue({} as never)
    const onReload = vi.fn()

    render(
      <MemoryRouter>
        <DepartmentDeadlineRequestsPanel
          onReload={onReload}
          requests={[
            {
              id: 88,
              projectId: 42,
              gateInstanceId: 302,
              gateCode: 'G2',
              projectCode: 'PRJ-IT01',
              projectTitle: 'Hệ thống CRM AI',
              requestedBy: 31,
              requestedByName: 'Trưởng nhóm A',
              requestedSubmissionDueAt: '2026-12-15T10:00:00Z',
              requestedReviewEndAt: '2026-12-17T10:00:00Z',
              requestedRevisionDueAt: '2026-12-20T10:00:00Z',
              currentSubmissionDueAt: '2026-12-10T10:00:00Z',
              currentReviewEndAt: '2026-12-12T10:00:00Z',
              currentRevisionDueAt: '2026-12-14T10:00:00Z',
              gateStatus: 'PLANNED',
              reason: 'Bổ sung thử nghiệm thực tế',
              status: 'PENDING',
              createdAt: '2026-12-01T08:00:00Z',
              concurrencyToken: 'tok-88',
              canReview: true,
            },
          ]}
        />
      </MemoryRouter>,
    )

    expect(screen.getByText('PRJ-IT01')).toBeTruthy()
    expect(screen.getByText('Chặng G2')).toBeTruthy()
    expect(screen.getAllByText(/Hạn cũ:/).length).toBe(3)
    expect(screen.getAllByText(/Hạn mới →/).length).toBe(3)

    fireEvent.change(screen.getByLabelText('Ghi chú xử lý đơn #88'), { target: { value: 'Đồng ý dời hạn 5 ngày' } })
    fireEvent.click(screen.getByRole('button', { name: 'Phê duyệt' }))
    const confirmApprove = await screen.findByRole('button', { name: 'Xác nhận phê duyệt' })
    fireEvent.click(confirmApprove)

    await waitFor(() => {
      expect(api.reviewGateDeadlineChangeRequest).toHaveBeenCalledWith(42, 88, {
        decision: 'APPROVED',
        reviewNotes: 'Đồng ý dời hạn 5 ngày',
        concurrencyToken: 'tok-88',
      })
    })
    expect(onReload).toHaveBeenCalled()
  })

  it('preserves error banner when cancelling a pending request fails and staggers identical legacy gate deadlines (STG-11 / STG-22)', async () => {
    vi.mocked(api.listGateDeadlineChangeRequests).mockResolvedValue([
      {
        id: 79,
        projectId: 10,
        gateInstanceId: 202,
        gateCode: 'G2',
        requestedSubmissionDueAt: '2026-12-15T10:00:00Z',
        requestedReviewEndAt: '2026-12-17T10:00:00Z',
        requestedRevisionDueAt: '2026-12-20T10:00:00Z',
        reason: 'Lý do test',
        status: 'PENDING',
        requestedBy: 31,
        createdAt: '2026-12-01T08:00:00Z',
        concurrencyToken: 'tok-79',
      },
    ])
    vi.mocked(api.cancelGateDeadlineChangeRequest).mockRejectedValue(new Error('Không thể hủy đơn lúc này'))

    render(
      <GateDeadlineChangePanel
        projectId={10}
        canRequest
        gates={[
          { code: 'G2', title: 'Cổng 2', status: 'PLANNED', windowEnd: '2026-12-10T10:00:00Z' },
          { code: 'G3', title: 'Cổng 3', status: 'LOCKED', windowEnd: '2026-12-22T10:00:00Z' },
        ]}
      />,
    )

    await screen.findByText('Lý do test')

    // Opening form on G3 with single windowEnd auto-staggers so no immediate red error appears
    fireEvent.click(screen.getByRole('button', { name: 'Đề nghị dời hạn Chặng' }))
    expect(screen.queryByText(/Thứ tự mốc hạn chưa hợp lệ/i)).toBeNull()

    // Failing cancel keeps the error visible even after reload
    fireEvent.click(screen.getByRole('button', { name: 'Hủy đề nghị' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Xác nhận hủy' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByText(/Không thể hủy đơn lúc này/i)).toBeTruthy()
  })
})
