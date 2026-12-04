import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { BrandLogo } from './BrandLogo'

afterEach(cleanup)

describe('BrandLogo', () => {
  it('renders the transparent cropped AIPMS logo image without clipping hacks', () => {
    render(<BrandLogo className="custom-logo" />)
    const img = screen.getByRole('img', { name: 'AIPMS' }) as HTMLImageElement
    expect(img.tagName).toBe('IMG')
    expect(img.getAttribute('src')).toBe('/aipms-logo.png')
    expect(img.getAttribute('width')).toBe('146')
    expect(img.getAttribute('height')).toBe('33')
    expect(img.className).toContain('aipms-brand-logo')
    expect(img.className).toContain('custom-logo')
  })
})
