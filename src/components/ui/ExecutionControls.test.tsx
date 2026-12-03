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
})
