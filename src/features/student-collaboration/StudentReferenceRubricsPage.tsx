import { useContext, useEffect, useState } from 'react'
import { WorkspacePage } from '../../components/ui/WorkspacePage'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../components/ui/Table'
import { WorkspaceEmptyState, WorkspaceLoadingState } from '../../components/ui/WorkspaceState'
import { StudentJourneyContext } from '../../app/context'
import { getReferenceRubrics, type ReferenceRubricDto } from '../../services/api/external-portals.api'
import { humanizeHttpError } from '../../services/http/humanize-http-error'

/**
 * Trang Bộ tiêu chí tham khảo (Chỉ đọc) cho Sinh viên theo chuẩn V5.2.
 * Sinh viên đối chiếu các tiêu chí đánh giá của Khoa mà không có form chấm điểm số.
 */
export function StudentReferenceRubricsPage() {
  const journey = useContext(StudentJourneyContext)
  const projectId = journey?.project?.id ?? 0
  const [rubrics, setRubrics] = useState<ReferenceRubricDto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!projectId) {
      setLoading(false)
      return
    }
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    void getReferenceRubrics(projectId, controller.signal)
      .then((data) => {
        setRubrics(data ?? [])
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(humanizeHttpError(err, 'Chưa tải được bộ tiêu chí tham khảo cho đồ án.'))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [projectId])

  return (
    <WorkspacePage
      size="wide"
      title="Bộ tiêu chí tham khảo"
      description="Bộ tiêu chí đối chiếu chất lượng hồ sơ do Khoa công bố (chế độ chỉ đọc, không nhập điểm trên hệ thống)."
    >
      {error && <InlineAlert tone="error">{error}</InlineAlert>}
      {loading ? (
        <WorkspaceLoadingState label="Đang tải bộ tiêu chí tham khảo…" />
      ) : !projectId ? (
        <WorkspaceEmptyState
          title="Chưa có đồ án đang thực hiện"
          message="Khi nhóm hoàn tất đăng ký và bắt đầu đồ án, bộ tiêu chí tham khảo tương ứng theo ngành sẽ hiển thị tại đây."
        />
      ) : rubrics.length === 0 ? (
        <WorkspaceEmptyState
          title="Chưa có bộ tiêu chí tham khảo"
          message="Khoa chưa công bố bộ tiêu chí tham khảo cho đồ án trong học kỳ này."
        />
      ) : (
        <div className="space-y-4">
          {rubrics.map((rubric) => (
            <section key={rubric.id} className="rounded-xl border border-hairline bg-card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-heading text-base font-bold text-ink">{rubric.name}</h2>
                  {rubric.description && <p className="mt-0.5 text-sm text-ink-muted">{rubric.description}</p>}
                </div>
                <StatusBadge tone="info" label="Chỉ đọc · Tham khảo" />
              </div>
              <Table>
                <TableHead>
                  <TableRow head>
                    <TableHeaderCell>Tiêu chí</TableHeaderCell>
                    <TableHeaderCell>Mô tả yêu cầu</TableHeaderCell>
                    <TableHeaderCell numeric>Tỷ trọng</TableHeaderCell>
                    <TableHeaderCell numeric>Thang tham khảo</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {[...rubric.criteria]
                    .sort((a, b) => a.sortOrder - b.sortOrder)
                    .map((criterion) => (
                      <TableRow key={criterion.id}>
                        <TableCell className="font-semibold text-ink">{criterion.name}</TableCell>
                        <TableCell>{criterion.description || '—'}</TableCell>
                        <TableCell numeric>{criterion.weightPercent}%</TableCell>
                        <TableCell numeric>{criterion.maxScore}</TableCell>
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
            </section>
          ))}
        </div>
      )}
    </WorkspacePage>
  )
}
