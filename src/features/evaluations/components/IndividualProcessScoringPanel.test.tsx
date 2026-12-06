import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as evaluationsApi from '../../../services/api/evaluations.api'
import { HttpError } from '../../../services/http/http-client'
import { IndividualProcessScoringPanel } from './IndividualProcessScoringPanel'

vi.mock('../../../services/api/evaluations.api')

const mockGates = [
  { id: 101, gateNumber: 1, title: 'Cổng 1' },
  { id: 102, gateNumber: 2, title: 'Cổng 2' },
  { id: 103, gateNumber: 3, title: 'Cổng 3' },
]

describe('IndividualProcessScoringPanel (TK-W2-10)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })
  afterEach(() => {
    cleanup()
  })

  it('allows Discipline Mentor to save reference notes even before Primary Supervisor enters a draft score', async () => {
    vi.mocked(evaluationsApi.getProjectIndividualProcessScores).mockResolvedValue({
      projectId: 10,
      viewerRole: 'DISCIPLINE_MENTOR',
      canEdit: true,
      gateWeights: [
        { gateNumber: 1, weightPercent: 30 },
        { gateNumber: 2, weightPercent: 35 },
        { gateNumber: 3, weightPercent: 35 },
      ],
      students: [
        {
          studentId: 501,
          studentName: 'Nguyễn Minh A',
          majorId: 1,
          cumulativeScore: null,
          isComplete: false,
          gateScores: [],
        },
      ],
    })
    vi.mocked(evaluationsApi.saveIndividualProcessMentorNote).mockResolvedValue({
      id: 900,
      gateInstanceId: 101,
      gateNumber: 1,
      studentId: 501,
      supervisorAssignmentId: 77,
      gateWeightPercent: 30,
      score: null,
      comments: null,
      mentorReferenceNotes: 'Phân tích thị trường rõ ràng.',
      status: 'DRAFT',
      finalizedAt: null,
      updatedAt: '2026-11-28T00:00:00Z',
      concurrencyToken: 'tok-1',
    })

    render(<IndividualProcessScoringPanel projectId={10} gateInstances={mockGates} />)

    await screen.findByText('Nhận xét Quá trình Tham khảo (G1–G3 · Mentor chuyên ngành)')
    // Mentor never sees numeric score inputs
    expect(screen.queryByLabelText('Điểm G1 Nguyễn Minh A')).toBeNull()

    const noteArea = screen.getByLabelText('Nhận xét Mentor G1 Nguyễn Minh A')
    fireEvent.change(noteArea, { target: { value: 'Phân tích thị trường rõ ràng.' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Lưu nhận xét tham khảo' })[0])

    await waitFor(() => {
      expect(evaluationsApi.saveIndividualProcessMentorNote).toHaveBeenCalledWith(10, 101, 501, {
        mentorReferenceNotes: 'Phân tích thị trường rõ ràng.',
        concurrencyToken: null,
      })
    })
    expect(await screen.findByText('Đã lưu nhận xét tham khảo gửi GVHD Chính.')).toBeTruthy()
  })

  it('requires confirmation before Primary Supervisor finalizes a gate score and handles 409 stale concurrency', async () => {
    vi.mocked(evaluationsApi.getProjectIndividualProcessScores).mockResolvedValue({
      projectId: 10,
      viewerRole: 'PRIMARY_SUPERVISOR',
      canEdit: true,
      gateWeights: [
        { gateNumber: 1, weightPercent: 30 },
        { gateNumber: 2, weightPercent: 35 },
        { gateNumber: 3, weightPercent: 35 },
      ],
      students: [
        {
          studentId: 501,
          studentName: 'Nguyễn Minh A',
          majorId: 1,
          cumulativeScore: null,
          isComplete: false,
          gateScores: [
            {
              id: 900,
              gateInstanceId: 101,
              gateNumber: 1,
              studentId: 501,
              supervisorAssignmentId: 77,
              gateWeightPercent: 30,
              score: 8.5,
              comments: 'Hoàn thành tốt',
              mentorReferenceNotes: 'Đóng góp MKT tốt',
              status: 'DRAFT',
              finalizedAt: null,
              updatedAt: '2026-11-28T00:00:00Z',
              concurrencyToken: 'tok-1',
            },
          ],
        },
      ],
    })
    vi.mocked(evaluationsApi.finalizeIndividualProcessScore).mockRejectedValue(
      new HttpError('Bản ghi đã thay đổi bởi phiên khác.', 409, {
        code: 'STALE_CONCURRENCY_TOKEN',
        detail: 'Bản ghi đã thay đổi bởi phiên khác.',
      }),
    )

    render(<IndividualProcessScoringPanel projectId={10} gateInstances={mockGates} />)

    await screen.findByText('Đóng góp MKT tốt')
    fireEvent.click(screen.getByRole('button', { name: 'Chốt G1' }))

    // Confirmation dialog opens before calling API
    const confirmBtn = await screen.findByRole('button', { name: 'Chốt điểm G1' })
    expect(evaluationsApi.finalizeIndividualProcessScore).not.toHaveBeenCalled()

    fireEvent.click(confirmBtn)

    await waitFor(() => {
      expect(evaluationsApi.finalizeIndividualProcessScore).toHaveBeenCalledWith(10, 101, 501, 'tok-1')
    })
    expect(await screen.findByRole('button', { name: 'Tải lại phiên bản mới nhất' })).toBeTruthy()
  })

  it('supports gate focus tabs, live dirty bulk save, and localized role badge', async () => {
    vi.mocked(evaluationsApi.getProjectIndividualProcessScores).mockResolvedValue({
      projectId: 10,
      viewerRole: 'PRIMARY_SUPERVISOR',
      canEdit: true,
      gateWeights: [
        { gateNumber: 1, weightPercent: 20 },
        { gateNumber: 2, weightPercent: 35 },
        { gateNumber: 3, weightPercent: 45 },
      ],
      students: [
        {
          studentId: 501,
          studentName: 'Trần Minh Quân (SE)',
          majorId: 1,
          cumulativeScore: null,
          isComplete: false,
          gateScores: [],
        },
      ],
    })
    vi.mocked(evaluationsApi.saveIndividualProcessScore).mockResolvedValue({} as never)

    render(<IndividualProcessScoringPanel projectId={10} gateInstances={mockGates} />)

    expect(await screen.findByText('GVHD Chính')).toBeTruthy()
    expect(screen.queryByText('PRIMARY_SUPERVISOR')).toBeNull()

    // Edit G1 and G2 scores, then bulk save once
    fireEvent.change(screen.getByLabelText('Điểm G1 Trần Minh Quân (SE)'), { target: { value: '8' } })
    fireEvent.change(screen.getByLabelText('Điểm G2 Trần Minh Quân (SE)'), { target: { value: '7.5' } })

    const bulkBtn = screen.getByRole('button', { name: /Lưu tất cả thay đổi \(2\)/ })
    fireEvent.click(bulkBtn)

    await waitFor(() => {
      expect(evaluationsApi.saveIndividualProcessScore).toHaveBeenCalledTimes(2)
    })

    // Filter down to G1 only
    fireEvent.click(screen.getByRole('button', { name: /G1 \(20%\)/ }))
    expect(screen.getByLabelText('Điểm G1 Trần Minh Quân (SE)')).toBeTruthy()
    expect(screen.queryByLabelText('Điểm G2 Trần Minh Quân (SE)')).toBeNull()
  })

  it('disables scoring inputs and shows notice for gates that have not reached PASSED (POL-03)', async () => {
    const gatedInstances = [
      { id: 101, gateNumber: 1, title: 'Cổng 1', status: 'PASSED' },
      { id: 102, gateNumber: 2, title: 'Cổng 2', status: 'IN_REVIEW' },
      { id: 103, gateNumber: 3, title: 'Cổng 3', status: 'PLANNED' },
    ]
    vi.mocked(evaluationsApi.getProjectIndividualProcessScores).mockResolvedValue({
      projectId: 10,
      viewerRole: 'PRIMARY_SUPERVISOR',
      canEdit: true,
      gateWeights: [
        { gateNumber: 1, weightPercent: 20 },
        { gateNumber: 2, weightPercent: 35 },
        { gateNumber: 3, weightPercent: 45 },
      ],
      gateStatuses: [
        { gateInstanceId: 101, gateNumber: 1, gateCode: 'G1', status: 'PASSED' },
        { gateInstanceId: 102, gateNumber: 2, gateCode: 'G2', status: 'IN_REVIEW' },
        { gateInstanceId: 103, gateNumber: 3, gateCode: 'G3', status: 'PLANNED' },
      ],
      students: [
        {
          studentId: 501,
          studentName: 'Nguyễn Minh Khoa (SE)',
          majorId: 1,
          cumulativeScore: null,
          isComplete: false,
          gateScores: [],
        },
      ],
    })

    render(<IndividualProcessScoringPanel projectId={10} gateInstances={gatedInstances} />)

    const g1Input = await screen.findByLabelText('Điểm G1 Nguyễn Minh Khoa (SE)') as HTMLInputElement
    const g2Input = screen.getByLabelText('Điểm G2 Nguyễn Minh Khoa (SE)') as HTMLInputElement
    const g3Input = screen.getByLabelText('Điểm G3 Nguyễn Minh Khoa (SE)') as HTMLInputElement

    expect(g1Input.disabled).toBe(false)
    expect(g2Input.disabled).toBe(true)
    expect(g3Input.disabled).toBe(true)
    expect(screen.getAllByText('Cổng cần đạt (PASSED) mới mở chấm điểm quá trình.')).toHaveLength(2)
  })

  it('saves a single draft silently without unmounting the table or wiping unsaved scores in other cells', async () => {
    let resolveReload!: (value: evaluationsApi.ProjectIndividualProcessScores) => void
    vi.mocked(evaluationsApi.getProjectIndividualProcessScores)
      .mockResolvedValueOnce({
        projectId: 10,
        viewerRole: 'PRIMARY_SUPERVISOR',
        canEdit: true,
        gateWeights: [
          { gateNumber: 1, weightPercent: 20 },
          { gateNumber: 2, weightPercent: 35 },
          { gateNumber: 3, weightPercent: 45 },
        ],
        students: [
          {
            studentId: 501,
            studentName: 'Trần Minh Quân (SE)',
            majorId: 1,
            cumulativeScore: null,
            isComplete: false,
            gateScores: [],
          },
        ],
      })
      .mockImplementationOnce(() => new Promise(resolve => { resolveReload = resolve }))

    vi.mocked(evaluationsApi.saveIndividualProcessScore).mockResolvedValue({
      id: 901,
      gateInstanceId: 101,
      gateNumber: 1,
      studentId: 501,
      supervisorAssignmentId: 77,
      gateWeightPercent: 20,
      score: 8.5,
      comments: null,
      mentorReferenceNotes: null,
      status: 'DRAFT',
      finalizedAt: null,
      updatedAt: '2026-12-06T14:00:00Z',
      concurrencyToken: 'tok-g1',
    })

    render(<IndividualProcessScoringPanel projectId={10} gateInstances={mockGates} />)

    const g1Input = await screen.findByLabelText('Điểm G1 Trần Minh Quân (SE)') as HTMLInputElement
    const g2Input = screen.getByLabelText('Điểm G2 Trần Minh Quân (SE)') as HTMLInputElement

    // Type into both G1 and G2, then save only G1
    fireEvent.change(g1Input, { target: { value: '8.5' } })
    fireEvent.change(g2Input, { target: { value: '9.25' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Lưu nháp' })[0])

    await waitFor(() => {
      expect(evaluationsApi.saveIndividualProcessScore).toHaveBeenCalledTimes(1)
    })

    // Table MUST remain mounted while silent refresh is in flight (no page reload flash!)
    expect(screen.queryByText('Đang tải điểm 20% cá nhân quá trình…')).toBeNull()
    expect(screen.getByLabelText('Điểm G2 Trần Minh Quân (SE)')).toBeTruthy()

    resolveReload({
      projectId: 10,
      viewerRole: 'PRIMARY_SUPERVISOR',
      canEdit: true,
      gateWeights: [
        { gateNumber: 1, weightPercent: 20 },
        { gateNumber: 2, weightPercent: 35 },
        { gateNumber: 3, weightPercent: 45 },
      ],
      students: [
        {
          studentId: 501,
          studentName: 'Trần Minh Quân (SE)',
          majorId: 1,
          cumulativeScore: null,
          isComplete: false,
          gateScores: [
            {
              id: 901,
              gateInstanceId: 101,
              gateNumber: 1,
              studentId: 501,
              supervisorAssignmentId: 77,
              gateWeightPercent: 20,
              score: 8.5,
              comments: null,
              mentorReferenceNotes: null,
              status: 'DRAFT',
              finalizedAt: null,
              updatedAt: '2026-12-06T14:00:00Z',
              concurrencyToken: 'tok-g1',
            },
          ],
        },
      ],
    })

    expect(await screen.findByText('Đã lưu bản nháp điểm quá trình 20%.')).toBeTruthy()
    // Unsaved G2 draft MUST stay preserved after G1 save completes
    expect((screen.getByLabelText('Điểm G2 Trần Minh Quân (SE)') as HTMLInputElement).value).toBe('9.25')
  })

  it('supports one-click Quick Finalize: auto-saves unsaved valid scores and batch-finalizes across gates without reloading', async () => {
    vi.mocked(evaluationsApi.getProjectIndividualProcessScores).mockResolvedValue({
      projectId: 10,
      viewerRole: 'PRIMARY_SUPERVISOR',
      canEdit: true,
      gateWeights: [
        { gateNumber: 1, weightPercent: 20 },
        { gateNumber: 2, weightPercent: 35 },
        { gateNumber: 3, weightPercent: 45 },
      ],
      students: [
        {
          studentId: 501,
          studentName: 'Nguyễn Minh A (SE)',
          majorId: 1,
          cumulativeScore: null,
          isComplete: false,
          gateScores: [
            {
              id: 901,
              gateInstanceId: 101,
              gateNumber: 1,
              studentId: 501,
              supervisorAssignmentId: 77,
              gateWeightPercent: 20,
              score: 8,
              comments: 'Tốt',
              mentorReferenceNotes: null,
              status: 'DRAFT',
              finalizedAt: null,
              updatedAt: '2026-12-06T14:00:00Z',
              concurrencyToken: 'tok-501-g1',
            },
          ],
        },
        {
          studentId: 502,
          studentName: 'Lê Thu B (MKT)',
          majorId: 2,
          cumulativeScore: null,
          isComplete: false,
          gateScores: [],
        },
      ],
    })
    vi.mocked(evaluationsApi.batchSaveIndividualProcessScores).mockResolvedValue([])
    vi.mocked(evaluationsApi.batchFinalizeIndividualProcessScores).mockResolvedValue([])

    render(<IndividualProcessScoringPanel projectId={10} gateInstances={mockGates} />)

    await screen.findByLabelText('Điểm G1 Nguyễn Minh A (SE)')
    // Type an unsaved G1 score for student 502 and G2 score for student 501
    fireEvent.change(screen.getByLabelText('Điểm G1 Lê Thu B (MKT)'), { target: { value: '9' } })
    fireEvent.change(screen.getByLabelText('Điểm G2 Nguyễn Minh A (SE)'), { target: { value: '8.75' } })

    const quickBtn = screen.getByRole('button', { name: /Chốt nhanh tất cả \(3\)/ })
    fireEvent.click(quickBtn)

    // Single confirmation dialog for all 3 cells
    const confirmBtn = await screen.findByRole('button', { name: 'Chốt nhanh (3)' })
    fireEvent.click(confirmBtn)

    await waitFor(() => {
      expect(evaluationsApi.batchSaveIndividualProcessScores).toHaveBeenCalledTimes(2)
      expect(evaluationsApi.batchFinalizeIndividualProcessScores).toHaveBeenCalledTimes(2)
    })

    // Gate 101 saves only unsaved student 502, then finalizes both 501 & 502
    expect(evaluationsApi.batchSaveIndividualProcessScores).toHaveBeenCalledWith(10, 101, [
      { studentId: 502, score: 9, comments: null, concurrencyToken: null },
    ])
    expect(evaluationsApi.batchFinalizeIndividualProcessScores).toHaveBeenCalledWith(10, 101, [501, 502])

    // Gate 102 saves unsaved student 501, then finalizes 501
    expect(evaluationsApi.batchSaveIndividualProcessScores).toHaveBeenCalledWith(10, 102, [
      { studentId: 501, score: 8.75, comments: null, concurrencyToken: null },
    ])
    expect(evaluationsApi.batchFinalizeIndividualProcessScores).toHaveBeenCalledWith(10, 102, [501])

    expect(await screen.findByText(/Đã chốt nhanh bất biến 3 ô điểm quá trình 20%/)).toBeTruthy()
    expect(screen.queryByText('Đang tải điểm 20% cá nhân quá trình…')).toBeNull()
  })
})
