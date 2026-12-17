import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StudentJourneyHero } from './StudentJourneyHero'

const state = vi.hoisted(() => ({
  journeyState: 'ACTIVE' as string,
  error: null as string | null,
  workflowContext: null as { academic?: { issues?: string[] } } | null,
  refresh: vi.fn(),
}))

vi.mock('../../../app/context', () => ({
  useStudentJourney: () => ({
    journeyState: state.journeyState, assignments: [], project: { title: 'Đồ án thử nghiệm' },
    team: null, semester: null, period: null, profile: null, workflowContext: state.workflowContext,
    error: state.error, refreshAll: state.refresh,
  }),
}))

afterEach(() => { cleanup(); vi.resetAllMocks(); state.error = null; state.journeyState = 'ACTIVE'; state.workflowContext = null })

function Location() { return <output data-testid="location">{useLocation().pathname}</output> }

describe('StudentJourneyHero', () => {
  it('opens the real milestone list without a hardcoded milestone identifier', () => {
    render(<MemoryRouter><StudentJourneyHero /><Location /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: /Xem mốc và công việc/ }))
    expect(screen.getByTestId('location').textContent).toBe('/project/milestones')
  })

  it('keeps the permission guidance intact and retries only on an explicit click', () => {
    state.error = 'Bạn chưa được phép xem thông tin nhóm hoặc đồ án. Hãy kiểm tra hồ sơ học vụ hoặc liên hệ cán bộ bộ môn.'
    render(<MemoryRouter><StudentJourneyHero /></MemoryRouter>)
    expect(screen.getByText(state.error)).toBeDefined()
    expect(screen.queryByText(/kiểm tra kết nối/)).toBeNull()
    expect(state.refresh).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Thử tải lại/ }))
    expect(state.refresh).toHaveBeenCalledTimes(1)
  })

  it('shows distinct badges and routes for FINAL_SUBMISSION and COMPLETED instead of ACTIVE', () => {
    state.journeyState = 'FINAL_SUBMISSION'
    const view = render(<MemoryRouter><StudentJourneyHero /><Location /></MemoryRouter>)
    expect(screen.getByText('Giai đoạn Bàn giao cuối kỳ')).toBeTruthy()
    expect(screen.queryByText(/Đang hoạt động/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Mở bàn giao cuối kỳ/ }))
    expect(screen.getByTestId('location').textContent).toBe('/project/final-submission')

    state.journeyState = 'COMPLETED'
    view.rerender(<MemoryRouter><StudentJourneyHero /><Location /></MemoryRouter>)
    expect(screen.getByText('Đã hoàn thành đồ án')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Xem kết quả đồ án/ }))
    expect(screen.getByTestId('location').textContent).toBe('/project/result')
  })

  it('links directly to proposal edit and review status when REVISION_REQUIRED', () => {
    state.journeyState = 'REVISION_REQUIRED'
    render(<MemoryRouter><StudentJourneyHero /><Location /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: /Chỉnh sửa & Nộp lại ngay/ }))
    expect(screen.getByTestId('location').textContent).toBe('/project/edit')
    fireEvent.click(screen.getByRole('button', { name: /Xem tiến trình thẩm định/ }))
    expect(screen.getByTestId('location').textContent).toBe('/project/status')
  })

  it('uses plain Vietnamese wording for TEAM_FORMING state', () => {
    state.journeyState = 'TEAM_FORMING'
    render(<MemoryRouter><StudentJourneyHero /></MemoryRouter>)
    expect(screen.getByText(/đang hoàn thiện thành viên/)).toBeTruthy()
    expect(screen.queryByText(/kiện toàn/i)).toBeNull()
  })

  it('shows clear academic profile verification guidance when ACADEMIC_PROFILE_NOT_VERIFIED', () => {
    state.journeyState = 'NO_TEAM'
    state.workflowContext = { academic: { issues: ['ACADEMIC_PROFILE_NOT_VERIFIED'] } }
    render(<MemoryRouter><StudentJourneyHero /><Location /></MemoryRouter>)
    expect(screen.getByText('Chờ xác minh hồ sơ học vụ')).toBeTruthy()
    expect(screen.getByText(/đang chờ Khoa \/ Bộ môn xác minh/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Xem hồ sơ cá nhân/ }))
    expect(screen.getByTestId('location').textContent).toBe('/profile')
  })

  it('replaces the primary CTA with Cập nhật biên nhận EduNext for leader when needsEdunextReceipt is true and renders passed gate KPI', () => {
    state.journeyState = 'FINAL_SUBMISSION'
    render(
      <MemoryRouter>
        <StudentJourneyHero
          needsEdunextReceipt
          canUpdateEdunextReceipt
          kpiMetrics={{
            taskProgress: 91,
            academicProgress: 100,
            currentGateCode: 'G3',
            isCurrentGatePassed: true,
            acceptedRequirements: 7,
            totalRequirements: 7,
          }}
        />
        <Location />
      </MemoryRouter>,
    )
    expect(screen.getByText('91%')).toBeTruthy()
    expect(screen.getByText('100%')).toBeTruthy()
    expect(screen.getByText('7/7')).toBeTruthy()
    expect(screen.getByText('Đạt Chặng G3')).toBeTruthy()
    const actionStrip = screen.getByRole('region', { name: 'Bước chốt điều kiện bảo vệ' })
    expect(actionStrip.textContent).toContain('Chưa cập nhật biên nhận EduNext:')
    expect(actionStrip.textContent).toContain('Ghi nhận mã biên nhận nộp bài trên cổng EduNext')
    fireEvent.click(screen.getByRole('button', { name: /Cập nhật biên nhận EduNext/ }))
    expect(screen.getByTestId('location').textContent).toBe('/project/final-handover')
  })

  it('shows non-leader EduNext reminder inside the Hero Footer Action Strip without leader update CTA', () => {
    state.journeyState = 'FINAL_SUBMISSION'
    render(
      <MemoryRouter>
        <StudentJourneyHero needsEdunextReceipt canUpdateEdunextReceipt={false} />
        <Location />
      </MemoryRouter>,
    )
    const actionStrip = screen.getByRole('region', { name: 'Bước chốt điều kiện bảo vệ' })
    expect(actionStrip.textContent).toContain('Nhắc Trưởng nhóm cập nhật mã biên nhận EduNext')
    expect(screen.queryByRole('button', { name: /Cập nhật biên nhận EduNext/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Xem trạng thái bàn giao/ }))
    expect(screen.getByTestId('location').textContent).toBe('/project/final-handover')
  })
})
