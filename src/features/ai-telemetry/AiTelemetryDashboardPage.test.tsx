import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AiTelemetryDashboardPage } from './AiTelemetryDashboardPage'
import type { AiTelemetrySummary } from './ai-telemetry.types'

const getAiTelemetrySummaryMock = vi.fn()
const reindexKnowledgeEmbeddingsMock = vi.fn()

vi.mock('./ai-telemetry-api', () => ({
  getAiTelemetrySummary: (...args: unknown[]) => getAiTelemetrySummaryMock(...args),
  reindexKnowledgeEmbeddings: (...args: unknown[]) => reindexKnowledgeEmbeddingsMock(...args),
}))

const mockSummary: AiTelemetrySummary = {
  generatedAtUtc: '2026-11-29T09:00:00Z',
  windowDays: 30,
  kpi: {
    totalRuns: 363,
    completedRuns: 305,
    fallbackRuns: 52,
    insufficientEvidenceRuns: 6,
    failedRuns: 0,
    completionRate: 0.8402,
    fallbackRate: 0.1433,
    latencyP50Ms: 1450,
    latencyP95Ms: 4200,
    ratedFeedbackCount: 12,
    positiveFeedbackCount: 10,
    negativeFeedbackCount: 2,
    satisfactionRate: 0.8333,
  },
  vectorIndexHealth: {
    publishedDocuments: 9,
    publishedChunks: 42,
    embeddedChunks: 42,
    coverageRate: 1.0,
    activeEmbeddingModel: 'intfloat/multilingual-e5-small-int8',
    activeEmbeddingDim: 384,
  },
  riskModelInfo: {
    isLoaded: true,
    modelVersion: 'ONNX_ENSEMBLE_V1',
    featureVersion: 'FEATURE_SET_2.0',
    architecture: 'SoftVotingEnsemble(LogisticRegression + RandomForest + GradientBoosting)',
    augmentation: 'BorderlineSMOTE + BoundedGaussianJitter',
    trainedAtUtc: '2026-11-29T08:59:00Z',
    accuracy: 0.9125,
    macroF1: 0.9074,
    rocAucOvr: 0.9909,
    brierScore: 0.1192,
    ruleBaselineMacroF1: 0.5953,
    macroF1GainOverRule: 0.3121,
    onnxSizeKb: 2583.7,
    topShapFeatures: [
      { feature: 'overdue_task_ratio', labelVi: 'Tỉ lệ công việc quá hạn', meanAbsShap: 0.055, normalizedWeight: 0.14 },
    ],
  },
  embeddingRuntime: {
    modelId: 'intfloat/multilingual-e5-small-int8',
    dimension: 384,
    isSemanticActive: true,
    providerMode: 'LocalOnnx',
  },
  byModelVersion: [
    {
      modelVersion: 'OPENAI_claude-haiku-5-5',
      totalRuns: 62,
      completedRuns: 56,
      fallbackRuns: 1,
      insufficientEvidenceRuns: 5,
      completionRate: 0.9032,
      latencyP50Ms: 1620,
      latencyP95Ms: 3900,
      positiveFeedback: 2,
      negativeFeedback: 0,
    },
  ],
  byFeatureKind: [
    {
      featureKind: 'ACADEMIC_RAG',
      labelVi: 'Trợ lý học vụ & Hybrid RAG',
      totalRuns: 319,
      completedRuns: 268,
      fallbackRuns: 45,
      completionRate: 0.8401,
      latencyP50Ms: 1500,
    },
  ],
  dailyTrends: [],
  recentEvalRuns: [
    {
      id: 1,
      evalKind: 'ML_PROGRESS_RISK',
      modelVersion: 'ONNX_ENSEMBLE_V1',
      datasetVersion: 'FEATURE_SET_2.0',
      status: 'PASSED',
      primaryMetricName: 'macro_f1',
      primaryMetricValue: 0.9074,
      baselineMetricValue: 0.5953,
      gainOverBaseline: 0.3121,
      metricsJson: JSON.stringify({ accuracy: 0.9125, roc_auc_ovr: 0.9909, brier_score: 0.1192 }),
      createdAtUtc: '2026-11-29T09:00:00Z',
    },
  ],
}

describe('AiTelemetryDashboardPage', () => {
  afterEach(() => {
    cleanup()
  })

  beforeEach(() => {
    getAiTelemetrySummaryMock.mockReset()
    reindexKnowledgeEmbeddingsMock.mockReset()
  })

  it('renders KPI summary, ONNX risk registry, SHAP importance, and eval runs', async () => {
    getAiTelemetrySummaryMock.mockResolvedValue(mockSummary)

    render(<AiTelemetryDashboardPage />)

    expect(await screen.findByText('Giám sát Chất lượng Mô hình AI')).toBeTruthy()
    expect(screen.getByText('Mô hình đang hoạt động')).toBeTruthy()
    expect(screen.getByText('Tìm kiếm ngữ nghĩa bật')).toBeTruthy()
    expect(screen.getByText('OPENAI_claude-haiku-5-5')).toBeTruthy()
    expect(screen.getByText(/Tỉ lệ công việc quá hạn/)).toBeTruthy()
    expect(screen.getByText('Đạt')).toBeTruthy()
  })

  it('triggers vector embedding re-indexing after confirmation and refreshes telemetry', async () => {
    getAiTelemetrySummaryMock.mockResolvedValue(mockSummary)
    reindexKnowledgeEmbeddingsMock.mockResolvedValue({
      processedDocuments: 9,
      reindexedChunks: 42,
      embeddingModel: 'intfloat/multilingual-e5-small-int8',
      embeddingDim: 384,
      isSemanticActive: true,
      completedAtUtc: '2026-11-29T09:05:00Z',
    })

    render(<AiTelemetryDashboardPage />)

    const button = await screen.findByRole('button', { name: 'Cập nhật chỉ mục tri thức' })
    fireEvent.click(button)
    fireEvent.click(await screen.findByRole('button', { name: 'Xác nhận cập nhật' }))

    await waitFor(() => expect(reindexKnowledgeEmbeddingsMock).toHaveBeenCalledTimes(1))
    expect(await screen.findByText(/Đã cập nhật chỉ mục ngữ nghĩa cho 42 đoạn kiến thức/)).toBeTruthy()
  })
})
