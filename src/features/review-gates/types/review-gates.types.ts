export type RequirementType =
  | 'FILE'
  | 'EXTERNAL_LINK'
  | 'DOCUMENT'
  | 'EVIDENCE'
  | 'DEMO'
  | 'LINK'
  | 'PREVIOUS_GATE'
  | 'MANUAL_DECISION'
  | 'METRIC'

export type RequirementScope =
  | 'COMMON'
  | 'MAJOR_SPECIFIC'
  | 'INDIVIDUAL'
  | 'INTEGRATION'

export type VerificationMode = 'HUMAN' | 'SYSTEM' | 'SYSTEM + HUMAN'

export interface GateRequirement {
  id: string
  code?: string
  title: string
  description?: string
  type: RequirementType
  scope: RequirementScope
  majorId?: number | null
  targetStudentId?: number | null
  targetCardinality?: 'PROJECT' | 'EACH_STUDENT' | string
  verification: VerificationMode
  required: boolean
  minCount?: number
  evidenceType?: string
  templateDocumentId?: number | null
  templateDocumentTitle?: string | null
  templateDocumentFileName?: string | null
}

export interface ReviewGate {
  weight?: number
  id: string
  code: string
  sequence?: number
  title: string
  objective: string
  required: boolean
  blockNextGate: boolean
  blocksDefense?: boolean
  start: string | null
  end: string | null
  reviewerPolicy: string
  reviewScope: 'COMMON' | 'MAJOR_SPECIFIC'
  requirements: GateRequirement[]
}

export type TemplateStatus = 'DRAFT' | 'PROPOSED' | 'PUBLISHED'

export interface ReviewGateTemplate {
  id: string
  code: string
  name: string
  projectPeriodId?: number | null
  mode: 'SINGLE_MAJOR' | 'INTERDISCIPLINARY'
  major: string
  gatesCount: number
  status: TemplateStatus
  version: string
  concurrencyToken: string
  gates: ReviewGate[]
}

export type GateStatus = 'PLANNED' | 'IN_REVIEW' | 'PASSED' | 'REVISION_REQUIRED' | 'FAILED' | 'LOCKED'

export interface ProjectReviewMatrixRow {
  projectId: string
  projectCode?: string | null
  projectName: string
  mode: 'SINGLE_MAJOR' | 'INTERDISCIPLINARY'
  major: string
  dept: string
  taskProgress: number
  hasTasks?: boolean
  gateStatuses: Record<string, GateStatus>
  blockingReasons?: Record<string, string[]>
  hybridScopes?: Record<string, GateStatus>
  hybridScopeLabels?: Record<string, string>
  /** Optional BE projection for existing decisions. Until BE supplies it, retries may return 409. */
  hybridScopeTokens?: Record<string, string | null>
  hybridScopeDecisionDetails?: Record<string, { decidedByName?: string | null; decidedAt?: string | null }>
  hybridScopeCapabilities?: Record<string, boolean>
}

export interface DefenseCondition {
  id: string
  title: string
  satisfied: boolean | null
  detail: string
  isMandatory: boolean
}

export interface DefenseReadinessSummary {
  projectId: string
  projectCode?: string | null
  projectName: string
  isReady: boolean
  blockedCount: number
  conditions: DefenseCondition[]
}

export interface GateEvidenceVerificationSummary {
  assignmentId: number
  reviewerId: number
  reviewerName: string
  decision: 'ACCEPTED' | 'REJECTED' | string
  feedback?: string | null
  verifiedAt: string
}

