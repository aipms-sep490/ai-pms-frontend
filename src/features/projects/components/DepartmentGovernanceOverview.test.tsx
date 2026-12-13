import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import type { ProjectGovernance } from '../api/project-governance-api'
import { DepartmentGovernanceOverview } from './DepartmentGovernanceOverview'

afterEach(cleanup)
it('groups unfinished evaluations without exposing assignment IDs and resolves the actor department', () => {
  render(<MemoryRouter><DepartmentGovernanceOverview governance={{ ...base, leadDepartment: { departmentId: 2, name: 'Khoa IT' }, blockers: ['EVALUATION_NOT_FINALIZED:37', 'EVALUATION_NOT_FINALIZED:38', 'EVALUATION_NOT_FINALIZED:37', 'DEMO_SCHEME_NOT_OFFICIAL'] }} /></MemoryRouter>)
  expect(screen.getByText(/Còn 2 bài chấm chưa được chốt/)).toBeTruthy()
  expect(screen.queryByText(/EVALUATION_NOT_FINALIZED/)).toBeNull()
  expect(screen.queryByText('Khoa #2')).toBeNull()
  expect(screen.getAllByText('Khoa IT')).toHaveLength(2)
  expect(screen.getByText(/Phương án đang ở chế độ demo/)).toBeTruthy()
})
const base: ProjectGovernance = { projectId: 9, projectStatus: 'ACTIVE', leadDepartment: null, participatingDepartments: [], actorScope: { departmentId: 2, isAdmin: false }, allowedActions: ['READ_GOVERNANCE'], blockers: ['ACADEMIC_SCOPE_UNKNOWN'], academicScopeProvenance: 'UNKNOWN', resultPublicationStatus: 'NOT_PUBLISHED', readiness: { canSubmitFinal: false, canEvaluate: false, canPublishResult: false, isProjectActive: true, hasPrimarySupervisor: true }, evaluators: [] }
it('explains unknown academic scope and directs the user to the same project dossier', () => {
  render(<MemoryRouter><DepartmentGovernanceOverview governance={base} /></MemoryRouter>)
  expect(screen.getByText('Chưa xác minh được phạm vi khoa và ngành của hồ sơ đăng ký.')).toBeTruthy()
  expect(screen.getAllByText('Chưa sẵn sàng')).toHaveLength(5)
  expect(screen.getByText('Chưa công bố')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Đối chiếu hồ sơ thẩm định' }).getAttribute('href')).toBe('/department/projects/review/9')
  expect(screen.queryByRole('button')).toBeNull()
})
it('uses server readiness independently of the viewing actor permission', () => {
  render(<MemoryRouter><DepartmentGovernanceOverview governance={{ ...base, academicScopeProvenance: 'FROZEN_REGISTRATION_SNAPSHOT', leadDepartment: { departmentId: 1, name: 'Khoa chủ trì' }, participatingDepartments: [{ departmentId: 2, name: 'Khoa tham gia' }], blockers: [], readiness: { ...base.readiness!, canPublishResult: true } }} /></MemoryRouter>)
  expect(screen.getByText('Đã khóa theo hồ sơ đăng ký')).toBeTruthy()
  expect(screen.getAllByText('Khoa tham gia', { selector: 'dd' })).toHaveLength(2)
  expect(screen.getAllByText('Đủ điều kiện theo kiểm tra hiện tại').length).toBeGreaterThanOrEqual(1)
  expect(screen.getByRole('link', { name: 'Xem trạng thái bảo vệ & FAP' }).getAttribute('href')).toBe('/department/projects/9/result')
  expect(screen.getByRole('link', { name: 'Mở Đề xuất Hội đồng bảo vệ' }).getAttribute('href')).toBe('/department/council-proposals')
  expect(screen.queryByRole('button', { name: /Công bố/ })).toBeNull()
})
it('does not treat absent readiness as ready and preserves unrecognized blockers', () => {
  render(<MemoryRouter><DepartmentGovernanceOverview governance={{ ...base, readiness: undefined, blockers: ['UNRECOGNIZED_SERVER_REASON'] }} /></MemoryRouter>)
  expect(screen.getAllByText('Chưa có kết luận')).toHaveLength(5)
  expect(screen.getByText('UNRECOGNIZED_SERVER_REASON')).toBeTruthy()
})

it('shows scored Review Gate statuses and 20% process score completion on Stage 2 when timeline data is provided', () => {
  render(
    <MemoryRouter>
      <DepartmentGovernanceOverview
        governance={base}
        gateTimeline={{
          projectId: '9',
          projectCode: 'PRJ-9',
          projectName: 'Demo',
          projectMode: 'INTERDISCIPLINARY',
          major: 'SE + MKT',
          effectivePolicyVersion: '1',
          currentGateCode: 'G3',
          capabilities: { canSubmitPackage: false, canSubmitRevision: false, blockingReasons: [] },
          gates: [
            { gateInstanceId: '101', code: 'G1', title: 'Gate 1', objective: '', status: 'PASSED', reviewEligibility: 'READY', isRequired: true, windowStart: '', windowEnd: '', blockingReasons: [], requirements: [] },
            { gateInstanceId: '102', code: 'G2', title: 'Gate 2', objective: '', status: 'PASSED', reviewEligibility: 'READY', isRequired: true, windowStart: '', windowEnd: '', blockingReasons: [], requirements: [] },
            { gateInstanceId: '103', code: 'G3', title: 'Gate 3', objective: '', status: 'PASSED', reviewEligibility: 'READY', isRequired: true, windowStart: '', windowEnd: '', blockingReasons: [], requirements: [] },
          ],
        }}
        processScores={{
          projectId: 9,
          viewerRole: 'DEPARTMENT_STAFF',
          canEdit: false,
          gateWeights: [{ gateNumber: 1, weightPercent: 20 }, { gateNumber: 2, weightPercent: 30 }, { gateNumber: 3, weightPercent: 50 }],
          gateStatuses: [
            { gateInstanceId: 101, gateNumber: 1, gateCode: 'G1', status: 'PASSED' },
            { gateInstanceId: 102, gateNumber: 2, gateCode: 'G2', status: 'PASSED' },
            { gateInstanceId: 103, gateNumber: 3, gateCode: 'G3', status: 'PASSED' },
          ],
          students: [
            {
              studentId: 1,
              studentName: 'Nguyễn Văn A',
              majorId: 1,
              cumulativeScore: 9.0,
              isComplete: true,
              gateScores: [
                { id: 1, gateInstanceId: 101, gateNumber: 1, studentId: 1, supervisorAssignmentId: 1, score: 9, gateWeightPercent: 20, mentorReferenceNotes: null, comments: null, status: 'FINALIZED', concurrencyToken: 't1', updatedAt: '', finalizedAt: '' },
                { id: 2, gateInstanceId: 102, gateNumber: 2, studentId: 1, supervisorAssignmentId: 1, score: 9, gateWeightPercent: 30, mentorReferenceNotes: null, comments: null, status: 'FINALIZED', concurrencyToken: 't2', updatedAt: '', finalizedAt: '' },
                { id: 3, gateInstanceId: 103, gateNumber: 3, studentId: 1, supervisorAssignmentId: 1, score: 9, gateWeightPercent: 50, mentorReferenceNotes: null, comments: null, status: 'FINALIZED', concurrencyToken: 't3', updatedAt: '', finalizedAt: '' },
              ],
            },
          ],
        }}
      />
    </MemoryRouter>,
  )
  expect(screen.getByText(/Đã đạt 3\/3 Chặng/)).toBeTruthy()
  expect(screen.getByText(/G1: Đã đạt/)).toBeTruthy()
  expect(screen.getByText(/G2: Đã đạt/)).toBeTruthy()
  expect(screen.getByText(/G3: Đã đạt/)).toBeTruthy()
  expect(screen.getAllByRole('link', { name: 'Xem tiến trình Chặng (1–3)' })[0].getAttribute('href')).toBe('/department/projects/9/review-gates')
})

it('shows 6/6 completed stages, active evaluator counts, and a green completion banner for COMPLETED published projects', () => {
  const completed: ProjectGovernance = {
    projectId: 110018,
    projectStatus: 'COMPLETED',
    leadDepartment: { departmentId: 1, name: '[TEST] Khoa Công nghệ thông tin' },
    participatingDepartments: [{ departmentId: 2, name: '[TEST] Khoa Quản trị kinh doanh' }],
    actorScope: { departmentId: 1, isAdmin: false },
    allowedActions: ['READ_GOVERNANCE'],
    blockers: ['PROJECT_READ_ONLY'],
    academicScopeProvenance: 'FROZEN_REGISTRATION_SNAPSHOT',
    finalSubmissionStatus: 'LOCKED',
    resultPublicationStatus: 'PUBLISHED',
    readiness: { canSubmitFinal: false, canEvaluate: false, canPublishResult: false, isProjectActive: false, hasPrimarySupervisor: true },
    evaluators: [
      { assignmentId: 1, evaluatorId: 11, evaluationType: 'LECTURER', scope: 'COMMON', majorId: null, studentId: null, status: 'ACTIVE' },
      { assignmentId: 2, evaluatorId: 12, evaluationType: 'COMMITTEE', scope: 'COMMON', majorId: null, studentId: null, status: 'ACTIVE' },
      { assignmentId: 3, evaluatorId: 13, evaluationType: 'LECTURER', scope: 'COMMON', majorId: null, studentId: null, status: 'REVOKED' },
    ],
  }
  render(<MemoryRouter><DepartmentGovernanceOverview governance={completed} /></MemoryRouter>)

  expect(screen.getByText('Đồ án đã hoàn thành & công bố kết quả cho sinh viên')).toBeTruthy()
  expect(screen.queryByText('Điều kiện cần xử lý')).toBeNull()
  expect(screen.queryByText('Chưa sẵn sàng')).toBeNull()
  expect(screen.getByText('6/6')).toBeTruthy()
  expect(screen.getByText('2 phân công hiệu lực · 1 đã thu hồi')).toBeTruthy()
  expect(screen.getByRole('link', { name: /Xem kết quả đã công bố/ }).getAttribute('href')).toBe('/department/projects/110018/result')
})
