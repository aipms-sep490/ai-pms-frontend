import { httpGet, httpPost, httpPut } from '../../services/http/http-client'
import type { PagedResult } from '../../types/backend'
import type {
  BoxVotingSummary,
  MyPeerEvaluation,
  PeerEvaluationSubmission,
  PeerRatingInput,
  PeerRound,
} from './peer-eval-types'

export const createPeerRound = (projectId: number, body: { title: string; opensAt: string; closesAt: string }) =>
  httpPost<PeerRound>(`/projects/${projectId}/peer-evaluations/rounds`, body)

export const openMilestone4BoxVotingRound = (projectId: number) =>
  httpPost<PeerRound>(`/projects/${projectId}/peer-evaluations/rounds/open-milestone4`, {})

export const closePeerRound = (projectId: number, roundId: number, concurrencyToken: string) =>
  httpPost<PeerRound>(`/projects/${projectId}/peer-evaluations/rounds/${roundId}/close`, { concurrencyToken })

export const overrideClosePeerRound = (projectId: number, roundId: number, concurrencyToken: string, reason: string) =>
  httpPost<PeerRound>(`/projects/${projectId}/peer-evaluations/rounds/${roundId}/override-close`, {
    concurrencyToken,
    reason,
  })

export const getBoxVotingSummary = (projectId: number, roundId: number, signal?: AbortSignal) =>
  httpGet<BoxVotingSummary>(`/projects/${projectId}/peer-evaluations/rounds/${roundId}/summary`, signal)

export const getPeerSubmissions = (projectId: number, roundId: number, page = 1, pageSize = 10, signal?: AbortSignal) =>
  httpGet<PagedResult<PeerEvaluationSubmission>>(
    `/projects/${projectId}/peer-evaluations?roundId=${roundId}&page=${page}&pageSize=${pageSize}`,
    signal,
  )

export const getMyPeerEvaluation = (projectId: number, roundId?: number, signal?: AbortSignal) =>
  httpGet<MyPeerEvaluation>(
    `/projects/${projectId}/peer-evaluations/mine${roundId != null ? `?roundId=${roundId}` : ''}`,
    signal,
  )

export const getPeerRounds = (projectId: number, page = 1, pageSize = 50, signal?: AbortSignal) =>
  httpGet<PagedResult<PeerRound>>(
    `/projects/${projectId}/peer-evaluations/rounds?page=${page}&pageSize=${pageSize}`,
    signal,
  )

export const savePeerEvaluationDraft = (
  projectId: number,
  roundId: number,
  items: PeerRatingInput[],
  concurrencyToken?: string,
) =>
  httpPut<PeerEvaluationSubmission, { concurrencyToken?: string; items: PeerRatingInput[] }>(
    `/projects/${projectId}/peer-evaluations/rounds/${roundId}/mine`,
    { concurrencyToken, items },
  )

export const submitPeerEvaluation = (projectId: number, roundId: number, concurrencyToken: string) =>
  httpPost<PeerEvaluationSubmission, { concurrencyToken: string }>(
    `/projects/${projectId}/peer-evaluations/rounds/${roundId}/mine/submit`,
    { concurrencyToken },
  )