export interface StudentGateRequirement {
  id: string
  code: string
  title: string
  type: RequirementType
  scope: RequirementScope
  isMandatory: boolean
  verificationStatus: 'PENDING' | 'SUBMITTED' | 'ACCEPTED' | 'REJECTED' | 'QUARANTINED' | 'WAIVED_WITHDRAWN'
  majorId?: number | null
  targetStudentId?: number | null
  targetStudentName?: string | null
  targetStudentCode?: string | null
  targetCardinality?: 'PROJECT' | 'EACH_STUDENT' | string
  verifications?: GateEvidenceVerificationSummary[] | null
  requiredReviewerCount?: number
  templateDocumentId?: number | null
  templateDocumentTitle?: string | null
  templateDocumentFileName?: string | null
  latestArtifact?: {
    evidenceId?: number | null
    version: number
    filename: string
    submittedAt: string
    submittedBy: string
    submittedByName?: string | null
    notes?: string | null
    contentType?: string
    sizeBytes?: number
    sha256?: string
    downloadUrl?: string
    linkUrl?: string | null
    scanStatus?: 'UPLOADING' | 'SCANNING' | 'READY' | 'QUARANTINED' | 'PREVIEW_FAILED' | string
    scanDetails?: string | null
  } | null
  reviewerFeedback?: string | null
}

export interface GateReviewerSummaryFeedback {
  reviewerId: number
  reviewerName: string
  scope: string
  decision?: string | null
  notes: string
  roundNumber?: number | null
  decidedAt?: string | null
}

export interface GateScheduledSessionReviewer {
  userId: number
  fullName: string
  sessionRole: string
}

export interface GateScheduledSessionSummary {
  scriptId: number
  mode: 'ONLINE' | 'OFFLINE' | string
  meetingId?: number | null
  meetingStatus?: string | null
  roomCode?: string | null
  scheduledStartAt: string
  scheduledEndAt: string
  reviewers: GateScheduledSessionReviewer[]
}

export interface StudentGateInstance {
  weight?: number
  gateInstanceId: string
  code: string
  title: string
  objective: string
  status: GateStatus
  reviewEligibility: 'READY' | 'BLOCKED' | 'NOT_READY'
  isRequired: boolean
  windowStart: string | null
  windowEnd: string | null
  submissionDueAt?: string | null
  reviewWindowEndAt?: string | null
  revisionDueAt?: string | null
  concurrencyToken?: string
  latestPackageId?: number | null
  latestRoundNumber?: number | null
  blockingReasons: Array<{ code: string; requirementCode?: string; message: string }>
  requirements: StudentGateRequirement[]
  reviewerFeedbacks?: GateReviewerSummaryFeedback[] | null
  scheduledSession?: GateScheduledSessionSummary | null
  hasPublishedChecklist?: boolean | null
}

export interface DisciplineBranchProgress {
  scope: string
  name: string
  progress: number | null
  weight?: number | null
  status?: GateStatus
}

export interface StudentReviewTimelineDto {
  projectId: string
  projectCode: string
  projectName: string
  projectMode: 'SINGLE_MAJOR' | 'INTERDISCIPLINARY'
  projectStatus?: string | null
  major: string
  effectivePolicyVersion: string
  currentGateCode: string
  taskProgress?: number
  academicProgress?: number | null
  academicProgressSource?: string
  isDefenseReady?: boolean | null
  defenseReadinessStatus?: string
  disciplineProgress?: DisciplineBranchProgress[]
  supervisorFeedbacks?: Array<{
    gateCode: string
    feedback: string
    submittedAt: string
    supervisorName?: string
  }>
  gates: StudentGateInstance[]
  capabilities: {
    canSubmitPackage: boolean
    canSubmitRevision: boolean
    blockingReasons: string[]
    isTeamLeader?: boolean | null
  }
}

export interface SubmitRevisionRequest {
  projectId: string
  gateCode: string
  requirementId: string
  artifactName: string
  notes: string
  expectedVersion: number
  concurrencyToken?: string
  mode?: 'file' | 'link'
  linkUrl?: string
  file?: File
}

export interface SubmitGatePackageRequest {
  projectId: string
  gateCode: string
  notes?: string
  concurrencyToken?: string
  idempotencyKey?: string
}

export interface SupervisorFeedbackRequest {
  projectId: string
  gateCode: string
  feedback: string
}

