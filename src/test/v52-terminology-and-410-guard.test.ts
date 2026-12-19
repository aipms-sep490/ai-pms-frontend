// Uses the same disk-reading technique as design-tokens.test.ts so Windows/POSIX paths
// and CSS/TS/TSX sources are always scanned reliably.
// @ts-expect-error -- node types are intentionally absent from tsconfig.app.json
import { readFileSync } from 'node:fs'
// @ts-expect-error -- node types are intentionally absent from tsconfig.app.json
import { dirname, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const testDir = dirname(decodeURIComponent(new URL(import.meta.url).pathname).replace(/^\/(?=[A-Za-z]:)/, ''))

const rawModules = {
  ...import.meta.glob(
    [
      '../**/*.{ts,tsx,css}',
      '!../**/*.test.{ts,tsx}',
      '!../**/*.spec.{ts,tsx}',
      '!../test/**',
      '!../__tests__/**',
    ],
    { query: '?raw', import: 'default', eager: true },
  ),
} as Record<string, string>

for (const [relPath, content] of Object.entries(rawModules)) {
  if (!content) rawModules[relPath] = readFileSync(resolve(testDir, relPath), 'utf8')
}

const productionSources = Object.entries(rawModules).map(([relPath, text]) => [relPath.replaceAll('\\', '/'), text] as const)

/**
 * Legacy API/unmounted declaration files still referenced by legacy unit/contract tests.
 * No other production file may reference removed 410 endpoints, and ZERO production files
 * may import or invoke any deprecated 410 functions from these files.
 */
const FROZEN_LEGACY_410_DECLARATION_FILES = new Set([
  '../services/api/cold.api.ts',
  '../services/api/evaluations.api.ts',
  '../features/ai-suite/ai-suite-api.ts',
  '../features/ai-suite/DefenseMockPanel.tsx',
  '../features/review-gates/api/project-checklists-api.ts',
  '../features/evaluations/project-evaluation-paths.ts',
])

function findOffenders(pattern: RegExp, allowFiles?: ReadonlySet<string>): string[] {
  return productionSources
    .filter(([relPath, text]) => !allowFiles?.has(relPath) && pattern.test(text))
    .map(([relPath]) => relPath)
    .sort()
}

describe('T30 CI Static Guard: V5.2 Terminology, Dead Paths & 410 Endpoint Purge', () => {
  it('scans all production sources without empty reads', () => {
    expect(productionSources.length).toBeGreaterThan(150)
    expect(productionSources.filter(([, text]) => !text)).toEqual([])
  })

  it.each([
    ['dead /mentor-notes path', /\/mentor-notes\b/],
    ['banned V4 string "Chấm điểm 80%"', /Chấm điểm 80%/i],
    ['banned V4 string "Cả 5 mũ"', /Cả 5 mũ/i],
    ['banned V4 string "Phản biện Gate"', /Phản biện Gate/i],
    ['banned V4 string "hồ sơ chấm nguội"', /hồ sơ chấm nguội/i],
    ['banned V4 string "3 cổng kiểm duyệt"', /3 cổng kiểm duyệt/i],
    ['banned V4 string "khóa cưỡng chế"', /khóa cưỡng chế/i],
    ['banned V4 string "Leader Bar"', /Leader Bar/i],
    ['banned V4 string "My Focus"', /My Focus/i],
    ['retired V4 heading "Tài liệu mẫu theo ngành"', /Tài liệu mẫu theo ngành/i],
  ])('has zero production references to %s', (_label, pattern) => {
    expect(findOffenders(pattern)).toEqual([])
  })

  it('never leaks raw technical strings (readinessPercent, is_integration, WAIVED_WITHDRAWN) in UI components or JSX', () => {
    // 1. readinessPercent must NEVER appear in any .tsx or .css file (only optional DTO wire types)
    const readinessAllow = new Set([
      '../features/ai/ai-api.ts',
      '../features/deliverables/deliverable-types.ts',
    ])
    expect(findOffenders(/\breadinessPercent\b/, readinessAllow)).toEqual([])

    // 2. is_integration must NEVER appear outside backend DTO snake_case fallback & defensive UI sanitizer
    const isIntegrationAllow = new Set([
      '../services/api/external-portals.api.ts',
      '../features/student-collaboration/StudentReferenceRubricsPage.tsx',
    ])
    expect(findOffenders(/\bis_integration\b/, isIntegrationAllow)).toEqual([])
    const jsxRawIsIntegration = productionSources
      .filter(([relPath, text]) => relPath.endsWith('.tsx') && /(?<![=-])>[^<>{}='"]*is_integration/i.test(text))
      .map(([relPath]) => relPath)
    expect(jsxRawIsIntegration).toEqual([])

    // 3. WAIVED_WITHDRAWN must NEVER be rendered raw in JSX; allowed only in backend wire-enum / Vietnamese label mapping
    const waivedAllow = new Set([
      '../components/ui/display-label.ts',
      '../features/review-gates/types/review-gates.types.ts',
      '../features/review-gates/components/AssignedReviewQueue.tsx',
      '../features/review-gates/components/StudentReviewTimeline.tsx',
    ])
    expect(findOffenders(/\bWAIVED_WITHDRAWN\b/, waivedAllow)).toEqual([])
    const jsxRawWaived = productionSources
      .filter(([relPath, text]) => relPath.endsWith('.tsx') && /(?<![=-])>[^<>{}='"]*WAIVED_WITHDRAWN/.test(text))
      .map(([relPath]) => relPath)
    expect(jsxRawWaived).toEqual([])
  })

  it('has zero /evaluator/ navigation links outside intended-destination rejection guard', () => {
    const allowed = new Set(['../features/auth/utils/intended-destination.ts'])
    expect(findOffenders(/\/evaluator\//, allowed)).toEqual([])
  })

  it.each([
    ['410 endpoint evaluation-schemes', /evaluation-schemes/],
    ['410 endpoint individual-process-scores', /individual-process-scores/],
    ['410 endpoint reviewer-score', /reviewer-score/],
    ['410 endpoint session-script-draft', /session-script-draft/],
    ['410 endpoint /cold/', /\/cold\//],
  ])('has zero active production references to %s outside frozen legacy declarations', (_label, pattern) => {
    expect(findOffenders(pattern, FROZEN_LEGACY_410_DECLARATION_FILES)).toEqual([])
  })

  it('never imports or invokes any deprecated 410 API wrapper or unmounted V4 panel from active production code', () => {
    const deprecatedSymbols = new RegExp(
      '\\b(?:' +
        [
          'getEvaluationSchemes',
          'createEvaluationScheme',
          'bulkApplyEvaluationSchemes',
          'updateEvaluationScheme',
          'publishEvaluationScheme',
          'createEvaluationSchemeVersion',
          'deleteEvaluationScheme',
          'getIndividualProcessScores',
          'saveIndividualProcessScore',
          'submitIndividualProcessScore',
          'batchSaveIndividualProcessScores',
          'submitGateIndividualProcessScores',
          'submitChecklistReviewerScore',
          'generateGateScriptDraft',
          'suggestEvaluationScheme',
          'getColdChecklist',
          'applyColdChecklist',
          'getColdProgress',
          'lockColdChecklist',
          'updateColdDeadline',
          'GateScriptAiPanel',
          'DefenseMockPanel',
          'projectEvaluationPaths',
        ].join('|') +
        ')\\b|cold\\.api|project-evaluation-paths',
    )
    expect(findOffenders(deprecatedSymbols, FROZEN_LEGACY_410_DECLARATION_FILES)).toEqual([])
  })
})
