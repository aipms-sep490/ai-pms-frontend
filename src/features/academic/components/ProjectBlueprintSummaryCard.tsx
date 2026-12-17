import { useCallback, useEffect, useState } from 'react'
import * as api from '../api/academic-blueprints-api'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'

interface ProjectBlueprintSummaryCardProps {
  projectId: number
  audience: 'student' | 'staff'
  canApplyManually?: boolean
  projectStatus?: string
  onApplied?: () => void
  collapsible?: boolean
  defaultExpanded?: boolean
}

const TRACK_LABELS: Record<api.AcademicTrackCode, string> = {
  IT_ONLY: 'Đơn ngành CNTT',
  MKT_ONLY: 'Đơn ngành Marketing',
  IT_MKT: 'Liên ngành IT × Marketing',
}

function formatViDate(value?: string | null): string {
  if (!value) return '—'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value.slice(0, 10)
  return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(parsed)
}

export function ProjectBlueprintSummaryCard({
  projectId,
  audience,
  canApplyManually = false,
  projectStatus,
  onApplied,
  collapsible = false,
  defaultExpanded = true,
}: ProjectBlueprintSummaryCardProps) {
  const [snapshot, setSnapshot] = useState<api.ProjectAppliedBlueprintDto | null>(null)
  const [dryRun, setDryRun] = useState<api.BlueprintDryRunDiffDto | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(defaultExpanded)

  const reload = useCallback(async () => {
    if (!Number.isInteger(projectId) || projectId <= 0) return
    try {
      const data = await api.getProjectBlueprintSnapshot(projectId)
      setSnapshot(data)
      setError(null)
    } catch {
      // Non-blocking when snapshot endpoint is unavailable or mocked in tests
      setSnapshot(null)
    }
  }, [projectId])

  useEffect(() => {
    if (!Number.isInteger(projectId) || projectId <= 0) return
    let active = true
    void api.getProjectBlueprintSnapshot(projectId)
      .then(data => {
        if (!active) return
        setSnapshot(data)
        setError(null)
      })
      .catch(() => {
        if (active) setSnapshot(null)
      })
    return () => { active = false }
  }, [projectId])

  const handleDryRun = async () => {
    setBusy(true)
    setError(null)
    try {
      const diff = await api.dryRunBlueprintPlan(projectId)
      setDryRun(diff)
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Chưa thể mô phỏng lộ trình từ Khung kế hoạch học vụ.'))
    } finally {
      setBusy(false)
    }
  }

  const handleApply = async () => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await api.applyBlueprintPlan(projectId)
      setDryRun(null)
      setNotice('Đã áp dụng Khung kế hoạch học vụ vào đồ án và gửi thông báo tới sinh viên & giảng viên hướng dẫn.')
      await reload()
      onApplied?.()
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Chưa thể áp dụng Khung kế hoạch học vụ vào đồ án này.'))
    } finally {
      setBusy(false)
    }
  }

  if (!snapshot) return null
  if (audience === 'student' && !snapshot.isApplied) return null

  const gateRules = snapshot.config?.gateRules ?? []
  const sprintCount = snapshot.config?.sprintRules?.length ?? 0
  const coreTaskCount = (snapshot.config?.milestoneRules ?? []).reduce((sum, m) => sum + (m.coreTasks?.length ?? 0), 0)
  const integrationItems = snapshot.config?.integrationDeliverables ?? []
  const trackLabel = snapshot.trackCode ? TRACK_LABELS[snapshot.trackCode] : ''

  if (collapsible) {
    return (
      <section
        aria-label="Khung kế hoạch học vụ đang áp dụng"
        className="ws-section-flat"
      >
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="ws-section-flat__head w-full cursor-pointer text-left hover:bg-canvas/70"
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="material-symbols-outlined text-[16px] text-primary" aria-hidden="true">architecture</span>
            <h2 className="ws-section-flat__title">Khung kế hoạch học vụ</h2>
            {snapshot.isApplied && (
              <span className="ws-page-header__pill border-status-success-border bg-status-success-bg text-status-success-text">
                v{snapshot.blueprintVersion}
              </span>
            )}
            {trackLabel && <span className="ws-page-header__pill">{trackLabel}</span>}
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted shrink-0">
            <span>{expanded ? 'Thu gọn' : 'Chi tiết'}</span>
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              {expanded ? 'expand_less' : 'expand_more'}
            </span>
          </span>
        </button>
        {expanded && (
          <div className="ws-section-flat__body space-y-2.5 text-xs">
            <p className="text-ink-muted">
              Bản chụp bất biến từ <strong className="text-ink">{snapshot.blueprintName}</strong> (<code>{snapshot.blueprintCode}</code>), áp dụng lúc {formatViDate(snapshot.appliedAt)}.
            </p>
            <div className="flex flex-wrap gap-3 text-ink-soft">
              <span>Chặng đánh giá: <strong className="text-ink">{gateRules.length}</strong></span>
              <span>Sprint mẫu: <strong className="text-ink">{sprintCount}</strong></span>
              {coreTaskCount > 0 ? (
                <span>Công việc lõi: <strong className="text-ink">{coreTaskCount}</strong></span>
              ) : (
                <span>Công việc: <strong className="text-ink">Trưởng nhóm tự tạo</strong></span>
              )}
            </div>
            {integrationItems.length > 0 && (
              <div className="rounded-lg border border-primary/20 bg-primary-subtle px-3 py-2 text-ink">
                <strong>Sản phẩm tích hợp liên ngành:</strong>{' '}
                {integrationItems.map(item => `${item.code} — ${item.title}`).join('; ')}
              </div>
            )}
            {audience === 'student' && (
              <ul className="list-disc pl-4 space-y-1 text-ink-muted">
                <li>Hạn nộp 3 Chặng đánh giá được tính theo <strong>ngày làm việc</strong> (đã trừ cuối tuần và ngày lễ).</li>
                <li>Cần lùi hạn nộp Chặng? Trưởng nhóm hoặc GVHD gửi <strong>Đề nghị dời hạn</strong> để Khoa phê duyệt.</li>
              </ul>
            )}
          </div>
        )}
      </section>
    )
  }

  return (
    <section
      aria-label="Khung kế hoạch học vụ đang áp dụng"
      className="rounded-xl border border-hairline bg-card p-5 shadow-xs space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-ink">Khung kế hoạch học vụ (Blueprint)</h2>
            {snapshot.isApplied ? (
              <span className="rounded-full border border-status-success-border bg-status-success-bg px-2.5 py-0.5 text-xs font-medium text-status-success-text">
                Đã áp dụng · v{snapshot.blueprintVersion}
              </span>
            ) : (
              <span className="rounded-full border border-status-warning-border bg-status-warning-bg px-2.5 py-0.5 text-xs font-medium text-status-warning-text">
                Chưa áp dụng khung
              </span>
            )}
            {trackLabel && (
              <span className="rounded-full bg-canvas border border-hairline px-2.5 py-0.5 text-xs text-ink-soft">
                {trackLabel}
              </span>
            )}
          </div>
          {snapshot.isApplied ? (
            <p className="text-xs text-ink-muted">
              Đang dùng bản chụp bất biến từ <strong className="text-ink">{snapshot.blueprintName}</strong> (<code>{snapshot.blueprintCode}</code>), áp dụng lúc {formatViDate(snapshot.appliedAt)}.
            </p>
          ) : (
            <p className="text-xs text-ink-muted">
              Đồ án này chưa được khởi tạo lộ trình từ Khung kế hoạch học vụ đã công bố.
              {projectStatus === 'ACTIVE'
                ? ' Bạn có thể xem trước các mốc sẽ sinh ra (Dry-Run) rồi bấm Áp dụng ngay mà không làm mất các công việc nhóm đã tự chỉnh sửa.'
                : ' Khung kế hoạch sẽ tự động áp dụng ngay khi đồ án chuyển sang trạng thái Đang thực hiện (ACTIVE).'}
            </p>
          )}
        </div>

        {audience === 'staff' && canApplyManually && !snapshot.isApplied && projectStatus === 'ACTIVE' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDryRun()}
              className="min-h-11 rounded-lg border border-status-success-border bg-card px-3.5 py-1.5 text-xs font-semibold text-status-success-text hover:bg-status-success-bg disabled:opacity-50"
            >
              Xem trước lộ trình (Dry-Run)
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleApply()}
              className="min-h-11 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
            >
              Áp dụng Blueprint ngay
            </button>
          </div>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg px-3 py-2 text-xs text-status-error-text">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-lg border border-status-success-border bg-status-success-bg px-3 py-2 text-xs text-status-success-text">
          {notice}
        </div>
      )}

      {snapshot.isApplied && (
        <div className="space-y-2.5 text-xs">
          <div className="flex flex-wrap gap-3 text-ink-soft">
            <span>Chặng đánh giá: <strong className="text-ink">{gateRules.length}</strong></span>
            <span>Sprint mẫu: <strong className="text-ink">{sprintCount}</strong></span>
            {coreTaskCount > 0 ? (
              <span>Công việc lõi: <strong className="text-ink">{coreTaskCount}</strong></span>
            ) : (
              <span>Công việc (task): <strong className="text-ink">Trưởng nhóm tự tạo</strong></span>
            )}
          </div>

          {integrationItems.length > 0 && (
            <div className="rounded-lg border border-primary/20 bg-primary-subtle px-3 py-2 text-ink">
              <strong>Sản phẩm tích hợp liên ngành bắt buộc:</strong>{' '}
              {integrationItems.map(item => `${item.code} — ${item.title}`).join('; ')}
            </div>
          )}

          {audience === 'student' && (
            <ul className="list-disc pl-4 space-y-1 text-ink-muted">
              <li>Hạn nộp 3 Chặng đánh giá được hệ thống tự động tính theo <strong>ngày làm việc</strong> (đã trừ Thứ 7, Chủ nhật và ngày nghỉ lễ của học kỳ).</li>
              {coreTaskCount > 0 ? (
                <li>Các <strong>công việc lõi</strong> sinh ra từ khung này gắn liền với Chặng đánh giá nên được bảo vệ, sinh viên không thể xóa.</li>
              ) : (
                <li>Các <strong>mốc tiến độ và Sprint</strong> được khởi tạo tự động theo khung học vụ; Trưởng nhóm chủ động tạo và phân công công việc (task) cho từng mốc.</li>
              )}
              <li>Nếu nhóm có lý do chính đáng cần lùi hạn nộp Chặng, Trưởng nhóm hoặc GVHD hãy gửi <strong>Đề nghị dời hạn</strong> ở mục bên dưới để Khoa chủ trì phê duyệt.</li>
            </ul>
          )}
        </div>
      )}

      {dryRun && (
        <div className="rounded-lg border border-hairline bg-canvas p-3 space-y-2 text-xs" data-testid="governance-blueprint-dry-run">
          <div className="font-semibold text-ink">
            Mô phỏng áp dụng (chưa ghi dữ liệu) — Khung v{dryRun.blueprintVersion}: {dryRun.gates.length} Chặng đánh giá, {dryRun.milestones.length} mốc tiến độ, {dryRun.sprints.length} đợt thực hiện
            {dryRun.coreTasks.length > 0 ? `, ${dryRun.coreTasks.length} công việc lõi` : ', không tạo sẵn task'}
          </div>
          {dryRun.preservedCustomizedItems.length > 0 && (
            <p className="text-status-success-text">
              Bảo toàn nguyên vẹn {dryRun.preservedCustomizedItems.length} mục nhóm đã tự tùy chỉnh: {dryRun.preservedCustomizedItems.join(', ')}
            </p>
          )}
          <div className="grid gap-2 md:grid-cols-3">
            {dryRun.gates.map(g => (
              <div key={g.code} className="rounded border border-hairline bg-card p-2">
                <div className="font-medium text-ink">{g.code} — {g.title}</div>
                <div className="text-ink-muted">Nộp: {g.submissionDueAt.slice(0, 10)} · Chấm: {g.reviewWindowEndAt.slice(0, 10)} · Sửa: {g.revisionDueAt.slice(0, 10)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
