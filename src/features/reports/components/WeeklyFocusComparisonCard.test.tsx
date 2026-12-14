import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WeeklyFocusComparisonCard } from './WeeklyFocusComparisonCard'

afterEach(cleanup)

describe('WeeklyFocusComparisonCard (V5.3 Pillar 4)', () => {
  it('renders 2-column comparison, supervisor badge, frozen badge, and carry-over helper button', () => {
    const onApply = vi.fn()
    render(
      <WeeklyFocusComparisonCard
        comparison={{
          weekStartDate: '2026-12-14',
          totalCommitted: 2,
          completedCount: 1,
          carryOverCount: 1,
          items: [
            {
              taskId: 10,
              taskCode: 'TASK-10',
              title: 'Hoàn thiện API',
              statusAtSnapshot: 'DONE',
              isCompleted: true,
              evidenceCount: 2,
              pinnedByRole: 'STUDENT',
              pinnedByName: 'Trưởng nhóm',
              pinNote: null,
            },
            {
              taskId: 11,
              taskCode: 'TASK-11',
              title: 'Bổ sung test E2E',
              statusAtSnapshot: 'BLOCKED',
              isCompleted: false,
              evidenceCount: 0,
              pinnedByRole: 'PRIMARY',
              pinnedByName: 'GVHD Chính',
              pinNote: 'Ưu tiên trước Chặng 2',
            },
          ],
        }}
        onApplyCarryOverToBlockers={onApply}
      />,
    )

    expect(screen.getByText(/Hoàn thành 1\/2/)).toBeTruthy()
    expect(screen.getByText(/Đã xong · 2 minh chứng/)).toBeTruthy()
    expect(screen.getByText(/GVHD ghim/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Điền 1 việc chưa xong vào Vướng mắc/ }))
    expect(onApply).toHaveBeenCalledWith(expect.stringContaining('[TASK-11] Bổ sung test E2E'))
  })
})
