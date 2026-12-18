import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DatePicker } from './DatePicker'
import { DateTimePicker } from './DateTimePicker'
import { TimePicker } from './TimePicker'

// Fixed real-time Vietnam clock: 2026-12-19 14:30 Asia/Ho_Chi_Minh (07:30 UTC)
const FIXED_UTC = new Date('2026-12-19T07:30:00.000Z')

describe('Vietnamese DatePicker / DateTimePicker / TimePicker', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(FIXED_UTC)
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('renders Vietnamese month/weekday headers, dd/MM/yyyy display, and closes on Escape & outside click', () => {
    const onChange = vi.fn()
    render(
      <div>
        <button type="button">Outside</button>
        <label>
          Ngày bắt đầu
          <DatePicker value="2026-12-20" onChange={onChange} />
        </label>
      </div>,
    )

    // Displays Vietnamese dd/MM/yyyy while keeping ISO value on labeled input
    expect(screen.getByText('20/12/2026')).toBeDefined()
    const input = screen.getByLabelText('Ngày bắt đầu') as HTMLInputElement
    expect(input.value).toBe('2026-12-20')

    // Open portal popover
    fireEvent.click(input)
    const dialog = screen.getByRole('dialog')
    expect(dialog.parentElement).toBe(document.body)
    expect(screen.getByText('Tháng 12, 2026')).toBeDefined()
    for (const wd of ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']) {
      expect(screen.getByText(wd)).toBeDefined()
    }

    // Select a day -> emits ISO YYYY-MM-DD and closes
    fireEvent.click(screen.getByRole('button', { name: /25\/12\/2026/ }))
    expect(onChange).toHaveBeenCalledWith('2026-12-25')
    expect(screen.queryByRole('dialog')).toBeNull()

    // Reopen and close with Escape
    fireEvent.click(input)
    expect(screen.getByRole('dialog')).toBeDefined()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()

    // Reopen and close on outside click
    fireEvent.click(input)
    expect(screen.getByRole('dialog')).toBeDefined()
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Outside' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('enforces real-time VN disablePast on DatePicker (disables past calendar days and rejects past input)', () => {
    const onChange = vi.fn()
    render(<DatePicker aria-label="Hạn nộp" disablePast onChange={onChange} />)

    const input = screen.getByLabelText('Hạn nộp') as HTMLInputElement
    fireEvent.click(input)

    // 18/12/2026 is before today (19/12/2026 VN time) -> disabled & unclickable
    const yesterday = screen.getByRole('button', { name: /18\/12\/2026/ }) as HTMLButtonElement
    expect(yesterday.disabled).toBe(true)
    fireEvent.click(yesterday)
    expect(onChange).not.toHaveBeenCalled()

    // Today (19/12/2026) is enabled and selectable via "Hôm nay"
    const todayBtn = screen.getByRole('button', { name: 'Hôm nay' }) as HTMLButtonElement
    expect(todayBtn.disabled).toBe(false)
    fireEvent.click(todayBtn)
    expect(onChange).toHaveBeenCalledWith('2026-12-19')

    // Manual/programmatic past input is rejected with alert
    onChange.mockClear()
    fireEvent.change(input, { target: { value: '2026-12-10' } })
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toContain('quá khứ')
  })

  it('enforces min/max range bounds and supports uncontrolled FormData submission', () => {
    let submitted: Record<string, FormDataEntryValue | null> = {}
    render(
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const fd = new FormData(e.currentTarget)
          submitted = { from: fd.get('from'), to: fd.get('to') }
        }}
      >
        <DatePicker aria-label="Từ ngày" name="from" defaultValue="2026-12-10" max="2026-12-20" />
        <DatePicker aria-label="Đến ngày" name="to" defaultValue="2026-12-15" min="2026-12-10" />
        <button type="submit">Lọc</button>
      </form>,
    )

    // On "Đến ngày", dates before 2026-12-10 are disabled
    fireEvent.click(screen.getByLabelText('Đến ngày'))
    const beforeMin = screen.getByRole('button', { name: /09\/12\/2026/ }) as HTMLButtonElement
    expect(beforeMin.disabled).toBe(true)

    // Pick 2026-12-18 and submit form -> FormData carries exact ISO values
    fireEvent.click(screen.getByRole('button', { name: /18\/12\/2026/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Lọc' }))
    expect(submitted).toEqual({ from: '2026-12-10', to: '2026-12-18' })
  })

  it('enforces real-time VN hour/minute disablePast on today in DateTimePicker and formats HH:mm · dd/MM/yyyy', () => {
    const onChange = vi.fn()
    render(<DateTimePicker aria-label="Thời gian họp" value="2026-12-19T14:30" disablePast onChange={onChange} />)

    expect(screen.getByText('14:30 · 19/12/2026')).toBeDefined()
    const input = screen.getByLabelText('Thời gian họp') as HTMLInputElement
    fireEvent.click(input)

    const dialog = screen.getByRole('dialog')
    // Past day disabled
    expect((screen.getByRole('button', { name: /18\/12\/2026/ }) as HTMLButtonElement).disabled).toBe(true)
    // Past hour on today (13 < 14) disabled
    const hour13 = dialog.querySelector<HTMLButtonElement>('button[data-hour="13"]')!
    const hour14 = dialog.querySelector<HTMLButtonElement>('button[data-hour="14"]')!
    const hour15 = dialog.querySelector<HTMLButtonElement>('button[data-hour="15"]')!
    expect(hour13.disabled).toBe(true)
    expect(hour14.disabled).toBe(false)
    expect(hour15.disabled).toBe(false)

    // Past minute on current hour (29 < 30) disabled; 30 & 45 enabled
    const min29 = dialog.querySelector<HTMLButtonElement>('button[data-minute="29"]')!
    const min30 = dialog.querySelector<HTMLButtonElement>('button[data-minute="30"]')!
    const min45 = dialog.querySelector<HTMLButtonElement>('button[data-minute="45"]')!
    expect(min29.disabled).toBe(true)
    expect(min30.disabled).toBe(false)
    expect(min45.disabled).toBe(false)

    // Clicking disabled past hour/minute does not emit
    fireEvent.click(hour13)
    fireEvent.click(min29)
    expect(onChange).not.toHaveBeenCalled()

    // Clicking valid future minute emits exact ISO YYYY-MM-DDTHH:mm
    fireEvent.click(min45)
    expect(onChange).toHaveBeenCalledWith('2026-12-19T14:45')

    // Rejects manual past datetime input
    onChange.mockClear()
    fireEvent.change(input, { target: { value: '2026-12-19T10:00' } })
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toContain('quá khứ')
  })

  it('supports TimePicker selection, Bây giờ / Xóa actions, and disablePast', () => {
    const onChange = vi.fn()
    render(<TimePicker aria-label="Giờ nộp" value="15:00" disablePast onChange={onChange} />)

    expect(screen.getByText('15:00')).toBeDefined()
    const input = screen.getByLabelText('Giờ nộp') as HTMLInputElement
    fireEvent.click(input)

    const dialog = screen.getByRole('dialog')
    expect(dialog.querySelector<HTMLButtonElement>('button[data-hour="13"]')!.disabled).toBe(true)
    expect(dialog.querySelector<HTMLButtonElement>('button[data-hour="16"]')!.disabled).toBe(false)

    fireEvent.click(dialog.querySelector<HTMLButtonElement>('button[data-hour="16"]')!)
    expect(onChange).toHaveBeenCalledWith('16:00')

    fireEvent.click(screen.getByRole('button', { name: 'Xóa' }))
    expect(onChange).toHaveBeenCalledWith('')
  })

  it('flips popover upward when trigger is near the bottom of the viewport', () => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 700 })
    const { container } = render(<DatePicker aria-label="Gần đáy" />)
    const trigger = container.querySelector('.ui-dp-trigger')!
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
      top: 620,
      bottom: 660,
      left: 100,
      right: 320,
      width: 220,
      height: 40,
      x: 100,
      y: 620,
      toJSON: () => {},
    })

    fireEvent.click(screen.getByLabelText('Gần đáy'))
    const dialog = screen.getByRole('dialog')
    expect(dialog.getAttribute('data-placement')).toBe('top')
  })

  it('portals into closest open <dialog> (never trapped behind top-layer modal) and refreshes live VN clock every 30s', () => {
    render(
      <dialog open>
        <DateTimePicker aria-label="Trong modal" value="2026-12-19T14:30" disablePast />
      </dialog>,
    )

    const input = screen.getByLabelText('Trong modal')
    fireEvent.click(input)
    const popover = screen.getByRole('dialog', { name: /Trong modal/ })
    expect(popover.parentElement?.tagName).toBe('DIALOG')
    // At 14:30 VN time, minute 30 is enabled
    expect(popover.querySelector<HTMLButtonElement>('button[data-minute="30"]')!.disabled).toBe(false)

    // Advance real time by 60s -> VN clock ticks to 14:31 -> minute 30 becomes disabled live!
    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(popover.querySelector<HTMLButtonElement>('button[data-minute="30"]')!.disabled).toBe(true)
    expect(popover.querySelector<HTMLButtonElement>('button[data-minute="31"]')!.disabled).toBe(false)
  })
})
