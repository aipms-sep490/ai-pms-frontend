import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AcademicWorkflowContext, type AcademicWorkflowContextValue } from '../../../app/context'
import { LecturerAvailabilityPage } from './LecturerAvailabilityPage'

const councilApiMocks = vi.hoisted(() => ({
  listMyAvailabilityBlocks: vi.fn(),
  addMyAvailabilityBlock: vi.fn(),
  deleteMyAvailabilityBlock: vi.fn(),
}))

const calendarApiMocks = vi.hoisted(() => ({
  getScopedCalendar: vi.fn(),
}))

vi.mock('../../../services/api/council-proposals.api', () => councilApiMocks)
vi.mock('../../../services/api/calendar.api', () => calendarApiMocks)
vi.mock('../../calendar/CalendarAttentionPage', () => ({
  CalendarAttentionPage: () => <div data-testid="mock-calendar" />,
}))

const workflowValue = {
  academic: {
    selectedSemester: { id: 60004, code: 'FA26', name: 'Học kỳ Fall 2026' },
    currentSemesters: [{ id: 60004, code: 'FA26', name: 'Học kỳ Fall 2026' }],
    departments: [],
    majors: [],
    periods: [],
  },
} as unknown as AcademicWorkflowContextValue

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

describe('LecturerAvailabilityPage (T22 V5.2)', () => {
  it('uses noValidate with crisp Vietnamese inline field validation', async () => {
    councilApiMocks.listMyAvailabilityBlocks.mockResolvedValue([])
    calendarApiMocks.getScopedCalendar.mockResolvedValue({ items: [], hasMore: false, complete: true })

    const { container } = render(
      <MemoryRouter>
        <AcademicWorkflowContext.Provider value={workflowValue}>
          <LecturerAvailabilityPage />
        </AcademicWorkflowContext.Provider>
      </MemoryRouter>,
    )

    const form = container.querySelector('form')
    expect(form?.hasAttribute('novalidate')).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Thêm lịch bận' }))

    expect(await screen.findByText('Vui lòng chọn thời gian bắt đầu.')).toBeTruthy()
    expect(screen.getByText('Vui lòng chọn thời gian kết thúc.')).toBeTruthy()
    expect(councilApiMocks.addMyAvailabilityBlock).not.toHaveBeenCalled()
  })

  it('supports Weekly Repeat across weekdays and warns when a slot overlaps a published Stage Review Session', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-01T00:00:00Z') })
    try {
    councilApiMocks.listMyAvailabilityBlocks.mockResolvedValue([
      {
        id: 1,
        lecturerUserId: 10,
        academicSemesterId: 60004,
        startAt: '2026-10-12T08:00:00+07:00',
        endAt: '2026-10-12T10:00:00+07:00',
        reason: 'Lịch giảng sáng thứ 2',
      },
    ])
    calendarApiMocks.getScopedCalendar.mockResolvedValue({
      items: [
        {
          sourceType: 'STAGE_REVIEW_SESSION',
          sourceId: 501,
          projectId: 25,
          projectCode: 'SEP-25',
          title: 'Phiên đánh giá Chặng 2 — SEP-25',
          startAt: '2026-10-12T08:30:00+07:00',
          endAt: '2026-10-12T09:15:00+07:00',
          status: 'PUBLISHED',
        },
      ],
      hasMore: false,
      complete: true,
    })
    let seq = 10
    councilApiMocks.addMyAvailabilityBlock.mockImplementation(async (input: { startAt: string; endAt: string; reason?: string | null }) => ({
      id: ++seq,
      lecturerUserId: 10,
      academicSemesterId: 60004,
      startAt: input.startAt,
      endAt: input.endAt,
      reason: input.reason ?? null,
    }))

    render(
      <MemoryRouter>
        <AcademicWorkflowContext.Provider value={workflowValue}>
          <LecturerAvailabilityPage />
        </AcademicWorkflowContext.Provider>
      </MemoryRouter>,
    )

    // Existing row overlapping published Stage Review Session gets warning badge
    expect(await screen.findByText('Trùng Phiên đánh giá Chặng')).toBeTruthy()

    // Enter a slot overlapping the published session and enable Weekly Repeat for 2 Mondays (Oct 12 & Oct 19, 2026)
    fireEvent.change(screen.getByLabelText(/Thời gian bắt đầu/), { target: { value: '2026-10-12T08:00' } })
    fireEvent.change(screen.getByLabelText(/Thời gian kết thúc/), { target: { value: '2026-10-12T09:30' } })
    expect(await screen.findByText(/Cảnh báo trùng Phiên đánh giá Chặng đã công bố/i)).toBeTruthy()

    fireEvent.click(screen.getByLabelText(/Lặp hàng tuần/))
    fireEvent.change(screen.getByLabelText(/Lặp đến hết ngày/), { target: { value: '2026-10-19' } })

    fireEvent.click(screen.getByRole('button', { name: /Thêm 2 lịch bận/ }))

    await waitFor(() => expect(councilApiMocks.addMyAvailabilityBlock).toHaveBeenCalledTimes(2))
    expect(await screen.findByText(/Đã thêm 2 khung giờ bận lặp hàng tuần/i)).toBeTruthy()
    } finally {
      vi.useRealTimers()
    }
  })

  it('rejects adding an availability block in the past (VN time)', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-19T07:30:00Z') })
    try {
      councilApiMocks.listMyAvailabilityBlocks.mockResolvedValue([])
      calendarApiMocks.getScopedCalendar.mockResolvedValue({
        scope: 'USER',
        items: [],
        hasMore: false,
        complete: true,
      })
      render(
        <MemoryRouter>
          <AcademicWorkflowContext.Provider value={workflowValue}>
            <LecturerAvailabilityPage />
          </AcademicWorkflowContext.Provider>
        </MemoryRouter>,
      )

      fireEvent.change(screen.getByLabelText(/Thời gian bắt đầu/), { target: { value: '2026-12-18T08:00' } })
      fireEvent.change(screen.getByLabelText(/Thời gian kết thúc/), { target: { value: '2026-12-18T10:00' } })
      fireEvent.click(screen.getByRole('button', { name: /Thêm lịch bận/ }))

      expect(await screen.findByText(/Không thể đăng ký khung lịch bận trong quá khứ/i)).toBeTruthy()
      expect(councilApiMocks.addMyAvailabilityBlock).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})
