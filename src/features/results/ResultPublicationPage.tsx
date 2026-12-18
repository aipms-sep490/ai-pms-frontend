import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { WorkspacePage } from '../../components/ui/WorkspacePage'
import { Button } from '../../components/ui/Button'
import { IconActionButton } from '../../components/ui/IconActionButton'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { ListLoading } from '../../components/ui/ListLoading'
import { StatTileRow } from '../../components/ui/StatTileRow'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { getExternalResult } from '../../services/api/project-results.api'
import {
  completeProjectDefense,
  getProjectExternalPortals,
  updateDefenseEligibility,
  type ExternalPortalsDto,
  type ExternalResultDto,
} from '../../services/api/external-portals.api'
import { getProject } from '../../services/api/projects.api'
import { humanizeHttpError } from '../../services/http/humanize-http-error'
import { projectStatusLabel } from '../projects/utils/project-status'
import type { ProjectDto } from '../../types/backend'

const ELIGIBILITY_OPTIONS = [
  { value: 'ELIGIBLE', label: 'Đủ điều kiện bảo vệ (Đợt 1)' },
  { value: 'SECOND_DEFENSE', label: 'Bảo vệ đợt 2 (Chỉnh sửa bổ sung)' },
  { value: 'NOT_ELIGIBLE', label: 'Chưa đủ điều kiện bảo vệ' },
  { value: 'PENDING', label: 'Đang chờ xét điều kiện' },
] as const

type EligibilityValue = (typeof ELIGIBILITY_OPTIONS)[number]['value']

/**
 * Trang Trạng thái bảo vệ & Cổng FAP dành cho Khoa / Bộ môn (chuẩn V5.2).
 * Thay thế hoàn toàn màn công bố điểm số nội bộ cũ (BE HTTP 410):
 * - Xem trạng thái đồng bộ FAP & đường dẫn cổng FPTU.
 * - Cập nhật điều kiện bảo vệ (PATCH /projects/{id}/defense-eligibility).
 * - Xác nhận hoàn thành bảo vệ chuyển trạng thái COMPLETED (POST /projects/{id}/complete-defense).
 */
