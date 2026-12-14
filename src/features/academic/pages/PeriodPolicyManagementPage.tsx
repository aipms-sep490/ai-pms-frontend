import { useActionConfirmation } from '../../../components/ui/useActionConfirmation'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { Button } from '../../../components/ui/Button'
import { ConfigModeFrame } from '../../../components/ui/ConfigModeFrame'
import { NumberField } from '../../../components/ui/NumberField'
import { Pagination } from '../../../components/ui/Pagination'
import { StatTileRow } from '../../../components/ui/StatTileRow'
import { ToggleField } from '../../../components/ui/ToggleField'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { useClientPagination } from '../../../components/ui/useClientPagination'
import { useCallback, useContext, useEffect, useRef, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { AcademicWorkflowContext } from '../../../app/context/academic-workflow-context'
import { AuthSessionContext } from '../../auth/context/auth-session-context'
import { getProjectPeriods } from '../api/governance-api'
import { HttpError } from '../../../services/http/http-client'
import { academicError, type AcademicError } from '../academic-error'
import { AcademicField } from '../components/AcademicField'
import * as api from '../api/period-policy-api'
import { QualificationPolicyPanel } from '../components/QualificationPolicyPanel'
import { dateTimeLabel, localDateTime, toUtcDateTime } from '../../execution/execution-utils'
import './period-policy-management.css'

type Draft = api.PeriodPolicyFields & { effectiveFrom: string; effectiveTo: string }

const modes = ['SINGLE_MAJOR', 'INTERDISCIPLINARY']
const sources = ['STUDENT_PROPOSAL', 'PUBLISHED_TOPIC']
const policyOptionLabels: Record<string, string> = { SINGLE_MAJOR: 'Một ngành', INTERDISCIPLINARY: 'Liên ngành', STUDENT_PROPOSAL: 'Sinh viên đề xuất', PUBLISHED_TOPIC: 'Đề tài đã công bố' }
const policyStatusLabels: Record<string, string> = { DRAFT: 'Bản nháp', PUBLISHED: 'Đã công bố', LOCKED: 'Đã khóa' }
const policyBadgeClass: Record<string, string> = {
  DRAFT: 'border-status-warning-border bg-status-warning-bg text-status-warning-text',
  PUBLISHED: 'border-status-success-border bg-status-success-bg text-status-success-text',
  LOCKED: 'border-hairline bg-canvas text-ink-muted',
}

function fromPolicy(value: api.PeriodPolicy): Draft {
  return {
    ...value.policy,
    supervisorInvitationExpiryDays: value.policy.supervisorInvitationExpiryDays ?? 7,
    maxPendingSupervisorRequestsPerSlot: value.policy.maxPendingSupervisorRequestsPerSlot ?? 2,
    effectiveFrom: localDateTime(value.effectiveFrom),
    effectiveTo: localDateTime(value.effectiveTo),
  }
}

const invalidPeriodError: AcademicError = { message: 'Mã giai đoạn đồ án không hợp lệ.' }

function currentIsoTimestamp(): string {
  return new Date().toISOString()
}

async function readPolicies(id: number) {
  try {
    const [nextHistory, nextEffective] = await Promise.all([
      api.getPeriodPolicyHistory(id),
      api.getEffectivePeriodPolicy(id).catch(reason => reason instanceof HttpError && reason.status === 404 ? null : Promise.reject(reason)),
    ])
    return { ok: true, state: { periodId: id, history: nextHistory, effective: nextEffective, error: null as AcademicError | null } }
  } catch (reason) {
    return { ok: false, state: { periodId: id, history: [] as api.PeriodPolicy[], effective: null as api.PeriodPolicy | null, error: academicError(reason, 'policy') } }
  }
}

export function PeriodPolicyManagementPage() {
  const academicContext = useContext(AcademicWorkflowContext)
  const authContext = useContext(AuthSessionContext)
  const session = authContext?.session ?? null
  const { requestConfirmation, confirmationDialog } = useActionConfirmation()
  const periodId = Number(useParams().periodId)
  const validPeriodId = Number.isInteger(periodId) && periodId >= 1
  const contextPeriodMeta = validPeriodId
    ? academicContext?.academic?.periods.find(item => item.id === periodId) ?? null
    : null
  const [fallbackPeriodMeta, setFallbackPeriodMeta] = useState<{
    id: number; code: string; name: string; periodType: string; status: string; startAt: string; endAt: string
  } | null>(null)
  useEffect(() => {
    if (!validPeriodId || contextPeriodMeta || !session?.accessToken) {
      setFallbackPeriodMeta(null)
      return
    }
    const controller = new AbortController()
    void getProjectPeriods(session.accessToken, { search: '' }, controller.signal, 1, 100)
      .then(res => {
        if (controller.signal.aborted) return
        const found = res.items.find(p => p.id === periodId)
        setFallbackPeriodMeta(found ? {
          id: found.id, code: found.code, name: found.name, periodType: found.periodType,
          status: found.status, startAt: found.startAt, endAt: found.endAt,
        } : null)
      })
      .catch(() => { if (!controller.signal.aborted) setFallbackPeriodMeta(null) })
    return () => controller.abort()
  }, [validPeriodId, contextPeriodMeta, periodId, session?.accessToken])
  const periodMeta = contextPeriodMeta ?? fallbackPeriodMeta
  const errorSummary = useRef<HTMLDivElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const [resolved, setResolved] = useState<{
    periodId: number
    history: api.PeriodPolicy[]
    effective: api.PeriodPolicy | null
    error: AcademicError | null
  } | null>(null)
  const [reloading, setReloading] = useState(false)
  const [editing, setEditing] = useState<api.PeriodPolicy | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<AcademicError | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [conflicted, setConflicted] = useState(false)
  const mutationLock = useRef(false)
  const dirty = draft !== null && (editing ? JSON.stringify(draft) !== JSON.stringify(fromPolicy(editing)) : true)

  const activeData = validPeriodId && resolved?.periodId === periodId ? resolved : null
  const history = activeData?.history ?? []
  const effective = activeData?.effective ?? null
  const loading = validPeriodId && (activeData === null || reloading)
  const error: AcademicError | null = !validPeriodId
    ? invalidPeriodError
    : actionError ?? activeData?.error ?? null
  const setError = (next: AcademicError | null) => setActionError(next)

  useEffect(() => { if (error) errorSummary.current?.focus() }, [error])
  const load = useCallback(async () => {
    if (!validPeriodId) return false
    setReloading(true)
    setActionError(null)
    try {
      const outcome = await readPolicies(periodId)
      setResolved(outcome.state)
      return outcome.ok
    } finally {
      setReloading(false)
    }
  }, [periodId, validPeriodId])
  useEffect(() => {
    if (!validPeriodId) return
    let active = true
    void readPolicies(periodId).then(outcome => {
      if (active) setResolved(outcome.state)
    })
    return () => { active = false }
  }, [periodId, validPeriodId])

  const editDraft = (policy: api.PeriodPolicy) => { if (loading || busy) return; setEditing(policy); setDraft(fromPolicy(policy)); setError(null); setNotice(null); setConflicted(false) }
  const isUpcomingPeriod = periodMeta?.status === 'UPCOMING'
  const createSuccessor = () => {
    if (loading || busy || !history.length || history[0].status === 'DRAFT') return
    const base = effective ?? history[0]
    if (!base) { setError({ message: 'Cần có một chính sách nền trước khi tạo bản kế tiếp.' }); return }
    // For UPCOMING periods, default effectiveFrom to period start; otherwise current instant.
    const defaultStart = isUpcomingPeriod ? localDateTime(base.effectiveFrom) : localDateTime(currentIsoTimestamp())
    setEditing(null); setDraft({ ...fromPolicy(base), effectiveFrom: defaultStart }); setError(null); setNotice(null); setConflicted(false)
  }
  const validate = () => {
    if (!draft) return 'Không có dữ liệu chính sách để lưu.'
    const start = Date.parse(toUtcDateTime(draft.effectiveFrom) ?? ''), end = Date.parse(toUtcDateTime(draft.effectiveTo) ?? '')
    if (!draft.allowedProjectModes || !draft.allowedProposalSources) return 'Chọn ít nhất một phương thức đồ án và một nguồn đề tài.'
    if (!Number.isInteger(draft.minTeamSize) || !Number.isInteger(draft.maxTeamSize) || !Number.isInteger(draft.minDistinctMajors) || !Number.isInteger(draft.maxProjectsPerSupervisor) || draft.minTeamSize < 1 || draft.maxTeamSize < draft.minTeamSize || draft.minDistinctMajors < 1 || draft.minDistinctMajors > draft.maxTeamSize || draft.maxProjectsPerSupervisor < 1) return 'Kiểm tra số thành viên, số ngành tham gia và số đồ án tối đa của mỗi giảng viên.'
    const expiryDays = draft.supervisorInvitationExpiryDays ?? 7
    const maxPending = draft.maxPendingSupervisorRequestsPerSlot ?? 2
    if (!Number.isInteger(expiryDays) || expiryDays < 1 || expiryDays > 30) return 'Hạn phản hồi lời mời GVHD phải là số nguyên từ 1 đến 30 ngày.'
    if (!Number.isInteger(maxPending) || maxPending < 1 || maxPending > 5) return 'Số lời mời đang chờ tối đa mỗi vị trí phải là số nguyên từ 1 đến 5.'
    if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) return 'Khoảng hiệu lực phải có thời điểm bắt đầu trước kết thúc.'
    return null
  }
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (loading || busy || conflicted || mutationLock.current) return
    const issue = validate(); if (issue || !draft) { setError(issue ? { message: issue } : null); return }
    const latest = history[0]
    if (!latest) { setError({ message: 'Chưa có lịch sử chính sách để xác định phiên bản kế tiếp.' }); return }
    const input: api.SavePeriodPolicyInput = {
      expectedVersion: editing?.version ?? latest.version,
      operation: editing ? 'UPDATE_DRAFT' : 'SUCCESSOR',
      policy: {
        allowedProjectModes: draft.allowedProjectModes,
        allowedProposalSources: draft.allowedProposalSources,
        minTeamSize: draft.minTeamSize,
        maxTeamSize: draft.maxTeamSize,
        minDistinctMajors: draft.minDistinctMajors,
        maxProjectsPerSupervisor: draft.maxProjectsPerSupervisor,
        requireWorkingAgreement: draft.requireWorkingAgreement ?? false,
        supervisorInvitationExpiryDays: draft.supervisorInvitationExpiryDays ?? 7,
        maxPendingSupervisorRequestsPerSlot: draft.maxPendingSupervisorRequestsPerSlot ?? 2,
      },
      effectiveFrom: toUtcDateTime(draft.effectiveFrom)!, effectiveTo: toUtcDateTime(draft.effectiveTo)!,
      ...(editing ? { concurrencyToken: editing.concurrencyToken } : {}),
    }
    void run(() => api.savePeriodPolicy(periodId, input), editing ? 'Đã lưu bản nháp chính sách.' : 'Đã tạo bản kế tiếp ở trạng thái nháp.', true)
  }
  async function publish() {
    if (loading || busy || conflicted || mutationLock.current || !editing || editing.status !== 'DRAFT' || !draft) return
    const issue = validate(); if (issue) { setError({ message: issue }); return }
    if (await requestConfirmation({ title: 'Công bố chính sách?', description: isUpcomingPeriod ? 'Phiên bản này sẽ được công bố cho giai đoạn sắp diễn ra theo khoảng hiệu lực đã chọn.' : 'Phiên bản này sẽ được áp dụng ngay và kết thúc hiệu lực của phiên bản trước.', confirmLabel: 'Công bố chính sách' }) === null) return
    const effectiveFromUtc = isUpcomingPeriod ? toUtcDateTime(draft.effectiveFrom)! : currentIsoTimestamp()
    const input: api.SavePeriodPolicyInput = {
      expectedVersion: editing.version, operation: 'PUBLISH', concurrencyToken: editing.concurrencyToken,
      policy: {
        allowedProjectModes: draft.allowedProjectModes,
        allowedProposalSources: draft.allowedProposalSources,
        minTeamSize: draft.minTeamSize,
        maxTeamSize: draft.maxTeamSize,
        minDistinctMajors: draft.minDistinctMajors,
        maxProjectsPerSupervisor: draft.maxProjectsPerSupervisor,
        requireWorkingAgreement: draft.requireWorkingAgreement ?? false,
        supervisorInvitationExpiryDays: draft.supervisorInvitationExpiryDays ?? 7,
        maxPendingSupervisorRequestsPerSlot: draft.maxPendingSupervisorRequestsPerSlot ?? 2,
      },
      effectiveFrom: effectiveFromUtc, effectiveTo: toUtcDateTime(draft.effectiveTo)!,
    }
    void run(() => api.savePeriodPolicy(periodId, input), 'Đã công bố phiên bản chính sách mới.', false)
  }
  const run = async (operation: () => Promise<api.PeriodPolicy>, success: string, openResult: boolean) => {
    if (loading || conflicted || mutationLock.current) return
    mutationLock.current = true
    setBusy(true); setError(null); setNotice(null)
    try {
      const result = await operation(); await load()
      if (openResult && result.status === 'DRAFT') editDraft(result)
      else { setEditing(null); setDraft(null) }
      setNotice(success)
    } catch (reason) {
      if (reason instanceof HttpError && reason.status === 409) {
        setConflicted(true)
        if (!await load()) return
      }
      setError(academicError(reason, 'policy'))
    } finally { mutationLock.current = false; setBusy(false) }
  }

  const pageEyebrow = periodMeta
    ? `${periodMeta.code} · Chính sách giai đoạn đồ án`
    : 'Chính sách giai đoạn đồ án'
  const pageTitle = periodMeta
    ? `Phiên bản chính sách — ${periodMeta.name}`
    : 'Phiên bản chính sách'
  const historyPager = useClientPagination(history, 10)

  return <WorkspacePage size="wide" className="space-y-6 period-policy-page" title={pageTitle} eyebrow={pageEyebrow} description="Xem lịch sử và điều chỉnh các điều kiện áp dụng cho giai đoạn này." backTo="/academic/governance" backLabel="Học kỳ & kỳ đồ án" action={<Button variant="secondary" size="sm" icon="refresh" aria-label="Tải lại" disabled={loading || busy} onClick={() => void load()} />}>
    {confirmationDialog}
    {history[0]?.status === 'DRAFT' && <p className="workspace-note p-4 text-sm">Đang có bản nháp chính sách. Chọn bản nháp trong lịch sử để sửa hoặc công bố trước khi tạo bản kế tiếp.</p>}{conflicted && <p role="status" className="workspace-note p-4 text-sm">Bản nhập được giữ để đối chiếu và đã khóa lưu/công bố. Tải lại dữ liệu rồi chọn bản nháp mới trong lịch sử hoặc tạo bản kế tiếp từ chính sách hiện hành; hệ thống không tự gửi lại thao tác.</p>}
    {error && <div ref={errorSummary} tabIndex={-1} role="alert" aria-labelledby="policy-error-title" className="rounded-lg border border-status-error-border bg-status-error-bg p-4 text-sm text-status-error-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"><p id="policy-error-title" className="font-semibold">Chưa thể hoàn tất thao tác</p><p className="mt-1">{error.message}</p>{error.action && <button type="button" onClick={() => void load()} className="mt-2 min-h-11 font-semibold underline underline-offset-4">{error.action === 'reload' ? 'Tải lại dữ liệu' : 'Thử lại'}</button>}</div>}
    {notice && <div className="flex items-center gap-2 rounded-lg border border-hairline border-l-4 border-l-status-success-text bg-card p-4 text-sm text-ink"><span className="material-symbols-outlined shrink-0 text-[18px] text-status-success-text" aria-hidden="true">check_circle</span><p role="status">{notice}</p></div>}
    <StatTileRow
      tiles={[
        { icon: 'policy', label: 'Phiên bản hiệu lực', value: effective ? `v${effective.version}` : 'Chưa có', hero: true, caption: effective ? (policyStatusLabels[effective.status] ?? effective.status) : 'Cần công bố chính sách cho giai đoạn.' },
        { icon: 'history', label: 'Tổng phiên bản', value: loading ? null : history.length, tone: 'info', caption: 'Lịch sử chỉnh sửa và công bố chính sách.' },
        { icon: 'groups', label: 'Quy mô nhóm', value: effective ? `${effective.policy.minTeamSize}–${effective.policy.maxTeamSize} SV` : '—', tone: 'success', caption: effective ? `Tối thiểu ${effective.policy.minDistinctMajors} ngành` : 'Theo chính sách hiện hành.' },
        { icon: 'edit_note', label: 'Bản nháp đang mở', value: loading ? null : history.filter(h => h.status === 'DRAFT').length, tone: history.some(h => h.status === 'DRAFT') ? 'warning' : 'neutral', caption: 'Bản nháp có thể sửa và công bố.' },
      ]}
    />
    <section className="workspace-surface p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold text-ink">Chính sách hiện hành</h2>{effective && <StatusBadge tone={effective.status === 'PUBLISHED' ? 'success' : effective.status === 'DRAFT' ? 'warning' : 'neutral'} label={`v${effective.version} · ${policyStatusLabels[effective.status] ?? effective.status}`} />}</div>{effective ? <p className="mt-1 text-sm text-ink-muted">Phiên bản {effective.version} · {policyStatusLabels[effective.status] ?? effective.status} · hiệu lực (giờ Việt Nam) {dateTimeLabel(effective.effectiveFrom)} đến {dateTimeLabel(effective.effectiveTo)}</p> : <p className="mt-1 text-sm text-status-warning-text">Chưa có chính sách hiệu lực tại thời điểm hiện tại.</p>}</div><button type="button" disabled={loading || busy || (!effective && !isUpcomingPeriod) || !history.length || history[0]?.status === 'DRAFT'} onClick={createSuccessor} className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-white transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50">Tạo bản kế tiếp</button></div>{effective && <PolicyFields policy={effective.policy} />}</section>
    <div className="workspace-master-detail"><section className="workspace-surface p-5"><div className="flex items-center justify-between gap-2"><h2 className="font-semibold text-ink">Lịch sử phiên bản</h2><span className="text-xs font-medium text-ink-muted">{history.length} phiên bản</span></div>{loading ? <p role="status" className="mt-3 text-sm text-ink-muted">Đang tải lịch sử chính sách…</p> : history.length === 0 ? <p className="mt-3 text-sm text-ink-muted">Chưa có phiên bản chính sách.</p> : <><ul className="mt-3 flex-1 space-y-2.5">{historyPager.paginatedItems.map(item => { const isEffective = effective?.id === item.id; const isSelected = editing?.id === item.id; return <li key={item.id} className="space-y-1"><button type="button" onClick={() => item.status === 'DRAFT' ? editDraft(item) : undefined} disabled={loading || busy || item.status !== 'DRAFT'} className={`policy-history-row min-h-11 w-full rounded-xl border p-3.5 text-left text-sm transition-colors ${isSelected ? 'border-primary bg-primary-subtle/50 ring-1 ring-primary' : item.status === 'DRAFT' ? 'border-status-warning-border bg-status-warning-bg hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary' : isEffective ? 'border-hairline border-l-4 border-l-status-success-text bg-card cursor-default' : 'border-hairline bg-canvas cursor-default'}`}><span className="flex flex-wrap items-center justify-between gap-2"><strong className="text-ink">Phiên bản {item.version} · {policyStatusLabels[item.status] ?? item.status}</strong><span className="flex flex-wrap items-center gap-1.5">{isEffective && <StatusBadge tone="info" label="Đang hiệu lực" />}<span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${policyBadgeClass[item.status] ?? policyBadgeClass.LOCKED}`}>{policyStatusLabels[item.status] ?? item.status}</span></span></span><span className="mt-1 block font-mono text-xs text-ink-muted">{dateTimeLabel(item.effectiveFrom)} → {dateTimeLabel(item.effectiveTo)}</span>{item.status === 'DRAFT' && <span className="mt-1 block text-xs font-semibold text-status-warning-text">Nhấn để chỉnh sửa bản nháp</span>}</button>{item.status !== 'DRAFT' && <details className="rounded-lg border border-hairline bg-card px-3 py-2 text-xs text-ink-muted"><summary className="cursor-pointer font-semibold text-primary">Xem tham số phiên bản {item.version}</summary><PolicyFields policy={item.policy} /></details>}</li> })}</ul>{historyPager.showPagination && <div className="mt-3"><Pagination page={historyPager.page} pages={historyPager.pages} total={historyPager.total} pageSize={historyPager.pageSize} onPage={historyPager.setPage} onPageSizeChange={historyPager.setPageSize} /></div>}</>}</section>
      <section className="workspace-surface p-5"><ConfigModeFrame mode={draft ? 'edit' : 'view'} dirty={dirty} busy={loading || busy} saveDisabled={conflicted} allowSaveUnchanged
        editDisabled={!history.length || (history[0]?.status !== 'DRAFT' && !effective)} navigationGuard={false}
        onEdit={() => history[0]?.status === 'DRAFT' ? editDraft(history[0]) : createSuccessor()}
        onCancel={() => { setEditing(null); setDraft(null); setError(null) }} onSave={() => formRef.current?.requestSubmit()}
        saveLabel="Lưu bản nháp" breadcrumb={<span className="text-sm font-semibold text-ink">Chính sách giai đoạn</span>}
        blastRadius="Phiên bản mới áp dụng ngay khi công bố và kết thúc hiệu lực phiên bản trước.">
        {!draft ? <p className="text-sm text-ink-muted">Chọn “Tạo bản kế tiếp” để thay đổi chính sách. Các phiên bản đã công bố hoặc đã khóa chỉ xuất hiện trong lịch sử.</p> : <form ref={formRef} onSubmit={save} className="space-y-5"><div><h2 className="font-semibold text-ink">{editing ? `Chỉnh sửa bản nháp ${editing.version}` : 'Bản nháp kế tiếp'}</h2><p className="mt-1 text-sm text-ink-muted">Khi công bố, phiên bản mới sẽ áp dụng từ thời điểm hiện tại. Hệ thống kiểm tra lại thời gian hiệu lực và điều kiện sử dụng trước khi lưu.</p></div><PolicyEditor draft={draft} error={error} disabled={loading || busy || conflicted} onChange={setDraft} /><div className="flex flex-wrap gap-3">{editing?.status === 'DRAFT' && <button type="button" disabled={loading || busy || conflicted} onClick={publish} className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-white transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50">Công bố ngay</button>}</div></form>}
      </ConfigModeFrame></section></div>
    {periodMeta?.periodType === 'REGISTRATION' && <QualificationPolicyPanel periodId={periodId} />}
  </WorkspacePage>
}

function ToggleList({ label, field, error, values, options, disabled, onChange }: { label: string; field: string; error: AcademicError | null; values: string; options: string[]; disabled: boolean; onChange: (value: string) => void }) {
  const selected = new Set(values.split(',').filter(Boolean))
  const message = error?.fields?.[field]
  return <fieldset aria-invalid={Boolean(message)} aria-describedby={message ? 'policy-' + field + '-error' : undefined}>
    <legend className="text-sm font-medium text-ink-soft">{label}</legend>
    <div className="mt-2 flex flex-wrap gap-2">{options.map(option => <label key={option} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-hairline bg-card px-3 text-sm"><input type="checkbox" disabled={disabled} checked={selected.has(option)} onChange={() => { const next = new Set(selected); if (next.has(option)) next.delete(option); else next.add(option); onChange([...next].join(',')) }} />{policyOptionLabels[option] ?? option}</label>)}</div>
    {message && <p id={'policy-' + field + '-error'} className="mt-2 text-xs text-status-error-text">{message}</p>}
  </fieldset>
}

function PolicyEditor({ draft, error, disabled, onChange }: { draft: Draft; error: AcademicError | null; disabled: boolean; onChange: (value: Draft) => void }) {
  const number = (key: keyof api.PeriodPolicyFields) => (value: number | '') => onChange({ ...draft, [key]: value === '' ? Number.NaN : value })
  const numericValue = (value: number) => Number.isNaN(value) ? '' : value
  return <>
    {error?.fields?.policy && <p className="text-sm text-status-error-text">{error.fields.policy}</p>}
    <div className="grid gap-3 md:grid-cols-2">
      <ToggleList label="Phương thức đồ án" field="allowedProjectModes" error={error} values={draft.allowedProjectModes} options={modes} disabled={disabled} onChange={allowedProjectModes => onChange({ ...draft, allowedProjectModes })} />
      <ToggleList label="Nguồn đề tài" field="allowedProposalSources" error={error} values={draft.allowedProposalSources} options={sources} disabled={disabled} onChange={allowedProposalSources => onChange({ ...draft, allowedProposalSources })} />
    </div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <NumberField label="Thành viên tối thiểu" unit="NGƯỜI" min={1} value={numericValue(draft.minTeamSize)} disabled={disabled} error={error?.fields?.minTeamSize} onChange={number('minTeamSize')} />
      <NumberField label="Thành viên tối đa" unit="NGƯỜI" min={1} value={numericValue(draft.maxTeamSize)} disabled={disabled} error={error?.fields?.maxTeamSize} onChange={number('maxTeamSize')} />
      <NumberField label="Số ngành tối thiểu" unit="NGÀNH" min={1} value={numericValue(draft.minDistinctMajors)} disabled={disabled} error={error?.fields?.minDistinctMajors} onChange={number('minDistinctMajors')} />
      <NumberField label="Đồ án tối đa mỗi GVHD" unit="ĐỒ ÁN" min={1} value={numericValue(draft.maxProjectsPerSupervisor)} disabled={disabled} error={error?.fields?.maxProjectsPerSupervisor} onChange={number('maxProjectsPerSupervisor')} />
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      <NumberField label="Hạn phản hồi lời mời GVHD" unit="NGÀY" min={1} max={30} value={numericValue(draft.supervisorInvitationExpiryDays ?? 7)} disabled={disabled} error={error?.fields?.supervisorInvitationExpiryDays} onChange={number('supervisorInvitationExpiryDays')} />
      <NumberField label="Lời mời đang chờ tối đa mỗi vị trí" unit="LỜI MỜI" min={1} max={5} value={numericValue(draft.maxPendingSupervisorRequestsPerSlot ?? 2)} disabled={disabled} error={error?.fields?.maxPendingSupervisorRequestsPerSlot} onChange={number('maxPendingSupervisorRequestsPerSlot')} />
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      <AcademicField label="Bắt đầu hiệu lực (giờ Việt Nam)" field="effectiveFrom" error={error}><input type="datetime-local" value={draft.effectiveFrom} disabled={disabled} onChange={event => onChange({ ...draft, effectiveFrom: event.target.value })} className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 text-sm font-normal text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:bg-canvas disabled:text-ink-muted" /></AcademicField>
      <AcademicField label="Kết thúc hiệu lực (giờ Việt Nam)" field="effectiveTo" error={error}><input type="datetime-local" value={draft.effectiveTo} disabled={disabled} onChange={event => onChange({ ...draft, effectiveTo: event.target.value })} className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 text-sm font-normal text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:bg-canvas disabled:text-ink-muted" /></AcademicField>
    </div>
    <ToggleField label="Bắt buộc có Thỏa thuận làm việc nhóm (Working Agreement) trước khi kích hoạt đồ án" checked={draft.requireWorkingAgreement ?? false} disabled={disabled} onChange={requireWorkingAgreement => onChange({ ...draft, requireWorkingAgreement })} />
  </>
}

function PolicyFields({ policy }: { policy: api.PeriodPolicyFields }) { const labels = (value: string) => value.split(',').filter(Boolean).map(item => policyOptionLabels[item] ?? item).join(', '); return <dl className="mt-4 grid items-stretch gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3"><div className="flex h-full flex-col justify-between rounded-xl border border-hairline bg-canvas p-3"><dt className="text-xs text-ink-muted">Phương thức đồ án</dt><dd className="mt-1 font-semibold text-ink">{labels(policy.allowedProjectModes)}</dd></div><div className="flex h-full flex-col justify-between rounded-xl border border-hairline bg-canvas p-3"><dt className="text-xs text-ink-muted">Nguồn đề tài</dt><dd className="mt-1 font-semibold text-ink">{labels(policy.allowedProposalSources)}</dd></div><div className="flex h-full flex-col justify-between rounded-xl border border-hairline bg-canvas p-3"><dt className="text-xs text-ink-muted">Số thành viên</dt><dd className="mt-1 font-semibold text-ink">{policy.minTeamSize}–{policy.maxTeamSize}</dd></div><div className="flex h-full flex-col justify-between rounded-xl border border-hairline bg-canvas p-3"><dt className="text-xs text-ink-muted">Số ngành tối thiểu</dt><dd className="mt-1 font-semibold text-ink">{policy.minDistinctMajors}</dd></div><div className="flex h-full flex-col justify-between rounded-xl border border-hairline bg-canvas p-3"><dt className="text-xs text-ink-muted">Đồ án tối đa mỗi giảng viên</dt><dd className="mt-1 font-semibold text-ink">{policy.maxProjectsPerSupervisor}</dd></div><div className="flex h-full flex-col justify-between rounded-xl border border-hairline bg-canvas p-3"><dt className="text-xs text-ink-muted">Thỏa thuận làm việc nhóm</dt><dd className="mt-1 font-semibold text-ink">{policy.requireWorkingAgreement ? 'Bắt buộc trước khi kích hoạt' : 'Không bắt buộc'}</dd></div><div className="flex h-full flex-col justify-between rounded-xl border border-hairline bg-canvas p-3"><dt className="text-xs text-ink-muted">Hạn phản hồi lời mời GV</dt><dd className="mt-1 font-semibold text-ink">{policy.supervisorInvitationExpiryDays ?? 7} ngày</dd></div><div className="flex h-full flex-col justify-between rounded-xl border border-hairline bg-canvas p-3"><dt className="text-xs text-ink-muted">Lời mời đang chờ tối đa / vị trí</dt><dd className="mt-1 font-semibold text-ink">{policy.maxPendingSupervisorRequestsPerSlot ?? 2}</dd></div></dl> }
