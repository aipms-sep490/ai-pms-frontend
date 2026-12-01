import { dateTimeLabel } from '../../execution/execution-utils'
import { useRef, useState } from 'react'
import * as api from '../team-eligibility-api'
import { HttpError } from '../../../services/http/http-client'
import { Button } from '../../../components/ui/Button'
import { formatEligibilityIssueMessage } from '../utils/eligibility-localization'

export function EligibilityHistoryPanel({
  teamId,
  canCheck,
  majorNames = {},
  onChanged,
}: {
  teamId: number
  canCheck: boolean
  majorNames?: Record<number, string>
  onChanged: () => void
}) {
  const [latest, setLatest] = useState<api.EligibilityCheck | null>(null), [history, setHistory] = useState<api.EligibilityCheck[]>([]), [busy, setBusy] = useState(false), [loaded, setLoaded] = useState(false), [error, setError] = useState('')
  const lock = useRef(false)
  async function load() {
    if (lock.current) return
    lock.current = true; setBusy(true); setError('')
    try { const [current, checks] = await Promise.all([api.getEligibilityCheck(teamId).catch(reason => { if (reason instanceof HttpError && reason.status === 404) return null; throw reason }), api.getEligibilityHistory(teamId)]); setLatest(current); setHistory(checks); setLoaded(true) }
    catch { setError('Chưa tải được lịch sử kiểm tra điều kiện. Hãy thử lại.') }
    finally { lock.current = false; setBusy(false) }
  }
  async function runCheck() {
    if (lock.current) return
    lock.current = true; setBusy(true); setError('')
    try { setLatest(await api.checkEligibility(teamId)); onChanged(); setHistory(await api.getEligibilityHistory(teamId)); setLoaded(true) }
    catch (reason) { setError(reason instanceof HttpError && reason.status === 409 ? 'Điều kiện nhóm vừa thay đổi hoặc đã hết hạn đăng ký (N1).' : 'Chưa thực hiện được thao tác. Kiểm tra quyền và điều kiện nhóm rồi thử lại.') }
    finally { lock.current = false; setBusy(false) }
  }
  return <details className="rounded-xl border border-hairline bg-card p-5" onToggle={event => { if (event.currentTarget.open && !loaded && !busy) void load() }}><summary className="cursor-pointer text-sm font-semibold text-ink">Lịch sử kiểm tra điều kiện nhóm</summary><div className="mt-4 space-y-4">{error && <p role="alert" className="text-sm text-status-error-text">{error}</p>}{busy && <p role="status" className="text-sm text-ink-muted">Đang xử lý…</p>}<div className="flex flex-wrap gap-3"><Button variant="secondary" className="min-h-11" disabled={busy} onClick={() => void load()}>Tải lại</Button>{canCheck && <Button className="min-h-11" disabled={busy} onClick={() => void runCheck()}>Kiểm tra điều kiện</Button>}</div>{latest && <p className="text-sm text-ink-soft">Lần gần nhất: <strong className="text-ink">{latest.result === 'PASS' ? 'Đủ điều kiện' : 'Chưa đủ điều kiện'}</strong> · {dateTimeLabel(latest.checkedAt)} {latest.freshness === 'WINDOW_CLOSED' ? '· Hết hạn đăng ký (N1) — chỉ đọc' : latest.freshness === 'STALE' ? '· Cần kiểm tra lại' : ''}</p>}<ul className="divide-y divide-hairline text-sm">{history.map(item => <li key={item.checkId} className="space-y-2 py-3"><strong className="text-ink">{item.result === 'PASS' ? 'Đủ điều kiện' : 'Chưa đủ điều kiện'}</strong><p className="text-ink-muted">{dateTimeLabel(item.checkedAt)} · Chính sách {item.policyVersion}</p><ul className="list-disc space-y-1 pl-5 text-ink-soft">{item.issues.map(issue => <li key={issue.id}>{formatEligibilityIssueMessage(issue, majorNames)}</li>)}</ul></li>)}</ul>{loaded && !history.length && <p className="text-sm text-ink-muted">Chưa có lần kiểm tra nào được lưu.</p>}</div></details>
}
