import { httpGet } from '../../services/http/http-client'

export type ActionAggregatorKind =
  | 'TASK'
  | 'MILESTONE'
  | 'REVIEW_GATE'
  | 'PROGRESS_REPORT'
  | 'PROGRESS_REVIEW'
  | 'MEETING_SIGN_OFF'
  | 'REVIEWER_ASSIGNMENT'
  | 'SUPERVISOR_REQUEST'
  | 'APPEAL'
  | 'EVALUATION_ASSIGNMENT'
  | 'TASK_BLOCKED_48H'
  | 'FINAL_LOCK_APPROVAL'
  | 'FINAL_MENTOR_CHECK'
  | 'GATE_REVIEW_ASSIGNMENT'
  | 'DEFENSE_COMMITTEE'
  | 'DOCUMENT_ANNOTATION'
  | 'DOCUMENT_ANNOTATION_OPEN'
  | 'ANNOTATION_REVISION_READY'
  | 'SUPERVISOR_BROADCAST'
  | 'SUPERVISOR_BROADCAST_PENDING'
  | 'PROJECT_ACTION_ITEM'
  | 'ACTION_ITEM_OPEN'
  | 'BROADCAST_VERIFY'
  | 'BROADCAST_SUBMISSION_REVIEW'
export interface ActionAggregatorItem {
  /** Kept as a string so an unknown server kind remains visible. */
  kind: string
  id: number
  projectId: number | null
  title: string
  status: string
  severity: 'HIGH' | 'NORMAL'
  dueAt: string | null
  deepLink: string | null
  isWeeklyFocus?: boolean | null
}
export interface ActionAggregatorResponse { asOfUtc: string; items: ActionAggregatorItem[]; totalCount: number; hasMore: boolean }
export interface StudentNextActions extends ActionAggregatorResponse { projectId: number | null }
export interface DepartmentUrgentActions extends ActionAggregatorResponse { departmentId: number }

export const getStudentNextActions = (signal?: AbortSignal) => httpGet<StudentNextActions>('/students/me/next-actions', signal)
export const getSupervisorTriageQueue = (signal?: AbortSignal) => httpGet<ActionAggregatorResponse>('/supervisors/me/triage-queue', signal)
export const getDepartmentUrgentActions = (departmentId: number, signal?: AbortSignal) => httpGet<DepartmentUrgentActions>(`/departments/${departmentId}/urgent-actions`, signal)
