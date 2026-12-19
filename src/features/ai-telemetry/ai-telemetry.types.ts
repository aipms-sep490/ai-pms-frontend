export interface MlGlobalFeatureImportance {
  feature: string
  labelVi: string
  meanAbsShap: number
  normalizedWeight: number
}

export interface ProgressRiskModelInfo {
  isLoaded: boolean
  modelVersion: string
  featureVersion: string
  architecture: string
  augmentation: string
  trainedAtUtc: string | null
  accuracy: number | null
  macroF1: number | null
  rocAucOvr: number | null
  brierScore: number | null
  ruleBaselineMacroF1: number | null
  macroF1GainOverRule: number | null
  onnxSizeKb: number | null
  topShapFeatures: MlGlobalFeatureImportance[]
}

export interface AiTelemetryKpi {
  totalRuns: number
  completedRuns: number
  fallbackRuns: number
  insufficientEvidenceRuns: number
  failedRuns: number
  completionRate: number
  fallbackRate: number
  latencyP50Ms: number | null
  latencyP95Ms: number | null
  ratedFeedbackCount: number
  positiveFeedbackCount: number
  negativeFeedbackCount: number
  satisfactionRate: number | null
}

export interface AiVectorIndexHealth {
  publishedDocuments: number
  publishedChunks: number
  embeddedChunks: number
  coverageRate: number
  activeEmbeddingModel: string | null
  activeEmbeddingDim: number | null
}

export interface AiEmbeddingRuntimeInfo {
  modelId: string
  dimension: number
  isSemanticActive: boolean
  providerMode: string
}

export interface AiModelVersionBreakdown {
  modelVersion: string
  totalRuns: number
  completedRuns: number
  fallbackRuns: number
  insufficientEvidenceRuns: number
  completionRate: number
  latencyP50Ms: number | null
  latencyP95Ms: number | null
  positiveFeedback: number
  negativeFeedback: number
}

export interface AiFeatureKindBreakdown {
  featureKind: string
  labelVi: string
  totalRuns: number
  completedRuns: number
  fallbackRuns: number
  completionRate: number
  latencyP50Ms: number | null
}

export interface AiDailyTrendPoint {
  date: string
  totalRuns: number
  completedRuns: number
  fallbackRuns: number
  avgLatencyMs: number | null
}

export interface AiEvalRun {
  id: number
  evalKind: string
  modelVersion: string
  datasetVersion: string
  status: string
  primaryMetricValue: number | null
  primaryMetricName: string | null
  baselineMetricValue: number | null
  gainOverBaseline: number | null
  metricsJson: string
  createdAtUtc: string
}

export interface AiSafetyFlagItem {
  key: string
  labelVi?: string | null
  enabled: boolean
  expectedEnabled?: boolean | null
  description?: string | null
}

export interface AiSafetyFlagsSnapshot {
  verifiedAtUtc?: string | null
  flags?: AiSafetyFlagItem[] | null
  scoringAiEnabled?: boolean | null
  autoGradingEnabled?: boolean | null
  rubricScoreSuggestionEnabled?: boolean | null
  peerScoreWeightingEnabled?: boolean | null
  defenseScorePredictionEnabled?: boolean | null
  riskAlertEnabled?: boolean | null
}

export interface AiTelemetrySummary {
  generatedAtUtc: string
  windowDays: number
  kpi: AiTelemetryKpi
  vectorIndexHealth: AiVectorIndexHealth
  riskModelInfo: ProgressRiskModelInfo
  embeddingRuntime: AiEmbeddingRuntimeInfo
  byModelVersion: AiModelVersionBreakdown[]
  byFeatureKind: AiFeatureKindBreakdown[]
  dailyTrends: AiDailyTrendPoint[]
  recentEvalRuns: AiEvalRun[]
  safetyFlags?: AiSafetyFlagsSnapshot | null
}

export interface ReindexKnowledgeEmbeddingsResult {
  processedDocuments: number
  reindexedChunks: number
  embeddingModel: string
  embeddingDim: number
  isSemanticActive: boolean
  completedAtUtc: string
}
