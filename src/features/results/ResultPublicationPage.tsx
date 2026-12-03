import { getEvaluationSchemes, getProjectEvaluationAssignments } from '../../services/api/evaluations.api'
import { readAllPages } from '../../services/api/paged-read'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { projectEvaluationPaths } from '../evaluations/project-evaluation-paths'
import { WorkspacePage } from '../../components/ui/WorkspacePage'
import { Button } from '../../components/ui/Button'
import { ActionVerdict } from '../../components/ui/ActionVerdict'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { StatTileRow } from '../../components/ui/StatTileRow'
import { ImpactDiffSheet, type ImpactDiffRow } from '../../components/ui/WorkspacePrimitives'
import * as results from '../../services/api/project-results.api'
import { HttpError } from '../../services/http/http-client'
import { departmentError } from '../department/hooks/useDepartmentSection'
import type { ProjectResult, ResultPreview, StudentResult } from './result-types'
import { StudentResultPublicationPanel } from './StudentResultPublicationPanel'
import { ProjectResultBreakdown } from './ProjectResultBreakdown'
import { ResourcePermissionNotice } from '../../components/ui/ResourcePermissionNotice'
import { useProjectCapabilities } from '../capabilities/useProjectCapabilities'
import type { ProjectCapabilities } from '../capabilities/capabilities-types'
import { env } from '../../app/config/env'
import { ResultHistoryPanel } from './ResultHistoryPanel'
import { ScoreCalibrationPanel } from '../ai-suite/EvaluationAiPanels'

const outcome = (value: string | null) => ({
  PASS: 'Đạt',
  FAIL: 'Chưa đạt',
  PASSED: 'Đạt',
  FAILED: 'Chưa đạt',
  FAILED_TOTAL: 'Chưa đạt (Tổng điểm < ngưỡng)',
  FAILED_COMPONENT_FLOOR: 'Chưa đạt (Điểm thành phần < sàn)',
  DEFENSE_ABSENT: 'Vắng bảo vệ (0.00 Defense)',
}[value ?? ''] ?? value ?? 'Chưa có kết luận')
const calculationRuleLabel = (rule: string | null | undefined) => {
  if (!rule) return ''
  const map: Record<string, string> = {
    COMPONENT_WEIGHTS: 'Tính theo trọng số từng thành phần đánh giá',
    WEIGHTED_AVERAGE: 'Trung bình có trọng số theo cấu hình phương án',
    AVERAGE: 'Trung bình cộng các phiếu chấm',
  }
  return map[rule] ?? rule
}
const leadPublicationMessage = 'Chỉ khoa chủ trì được công bố kết quả học thuật. Quyền hiện tại của bạn do hệ thống xác minh theo phạm vi đồ án.'

function safeGetProjectStudentResults(projectId: number): Promise<StudentResult[] | null> {
  try {
    const fn = results.getProjectStudentResults
    return typeof fn === 'function' ? fn(projectId).catch(() => null) : Promise.resolve(null)
  } catch {
    return Promise.resolve(null)
  }
}

function safeGetEvaluationSchemes(projectId: number) {
  try {
    return typeof getEvaluationSchemes === 'function'
      ? getEvaluationSchemes(projectId).catch(() => null)
      : Promise.resolve(null)
  } catch {
    return Promise.resolve(null)
  }
}

