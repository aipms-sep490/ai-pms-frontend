import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { ChatMascot } from './ChatMascot'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('ChatMascot (F-Froggy C4)', () => {
  it('renders the green frog avatar and sonar ring only when unread messages exist', () => {
    const { container, rerender } = render(<ChatMascot variant="fab" hasUnread={false} />)
    const img = container.querySelector('img.chat-mascot--fab') as HTMLImageElement
    expect(img.getAttribute('src')).toBe('/aipms-chat-froggy.png')
    expect(container.querySelector('.chat-froggy-sonar')).toBeNull()
    expect(container.querySelectorAll('.chat-froggy-drop')).toHaveLength(3)

    rerender(<ChatMascot variant="fab" hasUnread />)
    expect(container.querySelector('.chat-froggy-sonar')).toBeTruthy()
  })

  it('triggers playful hop and tri-color sparkle burst when clicking an interactive header mascot', () => {
    vi.useFakeTimers()
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(0)
      return 1
    })

    const { container } = render(<ChatMascot variant="header" interactive />)
    const stage = container.querySelector('.chat-mascot-stage--header') as HTMLElement
    expect(container.querySelector('.chat-froggy-burst')).toBeNull()

    fireEvent.click(stage)
    expect(container.querySelector('.chat-froggy-burst')).toBeTruthy()
    expect(container.querySelectorAll('.chat-froggy-spark')).toHaveLength(3)

    act(() => {
      vi.advanceTimersByTime(700)
    })
    expect(container.querySelector('.chat-froggy-burst')).toBeNull()
    vi.unstubAllGlobals()
  })
})
