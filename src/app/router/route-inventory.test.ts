// @ts-expect-error -- node types are intentionally absent from tsconfig.app.json
import { readFileSync, existsSync } from 'node:fs'
// @ts-expect-error -- node types are intentionally absent from tsconfig.app.json
import { dirname, resolve } from 'node:path'
import { describe, it, expect } from 'vitest'

describe('Route Census & Inventory Integrity (V5.2)', () => {
  const currentDir = dirname(decodeURIComponent(new URL(import.meta.url).pathname).replace(/^\/(?=[A-Za-z]:)/, ''))
  const rootDir = resolve(currentDir, '../../..')
  const csvPath = resolve(rootDir, 'docs/uiux/ROUTE_CENSUS.csv')
  const mdPath = resolve(rootDir, 'docs/uiux/ROUTE_INVENTORY.generated.md')
  const matrixPath = resolve(rootDir, 'docs/uiux/ROUTE_TEST_MATRIX.md')

  it('generates all 3 route artifacts', () => {
    expect(existsSync(csvPath)).toBe(true)
    expect(existsSync(mdPath)).toBe(true)
    expect(existsSync(matrixPath)).toBe(true)
  })

  it('registers all 5 Dev 1 V5.2 pages and excludes 410 Gone routes', () => {
    const csvContent = readFileSync(csvPath, 'utf8')
    expect(csvContent).toContain('"/project/peer-contribution"')
    expect(csvContent).toContain('"/department/students"')
    expect(csvContent).toContain('"/department/student-operations"')
    expect(csvContent).toContain('"/department/academic-setup"')
    expect(csvContent).toContain('"/department/stage-reviews"')
    expect(csvContent).toContain('"/department/council-proposals"')
    expect(csvContent).not.toContain('"/project/cold-reports"')
    expect(csvContent).not.toContain('"/department/cold-templates"')
    expect(csvContent).not.toContain('"/evaluator/workspace"')
    expect(csvContent).not.toContain('"/campus-map"')
  })

  it('maps /admin/users without false feature flags', () => {
    const csvContent = readFileSync(csvPath, 'utf8')
    const lines = csvContent.split('\n')
    const adminUsersLine = lines.find((l: string) => l.includes('"/admin/users"'))
    expect(adminUsersLine).toBeDefined()
    expect(adminUsersLine).toContain('"admin"')
    expect(adminUsersLine).toContain('"None"')
  })
})
