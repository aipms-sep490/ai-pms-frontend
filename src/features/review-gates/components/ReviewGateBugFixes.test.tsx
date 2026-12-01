import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GateRequirementDrawer } from './GateRequirementDrawer'
import { StudentReviewTimeline } from './StudentReviewTimeline'
import { AssignedReviewQueue } from './AssignedReviewQueue'
import type { AssignedReviewItem, StudentReviewTimelineDto } from '../types/review-gates.types'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Review Gate fixes regression (Bugs 1-5)', () => {
  it('Bug 1 & 2: GateRequirementDrawer populates relevant majors dropdown and enforces uppercase ASCII code with normalize helper', () => {
    const onSave = vi.fn()
    const onClose = vi.fn()
    render(
      <GateRequirementDrawer
        isOpen
        requirement={null}
        templateMajor="SE + MKT"
        majors={[
          { id: 1, code: 'SE', name: 'Kỹ thuật phần mềm' },
          { id: 2, code: 'MKT', name: 'Marketing số' },
          { id: 3, code: 'GD', name: 'Thiết kế đồ họa' },
        ]}
        onClose={onClose}
        onSave={onSave}
      />,
    )

    // Switch scope to MAJOR_SPECIFIC -> auto-selects relevant major from dropdown
    fireEvent.change(screen.getByLabelText(/Phạm vi chuyên ngành/), { target: { value: 'MAJOR_SPECIFIC' } })
    const majorSelect = screen.getByLabelText(/Chuyên ngành đích/) as HTMLSelectElement
    expect(majorSelect.tagName).toBe('SELECT')
    expect(majorSelect.value).toBe('1')

    // Type invalid Vietnamese code -> shows error + normalize button
    const codeInput = screen.getByLabelText(/Mã yêu cầu/) as HTMLInputElement
    fireEvent.change(codeInput, { target: { value: 'Nộp tài liệu SRS' } })
    expect(screen.getByText(/Mã không hợp lệ/)).toBeTruthy()
    const saveBtn = screen.getByRole('button', { name: 'Lưu yêu cầu' }) as HTMLButtonElement
    expect(saveBtn.disabled).toBe(true)

    // Click normalize helper -> converts to NOP_TAI_LIEU_SRS and enables save
    fireEvent.click(screen.getByRole('button', { name: /Chuẩn hóa → NOP_TAI_LIEU_SRS/ }))
    expect(codeInput.value).toBe('NOP_TAI_LIEU_SRS')
    expect(saveBtn.disabled).toBe(false)

    fireEvent.change(screen.getByLabelText(/Tên yêu cầu/), { target: { value: 'Đặc tả SRS' } })
    fireEvent.click(saveBtn)

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'NOP_TAI_LIEU_SRS',
        scope: 'MAJOR_SPECIFIC',
        majorId: 1,
      }),
    )
  })

  it('Bug 3: StudentReviewTimeline renders 1/2 multi-reviewer approval progress and preserves all reviewers comments without overwriting', () => {
    const timeline: StudentReviewTimelineDto = {
      projectId: '10',
      projectCode: 'PRJ-010',
      projectName: 'Đồ án liên ngành',
      projectMode: 'INTERDISCIPLINARY',
      major: 'SE + MKT',
      effectivePolicyVersion: '1',
      currentGateCode: 'G1',
      gates: [
        {
          gateInstanceId: '101',
          code: 'G1',
          title: 'Gate 1',
          objective: 'Khởi động',
          status: 'IN_REVIEW',
          reviewEligibility: 'READY',
          isRequired: true,
          windowStart: null,
          windowEnd: null,
          blockingReasons: [],
          requirements: [
            {
              id: '501',
              code: 'PLAN',
              title: 'Kế hoạch tiến độ liên ngành',
              type: 'FILE',
              scope: 'COMMON',
              isMandatory: true,
              verificationStatus: 'SUBMITTED',
              requiredReviewerCount: 2,
              latestArtifact: {
                version: 1,
                filename: 'plan.pdf',
                submittedAt: '2026-12-01T07:00:00Z',
                submittedBy: 'Trần Minh Quân',
              },
              reviewerFeedback: '[TS. Nguyễn Thu Trang] cũng ổn',
              verifications: [
                {
                  assignmentId: 1,
                  reviewerId: 201,
                  reviewerName: 'TS. Vũ Đức Minh',
                  decision: 'ACCEPTED',
                  feedback: 'Kế hoạch IT đạt yêu cầu',
                  verifiedAt: '2026-12-01T07:10:00Z',
                },
              ],
            },
            {
              id: '502',
              code: 'SRS',
              title: 'Đặc tả SRS',
              type: 'DOCUMENT',
              scope: 'COMMON',
              isMandatory: true,
              verificationStatus: 'ACCEPTED',
              requiredReviewerCount: 2,
              latestArtifact: {
                version: 2,
                filename: 'srs.docx',
                submittedAt: '2026-12-01T07:05:00Z',
                submittedBy: 'Trần Minh Quân',
              },
              reviewerFeedback: '[TS. Nguyễn Thu Trang] cũng ổn',
              verifications: [
                {
                  assignmentId: 1,
                  reviewerId: 201,
                  reviewerName: 'TS. Vũ Đức Minh',
                  decision: 'ACCEPTED',
                  feedback: 'Nhận xét của phản biện 1',
                  verifiedAt: '2026-12-01T07:12:00Z',
                },
                {
                  assignmentId: 2,
                  reviewerId: 202,
                  reviewerName: 'TS. Nguyễn Thu Trang',
                  decision: 'ACCEPTED',
                  feedback: 'Nhận xét của phản biện 2',
                  verifiedAt: '2026-12-01T07:15:00Z',
                },
              ],
            },
          ],
        },
      ],
      capabilities: { canSubmitPackage: false, canSubmitRevision: false, blockingReasons: [] },
    }

    render(<StudentReviewTimeline timeline={timeline} isLeader={false} onSubmitRevision={vi.fn()} />)

    // Partial approval progress shown for 1/2
    expect(screen.getByText('1/2 phản biện đã chấp thuận')).toBeTruthy()
    expect(screen.getByText('Đang chờ phản biện còn lại')).toBeTruthy()
    // Full approval progress shown for 2/2 and BOTH comments rendered
    expect(screen.getByText('✓ Chấp thuận (2/2)')).toBeTruthy()
    expect(screen.getByText('Nhận xét của phản biện 1')).toBeTruthy()
    expect(screen.getByText('Nhận xét của phản biện 2')).toBeTruthy()
  })

  it('Bug 4 & 5: AssignedReviewQueue blocks grading when gateStatus is PLANNED and shows saved notes on DECIDED history items', () => {
    const plannedItem: AssignedReviewItem = {
      id: '91',
      projectId: '10',
      projectCode: 'PRJ-010',
      projectName: 'Đồ án chưa nộp G2',
      gateCode: 'G2',
      gateTitle: 'Gate 2',
      scope: 'COMMON',
      dueAt: null,
      status: 'PENDING_REVIEW',
      gateStatus: 'PLANNED',
      latestDecision: null,
      concurrencyToken: 'tok-91',
      requirements: [
        {
          id: '601',
          code: 'G2_DEMO',
          title: 'Demo Prototype',
          type: 'FILE',
          scope: 'COMMON',
          isMandatory: true,
          verificationStatus: 'SUBMITTED',
          latestArtifact: {
            version: 1,
            filename: 'draft.zip',
            submittedAt: '2026-12-01T07:00:00Z',
            submittedBy: 'SV',
          },
        },
      ],
    }

    const decidedItem: AssignedReviewItem = {
      ...plannedItem,
      id: '90',
      projectName: 'Đồ án đã chấm G1',
      gateCode: 'G1',
      gateTitle: 'Gate 1',
      status: 'DECIDED',
      gateStatus: 'PASSED',
      latestDecision: 'PASSED',
      reviewerNotes: 'Biên bản chấm G1 đã thông qua đầy đủ tiêu chí.',
    }

    render(
      <AssignedReviewQueue
        assignments={[plannedItem, decidedItem]}
        onVerifyEvidence={vi.fn()}
        onSubmitDecision={vi.fn()}
      />,
    )

    // On PLANNED gate: awaiting package freeze warning + disabled verify & decision buttons
    expect(screen.getByText(/chưa bấm/)).toBeTruthy()
    expect((screen.getByRole('button', { name: '✓ Duyệt đạt' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Xác nhận đạt cổng kiểm duyệt' }) as HTMLButtonElement).disabled).toBe(true)

    // Switch to DECIDED history item -> displays saved reviewerNotes
    fireEvent.click(screen.getByText('Đồ án đã chấm G1'))
    const notesBox = screen.getByDisplayValue('Biên bản chấm G1 đã thông qua đầy đủ tiêu chí.')
    expect(notesBox).toBeTruthy()
  })
})
