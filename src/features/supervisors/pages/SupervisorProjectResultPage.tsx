import { useCallback, useEffect, useState } from 'react'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { ListLoading } from '../../../components/ui/ListLoading'
import { StatTileRow } from '../../../components/ui/StatTileRow'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { splitProjectDisplayTitle } from '../../../utils/projectDisplayTitle'
import { getExternalResult } from '../../../services/api/project-results.api'
import { getProjectExternalPortals, type ExternalPortalsDto, type ExternalResultDto } from '../../../services/api/external-portals.api'
import { HttpError } from '../../../services/http/http-client'
import { useExecutionAccess } from '../../execution/context/ExecutionAccessContext'
import { projectStatusLabel } from '../../projects/utils/project-status'

/**
 * Trang Kết quả & Cổng FAP cho Giảng viên hướng dẫn (chuẩn V5.2).
 * Điểm số chính thức của Hội đồng bảo vệ được công bố trên cổng FPTU FAP;
 * hệ thống AI-PMS chỉ hiển thị trạng thái hoàn tất đồ án và đường dẫn tra cứu FAP/EduNext.
 */
export function SupervisorProjectResultPage() {
  const { project, routeBase } = useExecutionAccess()
  const [externalResult, setExternalResult] = useState<ExternalResultDto | null>(null)
  const [portals, setPortals] = useState<ExternalPortalsDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [res, extPortals] = await Promise.all([
        getExternalResult(project.id),
        getProjectExternalPortals(project.id).catch(() => null),
      ])
      setExternalResult(res)
      setPortals(extPortals)
    } catch (reason) {
      if (reason instanceof HttpError && reason.status === 403) {
        setError('Bạn chỉ có quyền xem trạng thái kết quả cho đồ án mình được phân công hướng dẫn.')
      } else {
        setError('Chưa thể tải thông tin kết nối cổng FAP cho đồ án. Vui lòng thử lại.')
      }
    } finally {
      setLoading(false)
    }
  }, [project.id])

  useEffect(() => { void load() }, [load])

  const fapUrl = externalResult?.fapPortalUrl || portals?.fapUrl || 'https://fap.fpt.edu.vn'
  const eduNextUrl = portals?.eduNextUrl || 'https://fu-edunext.fpt.edu.vn'
  const isSynced = externalResult?.connectionStatus === 'SYNCED'
  const displayTitle = splitProjectDisplayTitle(project.title)

  return (
    <WorkspacePage
      size="wide"
      className="space-y-5 pb-12"
      title="Kết quả đồ án — Cổng FAP"
      eyebrow={`Giảng viên hướng dẫn · ${project.code}`}
      backTo={`${routeBase}/workspace`}
      backLabel="Tổng quan đồ án"
      description={`${displayTitle.shortTitle} · Theo dõi trạng thái bảo vệ và tra cứu kết quả chính thức trên hệ thống FAP FPTU.`}
      action={
        <IconActionButton icon="refresh" label="Làm mới" bordered loading={loading} onClick={() => void load()} />
      }
    >
      {error && <InlineAlert tone="error">{error}</InlineAlert>}
      {loading && <ListLoading label="Đang tải thông tin kết quả từ cổng FAP…" />}

      {!loading && !error && (
        <>
          <StatTileRow
            tiles={[
              {
                icon: 'workspace_premium',
                label: 'Trạng thái đồ án',
                value: projectStatusLabel(project.status),
                hero: true,
                caption: 'Cập nhật theo tiến trình bảo vệ của Khoa.',
              },
              {
                icon: 'cloud_sync',
                label: 'Kết nối cổng FAP',
                value: isSynced ? 'Đã đồng bộ' : 'Chưa kết nối API',
                tone: isSynced ? 'success' : 'info',
                caption: 'Điểm chính thức do Phòng Khảo thí công bố trên FAP.',
              },
            ]}
          />

          <section className="ui-tactile-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-base font-bold text-ink">Tra cứu kết quả chính thức trên FAP FPTU</h2>
                <p className="mt-1 text-sm text-ink-soft">
                  {externalResult?.message || 'Kết quả chấm điểm Hội đồng bảo vệ được quản lý và công bố chính thức trên cổng FAP.'}
                </p>
              </div>
              <StatusBadge tone={isSynced ? 'success' : 'info'} label={isSynced ? 'FAP đã đồng bộ' : 'Tra cứu trực tiếp FAP'} />
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href={fapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">open_in_new</span>
                <span>Mở Cổng FAP tra cứu điểm</span>
              </a>
              <a
                href={eduNextUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-hairline bg-canvas px-4 text-sm font-semibold text-ink hover:border-primary hover:text-primary"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">inventory_2</span>
                <span>Mở EduNext xem bài nộp cuối</span>
              </a>
            </div>
          </section>
        </>
      )}
    </WorkspacePage>
  )
}
