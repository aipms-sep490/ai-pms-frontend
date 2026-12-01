import { useMemo } from 'react'
import type { MajorRequirementDto, TeamDto } from '../../../types/backend'
import { localizeEligibilityReason } from '../utils/eligibility-localization'

export type EligibilityStatus = 'PASS' | 'FAIL'

export interface EligibilityIssueView {
  code: string
  title: string
  detail: string
  recovery: string
  majorId?: number
}

function issueView(code: string, majorNames: Record<number, string>): EligibilityIssueView {
  const localized = localizeEligibilityReason(code, majorNames)
  return {
    code,
    title: localized.title,
    detail: localized.detail,
    recovery: localized.recovery,
    ...(localized.majorId ? { majorId: localized.majorId } : {}),
  }
}

function requirementStatus(requirement: MajorRequirementDto, issues: readonly string[]) {
  const minCode = `MAJOR_MIN_MEMBERS:${requirement.majorId}`
  const maxCode = `MAJOR_MAX_MEMBERS:${requirement.majorId}`
  if (issues.includes(minCode) || issues.includes(maxCode)) return 'FAIL' as const
  return 'NO_BACKEND_VIOLATION' as const
}

/** Presentation-only adapter for the eligibility facts already returned inside TeamDto. */
export function useTeamEligibility(team: TeamDto | null, majorNames: Record<number, string> = {}) {
  return useMemo(() => {
    if (!team) return null
    const issues = team.eligibility.reasons.map((code) => issueView(code, majorNames))
    const requirements = (team.academicScope?.requirements ?? []).map((requirement) => ({
      ...requirement,
      status: requirementStatus(requirement, team.eligibility.reasons),
    }))
    return {
      status: (team.eligibility.canRegister ? 'PASS' : 'FAIL') as EligibilityStatus,
      policyVersion: team.eligibility.policyVersion ?? null,
      registrationPeriodId: team.eligibility.registrationPeriodId ?? null,
      mode: team.academicScope?.projectMode ?? 'SINGLE_MAJOR',
      primaryMajorId: team.academicScope?.primaryMajorId ?? null,
      requirements,
      issues,
      members: team.members,
      rosterLocked: team.eligibility.rosterLocked,
    }
  }, [team, majorNames])
}
