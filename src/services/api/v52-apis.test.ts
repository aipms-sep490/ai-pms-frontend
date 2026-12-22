import { afterEach, describe, expect, it, vi } from 'vitest'
import * as portalsApi from './external-portals.api'
import * as stageReviewsApi from './stage-reviews.api'
import * as councilsApi from './council-proposals.api'
import * as finalApi from '../../features/final-submission/final-submission-api'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

const jsonOk = (body: unknown) => ({ ok: true, status: 200, json: async () => body })

describe('V5.2 Business Core API clients', () => {
  it('calls external portals, defense completion, eligibility, and orphan assignment endpoints', async () => {
    localStorage.setItem('token', 'staff-token')
    const fetch = vi.fn().mockResolvedValue(jsonOk({}))
    vi.stubGlobal('fetch', fetch)

    await portalsApi.getProjectExternalPortals(10)
    await portalsApi.upsertExternalPortal({
      academicSemesterId: 60004,
      portalType: 'FLM',
      url: 'https://flm.fpt.edu.vn/fa26',
      label: 'FLM FA26',
      concurrencyToken: 'tok-1',
    })
    await portalsApi.getReferenceRubrics(10)
    await portalsApi.completeProjectDefense(10, 'Hoàn tất đợt chính')
    await portalsApi.batchCompletePeriodDefense(55, 'Chốt đợt')
    await portalsApi.updateDefenseEligibility(10, 'ELIGIBLE', 'Đạt Chặng 3')
    await portalsApi.assignOrphanStudent(28, { studentUserId: 99, reason: 'Ghép sau hạn N1' })

    expect(fetch.mock.calls.map(([url, opts]) => [url, opts.method])).toEqual([
      ['/api/v1/projects/10/external-portals', 'GET'],
      ['/api/v1/departments/academic-setup/external-portals', 'PUT'],
      ['/api/v1/rubrics/reference?projectId=10', 'GET'],
      ['/api/v1/projects/10/complete-defense', 'POST'],
      ['/api/v1/project-periods/55/projects/complete-defense', 'POST'],
      ['/api/v1/projects/10/defense-eligibility', 'PATCH'],
      ['/api/v1/departments/teams/28/assign-orphan-student', 'POST'],
    ])
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toMatchObject({
      academicSemesterId: 60004,
      portalType: 'FLM',
      concurrencyToken: 'tok-1',
    })
  })

  it('calls stage review list, save, publish (with concurrencyToken), and auto-slot endpoints', async () => {
    localStorage.setItem('token', 'staff-token')
    const fetch = vi.fn().mockResolvedValue(jsonOk([]))
    vi.stubGlobal('fetch', fetch)

    await stageReviewsApi.listStageReviewSessions(12)
    await stageReviewsApi.saveStageReviewSession(12, {
      gateInstanceId: 301,
      mode: 'ONLINE',
      scheduledStartAt: '2026-10-01T09:00:00+07:00',
      scheduledEndAt: '2026-10-01T09:30:00+07:00',
      meetingUrl: 'https://meet.google.com/abc',
      concurrencyToken: 'sr-1',
    })
    await stageReviewsApi.publishStageReviewSession(401, 'sr-2')
    await stageReviewsApi.autoSlotStageReviews(55, { stageSequence: 2, mode: 'ONLINE', slotMinutes: 30 })

    expect(fetch.mock.calls.map(([url, opts]) => [url, opts.method])).toEqual([
      ['/api/v1/projects/12/stage-review-sessions', 'GET'],
      ['/api/v1/projects/12/stage-review-sessions', 'POST'],
      ['/api/v1/stage-review-sessions/401/publish', 'POST'],
      ['/api/v1/project-periods/55/stage-review-sessions/auto-slot', 'POST'],
    ])
    expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ concurrencyToken: 'sr-2' })
  })

  it('calls multi-council CRUD, auto-solve, Excel export, and final handover V5.2 endpoints', async () => {
    localStorage.setItem('token', 'staff-token')
    const fetch = vi.fn()
      .mockResolvedValueOnce(jsonOk([]))
      .mockResolvedValueOnce(jsonOk({ id: 7 }))
      .mockResolvedValueOnce(jsonOk({ id: 7 }))
      .mockResolvedValueOnce(jsonOk({ id: 7 }))
      .mockResolvedValueOnce(jsonOk({ id: 7 }))
      .mockResolvedValueOnce(jsonOk({ id: 7 }))
      .mockResolvedValueOnce(jsonOk({ id: 7 }))
      .mockResolvedValueOnce(jsonOk({ overallStatus: 'CONFLICT_FREE', conflicts: [] }))
      .mockResolvedValueOnce({ ok: true, status: 200, blob: async () => new Blob(['xlsx']) })
      .mockResolvedValueOnce(jsonOk({ projectId: 10, lockWorkflowStatus: 'PENDING_SUPERVISOR_LOCK' }))
      .mockResolvedValueOnce(jsonOk({ receiptCode: 'EDN-01' }))
    vi.stubGlobal('fetch', fetch)

    await councilsApi.listCouncilProposals(60004, 'MAIN')
    await councilsApi.createCouncilProposal({ academicSemesterId: 60004, councilCode: 'HD-01', name: 'Hội đồng 1' })
    await councilsApi.updateCouncilProposal(7, { name: 'Hội đồng 1 cập nhật', concurrencyToken: 'c-1' })
    await councilsApi.nominateCouncilMember(7, { lecturerUserId: 88, roleCode: 'CHAIR', concurrencyToken: 'c-1' })
    await councilsApi.removeCouncilMember(7, 88, 'c-2')
    await councilsApi.assignCouncilProject(7, { projectId: 10, slotOrder: 1, concurrencyToken: 'c-2' })
    await councilsApi.removeCouncilProject(7, 10, 'c-3')
    await councilsApi.autoSolveCouncilProposals({ academicSemesterId: 60004, defenseRound: 'MAIN' })
    await councilsApi.exportCouncilProposalsExcel(60004)
    await finalApi.mentorReviewFinalSubmission(10, { decision: 'APPROVE_MENTOR_CHECK', notes: 'OK', concurrencyToken: 'm-1' })
    await finalApi.saveEdunextReceipt(10, { submissionUrl: 'https://fu-edunext.fpt.edu.vn/r/1', receiptCode: 'EDN-01' })

    expect(fetch.mock.calls.map(([url, opts]) => [url, opts.method])).toEqual([
      ['/api/v1/council-proposals?semesterId=60004&defenseRound=MAIN', 'GET'],
      ['/api/v1/council-proposals', 'POST'],
      ['/api/v1/council-proposals/7', 'PUT'],
      ['/api/v1/council-proposals/7/members', 'POST'],
      ['/api/v1/council-proposals/7/members/88?concurrencyToken=c-2', 'DELETE'],
      ['/api/v1/council-proposals/7/projects', 'POST'],
      ['/api/v1/council-proposals/7/projects/10?concurrencyToken=c-3', 'DELETE'],
      ['/api/v1/council-proposals/auto-solve', 'POST'],
      ['/api/v1/council-proposals/60004/export-excel?defenseRound=MAIN', 'GET'],
      ['/api/v1/projects/10/final-submission/mentor-review', 'POST'],
      ['/api/v1/projects/10/final-submission/edunext-receipt', 'PATCH'],
    ])
  })
})
