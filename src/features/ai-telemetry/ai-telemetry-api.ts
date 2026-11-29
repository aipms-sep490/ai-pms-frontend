import { httpGet, httpPost } from '../../services/http/http-client'
import type {
  AiEvalRun,
  AiTelemetrySummary,
  ReindexKnowledgeEmbeddingsResult,
} from './ai-telemetry.types'

export const getAiTelemetrySummary = (days = 30, signal?: AbortSignal) =>
  httpGet<AiTelemetrySummary>(`/ai/telemetry/summary?days=${days}`, signal)

export const getAiEvalReports = (limit = 20, signal?: AbortSignal) =>
  httpGet<AiEvalRun[]>(`/ai/telemetry/eval-reports?limit=${limit}`, signal)

export const reindexKnowledgeEmbeddings = (signal?: AbortSignal) =>
  httpPost<ReindexKnowledgeEmbeddingsResult>('/ai/telemetry/reindex-knowledge-embeddings', undefined, signal)
