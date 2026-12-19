// @ts-expect-error -- node types are intentionally absent from tsconfig.app.json
import { readFileSync } from 'node:fs'
// @ts-expect-error -- node types are intentionally absent from tsconfig.app.json
import { dirname, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const testDir = dirname(decodeURIComponent(new URL(import.meta.url).pathname).replace(/^\/(?=[A-Za-z]:)/, ''))

describe('staging build configuration (STG-00 / POL-06 / G10)', () => {
  const source: string = readFileSync(resolve(testDir, '../../scripts/build-staging.mjs'), 'utf8')

  it('enables core advisory AI suite while keeping high-risk AI, peer eval, and optional room planner disabled', () => {
    expect(source).toContain("VITE_ENABLE_AI_SUITE: 'true'")
    expect(source).toContain("VITE_ENABLE_CHAT_AI: 'true'")
    expect(source).toContain("VITE_ENABLE_MEETING_AI: 'true'")
    expect(source).toContain("VITE_ENABLE_RESULT_CORRECTION: 'true'")

    expect(source).toContain("VITE_ENABLE_SUPERVISOR_RECOMMENDATION: 'false'")
    expect(source).toContain("VITE_ENABLE_HIGH_RISK_AI: 'false'")
    expect(source).toContain("VITE_ENABLE_ROOM_PLANNER: 'false'")
    expect(source).toContain("VITE_ENABLE_PEER_EVAL: 'false'")
    expect(source).toContain("VITE_ENABLE_WORKFLOW_PREVIEW: 'false'")
  })

  it('always emits dist/deployment.json manifest for staging verification and auto-deploy guard', () => {
    expect(source).toContain("writeFileSync('dist/deployment.json'")
  })
})
