import { useCallback, useContext, useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { Button } from '../../../components/ui/Button'
import { EmbeddedWorkspaceProvider } from '../../../components/ui/EmbeddedWorkspaceContext'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { SubnavButtonTabs } from '../../../components/ui/SubnavTabs'
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../../components/ui/Table'
import { WorkspaceEmptyState, WorkspaceLoadingState } from '../../../components/ui/WorkspaceState'
import { AcademicWorkflowContext } from '../../../app/context'
import { CalendarAttentionPage } from '../../calendar/CalendarAttentionPage'
import {
  addMyAvailabilityBlock,
  deleteMyAvailabilityBlock,
  listMyAvailabilityBlocks,
  type LecturerAvailabilityBlockDto,
} from '../../../services/api/council-proposals.api'
import { httpGetBlob } from '../../../services/http/http-client'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'

function toVnOffsetIso(localValue: string): string {
  if (!localValue) return ''
  return localValue.includes('Z') || /[+-]\d{2}:\d{2}$/.test(localValue) ? localValue : `${localValue}:00+07:00`
}

function formatBlockTime(iso: string): string {
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return iso
  return parsed.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/**
 * Trang Khai báo Lịch bận cá nhân & Xuất lịch (.ics) cho Giảng viên (V5.2).
 * Dữ liệu được đồng bộ trực tiếp vào bộ xếp lịch Đề xuất Hội đồng bảo vệ của Khoa.
 */
export function LecturerAvailabilityPage() {
  const workflow = useContext(AcademicWorkflowContext)
  const [searchParams, setSearchParams] = useSearchParams()
  const activeTab: 'availability' | 'calendar' = searchParams.get('tab') === 'calendar' ? 'calendar' : 'availability'
  const semesters = workflow?.academic?.currentSemesters ?? []
  const defaultSemesterId = workflow?.academic?.selectedSemester?.id ?? semesters[0]?.id ?? 0

  const handleTabChange = (nextTab: 'availability' | 'calendar') => {
    const next = new URLSearchParams(searchParams)
    if (nextTab === 'availability') next.delete('tab')
    else next.set('tab', nextTab)
    setSearchParams(next, { replace: true })
  }

  const [semesterId, setSemesterId] = useState<number>(defaultSemesterId)
  const [blocks, setBlocks] = useState<LecturerAvailabilityBlockDto[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [exportingIcs, setExportingIcs] = useState(false)
  const [startAt, setStartAt] = useState('')
  const [endAt, setEndAt] = useState('')
  const [reason, setReason] = useState('')
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)

  useEffect(() => {
    if (!semesterId && defaultSemesterId) setSemesterId(defaultSemesterId)
  }, [semesterId, defaultSemesterId])

  const loadBlocks = useCallback(async (signal?: AbortSignal) => {
    if (!semesterId) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const data = await listMyAvailabilityBlocks(semesterId, signal)
      setBlocks(data ?? [])
    } catch (err) {
      if (signal?.aborted) return
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Chưa tải được danh sách lịch bận.') })
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [semesterId])

  useEffect(() => {
    const controller = new AbortController()
    void loadBlocks(controller.signal)
    return () => controller.abort()
  }, [loadBlocks])

  async function handleAdd(e: FormEvent) {
    e.preventDefault()
    if (!semesterId || !startAt || !endAt) {
      setFeedback({ tone: 'error', text: 'Vui lòng chọn đầy đủ học kỳ, thời gian bắt đầu và kết thúc.' })
      return
    }
    if (new Date(endAt) <= new Date(startAt)) {
      setFeedback({ tone: 'error', text: 'Thời gian kết thúc phải sau thời gian bắt đầu.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      const created = await addMyAvailabilityBlock({
        academicSemesterId: semesterId,
        startAt: toVnOffsetIso(startAt),
        endAt: toVnOffsetIso(endAt),
        reason: reason.trim() || null,
      })
      setBlocks((prev) => [...prev, created])
      setStartAt('')
      setEndAt('')
      setReason('')
      setFeedback({ tone: 'success', text: 'Đã thêm khung giờ bận. Hệ thống xếp lịch Hội đồng sẽ tự động tránh khung giờ này.' })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể lưu khung giờ bận.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete(blockId: number) {
    setBusy(true)
    setFeedback(null)
    try {
      await deleteMyAvailabilityBlock(blockId)
      setBlocks((prev) => prev.filter((item) => item.id !== blockId))
      setFeedback({ tone: 'success', text: 'Đã xóa khung giờ bận khỏi lịch cá nhân.' })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể xóa khung giờ bận.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleExportIcs() {
    setExportingIcs(true)
    setFeedback(null)
    try {
      const blob = await httpGetBlob('/calendar/export.ics')
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'lich-ca-nhan-aipms.ics'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
      setFeedback({ tone: 'success', text: 'Đã tải tệp lịch cá nhân (.ics).' })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Chưa xuất được tệp lịch (.ics).') })
    } finally {
      setExportingIcs(false)
    }
  }

  return (
    <WorkspacePage
      size="wide"
      title="Lịch bận & Lịch .ics"
      description="Khai báo khung giờ bận cho bộ xếp lịch Hội đồng và theo dõi lịch học vụ tổng hợp (.ics)."
      action={
        activeTab === 'availability' ? (
          <Button variant="secondary" icon="download" disabled={exportingIcs} onClick={() => void handleExportIcs()}>
            {exportingIcs ? 'Đang xuất lịch…' : 'Xuất lịch (.ics)'}
          </Button>
        ) : undefined
      }
    >
      <SubnavButtonTabs
        ariaLabel="Chuyển giữa Lịch bận cá nhân và Lịch tổng hợp"
        activeId={activeTab}
        onChange={handleTabChange}
        items={[
          { id: 'availability', label: 'Lịch bận cá nhân', icon: 'event_busy' },
          { id: 'calendar', label: 'Lịch tổng hợp (.ics)', icon: 'calendar_month' },
        ]}
      />

      {feedback && <InlineAlert tone={feedback.tone}>{feedback.text}</InlineAlert>}

      {activeTab === 'calendar' ? (
        <EmbeddedWorkspaceProvider>
          <CalendarAttentionPage />
        </EmbeddedWorkspaceProvider>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(300px,0.9fr)_minmax(0,1.4fr)] items-start">
        <form onSubmit={(e) => void handleAdd(e)} className="api-form rounded-xl border border-hairline bg-card p-5 space-y-3">
          <h2 className="font-heading text-base font-bold text-ink">Thêm khung giờ bận</h2>
          {semesters.length > 0 && (
            <label>
              Học kỳ áp dụng
              <select value={semesterId || ''} onChange={(e) => setSemesterId(Number(e.target.value))}>
                {semesters.map((sem) => (
                  <option key={sem.id} value={sem.id}>{sem.name}</option>
                ))}
              </select>
            </label>
          )}
          <label>
            Thời gian bắt đầu
            <input type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} required />
          </label>
          <label>
            Thời gian kết thúc
            <input type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} required />
          </label>
          <label>
            Lý do (tùy chọn)
            <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ví dụ: Lịch giảng môn khác hoặc coi thi" />
          </label>
          <Button type="submit" disabled={busy || !semesterId}>
            {busy ? 'Đang lưu…' : 'Thêm lịch bận'}
          </Button>
        </form>

        <section className="rounded-xl border border-hairline bg-card p-5 space-y-3">
          <h2 className="font-heading text-base font-bold text-ink">Danh sách khung giờ bận đã khai báo</h2>
          {loading ? (
            <WorkspaceLoadingState label="Đang tải danh sách lịch bận…" />
          ) : blocks.length === 0 ? (
            <WorkspaceEmptyState
              title="Chưa có khung giờ bận nào"
              message="Nếu bạn có lịch giảng dạy hoặc công tác trùng tuần bảo vệ, hãy khai báo ở khung bên cạnh."
            />
          ) : (
            <Table>
              <TableHead>
                <TableRow head>
                  <TableHeaderCell>Bắt đầu</TableHeaderCell>
                  <TableHeaderCell>Kết thúc</TableHeaderCell>
                  <TableHeaderCell>Lý do</TableHeaderCell>
                  <TableHeaderCell align="right">Thao tác</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {blocks.map((block) => (
                  <TableRow key={block.id}>
                    <TableCell numeric align="left">{formatBlockTime(block.startAt)}</TableCell>
                    <TableCell numeric align="left">{formatBlockTime(block.endAt)}</TableCell>
                    <TableCell>{block.reason || '—'}</TableCell>
                    <TableCell align="right">
                      <Button variant="danger" size="sm" disabled={busy} onClick={() => void handleDelete(block.id)}>
                        Xóa
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>
      </div>
      )}
    </WorkspacePage>
  )
}
