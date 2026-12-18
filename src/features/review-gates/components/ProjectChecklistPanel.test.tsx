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
  it('renders qualitative V5.2 checklist (without normalized /10 score or weight), Review 3 pending consensus, and Master vs Tailored Diff preview', async () => {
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

    expect(await screen.findByText(/Chờ đủ xác nhận GVHD & Phản biện/)).toBeTruthy()
    expect(screen.queryByTestId('checklist-normalized-score')).toBeNull()
    expect(screen.queryByText(/Điểm chuẩn hóa/)).toBeNull()
    expect(screen.queryByText(/trọng số/)).toBeNull()
    expect(screen.getByText(/Không áp dụng: Project has no AI scope/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Xem thay đổi so với mẫu chuẩn' }))
    await waitFor(() => expect(screen.getByTestId('checklist-diff-preview').textContent).toContain('Không áp dụng: 1'))
  })

  it('never renders deprecated V4 reviewer-score inputs or calls submitChecklistReviewerScore on published checklist', async () => {
    const publishedChecklist = makeChecklist({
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
          reviewerNotes: 'Qualitative reviewer observation',
          reviewerEvaluations: [
            { reviewerUserId: 101, reviewerName: 'TS. Phản biện 1', score: 1, notes: 'Qualitative reviewer observation', evaluatedAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z' },
          ],
        },
      ],
    })
    vi.mocked(api.getProjectGateChecklist).mockResolvedValue(publishedChecklist)

    render(
      <AuthSessionContext.Provider value={authContextFor(102, ['LECTURER'])}>
        <ProjectChecklistPanel projectId={10} gateCode="G3" />
      </AuthSessionContext.Provider>,
    )

    expect(await screen.findByText('CI/CD and UAT tests pass?')).toBeTruthy()
    expect(screen.getByText(/Nhận xét Phản biện: Qualitative reviewer observation/)).toBeTruthy()
    expect(screen.queryByLabelText('Điểm phản biện IT-01')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Lưu chấm Bảng kiểm Phản biện' })).toBeNull()
    expect(screen.queryByText(/Phản biện TB:/)).toBeNull()
    expect(screen.queryByTestId('checklist-normalized-score')).toBeNull()
    expect(api.submitChecklistReviewerScore).not.toHaveBeenCalled()
  })

  it('clears stale Project A checklist when switching to Project B (404) and renders clear empty state without infinite spinner', async () => {
    vi.mocked(api.getProjectGateChecklist)
      .mockResolvedValueOnce(makeChecklist({ projectId: 10 }))
      .mockRejectedValueOnce(new HttpError('Not found', 404))
    vi.mocked(api.listChecklistTemplates).mockResolvedValue([])

    const { rerender } = render(<ProjectChecklistPanel projectId={10} gateCode="G3" />)
    expect(await screen.findByText('CI/CD and UAT tests pass?')).toBeTruthy()

    rerender(<ProjectChecklistPanel projectId={20} gateCode="G3" />)

    expect(await screen.findByText('Chưa có Bảng kiểm cho Chặng 3')).toBeTruthy()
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

    expect(await screen.findByText(/Bảng kiểm Chặng 1/)).toBeTruthy()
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

    expect(await screen.findByText(/Bảng kiểm Chặng 3/)).toBeTruthy()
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

    expect(await screen.findByText(/Bảng kiểm Chặng 3/)).toBeTruthy()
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
    expect(await screen.findByText(/Bảng kiểm Chặng 1/)).toBeTruthy()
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
    fireEvent.click(screen.getByRole('button', { name: 'Tùy chỉnh tiêu chí' }))

    const focusInput = screen.getByLabelText('Trọng tâm phản biện IT-01') as HTMLInputElement
    expect(focusInput.value).toBe('Verify zero-downtime migration script')
    fireEvent.change(focusInput, { target: { value: 'Audit SQL rollback & load test' } })

    fireEvent.click(screen.getByRole('button', { name: 'Lưu tùy chỉnh' }))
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

  it('localizes trackScope/priority without V4 numeric weight/score and humanizes raw English HttpError on diff & publish failures (CL-20)', async () => {
    vi.mocked(api.getProjectGateChecklist).mockResolvedValue(makeChecklist())
    vi.mocked(api.getChecklistDiffPreview).mockRejectedValueOnce(new HttpError('Internal server failure', 500))
    vi.mocked(api.publishProjectChecklist).mockRejectedValueOnce(new HttpError('Forbidden publish action', 403))

    render(<ProjectChecklistPanel projectId={10} gateCode="G3" canTailor />)

    expect(await screen.findByText('CI/CD and UAT tests pass?')).toBeTruthy()
    expect(screen.queryByTestId('checklist-normalized-score')).toBeNull()
    expect(screen.getAllByText('Chuyên ngành CNTT').length).toBeGreaterThan(0)
    expect(screen.getByText('Bắt buộc')).toBeTruthy()
    expect(screen.queryByText(/trọng số/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Xem thay đổi so với mẫu chuẩn' }))
    const alert1 = await screen.findByRole('alert')
    expect(alert1.textContent).not.toContain('Internal server failure')

    fireEvent.click(screen.getByRole('button', { name: 'Phát hành Bảng kiểm' }))
    await waitFor(() => {
      const alert2 = screen.getByRole('alert')
      expect(alert2.textContent).not.toContain('Forbidden publish action')
    })
  })
})
