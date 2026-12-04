import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UndoableToast } from './ExecutionControls'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('ExecutionControls (UndoableToast)', () => {
  it('triggers Undo callback within 5s toast window and hides the toast', () => {
    const onUndo = vi.fn()
    render(<UndoableToast message="Đã xóa công việc tạm." onUndo={onUndo} />)

    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tác (5s)' }))
    expect(onUndo).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('auto-expires after durationMs and invokes onExpire without triggering Undo', () => {
    vi.useFakeTimers()
    const onUndo = vi.fn()
    const onExpire = vi.fn()
    render(<UndoableToast message="Đã xóa công việc tạm." durationMs={3000} onUndo={onUndo} onExpire={onExpire} />)

    expect(screen.getByRole('status')).toBeTruthy()
    act(() => {
      vi.advanceTimersByTime(3000)
    })

    expect(onExpire).toHaveBeenCalledTimes(1)
    expect(onUndo).not.toHaveBeenCalled()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('does not reset the timer when an inline onExpire prop changes across re-renders and uses centered modal z-index positioning', () => {
    vi.useFakeTimers()
    const onUndo = vi.fn()
    const firstExpire = vi.fn()
    const secondExpire = vi.fn()

    const { rerender } = render(<UndoableToast message="Đã xóa" durationMs={5000} onUndo={onUndo} onExpire={firstExpire} />)
    const toast = screen.getByRole('status')
    expect(toast.className).toContain('left-1/2')
    expect(toast.className).toContain('z-[var(--z-index-modal)]')

    act(() => { vi.advanceTimersByTime(3000) })
    rerender(<UndoableToast message="Đã xóa" durationMs={5000} onUndo={onUndo} onExpire={secondExpire} />)
    act(() => { vi.advanceTimersByTime(2000) })

    expect(firstExpire).not.toHaveBeenCalled()
    expect(secondExpire).toHaveBeenCalledTimes(1)
  })
})
