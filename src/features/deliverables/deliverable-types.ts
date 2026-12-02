export type DeliverableStatus = 'DRAFT' | 'OPEN' | 'SUBMITTED' | 'ACCEPTED' | 'REJECTED' | 'CLOSED'
export type DeliverableVersionStatus = 'SUBMITTED' | 'ACCEPTED' | 'REJECTED'
export type DeliverableEvidenceScope = 'COMMON' | 'MAJOR_SPECIFIC' | 'INDIVIDUAL'

export interface Deliverable {
  id: number
  projectId: number
  milestoneId: number | null
  title: string
  description: string | null
  deliverableType: string | null
  dueAt: string | null
  status: DeliverableStatus
  createdBy: number
  latestVersion: number
  evidenceScope?: DeliverableEvidenceScope | null
  targetMajorId?: number | null
  targetStudentId?: number | null
  isSupervisorCreated?: boolean
}

export interface DeliverableVersion {
  id: number
  deliverableId: number
  versionNumber: number
  submittedBy: number
  submittedByName?: string | null
  note: string | null
  status: DeliverableVersionStatus
  submittedAt: string
  files: Array<{ id: number; fileName: string; contentType: string; sizeBytes: number; uploadedBy: number; uploadedByName?: string | null; createdAt: string; scanStatus?: string; scanDetails?: string | null }>
}

export interface DeliverableFeedback {
  id: number
  projectId: number
  versionId: number
  assignmentId: number
  supervisorUserId: number
  feedback: string
  createdAt: string
}

export interface SaveDeliverable {
  milestoneId: number | null
  title: string
  description: string | null
  deliverableType: string | null
  dueAt: string | null
  evidenceScope?: DeliverableEvidenceScope | null
  targetMajorId?: number | null
  targetStudentId?: number | null
}
export interface DeliverableReviewCriterion { criterionId: number; criterionName: string; status: 'PASS' | 'PARTIAL' | 'MISSING' | string; findings: string[]; missingEvidence: string[]; suggestions: string[] }
export interface DeliverableReviewResponse { runId: number; projectId: number; deliverableVersionId: number; status: string; readiness: string; readinessPercent: number; summary: string; criteria: DeliverableReviewCriterion[]; citations: Array<{ title: string; version: string; section: string }>; insufficientEvidence: boolean; limitationNote: string | null; generationStatus: string }
export interface DeliverableReviewOptions { scope: string; rubrics: Array<{ id: number; title: string; version: number; assignedToProject: boolean }>; checklists: Array<{ id: number; title: string; version: number }> }
