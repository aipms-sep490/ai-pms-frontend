import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { RedirectPreserveQuery, buildPreservedRedirectTarget } from './RedirectPreserveQuery'

function DestinationProbe() {
  const loc = useLocation()
  return (
    <div>
      <output aria-label="pathname">{loc.pathname}</output>
      <output aria-label="search">{loc.search}</output>
      <output aria-label="hash">{loc.hash}</output>
      <output aria-label="state">{JSON.stringify(loc.state ?? null)}</output>
    </div>
  )
}

afterEach(cleanup)

describe('RedirectPreserveQuery', () => {
  it.each([
    ['/supervisor/workspace?tab=requests&requestId=42#top', '/lecturer/projects', '/lecturer/projects', '?tab=requests&requestId=42', '#top'],
    ['/review/gate-assignments?assignmentId=18', '/lecturer/stage-reviews', '/lecturer/stage-reviews', '?assignmentId=18', ''],
    ['/project/overview?openDoc=9&annotationId=77#ann-77', '/project/home', '/project/home', '?openDoc=9&annotationId=77', '#ann-77'],
    ['/project/timeline?taskDetail=55', '/project/stages', '/project/stages', '?taskDetail=55', ''],
  ])('preserves query params and hash when redirecting %s -> %s', (initialEntry, to, expectedPath, expectedSearch, expectedHash) => {
    render(
      <MemoryRouter initialEntries={[{ pathname: initialEntry.split(/[?#]/)[0], search: initialEntry.includes('?') ? `?${initialEntry.split('?')[1].split('#')[0]}` : '', hash: initialEntry.includes('#') ? `#${initialEntry.split('#')[1]}` : '', state: { source: 'notif' } }]}>
        <Routes>
          <Route path={initialEntry.split(/[?#]/)[0]} element={<RedirectPreserveQuery to={to} />} />
          <Route path={expectedPath} element={<DestinationProbe />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByLabelText('pathname').textContent).toBe(expectedPath)
    expect(screen.getByLabelText('search').textContent).toBe(expectedSearch)
    expect(screen.getByLabelText('hash').textContent).toBe(expectedHash)
    expect(screen.getByLabelText('state').textContent).toBe('{"source":"notif"}')
  })

  it('merges defaultParams without overwriting incoming query params', () => {
    expect(
      buildPreservedRedirectTarget('/lecturer/projects', '?requestId=9', '#anchor', { tab: 'requests', requestId: '1' }),
    ).toEqual({
      pathname: '/lecturer/projects',
      search: '?tab=requests&requestId=9',
      hash: '#anchor',
    })
  })
})