export interface AssignedReviewItem {
  id: string
  projectId: string
  projectCode: string
  projectName: string
  gateCode: string
  gateTitle: string
  scope: string
  dueAt: string | null
  status: 'PENDING_REVIEW' | 'IN_REVIEW' | 'DECIDED' | 'REVOKED'
  latestDecision?: 'PASSED' | 'REVISION_REQUIRED' | null
  requirements: StudentGateRequirement[]
  reviewerNotes?: string | null
  concurrencyToken: string
  latestPackageId?: number | null
  gateInstanceId?: number | null
  gateStatus?: GateStatus | string | null
  scheduledSession?: GateScheduledSessionSummary | null
}

export interface VerifyEvidenceRequest {
  assignmentId: string
  requirementId: string
  decision: 'ACCEPTED' | 'REJECTED'
  feedback?: string
  concurrencyToken: string
  packageId?: number | null
  evidenceId?: number | null
  evidenceVersion?: number | null
}

export interface GateDecisionRequest {
  assignmentId: string
  decision: 'PASSED' | 'REVISION_REQUIRED'
  notes: string
  concurrencyToken: string
  packageId?: number | null
}

export interface GateAssignmentSummary {
  id: number
  reviewerId: number
  reviewerName: string
  scope: string
  majorId?: number | null
  majorName?: string | null
  studentId?: number | null
  status: string
  sessionRole: string
  latestDecision?: string | null
  reviewerNotes?: string | null
  validFrom?: string | null
  validUntil?: string | null
  concurrencyToken: string
}

export interface GateReviewerCandidate {
  userId: number
  fullName: string
  email: string
  departmentId?: number | null
  departmentName?: string | null
  isOnFixedProjectPanel: boolean
}

export interface CreateReviewGateAssignmentRequest {
  projectId: string
  gateCode: string
  reviewerId: number
  scope: string
  majorId?: number | null
  studentId?: number | null
  concurrencyToken?: string | null
  sessionRole?: 'CHAIR' | 'SECRETARY' | 'MEMBER' | string
  replacingReviewerId?: number | null
  replacementReason?: string | null
  applyToAllGates?: boolean
}

export interface GatePanelReviewerInput {
  reviewerId: number
  scope: string
  majorId?: number | null
  studentId?: number | null
  sessionRole?: 'CHAIR' | 'SECRETARY' | 'MEMBER' | string
}

export interface AssignGatePanelRequest {
  reviewers: GatePanelReviewerInput[]
  gateCodes?: string[] | null
  applyToAllOpenGates?: boolean
}

export interface AssignGatePanelResult {
  projectId: number
  appliedGateCodes: string[]
  skippedClosedGateCodes: string[]
  assignments: AssignedReviewItem[]
}

export interface RevokeReviewGateAssignmentRequest {
  concurrencyToken: string
  reason: string
  revokeAcrossUnfinishedGates?: boolean
}

export interface ReopenReviewGateRequest {
  reason: string
  concurrencyToken: string
}

export interface RoundScopeDecision {
  id: number
  gateInstanceId: number
  roundNumber: number
  scope: string
  departmentId?: number | null
  majorId?: number | null
  decision: 'PENDING' | 'PASSED' | 'REVISION_REQUIRED' | string
  notes?: string | null
  decidedBy?: number | null
  decidedAt?: string | null
  concurrencyToken: string
}

export interface GateRoundConsensus {
  projectId: number
  gateCode: string
  roundNumber: number
  gateStatus: string
  allRequiredScopesPassed: boolean
  consolidatedRevisionFeedback?: string | null
  decisions: RoundScopeDecision[]
}

export interface RecordRoundScopeDecisionRequest {
  scope: string
  roundNumber: number
  decision: 'PASSED' | 'REVISION_REQUIRED'
  notes?: string | null
  concurrencyToken?: string | null
  isLeadOverride?: boolean
}

