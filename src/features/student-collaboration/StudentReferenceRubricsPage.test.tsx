import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { StudentJourneyContext } from '../../app/context'
import * as portalsApi from '../../services/api/external-portals.api'
import { StudentReferenceRubricsPage } from './StudentReferenceRubricsPage'

vi.mock('../../services/api/external-portals.api', () => ({
  getReferenceRubrics: vi.fn(),
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

beforeEach(() => {
  vi.mocked(portalsApi.getReferenceRubrics).mockResolvedValue([
    {
      id: 1,
      code: 'V4-COLD-01',
      name: '[V4] Chấm nguội Hồ sơ cuối kỳ',
      description: 'Legacy cold grading rubric',
      evaluationStage: 'COLD',
      departmentId: 1,
      status: 'PUBLISHED',
      criteria: [{ id: 10, name: 'Legacy item', weightPercent: 100, maxScore: 10, sortOrder: 1 }],
    },
    {
      id: 2,
      code: 'V52-ONGOING-01',
      name: 'Tiêu chí đánh giá định kỳ Chặng 1–3',
      description: 'Bao gồm mục is_integration cho đồ án liên ngành',
      evaluationStage: 'ON_GOING',
      departmentId: 1,
      status: 'PUBLISHED',
      criteria: [
        {
          id: 20,
          name: 'Kiến trúc hệ thống',
          description: 'Đáp ứng tiêu chuẩn is_integration giữa các phân nhánh',
          weightPercent: 50,
          maxScore: 10,
          sortOrder: 1,
          isIntegration: true,
        },
        {
          id: 21,
          name: 'Tài liệu đặc tả',
          description: 'Đầy đủ biểu đồ và yêu cầu',
          weightPercent: 50,
          maxScore: 10,
          sortOrder: 2,
        },
      ],
    },
  ])
})

describe('StudentReferenceRubricsPage (T20 V4 filter & integration localization)', () => {
  it('defensively hides legacy V4 COLD / Chấm nguội rubrics and replaces is_integration with Tích hợp liên ngành', async () => {
    render(
      <MemoryRouter>
        <StudentJourneyContext.Provider value={{ project: { id: 42 } } as never}>
          <StudentReferenceRubricsPage />
        </StudentJourneyContext.Provider>
      </MemoryRouter>,
    )

    expect(await screen.findByText('Tiêu chí đánh giá định kỳ Chặng 1–3')).toBeTruthy()
    expect(screen.queryByText(/Chấm nguội|\[V4\]|Legacy item/)).toBeNull()
    expect(screen.queryByText(/is_integration/i)).toBeNull()
    expect(screen.getAllByText(/Tích hợp liên ngành/).length).toBeGreaterThanOrEqual(2)
  })
})
