import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BulkReportingCycleGeneratorModal } from './BulkReportingCycleGeneratorModal'

const reportMocks = vi.hoisted(() => ({
  generateReportingCycles: vi.fn(),
  getPeriodReportingCycleTemplate: vi.fn(),
  savePeriodReportingCycleTemplate: vi.fn(),
}))

vi.mock('../../services/api/progress-reports.api', () => reportMocks)

beforeEach(() => {
  vi.clearAllMocks()
  reportMocks.getPeriodReportingCycleTemplate.mockResolvedValue({
    hasExecutionPeriod: true,
    projectPeriodId: 50,
    projectPeriodName: 'Đợt thực hiện FA26',
    periodStartAt: '2026-11-29T00:00:00Z',
    periodEndAt: '2026-12-19T16:59:00Z',
    departmentId: 1,
    configured: false,
    template: null,
    activeProjectCount: 4,
    projectsWithCyclesCount: 1,
  })
  reportMocks.generateReportingCycles.mockResolvedValue({
    projectPeriodId: 50,
    cadence: 'WEEKLY',
    latePolicy: 'FLAG',
    dryRun: true,
    projectsProcessed: 4,
    cyclesCreated: 12,
    cyclesSkipped: 1,
    slots: [
      {
        periodStart: '2026-11-28T17:00:00Z',
        periodEnd: '2026-12-05T16:59:00Z',
        deadline: '2026-12-05T16:59:00Z',
        adjustedForHolidayOrWeekend: false,
      },
    ],
  })
  reportMocks.savePeriodReportingCycleTemplate.mockResolvedValue({
    template: {
      id: 7,
      projectPeriodId: 50,
      departmentId: 1,
      cadence: 'WEEKLY',
      reportDayOfWeek: 6,
      deadlineTimeVn: '23:59',
      latePolicy: 'FLAG',
      deadlineOffsetDays: 0,
      adjustForHolidayOrWeekend: false,
      autoApplyOnActivation: true,
      isActive: true,
      createdAt: '2026-12-05T09:00:00Z',
      updatedAt: '2026-12-05T09:00:00Z',
      concurrencyToken: 'tok-1',
    },
    appliedResult: {
      projectPeriodId: 50,
      cadence: 'WEEKLY',
      latePolicy: 'FLAG',
      dryRun: false,
      projectsProcessed: 4,
      cyclesCreated: 12,
      cyclesSkipped: 1,
      slots: [
        {
          periodStart: '2026-11-28T17:00:00Z',
          periodEnd: '2026-12-05T16:59:00Z',
          deadline: '2026-12-05T16:59:00Z',
          adjustedForHolidayOrWeekend: false,
        },
      ],
    },
  })
})

afterEach(cleanup)

describe('BulkReportingCycleGeneratorModal', () => {
  it('defaults to Saturday 23:59 weekly template, previews dry-run, and saves + applies to all active projects', async () => {
    const onGenerated = vi.fn()
    render(
      <BulkReportingCycleGeneratorModal
        open
        periodId={50}
        periodName="Đợt thực hiện FA26"
        onClose={vi.fn()}
        onGenerated={onGenerated}
      />,
    )

    expect(await screen.findByText(/4 nhóm đang hoạt động/)).toBeTruthy()
    expect((screen.getByLabelText('Thứ chốt kỳ và nộp báo cáo') as HTMLSelectElement).value).toBe('6')
    expect((screen.getByLabelText('Giờ hạn nộp theo giờ Việt Nam') as HTMLInputElement).value).toBe('23:59')

    fireEvent.click(screen.getByRole('button', { name: 'Xem trước lịch (Dry-run)' }))
    await waitFor(() =>
      expect(reportMocks.generateReportingCycles).toHaveBeenCalledWith(50, {
        cadence: 'WEEKLY',
        latePolicy: 'FLAG',
        deadlineOffsetDays: 0,
        dryRun: true,
        reportDayOfWeek: 6,
        deadlineTimeVn: '23:59',
        adjustForHolidayOrWeekend: false,
      }),
    )
    expect(await screen.findByText(/Xem trước lịch dự kiến/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Lưu mẫu & áp dụng toàn Khoa' }))
    await waitFor(() =>
      expect(reportMocks.savePeriodReportingCycleTemplate).toHaveBeenCalledWith(50, {
        cadence: 'WEEKLY',
        reportDayOfWeek: 6,
        deadlineTimeVn: '23:59',
        latePolicy: 'FLAG',
        deadlineOffsetDays: 0,
        adjustForHolidayOrWeekend: false,
        autoApplyOnActivation: true,
        isActive: true,
        applyToActiveProjects: true,
      }),
    )
    expect(await screen.findByText(/Đã lưu mẫu chung và áp dụng cho 4 đồ án đang hoạt động/)).toBeTruthy()
    expect(onGenerated).toHaveBeenCalledTimes(1)
  })
})
