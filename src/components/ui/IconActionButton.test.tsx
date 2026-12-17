import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { IconActionButton } from './IconActionButton'

afterEach(() => {
  cleanup()
})

describe('IconActionButton', () => {
  it('exposes accessible Vietnamese label and tooltip without rendering visible button text', () => {
    const onClick = vi.fn()
    render(<IconActionButton icon="visibility" label="Xem trước" onClick={onClick} />)

    const button = screen.getByRole('button', { name: 'Xem trước' })
    expect(button.getAttribute('title')).toBe('Xem trước')
    expect(button.querySelector('.material-symbols-outlined')?.getAttribute('aria-hidden')).toBe('true')

    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('renders badgeCount pill and supports link mode', () => {
    render(
      <MemoryRouter>
        <IconActionButton icon="chat_bubble" label="Xem góp ý" badgeCount={3} to="/project/files" />
      </MemoryRouter>,
    )

    const link = screen.getByRole('link', { name: 'Xem góp ý' })
    expect(link.getAttribute('href')).toBe('/project/files')
    expect(link.textContent).toContain('3')
  })
})