export function ResultPublicationPage() {
  const projectId = Number(useParams().projectId)
  const [labels, setLabels] = useState<{ project: string; majors: Record<number, string>; students: Record<number, string> }>({ project: '', majors: {}, students: {} })
  useEffect(() => {
    let active = true
    setLabels({ project: '', majors: {}, students: {} })
    void readAllPages(page => getProjectEvaluationAssignments(projectId, undefined, undefined, page)).then(items => {
      if (!active) return
      const majors: Record<number, string> = {}, students: Record<number, string> = {}
      for (const item of items) {
        if (item.majorId && item.majorName) majors[item.majorId] = item.majorName
        if (item.studentId && item.studentName) students[item.studentId] = item.studentName
      }
      setLabels({ project: items.find(item => item.projectTitle)?.projectTitle ?? '', majors, students })
    }).catch(() => undefined)
    return () => { active = false }
  }, [projectId])
  const paths = projectEvaluationPaths(projectId, useLocation().pathname)
  const capabilities = useProjectCapabilities(projectId)
  const canPublish = capabilities.can('publish_project_result')
  const publicationAuthority = useRef({ projectId, data: capabilities.data, allowed: false })
  useEffect(() => { publicationAuthority.current = { projectId, data: capabilities.data, allowed: canPublish } }, [projectId, capabilities.data, canPublish])
  const [preview, setPreview] = useState<ResultPreview | null>(null), [published, setPublished] = useState<ProjectResult | null>(null)
  const [rosterStudents, setRosterStudents] = useState<Array<{ studentId: number; departmentId: number }>>([])
  const [publishedStudents, setPublishedStudents] = useState<StudentResult[]>([])
  const [studentCoverageLoaded, setStudentCoverageLoaded] = useState(false)
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [confirmed, setConfirmed] = useState<ProjectCapabilities | null>(null)
  const [studentPanelRevision, setStudentPanelRevision] = useState(0)
  const [error, setError] = useState<string | null>(null), [notice, setNotice] = useState<string | null>(null), [successNotice, setSuccessNotice] = useState<string | null>(null)
  const version = useRef(0), lock = useRef(false), errorSummary = useRef<HTMLDivElement>(null)
  const validId = Number.isSafeInteger(projectId) && projectId > 0
  useEffect(() => { if (error) errorSummary.current?.focus() }, [error])

  const load = useCallback(async () => {
    const current = ++version.current
    setLoading(true); setError(null); setNotice(null); setConfirmed(null); setPreview(null); setPublished(null)
    setRosterStudents([]); setPublishedStudents([]); setStudentCoverageLoaded(false)
    if (!Number.isSafeInteger(projectId) || projectId < 1) { setError('Mã đồ án không hợp lệ.'); setLoading(false); return }
    const coveragePromise = Promise.all([
      safeGetEvaluationSchemes(projectId),
      safeGetProjectStudentResults(projectId),
    ])
    try {
      const [result, [schemes, studentList]] = await Promise.all([
        results.getProjectResult(projectId),
        coveragePromise,
      ])
      if (current !== version.current) return
      setPublished(result)
      if (Array.isArray(schemes) && Array.isArray(studentList)) {
        const seen = new Set<number>()
        const roster: Array<{ studentId: number; departmentId: number }> = []
        for (const scheme of schemes) {
          if (scheme.status !== 'PUBLISHED') continue
          for (const student of scheme.students ?? []) {
            if (seen.has(student.studentId)) continue
            seen.add(student.studentId)
            roster.push({ studentId: student.studentId, departmentId: student.departmentId })
          }
        }
        setRosterStudents(roster)
        setPublishedStudents(studentList)
        setStudentCoverageLoaded(true)
      }
      if (!result) {
        try {
          const next = await results.getResultPreview(projectId)
          if (current === version.current) setPreview(next)
        } catch (reason) {
          if (current !== version.current) return
          if (reason instanceof HttpError && reason.status === 409) setNotice(reason.problem?.detail || 'Cần phương án đánh giá đã công bố và hồ sơ bàn giao đã khóa để xem trước kết quả.')
          else setError(departmentError(reason).message)
        }
      }
    } catch (reason) { if (current === version.current) setError(departmentError(reason).message) }
    finally { if (current === version.current) setLoading(false) }
  }, [projectId])
  useEffect(() => { const requestVersion = version; void load(); return () => { requestVersion.current++ } }, [load])

  const managedDeptIds = capabilities.data?.managedDepartmentIds ?? []
  const scopedRoster = managedDeptIds.length > 0
    ? rosterStudents.filter(s => managedDeptIds.includes(s.departmentId))
    : rosterStudents
  const publishedStudentIds = new Set(publishedStudents.map(s => s.studentId))
  const totalStudentsCount = scopedRoster.length
  const publishedStudentsCount = scopedRoster.filter(s => publishedStudentIds.has(s.studentId)).length
  const unpublishedStudentsCount = Math.max(0, totalStudentsCount - publishedStudentsCount)
  const hasUnpublishedStudents = Boolean(published && studentCoverageLoaded && totalStudentsCount > 0 && unpublishedStudentsCount > 0)
  const allStudentsPublished = Boolean(published && studentCoverageLoaded && totalStudentsCount > 0 && unpublishedStudentsCount === 0)
  const canPublishRemainingStudents = Boolean(
    hasUnpublishedStudents
    && capabilities.data
    && !capabilities.loading
    && capabilities.data.leadDepartmentId != null
    && capabilities.data.managedDepartmentIds.includes(capabilities.data.leadDepartmentId),
  )

  const [singleDiffOpen, setSingleDiffOpen] = useState(false)
  const [batchDiffOpen, setBatchDiffOpen] = useState(false)
  const [remainingDiffOpen, setRemainingDiffOpen] = useState(false)
  const pendingPublishAuthority = useRef<{ version: number; token: string; confirmedData: ProjectCapabilities | null } | null>(null)

  function publish() {
    if (lock.current || !canPublish || !preview?.canPublish || !confirmed || confirmed !== capabilities.data) return
    pendingPublishAuthority.current = { version: version.current, token: preview.confirmationToken, confirmedData: confirmed }
    setSingleDiffOpen(true)
  }

  async function executePublish() {
    const pending = pendingPublishAuthority.current
    setSingleDiffOpen(false)
    pendingPublishAuthority.current = null
    if (
      lock.current
      || !pending
      || pending.version !== version.current
      || !publicationAuthority.current.allowed
      || publicationAuthority.current.projectId !== projectId
      || publicationAuthority.current.data !== pending.confirmedData
      || !confirmed
      || confirmed !== capabilities.data
    ) return
    lock.current = true; setBusy(true); setSuccessNotice(null)
    const current = pending.version
    try {
      await results.publishProjectResult(projectId, pending.token)
      capabilities.retry()
      if (current === version.current) { setStudentPanelRevision(v => v + 1); await load() }
    } catch (reason) {
      capabilities.retry()
      if (current !== version.current) return
      if (reason instanceof HttpError && reason.status === 409) await load()
      const msg = reason instanceof HttpError && reason.status === 422 && (reason.problem?.code === 'INCOMPLETE_SCORES' || reason.problem?.errorCode === 'INCOMPLETE_SCORES')
        ? 'Chưa đủ phiếu chấm đã khóa (INCOMPLETE_SCORES) — không thể quy thiếu thành 0.'
        : departmentError(reason).message
      setConfirmed(null); setPreview(null); setError(msg + ' Hãy tải lại và kiểm tra bản xem trước mới.')
    } finally { lock.current = false; setBusy(false) }
  }

  async function executePublishBatch() {
    if (lock.current || !canPublish || !preview?.canPublish || !confirmed || confirmed !== capabilities.data) return
    lock.current = true; setBusy(true); setSuccessNotice(null)
    const current = version.current, token = preview.confirmationToken
    try {
      if (current !== version.current || !publicationAuthority.current.allowed || publicationAuthority.current.projectId !== projectId || publicationAuthority.current.data !== confirmed) return
      const saved = await results.publishBatchResults(projectId, token)
      setBatchDiffOpen(false)
      capabilities.retry()
      if (current === version.current) {
        const count = saved?.studentResults?.length ?? 0
        setSuccessNotice(count > 0
          ? `Đã công bố chính thức kết quả đồ án và điểm cá nhân cho ${count} sinh viên. Sinh viên hiện đã có thể xem điểm.`
          : 'Đã công bố chính thức kết quả toàn nhóm.')
        setStudentPanelRevision(v => v + 1)
        await load()
      }
    } catch (reason) {
      setBatchDiffOpen(false)
      capabilities.retry()
      if (current !== version.current) return
      if (reason instanceof HttpError && reason.status === 409) await load()
      const msg = reason instanceof HttpError && reason.status === 422 && (reason.problem?.code === 'INCOMPLETE_SCORES' || reason.problem?.errorCode === 'INCOMPLETE_SCORES')
        ? 'Chưa đủ phiếu chấm đã khóa (INCOMPLETE_SCORES) — toàn bộ giao dịch công bố đã được giữ nguyên.'
        : departmentError(reason).message
      setConfirmed(null); setPreview(null); setError(msg + ' Hãy tải lại và kiểm tra bản xem trước mới.')
    } finally { lock.current = false; setBusy(false) }
  }

  async function executePublishRemainingStudents() {
    if (lock.current || !published || !canPublishRemainingStudents) return
    lock.current = true; setBusy(true); setError(null); setSuccessNotice(null)
    const current = version.current
    try {
      const saved = await results.publishBatchResults(projectId, published.policyConcurrencyToken || 'publish-remaining-students')
      setRemainingDiffOpen(false)
      capabilities.retry()
      if (current === version.current) {
        const count = saved?.studentResults?.length ?? unpublishedStudentsCount
        setSuccessNotice(`Đã công bố điểm cá nhân cho ${count} sinh viên còn lại. Sinh viên hiện đã có thể xem kết quả tại trang Kết quả đồ án.`)
        setStudentPanelRevision(v => v + 1)
        await load()
      }
    } catch (reason) {
      setRemainingDiffOpen(false)
      capabilities.retry()
      if (current !== version.current) return
      if (reason instanceof HttpError && reason.status === 409) {
        setStudentPanelRevision(v => v + 1)
        await load()
      }
      const msg = reason instanceof HttpError && reason.status === 422 && (reason.problem?.code === 'INCOMPLETE_SCORES' || reason.problem?.errorCode === 'INCOMPLETE_SCORES')
        ? 'Chưa đủ phiếu chấm đã khóa cho một số sinh viên (INCOMPLETE_SCORES) — toàn bộ giao dịch đã được giữ nguyên. Hãy kiểm tra chi tiết từng sinh viên bên dưới.'
        : departmentError(reason).message
      setError(msg)
    } finally { lock.current = false; setBusy(false) }
  }

  function publishBatch() {
    if (lock.current || !canPublish || !preview?.canPublish || !confirmed || confirmed !== capabilities.data) return
    setBatchDiffOpen(true)
  }

  const publishedDateLabel = published ? new Date(published.publishedAt).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : ''
  const verdictCaption = !published
    ? 'Chờ xác nhận công bố.'
    : hasUnpublishedStudents
      ? `Mới công bố cấp đồ án · Còn ${unpublishedStudentsCount}/${totalStudentsCount} sinh viên chưa công bố.`
      : allStudentsPublished
        ? `Đã công bố tới toàn bộ ${publishedStudentsCount}/${totalStudentsCount} sinh viên.`
        : 'Đã công bố kết quả cấp đồ án.'
  const publicationTileValue = !published
    ? (preview?.canPublish ? 'Sẵn sàng' : 'Chưa đủ ĐK')
    : hasUnpublishedStudents
      ? 'Chờ công bố SV'
      : 'Đã công bố'
  const publicationTileTone = !published
    ? (preview?.canPublish ? 'info' : 'warning')
    : hasUnpublishedStudents
      ? 'warning'
      : 'success'
  const publicationTileCaption = !published
    ? `${preview?.blockers.length ?? 0} điều kiện cần kiểm tra.`
    : hasUnpublishedStudents
      ? `Đồ án đã công bố · ${publishedStudentsCount}/${totalStudentsCount} sinh viên`
      : allStudentsPublished
        ? `${publishedStudentsCount}/${totalStudentsCount} sinh viên · ${publishedDateLabel}`
        : publishedDateLabel

  const affectedStudentCount = preview?.affectedStudentCount
    ?? (preview?.students && preview.students.length > 0 ? preview.students.length : null)
    ?? (totalStudentsCount > 0 ? totalStudentsCount : null)
  const previewWarningRows: ImpactDiffRow[] = (preview?.warnings ?? []).map((warning, idx) => ({
    label: `Cảnh báo chất lượng #${idx + 1}`,
    before: warning.code || 'QD-05',
    after: warning.message,
    highlight: 'warning',
  }))

  return <WorkspacePage size="wide" className="academic-capability-page" title={canPublish ? 'Công bố kết quả đồ án' : 'Theo dõi kết quả đồ án'} eyebrow={labels.project || 'Kết quả đồ án'} backTo={paths.admin ? '/admin/access' : '/department/portfolio'} backLabel={paths.admin ? 'Quản trị hệ thống' : 'Danh mục đồ án'} description={canPublish ? 'Kiểm tra phương án đánh giá, hồ sơ bàn giao và kết quả trước khi công bố.' : 'Xem phương án đánh giá, hồ sơ bàn giao và kết quả trong chế độ theo dõi.'}>
    <ImpactDiffSheet
      open={singleDiffOpen}
      danger
      busy={busy}
      title="Công bố kết quả đồ án?"
      summary="Điểm và kết luận của 1 đồ án sẽ được lưu theo bản xem trước vừa kiểm tra. Công bố không thể hoàn tác trực tiếp; chỉ có thể đính chính bằng quy trình riêng. Lưu ý: thao tác này chỉ chốt điểm cấp đồ án — sinh viên chỉ thấy điểm sau khi công bố thêm điểm cá nhân từng sinh viên."
      confirmLabel="Xác nhận công bố"
      rows={[
        {
          label: 'Sinh viên bị ảnh hưởng',
          before: 'Chưa công bố',
          after: affectedStudentCount != null ? `${affectedStudentCount} sinh viên thuộc đồ án` : 'Toàn bộ sinh viên thuộc đồ án',
          highlight: 'danger',
        },
        { label: 'Điểm xem trước', before: 'Bản xem trước', after: `${preview?.totalScore ?? '—'} / Ngưỡng ${preview?.passThreshold ?? '—'}`, highlight: 'neutral' },
        { label: 'Kết luận', before: 'Chờ xác nhận', after: outcome(preview?.outcomeDetail ?? preview?.outcome ?? null), highlight: 'warning' },
        ...previewWarningRows,
      ]}
      onClose={() => { pendingPublishAuthority.current = null; setSingleDiffOpen(false) }}
      onConfirm={() => void executePublish()}
    />
    <ImpactDiffSheet
      open={batchDiffOpen}
      danger
      busy={busy}
      title="Công bố hàng loạt toàn nhóm?"
      summary="Ghi đồng thời kết quả đồ án và toàn bộ sinh viên trong 1 giao dịch nguyên tử (điểm + nhận xét). Sinh viên sẽ thấy điểm ngay sau khi xác nhận. Không thể hoàn tác trực tiếp."
      confirmLabel="Công bố toàn nhóm"
      rows={[
        {
          label: 'Sinh viên bị ảnh hưởng',
          before: 'Chưa công bố',
          after: affectedStudentCount != null ? `Kết quả đồ án + ${affectedStudentCount} sinh viên` : 'Kết quả đồ án + toàn bộ sinh viên',
          highlight: 'danger',
        },
        { label: 'Điểm xem trước', before: 'Bản xem trước', after: `${preview?.totalScore ?? '—'} / Ngưỡng ${preview?.passThreshold ?? '—'}`, highlight: 'neutral' },
        { label: 'Kết luận', before: 'Chờ xác nhận', after: outcome(preview?.outcomeDetail ?? preview?.outcome ?? null), highlight: 'warning' },
        ...previewWarningRows,
      ]}
      onClose={() => setBatchDiffOpen(false)}
      onConfirm={() => void executePublishBatch()}
    />
    <ImpactDiffSheet
      open={remainingDiffOpen}
      danger
      busy={busy}
      title={`Công bố điểm cho ${unpublishedStudentsCount} sinh viên còn lại?`}
      summary={`Hệ thống sẽ công bố đồng thời điểm cá nhân và nhận xét cho toàn bộ ${unpublishedStudentsCount} sinh viên chưa công bố trong 1 giao dịch nguyên tử. Không thể hoàn tác trực tiếp.`}
      confirmLabel={`Công bố ${unpublishedStudentsCount} sinh viên`}
      rows={[
        { label: 'Kết quả cấp đồ án', before: `Đã công bố (${published?.totalScore ?? '—'})`, after: 'Giữ nguyên phiên bản hiện tại', highlight: 'neutral' },
        { label: 'Điểm cá nhân sinh viên', before: `${publishedStudentsCount}/${totalStudentsCount} đã công bố`, after: `${totalStudentsCount}/${totalStudentsCount} đã công bố tới sinh viên`, highlight: 'danger' },
      ]}
      onClose={() => setRemainingDiffOpen(false)}
      onConfirm={() => void executePublishRemainingStudents()}
    />
    {!published && <ResourcePermissionNotice loading={capabilities.loading} error={capabilities.error} allowed={canPublish} reason={capabilities.reasonLabel('publish_project_result')} onRetry={capabilities.retry} />}
    <section className="workspace-surface space-y-3 p-4 sm:p-5"><h2 className="font-heading font-semibold">{canPublish ? 'Bước 1 · Đã chốt điểm và điều kiện' : 'Thông tin đánh giá và kết quả'}</h2><p className="text-sm text-ink-muted">Trình tự kiểm tra: hồ sơ bàn giao → phương án đánh giá đã công bố → phân công và điểm của người chấm → bản xem trước → xác nhận công bố. Điểm đồ án và từng sinh viên do hệ thống tính; chính sách cũ chỉ để tra cứu lịch sử.</p>{validId && <div className="flex flex-wrap gap-3"><Link className="inline-flex min-h-11 items-center font-semibold text-primary underline" to={paths.submission}>Kiểm tra hồ sơ bàn giao</Link><Link className="inline-flex min-h-11 items-center font-semibold text-primary underline" to={paths.scheme}>{capabilities.can('manage_evaluation_scheme') ? 'Quản lý phương án đánh giá' : 'Xem phương án đánh giá'}</Link><Link className="inline-flex min-h-11 items-center font-semibold text-primary underline" to={paths.evaluators}>{capabilities.can('manage_evaluators') ? 'Phân công người chấm' : 'Xem phân công người chấm'}</Link></div>}</section>
    {error && <div ref={errorSummary} tabIndex={-1} role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg p-4 text-sm text-status-error-text">{error}</div>}
    {successNotice && <div role="status" className="rounded-lg border border-status-success-border bg-status-success-bg p-4 text-sm font-medium text-status-success-text">{successNotice}</div>}
    <Button className="min-h-11 resource-permission-action" variant="secondary" disabled={busy || loading || !validId} onClick={() => { setSuccessNotice(null); capabilities.retry(); void load() }}>Tải lại kết quả</Button>
    {loading && <p role="status" className="workspace-surface p-4 text-sm text-ink-muted">Đang tải kết quả và bản xem trước…</p>}
    {!loading && notice && <p role="status" className="rounded-lg border border-status-warning-border bg-status-warning-bg p-4 text-sm text-status-warning-text">{notice}</p>}
    {!loading && (published || preview) && (
      <StatTileRow
        tiles={[
          { icon: 'score', label: published ? 'Điểm chính thức' : 'Điểm xem trước', value: published ? published.totalScore : (preview?.totalScore ?? '—'), hero: true, caption: published ? `Công bố phiên bản v${published.version}` : 'Tính theo phương án đánh giá hiện hành.' },
          { icon: 'rule', label: 'Ngưỡng đạt', value: published ? published.passThreshold : (preview?.passThreshold ?? '—'), tone: 'info', caption: 'Ngưỡng chuẩn của kỳ đồ án.' },
          { icon: 'verified', label: 'Kết luận', value: outcome(published ? (published.outcomeDetail ?? published.outcome) : (preview?.outcomeDetail ?? preview?.outcome ?? null)), tone: (published?.outcome ?? preview?.outcome)?.toUpperCase().startsWith('PASS') ? 'success' : 'warning', caption: verdictCaption },
          { icon: 'lock', label: 'Trạng thái công bố', value: publicationTileValue, tone: publicationTileTone, caption: publicationTileCaption },
        ]}
      />
    )}
    {!loading && hasUnpublishedStudents && (
      <section aria-label="Cảnh báo sinh viên chưa được công bố điểm" className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-status-warning-border bg-status-warning-bg p-4 sm:p-5">
        <div className="min-w-0 flex-1 space-y-1">
          <h2 className="font-heading text-base font-semibold text-status-warning-text">
            Còn {unpublishedStudentsCount}/{totalStudentsCount} sinh viên chưa được công bố điểm cá nhân
          </h2>
          <p className="text-sm text-ink">
            Kết quả cấp đồ án đã được công bố, nhưng sinh viên <strong>chỉ xem được điểm trên trang Kết quả đồ án sau khi bảng điểm cá nhân được công bố</strong>.
            {canPublishRemainingStudents
              ? ' Bấm nút bên phải để công bố đồng thời cho toàn bộ sinh viên còn lại trong một bước.'
              : ' Chỉ khoa chủ trì mới có quyền hoàn tất công bố điểm cá nhân tới sinh viên.'}
          </p>
        </div>
        {canPublishRemainingStudents && (
          <Button
            className="min-h-11 shrink-0 resource-permission-action"
            disabled={busy}
            onClick={() => setRemainingDiffOpen(true)}
          >
            Công bố điểm cho {unpublishedStudentsCount} sinh viên còn lại
          </Button>
        )}
      </section>
    )}
    {!loading && published && <><section className="workspace-surface space-y-2 p-5" aria-label="Kết quả đồ án đã công bố"><h2 className="font-semibold text-status-success-text">Kết quả đã công bố: {outcome(published.outcomeDetail ?? published.outcome)}</h2><p>Tổng điểm {published.totalScore} · Ngưỡng đạt {published.passThreshold}</p><p className="break-words text-sm text-ink-muted">{calculationRuleLabel(published.calculationRule)}</p><p className="text-sm text-ink-muted">{new Date(published.publishedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</p>{published.warnings && published.warnings.length > 0 && <InlineAlert tone="warning"><ul className="list-disc pl-4 space-y-1">{published.warnings.map((w, idx) => <li key={`${w.code}-${idx}`}><strong>Cảnh báo chất lượng:</strong> {w.message}</li>)}</ul></InlineAlert>}{published.version > 1 && <p className="rounded-lg border border-status-warning-border bg-status-warning-bg p-2 text-sm text-status-warning-text">Đây là kết quả đã đính chính — phiên bản {published.version}{published.supersedesVersion != null ? `, thay thế phiên bản ${published.supersedesVersion}` : ''}.</p>}</section><ProjectResultBreakdown majorNames={labels.majors} breakdown={published.breakdown} contributions={published.contributions} /></>}
    {!loading && preview && <section className="workspace-surface space-y-4 p-4 sm:p-5" aria-label="Bản xem trước kết quả"><h2 className="font-heading font-semibold">Bước 2 · Xem trước và công bố kết quả</h2><p>Điểm: {preview.totalScore ?? '—'} · Ngưỡng: {preview.passThreshold ?? '—'} · {outcome(preview.outcomeDetail ?? preview.outcome)}</p>{preview.warnings && preview.warnings.length > 0 && <InlineAlert tone="warning"><ul className="list-disc pl-4 space-y-1">{preview.warnings.map((w, idx) => <li key={`${w.code}-${idx}`}><strong>Cảnh báo chất lượng (không chặn công bố):</strong> {w.message}</li>)}</ul></InlineAlert>}<ActionVerdict actions={[{ code: 'PUBLISH_RESULT', allowed: preview.canPublish, reasons: preview.blockers.map(blocker => (blocker === 'ADMIN_REQUIRED_FOR_CROSS_DEPARTMENT_PUBLICATION' || blocker === 'LEAD_DEPARTMENT_REQUIRED_FOR_PUBLICATION') ? leadPublicationMessage : blocker === 'DEMO_SCHEME_NOT_OFFICIAL' ? 'Phương án minh họa chưa được phê duyệt để công bố điểm chính thức.' : blocker) }]} actionCode="PUBLISH_RESULT" status="ready" okLabel="Đủ điều kiện công bố theo bản xem trước" blockedLabel="Chưa đủ điều kiện công bố" />{!canPublish ? <p className="rounded-lg border border-hairline bg-canvas p-3 text-sm text-ink-muted">{capabilities.reasonLabel('publish_project_result')}</p> : <><label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={confirmed !== null && confirmed === capabilities.data} disabled={!canPublish || !preview.canPublish || busy} onChange={event => setConfirmed(event.target.checked ? capabilities.data : null)} />Tôi đã kiểm tra bản xem trước này và xác nhận công bố.</label><div className="flex flex-wrap gap-3"><Button className="min-h-11 resource-permission-action" disabled={!canPublish || !preview.canPublish || confirmed === null || confirmed !== capabilities.data || busy} onClick={() => void publishBatch()}>Công bố hàng loạt toàn nhóm</Button><Button variant="secondary" className="min-h-11 resource-permission-action" disabled={!canPublish || !preview.canPublish || confirmed === null || confirmed !== capabilities.data || busy} onClick={() => void publish()}>Công bố kết quả đồ án</Button></div><p className="text-xs text-ink-muted"><strong>Khuyến nghị — Công bố hàng loạt toàn nhóm:</strong> công bố đồng thời kết quả đồ án và điểm cá nhân từng sinh viên (kèm nhận xét) trong một giao dịch nguyên tử để sinh viên thấy điểm ngay. <strong>Công bố kết quả đồ án</strong> chỉ chốt điểm cấp đồ án; sinh viên sẽ chưa thấy điểm cho tới khi công bố thêm ở mục Kết quả từng sinh viên.</p>{!preview.canPublish && <p className="text-sm text-ink-muted">Cần xử lý các điều kiện còn thiếu trước khi công bố.</p>}</>}</section>}
    {!loading && preview && <ProjectResultBreakdown majorNames={labels.majors} breakdown={preview.breakdown} contributions={preview.contributions} />}
    {validId && !loading && (preview || published) && <ScoreCalibrationPanel projectId={projectId} />}
    {validId && <StudentResultPublicationPanel key={`student-panel:${projectId}:${studentPanelRevision}`} projectId={projectId} studentNames={labels.students} onStudentPublished={() => void load()} />}
    {validId && published && <ResultHistoryPanel key={`result-history:${projectId}:${published.version}`} projectId={projectId} />}
    {validId && !paths.admin && env.resultCorrectionEnabled && <Link className="inline-flex min-h-11 items-center text-primary underline" to={paths.corrections}>Phúc khảo và đính chính kết quả</Link>}
  </WorkspacePage>
}
