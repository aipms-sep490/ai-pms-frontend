import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { AssistantMascot } from './AssistantMascot'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('AssistantMascot (Octo-AI Playful Motion)', () => {
  it('renders floating sonar ring and ocean bubbles for the FAB variant', () => {
    const { container } = render(<AssistantMascot variant="fab" />)
    expect(container.querySelector('.assistant-octo-sonar')).toBeTruthy()
    expect(container.querySelectorAll('.assistant-octo-bubble')).toHaveLength(3)
    const img = container.querySelector('img.assistant-mascot--fab') as HTMLImageElement
    expect(img.getAttribute('src')).toBe('/aipms-bot-avatar.png')
  })

  it('renders orbiting FPT tri-color dots in typing thinking mood', () => {
    const { container } = render(<AssistantMascot variant="typing" mood="thinking" />)
    expect(container.querySelector('.assistant-mascot-stage.is-mood-thinking')).toBeTruthy()
    expect(container.querySelector('.assistant-octo-orbit-dot--blue')).toBeTruthy()
    expect(container.querySelector('.assistant-octo-orbit-dot--orange')).toBeTruthy()
    expect(container.querySelector('.assistant-octo-orbit-dot--green')).toBeTruthy()
  })

  it('triggers playful poke-cheer sparkle burst and rotating quips on interactive welcome stage', () => {
    vi.useFakeTimers()
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(0)
      return 1
    })

    const { container } = render(<AssistantMascot variant="welcome" interactive />)
    const stage = container.querySelector('.assistant-mascot-stage--welcome') as HTMLElement
    expect(container.querySelector('.assistant-octo-shadow')).toBeTruthy()
    expect(container.querySelectorAll('.assistant-octo-twinkle')).toHaveLength(3)
    expect(container.querySelector('.assistant-octo-quip')).toBeNull()

    fireEvent.click(stage)
    expect(container.querySelector('.assistant-octo-burst')).toBeTruthy()
    expect(container.querySelector('.assistant-octo-quip')?.textContent).toBe('Sẵn sàng đa nhiệm cùng bạn!')

    fireEvent.click(stage)
    expect(container.querySelector('.assistant-octo-quip')?.textContent).toBe('Gửi PDF hay ảnh mình đọc giúp nhé!')

    act(() => {
      vi.advanceTimersByTime(3000)
    })
    expect(container.querySelector('.assistant-octo-burst')).toBeNull()
    expect(container.querySelector('.assistant-octo-quip')).toBeNull()
    vi.unstubAllGlobals()
  })

  it('ignores clicks when non-interactive and reflects celebrate/oops badge moods', () => {
    const { container, rerender } = render(<AssistantMascot variant="badge" mood="celebrate" />)
    const stage = container.querySelector('.assistant-mascot-stage--badge') as HTMLElement
    expect(stage.className).toContain('is-mood-celebrate')

    fireEvent.click(stage)
    expect(container.querySelector('.assistant-octo-burst')).toBeNull()

    rerender(<AssistantMascot variant="badge" mood="oops" />)
    expect(container.querySelector('.assistant-mascot-stage--badge.is-mood-oops')).toBeTruthy()
  })
})