export function ResultPublicationPage() {
  const projectId = Number(useParams().projectId)
  const validId = Number.isInteger(projectId) && projectId > 0

  const [project, setProject] = useState<ProjectDto | null>(null)
  const [externalResult, setExternalResult] = useState<ExternalResultDto | null>(null)
  const [portals, setPortals] = useState<ExternalPortalsDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [eligibility, setEligibility] = useState<EligibilityValue>('ELIGIBLE')
  const [eligibilityNote, setEligibilityNote] = useState('')
  const [completeReason, setCompleteReason] = useState('')

  const load = useCallback(async () => {
    if (!validId) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const [proj, extRes, extPortals] = await Promise.all([
        getProject(projectId).catch(() => null),
        getExternalResult(projectId),
        getProjectExternalPortals(projectId).catch(() => null),
      ])
      setProject(proj)
      setExternalResult(extRes)
      setPortals(extPortals)
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể tải trạng thái bảo vệ & cổng FAP của đồ án.'))
    } finally {
      setLoading(false)
    }
  }, [projectId, validId])

  useEffect(() => { void load() }, [load])

  const handleUpdateEligibility = async (event: FormEvent) => {
    event.preventDefault()
    if (!validId) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const updated = await updateDefenseEligibility(projectId, eligibility, eligibilityNote.trim() || null)
      const label = ELIGIBILITY_OPTIONS.find(o => o.value === updated.defenseEligibility)?.label ?? updated.defenseEligibility
      setNotice(`Đã cập nhật điều kiện bảo vệ của đồ án thành "${label}".`)
      setEligibilityNote('')
      await load()
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể cập nhật điều kiện bảo vệ của đồ án.'))
    } finally {
      setBusy(false)
    }
  }

  const handleCompleteDefense = async (event: FormEvent) => {
    event.preventDefault()
    if (!validId) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const result = await completeProjectDefense(projectId, completeReason.trim() || null)
      setNotice(`Đã xác nhận hoàn thành bảo vệ cho đồ án (trạng thái mới: ${projectStatusLabel(result.newStatus)}).`)
      setCompleteReason('')
      await load()
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể xác nhận hoàn thành bảo vệ cho đồ án.'))
    } finally {
      setBusy(false)
    }
  }

  const normalizedStatus = (project?.status ?? '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
  const isAlreadyCompleted = normalizedStatus === 'COMPLETED' || normalizedStatus === 'ARCHIVED'
  const fapUrl = externalResult?.fapPortalUrl || portals?.fapUrl || 'https://fap.fpt.edu.vn'
  const eduNextUrl = portals?.eduNextUrl || 'https://fu-edunext.fpt.edu.vn'

  return (
    <WorkspacePage
      size="wide"
      className="space-y-5 pb-12"
      title="Kết quả — FAP & Hoàn thành bảo vệ"
      eyebrow={project ? `${project.code} · ${project.title}` : `Đồ án #${projectId}`}
      backTo="/department/portfolio"
      backLabel="Danh mục đồ án"
      description="Cập nhật điều kiện bảo vệ, xác nhận hoàn thành bảo vệ và liên kết tra cứu điểm chính thức trên cổng FAP."
      action={
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/department/council-proposals"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-hairline bg-card px-3 text-xs font-semibold text-ink hover:border-primary hover:text-primary"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">gavel</span>
            <span>Đề xuất Hội đồng</span>
          </Link>
          <IconActionButton bordered icon="refresh" label="Làm mới" disabled={loading || busy} onClick={() => void load()} />
        </div>
      }
    >
      {!validId && <InlineAlert tone="error">Mã đồ án không hợp lệ.</InlineAlert>}
      {error && <InlineAlert tone="error">{error}</InlineAlert>}
      {notice && <InlineAlert tone="success">{notice}</InlineAlert>}
      {loading && <ListLoading label="Đang tải thông tin bảo vệ & cổng FAP…" />}

      {validId && !loading && (
        <>
          <StatTileRow
            tiles={[
              {
                icon: 'folder_managed',
                label: 'Trạng thái đồ án',
                value: project ? projectStatusLabel(project.status) : '—',
                hero: true,
                caption: isAlreadyCompleted ? 'Đồ án đã hoàn tất vòng bảo vệ.' : 'Sẵn sàng đối chiếu điều kiện và hoàn tất bảo vệ.',
              },
              {
                icon: 'cloud_sync',
                label: 'Cổng điểm FAP',
                value: externalResult?.connectionStatus === 'SYNCED' ? 'Đã đồng bộ' : 'Tra cứu trực tiếp FAP',
                tone: externalResult?.connectionStatus === 'SYNCED' ? 'success' : 'info',
                caption: 'Điểm chính thức do Phòng Khảo thí công bố trên FAP.',
              },
            ]}
          />

          <section className="rounded-2xl border border-hairline bg-card p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-base font-bold text-ink">Cổng kết quả chính thức FPTU</h2>
                <p className="mt-0.5 text-sm text-ink-soft">
                  {externalResult?.message || 'AI-PMS V5.2 không chấm điểm số nội bộ; toàn bộ điểm Hội đồng bảo vệ được công bố chính thức trên FAP.'}
                </p>
              </div>
              <StatusBadge tone="info" label="Chuẩn V5.2 · Không chấm điểm nội bộ" />
            </div>
            <div className="flex flex-wrap gap-3">
              <a
                href={fapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-white hover:bg-primary-hover"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">open_in_new</span>
                <span>Mở cổng FAP</span>
              </a>
              <a
                href={eduNextUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-hairline bg-canvas px-4 text-xs font-semibold text-ink hover:border-primary hover:text-primary"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">inventory_2</span>
                <span>Mở cổng EduNext</span>
              </a>
            </div>
          </section>

          <div className="grid gap-5 lg:grid-cols-2">
            <form onSubmit={(e) => void handleUpdateEligibility(e)} className="api-form rounded-2xl border border-hairline bg-card p-5 shadow-xs space-y-3">
              <h2 className="font-heading text-base font-bold text-ink">1. Cập nhật điều kiện bảo vệ</h2>
              <p className="text-xs text-ink-muted">
                Xác nhận nhóm đủ điều kiện ra Hội đồng bảo vệ đợt 1, chuyển bảo vệ đợt 2 hoặc chưa đủ điều kiện.
              </p>
              <label>
                Trạng thái điều kiện bảo vệ
                <select value={eligibility} onChange={(e) => setEligibility(e.target.value as EligibilityValue)} disabled={busy}>
                  {ELIGIBILITY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </label>
              <label>
                Ghi chú thẩm định (tùy chọn)
                <textarea
                  rows={2}
                  value={eligibilityNote}
                  disabled={busy}
                  onChange={(e) => setEligibilityNote(e.target.value)}
                  placeholder="Ví dụ: Đạt Chặng 3 và đã hoàn tất xác nhận phiên bản cuối."
                />
              </label>
              <Button type="submit" variant="secondary" disabled={busy}>
                {busy ? 'Đang lưu…' : 'Cập nhật điều kiện bảo vệ'}
              </Button>
            </form>

            <form onSubmit={(e) => void handleCompleteDefense(e)} className="api-form rounded-2xl border border-hairline bg-card p-5 shadow-xs space-y-3">
              <h2 className="font-heading text-base font-bold text-ink">2. Xác nhận hoàn thành bảo vệ</h2>
              <p className="text-xs text-ink-muted">
                Sau khi nhóm hoàn tất buổi bảo vệ trước Hội đồng và Khảo thí đã ghi nhận điểm trên FAP, Khoa xác nhận để chuyển đồ án sang trạng thái <strong>Đã hoàn thành</strong>.
              </p>
              <label>
                Ghi chú hoàn thành bảo vệ (tùy chọn)
                <textarea
                  rows={2}
                  value={completeReason}
                  disabled={busy || isAlreadyCompleted}
                  onChange={(e) => setCompleteReason(e.target.value)}
                  placeholder="Ví dụ: Đã hoàn tất bảo vệ đợt 1 theo biên bản Hội đồng."
                />
              </label>
              <Button type="submit" disabled={busy || isAlreadyCompleted}>
                {isAlreadyCompleted ? 'Đồ án đã hoàn thành bảo vệ' : busy ? 'Đang xác nhận…' : 'Xác nhận hoàn thành bảo vệ'}
              </Button>
            </form>
          </div>
        </>
      )}
    </WorkspacePage>
  )
}
