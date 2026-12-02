import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { env } from '../../../app/config/env'
import { Button } from '../../../components/ui/Button'
import { PageLoading } from '../../../components/ui/PageLoading'
import { WorkspaceEmptyState } from '../../../components/ui/WorkspaceState'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { getTeam } from '../../../services/api/teams.api'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import { useExecutionAccess } from '../../execution/context/ExecutionAccessContext'
import { getStudentReviewTimeline } from '../../review-gates/api/review-gates-api'
import { ProjectHeatmapCompact } from '../../projects/components/ProjectHubContainer'
import { WeeklyAssessmentHistory } from '../../weekly-assessments/WeeklyAssessmentHistory'
import { IndividualProcessScoringPanel } from '../components/IndividualProcessScoringPanel'

interface GateInstanceRef {
  id: number
  gateNumber: number
  title: string
  status?: string
}

export function IndividualProcessScoringPage() {
  const access = useExecutionAccess()
  const isMentor = access.actor === 'mentor'
  const [gates, setGates] = useState<GateInstanceRef[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showWeeklyRef, setShowWeeklyRef] = useState(false)
  const [members, setMembers] = useState<Array<{ userId: number; fullName: string }>>(access.team?.members ?? [])
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(access.team?.members?.[0]?.userId ?? null)

  const loadGates = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const timeline = await getStudentReviewTimeline(String(access.project.id))
      const g13 = timeline.gates.filter(gate => /^G?[123]$/i.test((gate.code ?? '').trim()))
      const sourceGates = (g13.length > 0 ? g13 : timeline.gates).slice(0, 3)
      const mapped = sourceGates
        .map((gate, index) => {
          const match = /^G?([123])$/i.exec((gate.code ?? '').trim())
          return {
            id: Number(gate.gateInstanceId),
            gateNumber: match ? Number(match[1]) : index + 1,
            title: gate.title || gate.code,
            status: gate.status,
          }
        })
        .filter(g => Number.isSafeInteger(g.id) && g.id > 0)
      setGates(mapped)
    } catch (err) {
      setError(humanizeHttpError(err, 'Không thể tải danh sách cổng kiểm duyệt G1–G3 của đồ án.'))
    } finally {
      setLoading(false)
    }
  }, [access.project.id])

  useEffect(() => {
    void loadGates()
  }, [loadGates])

  useEffect(() => {
    if (!env.weeklyAssessmentEnabled) return
    if (access.team?.members?.length) {
      setMembers(access.team.members)
      setSelectedStudentId(prev => prev ?? access.team!.members[0]?.userId ?? null)
      return
    }
    let active = true
    void getTeam(access.project.teamId)
      .then(team => {
        if (!active) return
        setMembers(team.members)
        setSelectedStudentId(prev => prev ?? team.members[0]?.userId ?? null)
      })
      .catch(() => { /* optional weekly reference stays empty */ })
    return () => { active = false }
  }, [access.team, access.project.teamId])

  return (
    <WorkspacePage
      size="wide"
      eyebrow={`${isMentor ? 'Cố vấn chuyên môn' : 'Giảng viên hướng dẫn'} · ${access.project.code}`}
      backTo={`${access.routeBase}/workspace`}
      backLabel="Tổng quan đồ án"
      title={isMentor ? 'Nhận xét Quá trình Tham khảo (Cổng 1–3)' : 'Điểm Quá trình 20% (Cổng 1–3)'}
      description={
        isMentor
          ? 'Nhập nhận xét tham khảo cho sinh viên thuộc chuyên ngành phụ trách qua các Cổng 1–3 để GVHD Chính đối chiếu khi chốt điểm quá trình.'
          : 'Chấm điểm tổng 0.00–10.00 và nhận xét tích lũy qua 3 Cổng thẩm định cho từng sinh viên. Điểm chốt là bất biến và chiếm 20% điểm tổng kết.'
      }
      action={
        <div className="flex flex-wrap items-center gap-2">
          {env.weeklyAssessmentEnabled && (
            <Button
              variant="secondary"
              size="sm"
              aria-expanded={showWeeklyRef}
              onClick={() => setShowWeeklyRef(v => !v)}
            >
              {showWeeklyRef ? 'Ẩn đối chiếu tiến độ & đóng góp' : 'Đối chiếu tuần & đóng góp (0%)'}
            </Button>
          )}
          <Button variant="secondary" size="sm" icon="refresh" aria-label="Làm mới" onClick={() => void loadGates()} />
        </div>
      }
    >
      {loading ? (
        <PageLoading label="Đang tải cấu trúc Cổng thẩm định của đồ án..." />
      ) : error ? (
        <div role="alert" className="rounded-xl border border-status-error-border bg-status-error-bg p-4 text-sm text-status-error-text space-y-2">
          <p>{error}</p>
          <Button size="sm" variant="secondary" onClick={() => void loadGates()}>Thử lại</Button>
        </div>
      ) : gates.length === 0 ? (
        <WorkspaceEmptyState
          title="Đồ án chưa có Cổng thẩm định G1–G3"
          message="Cổng kiểm duyệt G1–G3 chưa được khởi tạo cho đồ án này. Vui lòng kiểm tra lại cấu hình mẫu cổng của kỳ học."
        />
      ) : (
        <div className={showWeeklyRef ? 'grid gap-6 xl:grid-cols-12' : 'space-y-6'}>
          <div className={showWeeklyRef ? 'xl:col-span-8' : undefined}>
            <IndividualProcessScoringPanel projectId={access.project.id} gateInstances={gates} />
          </div>
          {showWeeklyRef && env.weeklyAssessmentEnabled && (
            <aside className="space-y-3 rounded-xl border border-hairline bg-card p-4 xl:col-span-4" aria-label="Đối chiếu tuần và đóng góp tham khảo">
              <div>
                <h3 className="text-sm font-bold text-ink">Đối chiếu tiến độ tuần &amp; đóng góp (Tham khảo 0%)</h3>
                <p className="text-xs text-ink-muted">
                  Đối chiếu nhận xét tuần, báo cáo tiến độ và hồ sơ nỗ lực từng thành viên trước khi chốt điểm/nhận xét Cổng 1–3.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <Link
                  to={`${access.routeBase}/reports`}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-hairline bg-canvas px-2.5 py-1 font-semibold text-primary hover:border-primary"
                >
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">assignment</span>
                  Báo cáo tuần
                </Link>
                <Link
                  to={`${access.routeBase}/contributions`}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-hairline bg-canvas px-2.5 py-1 font-semibold text-primary hover:border-primary"
                >
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">diversity_3</span>
                  Đóng góp 4 chiều
                </Link>
              </div>
              <ProjectHeatmapCompact projectId={access.project.id} />
              {members.length > 0 && (
                <label className="block text-xs">
                  <span className="font-semibold text-ink-soft">Chọn sinh viên đối chiếu</span>
                  <select
                    aria-label="Chọn sinh viên đối chiếu nhận xét tuần"
                    value={selectedStudentId ?? ''}
                    onChange={e => setSelectedStudentId(Number(e.target.value) || null)}
                    className="mt-1 min-h-9 w-full rounded-lg border border-hairline bg-card px-2.5 py-1 text-xs text-ink"
                  >
                    {members.map(m => (
                      <option key={m.userId} value={m.userId}>{m.fullName}</option>
                    ))}
                  </select>
                </label>
              )}
              {selectedStudentId != null ? (
                <WeeklyAssessmentHistory projectId={access.project.id} studentId={selectedStudentId} />
              ) : (
                <p className="text-xs text-ink-muted">Chưa tải được danh sách sinh viên của nhóm.</p>
              )}
            </aside>
          )}
        </div>
      )}
    </WorkspacePage>
  )
}
