import { expect, test } from '@playwright/test'
import {
  actorByAnyEmail,
  apiJson,
  apiLogin,
  apiRaw,
  expectProblem,
  expectTapTargetAtLeast44,
  loadSmokeFixture,
  minimalPdfBytes,
  openUiAs,
  skipIfSmokeUnconfigured,
  SMOKE_API_ROOT,
} from './helpers'

test.describe('Go-Live 9-Stage Live Smoke — Track 2: Marketing Only (MKT_ONLY)', () => {
  test('walks Stages 0 to 9 on live BE + SQL for MKT_ONLY with POL-04 422->200, single-dept approval, 30/50/20 formula, no INT-*, non-blocking publish, QD-04 appeal, and 7-part archive', async ({ browser, request }) => {
    skipIfSmokeUnconfigured()
    const fixture = loadSmokeFixture()
    const suffix = Date.now().toString().slice(-6)

    const staffMkt = await apiLogin(request, 'smoke.staff.mkt@e2e.invalid')
    const staffIt = await apiLogin(request, 'smoke.staff.it@e2e.invalid')
    const mktSupervisorActor = actorByAnyEmail(fixture, [
      'smoke.sup.mkt@e2e.invalid',
      'smoke.mentor.mkt@e2e.invalid',
    ])
    const supervisor = await apiLogin(request, mktSupervisorActor.email)
    const gateReviewer1 = await apiLogin(request, 'smoke.gate.rev2@e2e.invalid')
    const gateReviewer2 = await apiLogin(request, 'smoke.eval2@e2e.invalid')
    const evaluator = await apiLogin(request, 'smoke.eval2@e2e.invalid')
    const appealReviewer = await apiLogin(request, 'smoke.appeal.rev@e2e.invalid')

    const mktLeaderActor = actorByAnyEmail(fixture, [
      'smoke.mkt2.leader@e2e.invalid',
      'smoke.mkt.leader@e2e.invalid',
    ])
    const mktMemberActor = actorByAnyEmail(fixture, [
      'smoke.mkt2.member@e2e.invalid',
      'smoke.mkt.member@e2e.invalid',
    ])
    const leader = await apiLogin(request, mktLeaderActor.email)
    const member1 = await apiLogin(request, mktMemberActor.email)
    const members = [leader, member1]

    const mktBlueprint = fixture.blueprints.find(b => b.trackCode === 'MKT_ONLY')
    expect(mktBlueprint, 'PUBLISHED MKT_ONLY blueprint required in fixture').toBeTruthy()
    const evalPeriod = fixture.periods.find(p => p.periodType === 'EVALUATION')!
    const finalPeriod = fixture.periods.find(p => p.periodType === 'FINAL_SUBMISSION')!
    const supProfile = fixture.supervisorProfiles?.find(sp => sp.userId === supervisor.user.id)
    expect(supProfile, `Supervisor profile for ${supervisor.user.email} required in fixture`).toBeTruthy()

    // Stage 0: Blueprint Readiness Gate
    const readiness = await apiJson<{ isReady?: boolean; missingTracks?: string[] }>(
      request, staffMkt, 'GET', `/semesters/${fixture.semesterId}/blueprint-readiness`,
    )
    expect(readiness.isReady).not.toBe(false)
    expect(readiness.missingTracks ?? []).toHaveLength(0)

    // Stage 1: MKT_ONLY Team formation with POL-04 422 -> 200 guard
    const missingPol04Res = await apiRaw(request, leader, 'POST', '/teams', {
      academicSemesterId: fixture.semesterId,
      code: `SMK-MKT-BAD-${suffix}`,
      name: `Smoke MKT Missing POL-04 ${suffix}`,
      description: 'Negative POL-04 guard test (missing attribution limits)',
      academicScope: {
        projectMode: 'SINGLE_MAJOR',
        primaryMajorId: fixture.mktMajorId,
        leadDepartmentId: fixture.mktDepartmentId,
        trackCode: 'MKT_ONLY',
        mktAttributionLimitsNote: '',
        requirements: [
          {
            majorId: fixture.mktMajorId,
            minMembers: 2,
            maxMembers: 5,
            responsibility: 'Nghiên cứu thị trường, lập kế hoạch và đo lường chiến dịch',
          },
        ],
      },
    })
    await expectProblem(missingPol04Res, [400, 422], 'ATTRIBUTION_LIMITS_REQUIRED')

    const team = await apiJson<{ id: number }>(request, leader, 'POST', '/teams', {
      academicSemesterId: fixture.semesterId,
      code: `SMK-MKT-${suffix}`,
      name: `Smoke MKT Only ${suffix}`,
      description: 'Live 9-stage smoke single major Marketing team',
      academicScope: {
        projectMode: 'SINGLE_MAJOR',
        primaryMajorId: fixture.mktMajorId,
        leadDepartmentId: fixture.mktDepartmentId,
        trackCode: 'MKT_ONLY',
        mktAttributionLimitsNote: 'Đo lường qua khảo sát người dùng và mẫu thử nghiệm A/B nội bộ; không chạy quảng cáo trả phí thật (POL-04).',
        requirements: [
          {
            majorId: fixture.mktMajorId,
            minMembers: 2,
            maxMembers: 5,
            responsibility: 'Nghiên cứu thị trường, chiến lược nội dung và báo cáo đo lường chiến dịch',
          },
        ],
      },
    })

    const inv = await apiJson<{ id: number }>(request, leader, 'POST', `/teams/${team.id}/invitations`, {
      invitedUserId: mktMemberActor.id,
      message: 'Join MKT_ONLY smoke team',
    })
    await apiJson(request, member1, 'POST', `/teams/invitations/${inv.id}/accept`)

    const elig = await apiJson<{ result: string }>(request, leader, 'POST', `/teams/${team.id}/eligibility/check`)
    expect(['ELIGIBLE', 'PASS']).toContain(elig.result)
    const manualLock = await apiRaw(request, leader, 'POST', `/teams/${team.id}/eligibility/lock`)
    await expectProblem(manualLock, [409], 'TEAM_MANUAL_LOCK_DISABLED')

    // Stage 2: Proposal & single-department MKT approval (foreign IT dept blocked 403)
    let project = await apiJson<{ id: number; status: string; concurrencyToken: string }>(
      request, leader, 'POST', '/projects', {
        title: `MKT Only Live Smoke ${suffix}`,
        description: 'Single-major Marketing brand & digital growth campaign dossier',
        objectives: 'Verify POL-04 compliance, 30/50/20 scoring, zero INT-*, and 7-part archive',
        problemStatement: 'Evaluate organic funnel optimization without paid media dependency',
        expectedOutput: 'Marketing Plan, Content Playbook, Controlled A/B Campaign Report',
        requiredMajorIds: [fixture.mktMajorId],
        domain: 'Digital Marketing',
        technologies: ['GA4 Sandbox', 'Looker Studio'],
        keywords: ['smoke', 'mkt-only', 'pol-04'],
      },
    )

    const supReq = await apiJson<{ id: number }>(request, leader, 'POST', `/projects/${project.id}/supervisor-requests`, {
      supervisorProfileId: supProfile!.profileId,
      message: 'Primary supervision for MKT_ONLY smoke',
      assignmentType: 'PRIMARY',
      majorId: null,
    })
    await apiJson(request, supervisor, 'POST', `/supervisor-requests/${supReq.id}/accept`, {
      message: 'Accepted Primary MKT',
    })

    const submitElig = await apiJson<{ result: string }>(request, leader, 'POST', `/teams/${team.id}/eligibility/check`)
    expect(submitElig.result).toBe('PASS')

    project = await apiJson(request, leader, 'GET', `/projects/${project.id}`)
    project = await apiJson(request, leader, 'POST', `/projects/${project.id}/submit`, {
      concurrencyToken: project.concurrencyToken,
    })

    // Foreign IT department cannot start-review or approve MKT_ONLY proposal (403)
    const foreignStart = await apiRaw(request, staffIt, 'POST', `/projects/${project.id}/start-review`, {
      concurrencyToken: project.concurrencyToken,
    })
    await expectProblem(foreignStart, [403])

    // Lead MKT single-department approval -> ACTIVE
    project = await apiJson(request, staffMkt, 'POST', `/projects/${project.id}/start-review`, {
      concurrencyToken: project.concurrencyToken,
    })
    project = await apiJson(request, staffMkt, 'POST', `/projects/${project.id}/approve`, {
      concurrencyToken: project.concurrencyToken,
    })
    const activeProject = await apiJson<{ id: number; status: string }>(request, leader, 'GET', `/projects/${project.id}`)
    expect(activeProject.status).toBe('ACTIVE')

    // Auto-seeded labels check
    const labels = await apiJson<Array<{ code?: string; name: string }>>(request, leader, 'GET', `/projects/${project.id}/labels`)
    expect(Array.isArray(labels)).toBe(true)

    // Stage 3: Working Agreement
    let agreement = await apiJson<{ id: number; concurrencyToken: string }>(
      request, leader, 'PUT', `/projects/${project.id}/working-agreement/draft`, {
        expectedLatestVersion: 0,
        concurrencyToken: null,
        sections: [{ title: 'Cam kết chiến dịch Marketing', body: 'Tuân thủ POL-04: không chạy quảng cáo trả phí thật.' }],
      },
    )
    agreement = await apiJson(request, leader, 'POST', `/projects/${project.id}/working-agreement/publish`, {
      agreementId: agreement.id,
      concurrencyToken: agreement.concurrencyToken,
    })
    for (const stu of members) {
      agreement = await apiJson(request, stu, 'POST', `/projects/${project.id}/working-agreement/acceptances`, {
        agreementId: agreement.id,
        concurrencyToken: agreement.concurrencyToken,
      })
    }

    // Stage 4: Review Gates G1-G3 — Verify NO INT-* requirements exist on MKT_ONLY
    let timeline = await apiJson<{
      gates: Array<{ gateInstanceId: string; code: string; concurrencyToken: string; requirements: Array<{ id: string; code: string; scope?: string; targetStudentId?: number | null }> }>
    }>(request, leader, 'GET', `/projects/${project.id}/review-gates/timeline`)
    expect(timeline.gates.length).toBeGreaterThanOrEqual(3)
    expect(timeline.gates.every(g => g.requirements.every(r => !r.code.startsWith('INT-')))).toBe(true)

    // Negative STUDENT 403 on evidence-rubric-links
    const studentLinkAttempt = await apiRaw(request, leader, 'POST', `/projects/${project.id}/hub/evidence-rubric-links`, {
      evidenceId: 1,
      rubricCriterionId: 1,
    })
    await expectProblem(studentLinkAttempt, [403])

    // Negative D17 COI: Primary Supervisor blocked from Gate Reviewer
    const coiGate = await apiRaw(request, staffMkt, 'POST', '/review-gates/assignments', {
      projectId: String(project.id),
      gateCode: 'G1',
      reviewerId: supervisor.user.id,
      scope: 'COMMON',
    })
    await expectProblem(coiGate, [403, 409], 'EVALUATOR_ROLE_CONFLICT')

    for (const gateCode of ['G1', 'G2', 'G3']) {
      const uploadedReqIds = new Set<string>()
      for (const stu of members) {
        const stuTimeline = await apiJson<typeof timeline>(request, stu, 'GET', `/projects/${project.id}/review-gates/timeline`)
        const stuGate = stuTimeline.gates.find(g => g.code === gateCode)!
        for (const req of stuGate.requirements) {
          if (uploadedReqIds.has(req.id)) continue
          const isIndividual = req.targetStudentId != null || req.scope === 'INDIVIDUAL'
          if (stu.user.id !== leader.user.id && !isIndividual) continue
          const freshTl = await apiJson<typeof timeline>(request, stu, 'GET', `/projects/${project.id}/review-gates/timeline`)
          const freshGate = freshTl.gates.find(g => g.code === gateCode)!
          const upRes = await request.post(`${SMOKE_API_ROOT}/projects/${project.id}/review-gates/${gateCode}/evidence/file`, {
            headers: { Authorization: `Bearer ${stu.accessToken}` },
            multipart: {
              file: { name: `${req.code}.pdf`, mimeType: 'application/pdf', buffer: minimalPdfBytes(`MKT-${gateCode}-${req.code}`) },
              requirementId: String(req.id),
              expectedVersion: '0',
              concurrencyToken: freshGate.concurrencyToken,
              notes: `MKT_ONLY evidence ${req.code}`,
            },
          })
          expect(upRes.ok(), `Gate evidence upload ${req.code}: ${await upRes.text()}`).toBe(true)
          uploadedReqIds.add(req.id)
        }
      }

      timeline = await apiJson(request, leader, 'GET', `/projects/${project.id}/review-gates/timeline`)
      const gate = timeline.gates.find(g => g.code === gateCode)!
      await apiJson(request, leader, 'POST', `/projects/${project.id}/review-gates/${gateCode}/submit-for-review`, {
        concurrencyToken: gate.concurrencyToken,
      }, { 'Idempotency-Key': `smk-mkt-${project.id}-${gateCode}-${suffix}` })

      for (const rev of [gateReviewer1, gateReviewer2]) {
        let assign = await apiJson<{ id: number; concurrencyToken: string; requirements: Array<{ id: number }> }>(
          request, staffMkt, 'POST', '/review-gates/assignments', {
            projectId: String(project.id),
            gateCode,
            reviewerId: rev.user.id,
            scope: 'COMMON',
          },
        )
        for (const req of assign.requirements) {
          assign = await apiJson(request, rev, 'POST', `/review-gates/assignments/${assign.id}/evidence/${req.id}/verify`, {
            requirementId: String(req.id),
            decision: 'ACCEPTED',
            concurrencyToken: assign.concurrencyToken,
          })
        }
        await apiJson(request, rev, 'POST', `/review-gates/assignments/${assign.id}/decision`, {
          decision: 'PASSED',
          notes: `MKT ${gateCode} passed`,
          concurrencyToken: assign.concurrencyToken,
        })
      }

      for (const stu of members) {
        const saved = await apiJson<{ concurrencyToken: string }>(
          request, supervisor, 'PUT', `/projects/${project.id}/gates/${gate.gateInstanceId}/individual-process-scores/${stu.user.id}`, {
            score: 8.4,
            comments: `MKT Gate ${gateCode} process score`,
          },
        )
        await apiJson(request, supervisor, 'POST', `/projects/${project.id}/gates/${gate.gateInstanceId}/individual-process-scores/${stu.user.id}/finalize`, {
          concurrencyToken: saved.concurrencyToken,
        })
      }
    }

    // Stage 5: Final Submission & Cold Package Lock (2-step lock)
    const coldTpl = await apiJson<{ id: number }>(request, staffMkt, 'POST', '/cold-report-templates', {
      majorId: fixture.mktMajorId,
      projectPeriodId: evalPeriod.id,
      name: `Smoke Cold MKT ${suffix}`,
      reports: [{ code: 'MKT_CAMPAIGN_REPORT', name: 'Báo cáo chiến dịch Marketing', required: true }],
      scope: 'MAJOR_SPECIFIC',
    })
    let coldChecklist = await apiJson<{ concurrencyToken: string; items: Array<{ id: number }> }>(
      request, staffMkt, 'POST', `/projects/${project.id}/cold/checklist`, {
        projectPeriodId: evalPeriod.id,
        deadline: new Date(Date.now() + 7 * 86400_000).toISOString(),
        targets: [{ templateId: coldTpl.id, scope: 'MAJOR_SPECIFIC' }],
      },
    )
    let coldSub = await apiJson<{ id: number; concurrencyToken: string }>(
      request, leader, 'POST', `/cold-checklist-items/${coldChecklist.items[0].id}/draft`, {
        expectedLatestVersion: 0,
        note: 'MKT Cold campaign dossier',
      },
    )
    const coldUp = await request.post(`${SMOKE_API_ROOT}/cold-submissions/${coldSub.id}/files`, {
      headers: { Authorization: `Bearer ${leader.accessToken}` },
      multipart: {
        file: { name: 'cold-mkt.pdf', mimeType: 'application/pdf', buffer: minimalPdfBytes('COLD-MKT') },
        concurrencyToken: coldSub.concurrencyToken,
      },
    })
    expect(coldUp.ok(), await coldUp.text()).toBe(true)
    coldSub = (await coldUp.json()) as { id: number; concurrencyToken: string }
    await apiJson(request, leader, 'POST', `/cold-submissions/${coldSub.id}/submit`, { concurrencyToken: coldSub.concurrencyToken })
    coldChecklist = await apiJson(request, leader, 'GET', `/projects/${project.id}/cold/checklist`)
    await apiJson(request, leader, 'POST', `/projects/${project.id}/cold/lock`, { concurrencyToken: coldChecklist.concurrencyToken })

    const deliv = await apiJson<{ id: number }>(request, leader, 'POST', `/projects/${project.id}/deliverables`, {
      milestoneId: null,
      title: `Final Marketing Dossier ${suffix}`,
      description: 'Final campaign strategy & attribution sandbox report',
      deliverableType: 'CAMPAIGN_REPORT',
      dueAt: new Date(Date.now() + 5 * 86400_000).toISOString(),
    })
    const delivVerRes = await request.post(`${SMOKE_API_ROOT}/deliverables/${deliv.id}/versions`, {
      headers: { Authorization: `Bearer ${leader.accessToken}` },
      multipart: {
        file: { name: 'final-mkt.pdf', mimeType: 'application/pdf', buffer: minimalPdfBytes('FINAL-MKT') },
        expectedLatestVersion: '0',
        note: 'MKT Final RC1',
      },
    })
    expect(delivVerRes.ok(), await delivVerRes.text()).toBe(true)
    const delivVer = (await delivVerRes.json()) as { id: number }
    await apiJson(request, supervisor, 'POST', `/deliverable-versions/${delivVer.id}/review`, {
      decision: 'ACCEPTED',
      feedback: 'MKT package ready for final lock',
    })
    await apiJson(request, staffMkt, 'PUT', `/projects/${project.id}/final-submission/requirements`, {
      deliverableIds: [deliv.id],
      concurrencyToken: null,
    })
    await apiJson(request, leader, 'POST', `/projects/${project.id}/final-submission-draft`, {
      projectPeriodId: finalPeriod.id,
      notes: 'MKT_ONLY 2-step lock',
      deliverableVersionIds: [delivVer.id],
    })
    const lockStatus = await apiJson<{ draftConcurrencyToken: string }>(
      request, leader, 'POST', `/projects/${project.id}/final-submission/request-lock`, {},
    )
    await apiJson(request, supervisor, 'POST', `/projects/${project.id}/final-submission/supervisor-lock`, {
      decision: 'LOCK',
      notes: 'MKT Final & Cold locked',
      concurrencyToken: lockStatus.draftConcurrencyToken,
    })

    // Stage 6: 30/50/20 Scheme (POL_SINGLE_30_50_20) & Non-blocking publish without Defense room (POL-06)
    let scheme = await apiJson<{
      id: number
      concurrencyToken: string
      components: Array<{ id: number; stage: string; scope: string }>
    }>(request, staffMkt, 'POST', '/evaluation-schemes', {
      projectId: project.id,
      projectPeriodId: evalPeriod.id,
      name: `POL-01 MKT Only ${suffix}`,
      passThreshold: 5.0,
      components: [
        { name: 'Cold Review (30%)', scope: 'COMMON', majorId: null, rubricId: mktBlueprint!.rubricId, projectWeightPercent: 37.5, studentWeightPercent: 30, requiredEvaluators: 1, stage: 'COLD', targetScope: 'PROJECT' },
        { name: 'Defense Review (50%)', scope: 'COMMON', majorId: null, rubricId: mktBlueprint!.rubricId, projectWeightPercent: 62.5, studentWeightPercent: 50, requiredEvaluators: 1, stage: 'DEFENSE', targetScope: 'PROJECT' },
        { name: 'GVHD 20%', scope: 'INDIVIDUAL', majorId: fixture.mktMajorId, rubricId: mktBlueprint!.rubricId, projectWeightPercent: 0, studentWeightPercent: 20, requiredEvaluators: 1, stage: 'ON_GOING', targetScope: 'STUDENT' },
      ],
      policy: {
        isDemo: false,
        approvalStatus: 'APPROVED',
        approvalReference: `QD-SMK-MKT-${suffix}`,
        formula: 'POL_SINGLE_30_50_20',
        calculationVersion: 'POL_V4_DECIMAL',
        roundingMode: 'AWAY_FROM_ZERO',
        decimalPlaces: 2,
        failingComponentThreshold: 4.0,
        individualGateWeights: [
          { gateNumber: 1, weightPercent: 30 },
          { gateNumber: 2, weightPercent: 35 },
          { gateNumber: 3, weightPercent: 35 },
        ],
      },
    })
    scheme = await apiJson(request, staffMkt, 'POST', `/evaluation-schemes/${scheme.id}/publish`, {
      concurrencyToken: scheme.concurrencyToken,
    })

    const coldComp = scheme.components.find(c => c.stage === 'COLD')!
    const defenseComp = scheme.components.find(c => c.stage === 'DEFENSE')!

    // D17 COI check + Confirm Defense Committee (no DefenseSession -> POL-06 non-blocking)
    const coiCommittee = await apiRaw(request, staffMkt, 'POST', `/projects/${project.id}/defense-committees`, {
      name: `Invalid MKT COI Committee ${suffix}`,
      members: [{ userId: supervisor.user.id, majorId: fixture.mktMajorId, role: 'CHAIR' }],
    })
    await expectProblem(coiCommittee, [409], 'EVALUATOR_ROLE_CONFLICT')

    let committee = await apiJson<{ id: number; concurrencyToken: string }>(
      request, staffMkt, 'POST', `/projects/${project.id}/defense-committees`, {
        name: `Smoke MKT Defense Committee ${suffix}`,
        members: [{ userId: evaluator.user.id, majorId: fixture.mktMajorId, role: 'CHAIR' }],
      },
    )
    committee = await apiJson(request, staffMkt, 'POST', `/defense-committees/${committee.id}/confirm`, {
      concurrencyToken: committee.concurrencyToken,
    })

    for (const comp of [coldComp, defenseComp]) {
      const assign = await apiJson<{ id: number }>(
        request, staffMkt, 'POST', `/projects/${project.id}/evaluation-assignments`, {
          evaluatorId: evaluator.user.id,
          projectPeriodId: evalPeriod.id,
          evaluationType: 'COMMITTEE',
          scope: comp.scope,
          componentId: comp.id,
        },
      )
      let draft = await apiJson<{ id: number; concurrencyToken: string; scores: Array<{ rubricCriterionId: number; maxScore: number }> }>(
        request, evaluator, 'POST', `/evaluation-assignments/${assign.id}/evaluation`,
      )
      draft = await apiJson(request, evaluator, 'PUT', `/evaluations/${draft.id}/draft`, {
        concurrencyToken: draft.concurrencyToken,
        comments: `MKT ${comp.stage} evaluation`,
        scores: draft.scores.map(sc => ({ rubricCriterionId: sc.rubricCriterionId, score: Math.round(sc.maxScore * 0.8 * 100) / 100, comments: null })),
      })
      await apiJson(request, evaluator, 'POST', `/evaluations/${draft.id}/finalize`, { concurrencyToken: draft.concurrencyToken })
    }

    // N6 Anti-Leak: Student cannot read unpublished score (403/404)
    const prePubRead = await apiRaw(request, leader, 'GET', `/projects/${project.id}/students/${leader.user.id}/result`)
    await expectProblem(prePubRead, [403, 404])

    // Stage 7: Non-blocking publish without Defense room -> Student sees published score
    const preview = await apiJson<{ canPublish: boolean; confirmationToken: string }>(
      request, staffMkt, 'GET', `/projects/${project.id}/result/preview`,
    )
    expect(preview.canPublish).toBe(true)
    await apiJson(request, staffMkt, 'POST', `/projects/${project.id}/results/publish-batch`, {
      confirmationToken: preview.confirmationToken,
    })

    // Stage 8: Appeal QD-04 + Revision v2
    const policy = await apiJson<{ id: number }>(request, staffMkt, 'POST', `/projects/${project.id}/result/appeal-policy`, {
      expectedVersion: 0,
      approvalReference: `QD04-MKT-${suffix}`,
    })
    const appealWin = await apiJson<{ id: number; concurrencyToken: string }>(request, staffMkt, 'POST', `/projects/${project.id}/result/appeal-windows`, {
      policyId: policy.id,
      opensAt: new Date(Date.now() - 3600_000).toISOString(),
      closesAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
      targets: [{ targetType: 'STUDENT', studentId: leader.user.id, resultVersion: 1 }],
    })
    let appeal = await apiJson<{ id: number; concurrencyToken: string }>(
      request, leader, 'POST', `/projects/${project.id}/result/correction-requests`, {
        source: 'STUDENT_APPEAL',
        appealKind: 'INDEPENDENT_80',
        policyId: policy.id,
        windowId: appealWin.id,
        targetType: 'STUDENT',
        studentId: leader.user.id,
        resultVersion: 1,
        componentId: coldComp.id,
        componentIds: [coldComp.id, defenseComp.id],
        reason: 'Phúc khảo điểm Cold + Defense ngành Marketing theo QD-04.',
      },
    )
    appeal = await apiJson(request, staffMkt, 'POST', `/projects/${project.id}/result/correction-requests/${appeal.id}/reviewer`, {
      concurrencyToken: appeal.concurrencyToken,
      reviewerId: appealReviewer.user.id,
    })
    const revCtx = await apiJson<{
      evaluations: Array<{ id: number; scores: Array<{ rubricCriterionId: number; maxScore: number }> }>
    }>(request, appealReviewer, 'GET', `/projects/${project.id}/result/correction-requests/${appeal.id}/review`)
    appeal = await apiJson(request, appealReviewer, 'PUT', `/projects/${project.id}/result/correction-requests/${appeal.id}/review`, {
      concurrencyToken: appeal.concurrencyToken,
      proposal: 'AMEND',
      reason: 'Xác nhận điều chỉnh điểm chiến dịch Marketing.',
      amendments: [{
        evaluationId: revCtx.evaluations[0].id,
        criterionId: revCtx.evaluations[0].scores[0].rubricCriterionId,
        score: Math.min(revCtx.evaluations[0].scores[0].maxScore, 9.0),
        reason: 'Bằng chứng A/B sandbox đạt chuẩn.',
      }],
    })
    const appealPreview = await apiJson<{ confirmationToken: string }>(
      request, staffMkt, 'GET', `/projects/${project.id}/result/correction-requests/${appeal.id}/preview`,
    )
    await apiJson(request, staffMkt, 'POST', `/projects/${project.id}/result/correction-requests/${appeal.id}/decision`, {
      concurrencyToken: appeal.concurrencyToken,
      confirmationToken: appealPreview.confirmationToken,
      decision: 'ACCEPTED',
      reason: 'Công bố bản đính chính v2 ngành Marketing.',
    })
    const v2 = await apiJson<{ version: number }>(request, leader, 'GET', `/projects/${project.id}/students/${leader.user.id}/result`)
    expect(v2.version).toBe(2)

    // Stage 9: Close appeal window -> Archive + Read-only Chat + 7-part archive UI & Breadcrumb
    const directChat = await apiJson<{ id: number }>(request, supervisor, 'POST', '/chat/conversations/direct', {
      recipientUserId: String(leader.user.id),
    })
    await apiJson(request, staffMkt, 'POST', `/projects/${project.id}/result/appeal-windows/${appealWin.id}/close`, {
      concurrencyToken: appealWin.concurrencyToken,
    })
    const latestProject = await apiJson<{ concurrencyToken: string }>(request, staffMkt, 'GET', `/projects/${project.id}`)
    await apiJson(request, staffMkt, 'POST', `/projects/${project.id}/archive`, {
      concurrencyToken: latestProject.concurrencyToken,
      reason: 'Đóng gói hồ sơ kiểm định 7 phần ngành Marketing (MKT_ONLY).',
    })
    const chatAfter = await apiRaw(request, supervisor, 'POST', `/chat/conversations/${directChat.id}/messages`, {
      clientMessageId: crypto.randomUUID(),
      body: 'Should be blocked with 409 CHAT_READ_ONLY',
    })
    await expectProblem(chatAfter, [409], 'CHAT_READ_ONLY')

    const staffCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    try {
      const archivePage = await staffCtx.newPage()
      await openUiAs(archivePage, staffMkt, `/department/projects/${project.id}/archive-view`)
      await expect(archivePage.getByRole('navigation', { name: /breadcrumb/i })).toBeVisible()
      await expect(archivePage.getByRole('heading', { name: /Hồ sơ lưu trữ/i })).toBeVisible()
      await expect(archivePage.getByRole('heading', { name: /1\./ })).toBeVisible()
      await expect(archivePage.getByRole('heading', { name: /6\. Hồ sơ bàn giao cuối kỳ/i })).toBeVisible()
      await expect(archivePage.getByRole('heading', { name: /7\. Tổng hợp Phúc khảo/i })).toBeVisible()
      await expectTapTargetAtLeast44(archivePage.getByRole('button', { name: 'Tải lại' }), 'MKT Archive dossier refresh button')
    } finally {
      await staffCtx.close()
    }
  })
})
