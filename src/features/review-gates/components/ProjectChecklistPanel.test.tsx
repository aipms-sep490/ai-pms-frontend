import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthSessionContext, type AuthSessionContextValue } from '../../auth/context/auth-session-context'
import { HttpError } from '../../../services/http/http-client'
import { ProjectChecklistPanel } from './ProjectChecklistPanel'
import * as api from '../api/project-checklists-api'

vi.mock('../api/project-checklists-api')

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function authContextFor(id: number, roles: string[]): AuthSessionContextValue {
  return {
    session: {
      accessToken: 'tok',
      tokenType: 'Bearer',
      expiresAtUtc: '2099-01-01T00:00:00Z',
      refreshToken: 'ref',
      refreshTokenExpiresAtUtc: '2099-01-02T00:00:00Z',
      user: {
        id,
        email: `user${id}@university.edu.vn`,
        fullName: `User ${id}`,
        roles,
      },
    },
    status: 'authenticated',
    error: null,
    login: vi.fn(),
    logout: vi.fn(),
    refreshProfile: vi.fn(),
    restoreSession: vi.fn(),
  }
}

function makeChecklist(overrides: Partial<api.ProjectGateChecklistDto> = {}): api.ProjectGateChecklistDto {
  return {
    id: 7,
    projectId: 10,
    gateInstanceId: 3,
    gateCode: 'G3',
    templateId: 1,
    version: 1,
    status: 'DRAFT',
    advisorRecommendation: 'RECOMMEND_DEFENSE',
    reviewerRecommendation: 'PENDING',
    review3ConsensusStatus: 'PENDING_RECOMMENDATIONS',
    concurrencyToken: 'tok',
    scoreSummary: {
      totalApplicableWeight: 2.0,
      earnedWeightedScore: 1.5,
      normalizedScoreOutOf10: 7.5,
      ratingBand: 'Good',
      applicableCount: 2,
      scoredCount: 2,
      naCount: 1,
    },
    items: [
      {
        id: 1,
        itemCode: 'IT-01',
        section: 'Core',
        trackScope: 'IT',
        conditionTag: 'NONE',
        coreQuestion: 'CI/CD and UAT tests pass?',
        priority: 'Mandatory',
        weight: 1.0,
        isApplicable: true,
        tailoredCheckpoints: 'Check Swagger + SQL integration tests',
        tailoredEvidence: 'CI log',
      },
      {
        id: 2,
        itemCode: 'AI-01',
        section: 'AI',
        trackScope: 'IT',
        conditionTag: 'AI',
        coreQuestion: 'Benchmark AI model?',
        priority: 'Conditional',
        weight: 0.5,
        isApplicable: false,
        naReason: 'Project has no AI scope',
      },
    ],
    ...overrides,
  }
}

