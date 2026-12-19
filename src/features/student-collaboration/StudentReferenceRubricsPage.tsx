import { useContext, useEffect, useState } from 'react'
import { useInRouterContext } from 'react-router-dom'
import { WorkspacePage } from '../../components/ui/WorkspacePage'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { SubnavLinkTabs } from '../../components/ui/SubnavTabs'
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../components/ui/Table'
import { WorkspaceEmptyState, WorkspaceLoadingState } from '../../components/ui/WorkspaceState'
import { StudentJourneyContext } from '../../app/context'
import { ExecutionAccessContext } from '../execution/context/ExecutionAccessContext'
import { getReferenceRubrics, type ReferenceRubricDto } from '../../services/api/external-portals.api'
import { humanizeHttpError } from '../../services/http/humanize-http-error'

function isLegacyV4ColdRubric(rubric: ReferenceRubricDto): boolean {
  if (rubric.evaluationStage?.toUpperCase() === 'COLD') return true
  const combined = `${rubric.code ?? ''} ${rubric.name} ${rubric.description ?? ''}`
  return /\[V4\]|chấm nguội/i.test(combined)
}

function sanitizeRubricText(text: string | null | undefined): string {
  if (!text) return ''
  return text.replace(/\bis_integration\b/gi, 'Tích hợp liên ngành').trim()
}

/**
 * Trang Bộ tiêu chí tham khảo (Chỉ đọc) cho Sinh viên & Giảng viên theo chuẩn V5.2.
 * Đối chiếu các tiêu chí đánh giá của Khoa mà không có form chấm điểm số.
 */
export function StudentReferenceRubricsPage() {
  const journey = useContext(StudentJourneyContext)
  const executionAccess = useContext(ExecutionAccessContext)
  const inRouter = useInRouterContext()
  const projectId = executionAccess?.project?.id ?? journey?.project?.id ?? 0
  const isStudentContext = !executionAccess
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
        setRubrics((data ?? []).filter((item) => !isLegacyV4ColdRubric(item)))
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
      title="Tiêu chí & Gợi ý Khoa"
      description="Bộ tiêu chí đối chiếu chất lượng hồ sơ do Khoa công bố (chế độ chỉ đọc, không nhập điểm trên hệ thống)."
    >
      {isStudentContext && inRouter && (
        <SubnavLinkTabs
          ariaLabel="Tiêu chí & Tài liệu gợi ý Khoa"
          items={[
            { id: 'rubrics', label: 'Bộ tiêu chí tham khảo', to: '/project/rubrics', icon: 'rule', active: true },
            { id: 'templates', label: 'Tài liệu gợi ý Khoa', to: '/project/templates', icon: 'article', active: false },
          ]}
        />
      )}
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
            <section key={rubric.id} className="ws-section-flat">
              <div className="ws-section-flat__head">
                <div className="min-w-0">
                  <h2 className="ws-section-flat__title">{sanitizeRubricText(rubric.name)}</h2>
                  {rubric.description && (
                    <p className="mt-0.5 text-xs text-ink-muted">{sanitizeRubricText(rubric.description)}</p>
                  )}
                </div>
                <StatusBadge tone="info" label="Chỉ đọc · Tham khảo" />
              </div>
              <div className="ws-section-flat__body overflow-x-auto">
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
                      .map((criterion) => {
                        const isIntegration = Boolean(criterion.isIntegration || criterion.is_integration)
                        return (
                          <TableRow key={criterion.id}>
                            <TableCell className="font-semibold text-ink">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span>{sanitizeRubricText(criterion.name)}</span>
                                {isIntegration && <StatusBadge tone="info" label="Tích hợp liên ngành" />}
                              </div>
                            </TableCell>
                            <TableCell>{sanitizeRubricText(criterion.description) || '—'}</TableCell>
                            <TableCell numeric>{criterion.weightPercent}%</TableCell>
                            <TableCell numeric>{criterion.maxScore}</TableCell>
                          </TableRow>
                        )
                      })}
                  </TableBody>
                </Table>
              </div>
            </section>
          ))}
        </div>
      )}
    </WorkspacePage>
  )
}
