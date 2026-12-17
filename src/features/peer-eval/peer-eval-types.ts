export type PeerRoundStatus = 'SCHEDULED' | 'OPEN' | 'EXPIRED' | 'CLOSED' | 'CLOSED_BY_OVERRIDE' | 'EXEMPT'
export type MyPeerStatus = 'NO_OPEN_ROUND' | 'NOT_STARTED' | 'DRAFT' | 'SUBMITTED' | 'CLOSED' | 'CLOSED_BY_OVERRIDE' | 'EXEMPT'

export interface PeerRosterMember {
  userId: number
  majorId: number
  fullName: string
  isWaived?: boolean
}

export interface PeerRatingInput {
  targetUserId: number
  /** 1-5 contribution rating. */
  rating: number
  comment?: string | null
  /** Champion Box Voting: points out of 100 budget. */
  allocationPoints?: number | null
  isChampionVote?: boolean
  scheduleScore?: number | null
  qualityScore?: number | null
  collabScore?: number | null
}

export interface PeerEvaluationSubmission {
  id: number
  roundId: number
  authorId: number
  status: 'DRAFT' | 'SUBMITTED'
  concurrencyToken: string
  updatedAt: string
  submittedAt?: string | null
  items: PeerRatingInput[]
  affectsOfficialResult?: boolean
}

export interface MyPeerEvaluation {
  roundId: number | null
  status: MyPeerStatus
  submission: PeerEvaluationSubmission | null
}

export interface PeerRound {
  id: number
  projectId: number
  title: string
  status: PeerRoundStatus
  opensAt: string
  closesAt: string
  closedAt?: string | null
  concurrencyToken: string
  memberCount: number
  canManage: boolean
  canSubmit: boolean
  reasons: string[]
  roster: PeerRosterMember[]
  triggerStage?: string
  votingMode?: string
  overrideCloseReason?: string | null
}

export interface BoxVotingSystemMetrics {
  tasksDone: number
  tasksTotal: number
  evidenceCount: number
  weeklyReportsSubmitted: number
  meetingAttendancePercent: number
}

export interface BoxVotingMemberStats {
  avgAllocationPoints: number
  championVotesReceived: number
  avgScheduleScore: number
  avgQualityScore: number
  avgCollabScore: number
  anomalyFlags: string[]
}

export interface BoxVotingMemberSummary {
  userId: number
  fullName: string
  majorCode: string
  isWaived: boolean
  systemMetrics: BoxVotingSystemMetrics
  boxVoting: BoxVotingMemberStats
}

export interface BoxVotingSummary {
  roundId: number
  projectId: number
  triggerStage: string
  votingMode: string
  status: PeerRoundStatus
  submittedCount: number
  activeMemberCount: number
  pendingVoterNames: string[]
  championUserIds: number[]
  members: BoxVotingMemberSummary[]
}