describe('ProjectChecklistPanel', () => {
  it('renders normalized 0-10 score excluding N/A, Review 3 pending consensus, and Master vs Tailored Diff preview', async () => {
    vi.mocked(api.getProjectGateChecklist).mockResolvedValue(makeChecklist())
    vi.mocked(api.getChecklistDiffPreview).mockResolvedValue({
      checklistId: 7,
      version: 1,
      status: 'DRAFT',
      totalItems: 2,
      applicableItems: 1,
      naItems: 1,
      tailoredItems: 2,
      entries: [],
    })

    render(<ProjectChecklistPanel projectId={10} gateCode="G3" canTailor />)

    await waitFor(() => expect(screen.getByTestId('checklist-normalized-score').textContent).toContain('7.50/10'))
    expect(screen.getByText(/Chờ đủ xác nhận GVHD & Phản biện/)).toBeTruthy()
    expect(screen.getByText(/N\/A: Project has no AI scope/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Xem Diff Master vs Nhóm' }))
    await waitFor(() => expect(screen.getByTestId('checklist-diff-preview').textContent).toContain('N/A (Conditional): 1'))
  })

  it('opens Rev 2 with clean empty scoring form (score === null, empty notes, PENDING), never polluted by Rev 1', async () => {
    const rev1Scored = makeChecklist({
      status: 'PUBLISHED',
      reviewerRecommendation: 'RECOMMEND_DEFENSE',
      reviewerDecisions: [
        { reviewerUserId: 101, reviewerName: 'TS. Phản biện 1', recommendation: 'RECOMMEND_DEFENSE', updatedAt: '2026-12-01T00:00:00Z' },
      ],
      items: [
        {
          id: 1,
          itemCode: 'IT-01',
          section: 'Core',
          trackScope: 'IT',
          conditionTag: 'NONE',
          coreQuestion: 'CI/CD and UAT tests pass?',
          priority: 'Mandatory',
          weight: 1.0,
          isApplicable: true,
          reviewerScore: 1,
          reviewerNotes: 'Rev 1 private evaluation note',
          reviewerEvaluations: [
            { reviewerUserId: 101, reviewerName: 'TS. Phản biện 1', score: 1, notes: 'Rev 1 private evaluation note', evaluatedAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z' },
          ],
        },
      ],
    })
    vi.mocked(api.getProjectGateChecklist).mockResolvedValue(rev1Scored)
    vi.mocked(api.submitChecklistReviewerScore).mockResolvedValue(rev1Scored)

    render(
      <AuthSessionContext.Provider value={authContextFor(102, ['LECTURER'])}>
        <ProjectChecklistPanel projectId={10} gateCode="G3" canScore />
      </AuthSessionContext.Provider>,
    )

    const scoreSelect = await screen.findByLabelText('Điểm phản biện IT-01') as HTMLSelectElement
    const notesInput = screen.getByLabelText('Nhận xét phản biện IT-01') as HTMLInputElement
    const recSelect = screen.getByLabelText('Khuyến nghị bảo vệ của Phản biện') as HTMLSelectElement
    const saveBtn = screen.getByRole('button', { name: 'Lưu chấm Bảng kiểm Phản biện' }) as HTMLButtonElement

    expect(scoreSelect.value).toBe('')
    expect(notesInput.value).toBe('')
    expect(recSelect.value).toBe('PENDING')
    expect(saveBtn.disabled).toBe(true)
    expect(screen.getByText(/Vui lòng chọn điểm cho tất cả tiêu chí áp dụng/)).toBeTruthy()

    // Select Rev 2 score & save
    fireEvent.change(scoreSelect, { target: { value: '0.5' } })
    fireEvent.change(notesInput, { target: { value: 'Rev 2 independent remark' } })
    expect(saveBtn.disabled).toBe(false)

    fireEvent.click(saveBtn)
    await waitFor(() => {
      expect(api.submitChecklistReviewerScore).toHaveBeenCalledWith(10, 7, {
        items: [{ itemCode: 'IT-01', score: 0.5, notes: 'Rev 2 independent remark' }],
        reviewerRecommendation: 'PENDING',
      })
    })
  })

  it('clears stale Project A checklist when switching to Project B (404) and renders clear empty state without infinite spinner', async () => {
    vi.mocked(api.getProjectGateChecklist)
      .mockResolvedValueOnce(makeChecklist({ projectId: 10 }))
      .mockRejectedValueOnce(new HttpError('Not found', 404))
    vi.mocked(api.listChecklistTemplates).mockResolvedValue([])

    const { rerender } = render(<ProjectChecklistPanel projectId={10} gateCode="G3" />)
    expect(await screen.findByText('CI/CD and UAT tests pass?')).toBeTruthy()

    rerender(<ProjectChecklistPanel projectId={20} gateCode="G3" />)

    expect(await screen.findByText('Chưa có Bảng kiểm cho Chặng G3')).toBeTruthy()
    expect(screen.queryByText('CI/CD and UAT tests pass?')).toBeNull()
    expect(screen.queryByText(/Đang tải Bảng kiểm Chặng đánh giá/)).toBeNull()
  })

  it('hides pre-defense consensus block on G1/G2 and hides it plus reviewer scores for STUDENT on G3', async () => {
    vi.mocked(api.getProjectGateChecklist).mockResolvedValue(
      makeChecklist({
        gateCode: 'G1',
        status: 'PUBLISHED',
      }),
    )

    const { rerender } = render(
      <AuthSessionContext.Provider value={authContextFor(10, ['LECTURER'])}>
        <ProjectChecklistPanel projectId={10} gateCode="G1" />
      </AuthSessionContext.Provider>,
    )

    expect(await screen.findByText(/Bảng kiểm Chặng G1/)).toBeTruthy()
    expect(screen.queryByText(/Khuyến nghị Tiền bảo vệ/)).toBeNull()

    vi.mocked(api.getProjectGateChecklist).mockResolvedValue(
      makeChecklist({
        gateCode: 'G3',
        status: 'PUBLISHED',
        items: [
          {
            id: 1,
            itemCode: 'IT-01',
            section: 'Core',
            trackScope: 'IT',
            conditionTag: 'NONE',
            coreQuestion: 'CI/CD and UAT tests pass?',
            priority: 'Mandatory',
            weight: 1.0,
            isApplicable: true,
            reviewerScore: 1,
            reviewerNotes: 'Confidential reviewer feedback',
          },
        ],
      }),
    )

    rerender(
      <AuthSessionContext.Provider value={authContextFor(55, ['STUDENT'])}>
        <ProjectChecklistPanel projectId={10} gateCode="G3" />
      </AuthSessionContext.Provider>,
    )

    expect(await screen.findByText(/Bảng kiểm Chặng G3/)).toBeTruthy()
    expect(screen.queryByText(/Khuyến nghị Tiền bảo vệ/)).toBeNull()
    expect(screen.queryByTestId('checklist-normalized-score')).toBeNull()
    expect(screen.queryByText(/Confidential reviewer feedback/)).toBeNull()
  })

  it('omits advisorRecommendation when saving advisory as a non-primary Mentor or on non-G3 gates, preventing 403', async () => {
    const publishedG3 = makeChecklist({ gateCode: 'G3', status: 'PUBLISHED' })
    vi.mocked(api.getProjectGateChecklist).mockResolvedValue(publishedG3)
    vi.mocked(api.submitChecklistAdvisory).mockResolvedValue(publishedG3)

    const { rerender } = render(
      <ProjectChecklistPanel projectId={10} gateCode="G3" canAdvise isPrimarySupervisor={false} />,
    )

    expect(await screen.findByText(/Bảng kiểm Chặng G3/)).toBeTruthy()
    expect(screen.queryByLabelText('Khuyến nghị bảo vệ của GVHD')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Lưu kiểm tra GVHD' }))
    await waitFor(() => {
      expect(api.submitChecklistAdvisory).toHaveBeenCalledWith(10, 7, {
        items: [{ itemCode: 'IT-01', status: 'READY', notes: null }],
      })
    })

    // Primary supervisor on G1 also omits advisorRecommendation
    const publishedG1 = makeChecklist({ gateCode: 'G1', status: 'PUBLISHED' })
    vi.mocked(api.getProjectGateChecklist).mockResolvedValue(publishedG1)
    vi.mocked(api.submitChecklistAdvisory).mockClear()

    rerender(<ProjectChecklistPanel projectId={10} gateCode="G1" canAdvise isPrimarySupervisor />)
    expect(await screen.findByText(/Bảng kiểm Chặng G1/)).toBeTruthy()
    expect(screen.queryByLabelText('Khuyến nghị bảo vệ của GVHD')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Lưu kiểm tra GVHD' }))
    await waitFor(() => {
      expect(api.submitChecklistAdvisory).toHaveBeenCalledWith(10, 7, {
        items: [{ itemCode: 'IT-01', status: 'READY', notes: null }],
      })
    })
  })

  it('edits and displays reviewerFocusPrompt in Tailor mode and read view', async () => {
    const initial = makeChecklist({
      status: 'DRAFT',
      items: [
        {
          id: 1,
          itemCode: 'IT-01',
          section: 'Core',
          trackScope: 'IT',
          conditionTag: 'NONE',
          coreQuestion: 'CI/CD and UAT tests pass?',
          priority: 'Mandatory',
          weight: 1.0,
          isApplicable: true,
          reviewerFocusPrompt: 'Verify zero-downtime migration script',
        },
      ],
    })
    vi.mocked(api.getProjectGateChecklist).mockResolvedValue(initial)
    vi.mocked(api.tailorProjectChecklist).mockResolvedValue({
      ...initial,
      items: [{ ...initial.items[0], reviewerFocusPrompt: 'Audit SQL rollback & load test' }],
    })

    render(<ProjectChecklistPanel projectId={10} gateCode="G3" canTailor />)

    expect(await screen.findByText(/Trọng tâm phản biện: Verify zero-downtime migration script/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Tùy chỉnh (Tailor)' }))

    const focusInput = screen.getByLabelText('Trọng tâm phản biện IT-01') as HTMLInputElement
    expect(focusInput.value).toBe('Verify zero-downtime migration script')
    fireEvent.change(focusInput, { target: { value: 'Audit SQL rollback & load test' } })

    fireEvent.click(screen.getByRole('button', { name: 'Lưu tùy chỉnh (Tailor)' }))
    await waitFor(() => {
      expect(api.tailorProjectChecklist).toHaveBeenCalledWith(
        10,
        7,
        expect.objectContaining({
          items: [expect.objectContaining({ itemCode: 'IT-01', reviewerFocusPrompt: 'Audit SQL rollback & load test' })],
        }),
      )
    })
    expect(await screen.findByText(/Trọng tâm phản biện: Audit SQL rollback & load test/)).toBeTruthy()
  })

  it('localizes ratingBand/trackScope/priority and humanizes raw English HttpError on diff & publish failures (CL-20)', async () => {
    vi.mocked(api.getProjectGateChecklist).mockResolvedValue(makeChecklist())
    vi.mocked(api.getChecklistDiffPreview).mockRejectedValueOnce(new HttpError('Internal server failure', 500))
    vi.mocked(api.publishProjectChecklist).mockRejectedValueOnce(new HttpError('Forbidden publish action', 403))

    render(<ProjectChecklistPanel projectId={10} gateCode="G3" canTailor />)

    const scoreBadge = await screen.findByTestId('checklist-normalized-score')
    expect(scoreBadge.textContent).toContain('Khá')
    expect(scoreBadge.textContent).not.toContain('Good')
    expect(screen.getAllByText('Chuyên ngành CNTT').length).toBeGreaterThan(0)
    expect(screen.getByText(/Bắt buộc · trọng số 1/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Xem Diff Master vs Nhóm' }))
    const alert1 = await screen.findByRole('alert')
    expect(alert1.textContent).not.toContain('Internal server failure')

    fireEvent.click(screen.getByRole('button', { name: 'Phát hành Checklist' }))
    await waitFor(() => {
      const alert2 = screen.getByRole('alert')
      expect(alert2.textContent).not.toContain('Forbidden publish action')
    })
  })
})
