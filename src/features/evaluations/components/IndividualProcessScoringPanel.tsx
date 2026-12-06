import { useCallback, useEffect, useMemo, useState } from 'react'
import * as api from '../../../services/api/evaluations.api'
import { HttpError } from '../../../services/http/http-client'
import { Button } from '../../../components/ui/Button'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { useActionConfirmation } from '../../../components/ui/useActionConfirmation'

interface Props {
  projectId: number
  gateInstances: Array<{ id: number; gateNumber: number; title: string; status?: string }>
}

const GATE_STATUS_LABELS: Record<string, string> = {
  PASSED: 'Đã đạt (PASSED)',
  PLANNED: 'Đang mở / Chưa đạt (PLANNED)',
  IN_REVIEW: 'Đang thẩm định (IN_REVIEW)',
  REVISION_REQUIRED: 'Cần chỉnh sửa (REVISION_REQUIRED)',
  LOCKED: 'Chưa mở (LOCKED)',
  FAILED: 'Không đạt (FAILED)',
}

type GateFilter = 'ALL' | number

const VIEWER_ROLE_LABELS: Record<string, string> = {
  PRIMARY_SUPERVISOR: 'GVHD Chính',
  DISCIPLINE_MENTOR: 'Mentor chuyên ngành',
  DEPARTMENT_STAFF: 'Cán bộ bộ môn',
  STUDENT: 'Sinh viên',
  ADMIN: 'Quản trị viên',
}

function parseStudentLabel(rawName: string): { displayName: string; majorTag: string | null } {
  const match = /^(.*?)\s*\(([^()]{1,24})\)\s*$/.exec(rawName.trim())
  if (!match) return { displayName: rawName.trim(), majorTag: null }
  return { displayName: match[1].trim(), majorTag: match[2].trim() }
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'SV'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

function parseValidScore(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const num = Number(trimmed)
  if (!Number.isFinite(num) || num < 0 || num > 10) return null
  return Math.round(num * 100) / 100
}

export function IndividualProcessScoringPanel({ projectId, gateInstances }: Props) {
  const [data, setData] = useState<api.ProjectIndividualProcessScores | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [cellErrors, setCellErrors] = useState<Record<string, string>>({})
  const [staleConflict, setStaleConflict] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [finalizeBusy, setFinalizeBusy] = useState(false)
  const [gateFilter, setGateFilter] = useState<GateFilter>('ALL')
  const [drafts, setDrafts] = useState<Record<string, { score: string; comments: string }>>({})
  const [mentorNotes, setMentorNotes] = useState<Record<string, string>>({})
  const { requestConfirmation, confirmationDialog } = useActionConfirmation()

  const load = useCallback(async (options?: { silent?: boolean; preserveError?: boolean; savedKeys?: ReadonlySet<string> }) => {
    const preserve = Boolean(options?.preserveError)
    const silent = Boolean(options?.silent) || preserve
    const savedKeys = options?.savedKeys
    if (!silent) {
      setLoading(true)
      setError(null)
      setCellErrors({})
      setStaleConflict(false)
    } else if (!preserve) {
      setError(null)
      setStaleConflict(false)
      if (savedKeys && savedKeys.size > 0) {
        setCellErrors(prev => {
          let changed = false
          const next = { ...prev }
          for (const key of savedKeys) {
            if (key in next) {
              delete next[key]
              changed = true
            }
          }
          return changed ? next : prev
        })
      }
    }
    try {
      const res = await api.getProjectIndividualProcessScores(projectId)
      setData(res)
      const serverDrafts: Record<string, { score: string; comments: string }> = {}
      const serverMentorNotes: Record<string, string> = {}
      for (const s of res.students) {
        for (const g of s.gateScores) {
          const key = `${g.gateInstanceId}:${s.studentId}`
          serverDrafts[key] = {
            score: g.score != null ? String(g.score) : '',
            comments: g.comments ?? '',
          }
          serverMentorNotes[key] = g.mentorReferenceNotes ?? ''
        }
      }
      if (savedKeys && savedKeys.size > 0) {
        setDrafts(prev => {
          const merged = { ...prev }
          for (const [key, val] of Object.entries(serverDrafts)) {
            if (savedKeys.has(key) || !(key in merged)) merged[key] = val
          }
          return merged
        })
        setMentorNotes(prev => {
          const merged = { ...prev }
          for (const [key, val] of Object.entries(serverMentorNotes)) {
            if (savedKeys.has(key) || !(key in merged)) merged[key] = val
          }
          return merged
        })
      } else {
        setDrafts(serverDrafts)
        setMentorNotes(serverMentorNotes)
      }
    } catch (reason) {
      if (!preserve) {
        if (reason instanceof HttpError && reason.status === 403) {
          const code = reason.problem?.code ?? reason.problem?.errorCode
          setError(code === 'RESULT_NOT_PUBLISHED'
            ? 'Điểm 20% cá nhân quá trình đang được ẩn cho đến khi bộ môn công bố kết quả chính thức.'
            : 'Bạn không có quyền truy cập điểm 20% quá trình của đồ án này.')
        } else {
          setError('Không thể tải bảng điểm 20% cá nhân quá trình.')
        }
      }
    } finally {
      if (!silent) setLoading(false)
    }
  }, [projectId])

  useEffect(() => { void load() }, [load])

  const isMentor = data?.viewerRole === 'DISCIPLINE_MENTOR'

  const gateStatusById = useMemo(() => {
    const map = new Map<number, string>()
    for (const g of gateInstances) {
      if (g.status) map.set(g.id, g.status.toUpperCase())
    }
    for (const gs of data?.gateStatuses ?? []) {
      if (gs.status) map.set(gs.gateInstanceId, gs.status.toUpperCase())
    }
    return map
  }, [gateInstances, data?.gateStatuses])

  const isGatePassedForScoring = useCallback(
    (gateId: number): boolean => {
      const status = gateStatusById.get(gateId)
      return status == null ? true : status === 'PASSED'
    },
    [gateStatusById],
  )

  const weightByGateNumber = useMemo(() => {
    const map = new Map<number, number>()
    for (const w of data?.gateWeights ?? []) {
      map.set(w.gateNumber, w.weightPercent)
    }
    return map
  }, [data?.gateWeights])

  const isCellDirty = useCallback(
    (gateId: number, studentId: number, existing?: api.GateIndividualProcessScoreItem): boolean => {
      if (!data?.canEdit || existing?.status === 'FINALIZED') return false
      if (!isMentor && !isGatePassedForScoring(gateId)) return false
      const key = `${gateId}:${studentId}`
      if (isMentor) {
        const current = (mentorNotes[key] ?? existing?.mentorReferenceNotes ?? '').trim()
        const saved = (existing?.mentorReferenceNotes ?? '').trim()
        return current !== saved && current.length > 0
      }
      const draft = drafts[key]
      if (!draft) return false
      const savedScore = existing?.score != null ? String(existing.score) : ''
      const savedComments = existing?.comments ?? ''
      const scoreChanged = draft.score.trim() !== savedScore.trim()
      const commentsChanged = draft.comments !== savedComments
      if (!scoreChanged && !commentsChanged) return false
      return draft.score.trim() !== ''
    },
    [data?.canEdit, drafts, isGatePassedForScoring, isMentor, mentorNotes],
  )

  const summary = useMemo(() => {
    if (!data) {
      return {
        totalStudents: 0,
        completedStudents: 0,
        totalCells: 0,
        finalizedCells: 0,
        draftCells: 0,
        dirtyEntries: [] as Array<{ gate: Props['gateInstances'][number]; student: api.StudentIndividualProcessSummary; existing?: api.GateIndividualProcessScoreItem }>,
        gateStats: new Map<number, { finalized: number; drafted: number; total: number }>(),
      }
    }
    let finalizedCells = 0
    let draftCells = 0
    const dirtyEntries: Array<{ gate: Props['gateInstances'][number]; student: api.StudentIndividualProcessSummary; existing?: api.GateIndividualProcessScoreItem }> = []
    const gateStats = new Map<number, { finalized: number; drafted: number; total: number }>()
    for (const gate of gateInstances) {
      gateStats.set(gate.gateNumber, { finalized: 0, drafted: 0, total: data.students.length })
    }

    for (const student of data.students) {
      for (const gate of gateInstances) {
        const existing = student.gateScores.find(g => g.gateInstanceId === gate.id)
        const gs = gateStats.get(gate.gateNumber)
        if (existing?.status === 'FINALIZED') {
          finalizedCells += 1
          if (gs) gs.finalized += 1
        } else if (existing?.score != null) {
          draftCells += 1
          if (gs) gs.drafted += 1
        }
        if (isCellDirty(gate.id, student.studentId, existing)) {
          dirtyEntries.push({ gate, student, existing })
        }
      }
    }

    return {
      totalStudents: data.students.length,
      completedStudents: data.students.filter(s => s.isComplete).length,
      totalCells: data.students.length * gateInstances.length,
      finalizedCells,
      draftCells,
      dirtyEntries,
      gateStats,
    }
  }, [data, gateInstances, isCellDirty])

  const visibleGates = useMemo(
    () => (gateFilter === 'ALL' ? gateInstances : gateInstances.filter(g => g.gateNumber === gateFilter)),
    [gateFilter, gateInstances],
  )

  function clearCellError(key: string) {
    setCellErrors(prev => {
      if (!(key in prev)) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
    setError(null)
  }

  async function handleSave(gateInstanceId: number, studentId: number, existing?: api.GateIndividualProcessScoreItem) {
    const key = `${gateInstanceId}:${studentId}`
    const draft = drafts[key] ?? {
      score: existing?.score != null ? String(existing.score) : '',
      comments: existing?.comments ?? '',
    }
    const parsed = parseValidScore(draft.score)
    if (parsed == null) {
      const msg = 'Nhập điểm hợp lệ trong khoảng 0.00 – 10.00.'
      setCellErrors(prev => ({ ...prev, [key]: msg }))
      return
    }
    clearCellError(key)
    setBusyKey(key)
    setError(null)
    setNotice(null)
    setStaleConflict(false)
    try {
      await api.saveIndividualProcessScore(projectId, gateInstanceId, studentId, {
        score: parsed,
        comments: draft.comments.trim() || null,
        concurrencyToken: existing?.concurrencyToken ?? null,
      })
      setNotice('Đã lưu bản nháp điểm quá trình 20%.')
      await load({ silent: true, savedKeys: new Set([key]) })
    } catch (reason) {
      if (reason instanceof HttpError && reason.status === 409) {
        const code = reason.problem?.code ?? reason.problem?.errorCode
        if (code === 'STALE_CONCURRENCY_TOKEN') setStaleConflict(true)
      }
      setError(reason instanceof HttpError ? (reason.problem?.detail ?? 'Không thể lưu điểm nháp.') : 'Không thể lưu điểm nháp.')
    } finally {
      setBusyKey(null)
    }
  }

  async function handleSaveMentorNote(gateInstanceId: number, studentId: number, existing?: api.GateIndividualProcessScoreItem) {
    const key = `${gateInstanceId}:${studentId}`
    const noteText = (mentorNotes[key] ?? existing?.mentorReferenceNotes ?? '').trim()
    if (!noteText) {
      setCellErrors(prev => ({ ...prev, [key]: 'Vui lòng nhập nhận xét tham khảo trước khi lưu.' }))
      return
    }
    clearCellError(key)
    setBusyKey(key)
    setError(null)
    setNotice(null)
    setStaleConflict(false)
    try {
      await api.saveIndividualProcessMentorNote(projectId, gateInstanceId, studentId, {
        mentorReferenceNotes: noteText,
        concurrencyToken: existing?.concurrencyToken ?? null,
      })
      setNotice('Đã lưu nhận xét tham khảo gửi GVHD Chính.')
      await load({ silent: true, savedKeys: new Set([key]) })
    } catch (reason) {
      if (reason instanceof HttpError && reason.status === 409) {
        const code = reason.problem?.code ?? reason.problem?.errorCode
        if (code === 'STALE_CONCURRENCY_TOKEN') setStaleConflict(true)
      }
      setError(reason instanceof HttpError ? (reason.problem?.detail ?? 'Không thể lưu nhận xét tham khảo của Mentor.') : 'Không thể lưu nhận xét tham khảo của Mentor.')
    } finally {
      setBusyKey(null)
    }
  }

  async function handleSaveAllDirty() {
    if (summary.dirtyEntries.length === 0) return
    const nextErrors: Record<string, string> = {}
    if (!isMentor) {
      for (const entry of summary.dirtyEntries) {
        const key = `${entry.gate.id}:${entry.student.studentId}`
        const draft = drafts[key]
        if (!draft || parseValidScore(draft.score) == null) {
          nextErrors[key] = 'Nhập điểm hợp lệ trong khoảng 0.00 – 10.00.'
        }
      }
    }
    if (Object.keys(nextErrors).length > 0) {
      setCellErrors(prev => ({ ...prev, ...nextErrors }))
      setError('Có ô điểm chưa hợp lệ (phải nằm trong khoảng 0.00 – 10.00). Vui lòng kiểm tra các ô được đánh dấu đỏ.')
      return
    }

    setBulkBusy(true)
    setError(null)
    setNotice(null)
    setStaleConflict(false)
    const savedKeys = new Set<string>()
    try {
      for (const entry of summary.dirtyEntries) {
        const key = `${entry.gate.id}:${entry.student.studentId}`
        if (isMentor) {
          const noteText = (mentorNotes[key] ?? entry.existing?.mentorReferenceNotes ?? '').trim()
          await api.saveIndividualProcessMentorNote(projectId, entry.gate.id, entry.student.studentId, {
            mentorReferenceNotes: noteText,
            concurrencyToken: entry.existing?.concurrencyToken ?? null,
          })
        } else {
          const draft = drafts[key]
          const parsed = parseValidScore(draft.score)!
          await api.saveIndividualProcessScore(projectId, entry.gate.id, entry.student.studentId, {
            score: parsed,
            comments: draft.comments.trim() || null,
            concurrencyToken: entry.existing?.concurrencyToken ?? null,
          })
        }
        savedKeys.add(key)
      }
      setNotice(
        isMentor
          ? `Đã lưu tất cả ${savedKeys.size} nhận xét tham khảo gửi GVHD Chính.`
          : `Đã lưu tất cả ${savedKeys.size} bản nháp điểm quá trình 20%.`,
      )
      await load({ silent: true, savedKeys })
    } catch (reason) {
      if (reason instanceof HttpError && reason.status === 409) {
        const code = reason.problem?.code ?? reason.problem?.errorCode
        if (code === 'STALE_CONCURRENCY_TOKEN') setStaleConflict(true)
      }
      const prefix = savedKeys.size > 0 ? `Đã lưu ${savedKeys.size} mục; mục tiếp theo gặp lỗi: ` : ''
      setError(
        reason instanceof HttpError
          ? `${prefix}${reason.problem?.detail ?? 'Không thể lưu các mục còn lại.'}`
          : `${prefix}Không thể lưu các mục còn lại.`,
      )
      if (savedKeys.size > 0) await load({ preserveError: true, savedKeys })
    } finally {
      setBulkBusy(false)
    }
  }

  async function handleFinalize(gateNumber: number, studentName: string, gateInstanceId: number, studentId: number, existing: api.GateIndividualProcessScoreItem) {
    if (existing.score == null) {
      const key = `${gateInstanceId}:${studentId}`
      setCellErrors(prev => ({ ...prev, [key]: 'Vui lòng nhập và lưu điểm nháp (0.00 – 10.00) trước khi chốt.' }))
      return
    }
    const confirmed = await requestConfirmation({
      title: `Chốt điểm G${gateNumber} cho ${studentName}?`,
      description: `Điểm đã chốt (${existing.score.toFixed(2)}/10) là bất biến theo quy chế học vụ và không thể sửa sau khi xác nhận.`,
      confirmLabel: `Chốt điểm G${gateNumber}`,
    })
    if (confirmed === null) return

    const key = `${gateInstanceId}:${studentId}`
    setBusyKey(key)
    setError(null)
    setNotice(null)
    setStaleConflict(false)
    try {
      await api.finalizeIndividualProcessScore(projectId, gateInstanceId, studentId, existing.concurrencyToken)
      setNotice(`Đã chốt bất biến điểm G${gateNumber} cho ${studentName}.`)
      await load({ silent: true, savedKeys: new Set([key]) })
    } catch (reason) {
      if (reason instanceof HttpError && reason.status === 409) {
        const code = reason.problem?.code ?? reason.problem?.errorCode
        if (code === 'STALE_CONCURRENCY_TOKEN') setStaleConflict(true)
      }
      setError(reason instanceof HttpError ? (reason.problem?.detail ?? 'Không thể chốt điểm Gate.') : 'Không thể chốt điểm Gate.')
    } finally {
      setBusyKey(null)
    }
  }

  type QuickFinalizeTarget = {
    gate: Props['gateInstances'][number]
    student: api.StudentIndividualProcessSummary
    existing?: api.GateIndividualProcessScoreItem
    score: number
    comments: string | null
    needsSave: boolean
  }

  const collectQuickFinalizeTargets = useCallback(
    (gatesScope: Props['gateInstances'], studentsScope: api.StudentIndividualProcessSummary[]) => {
      const targets: QuickFinalizeTarget[] = []
      const invalidErrors: Record<string, string> = {}
      if (!data?.canEdit || isMentor) return { targets, invalidErrors }

      for (const student of studentsScope) {
        for (const gate of gatesScope) {
          if (!isGatePassedForScoring(gate.id)) continue
          const existing = student.gateScores.find(g => g.gateInstanceId === gate.id)
          if (existing?.status === 'FINALIZED') continue

          const key = `${gate.id}:${student.studentId}`
          const draft = drafts[key]
          const rawScore = draft ? draft.score : (existing?.score != null ? String(existing.score) : '')
          const trimmedScore = rawScore.trim()
          if (!trimmedScore) continue

          const parsed = parseValidScore(trimmedScore)
          if (parsed == null) {
            invalidErrors[key] = 'Nhập điểm hợp lệ trong khoảng 0.00 – 10.00.'
            continue
          }

          const commentsVal = (draft ? draft.comments : (existing?.comments ?? '')).trim() || null
          const needsSave = existing?.score == null || isCellDirty(gate.id, student.studentId, existing)
          targets.push({
            gate,
            student,
            existing,
            score: parsed,
            comments: commentsVal,
            needsSave,
          })
        }
      }
      return { targets, invalidErrors }
    },
    [data?.canEdit, drafts, isCellDirty, isGatePassedForScoring, isMentor],
  )

  const visibleQuickFinalize = useMemo(
    () => (data ? collectQuickFinalizeTargets(visibleGates, data.students) : { targets: [], invalidErrors: {} }),
    [collectQuickFinalizeTargets, data, visibleGates],
  )

  async function handleQuickFinalize(
    scopeLabel: string,
    gatesScope: Props['gateInstances'],
    studentsScope: api.StudentIndividualProcessSummary[],
  ) {
    const { targets, invalidErrors } = collectQuickFinalizeTargets(gatesScope, studentsScope)
    if (Object.keys(invalidErrors).length > 0) {
      setCellErrors(prev => ({ ...prev, ...invalidErrors }))
      setError('Có ô điểm chưa hợp lệ (phải nằm trong khoảng 0.00 – 10.00). Vui lòng sửa các ô đánh dấu đỏ trước khi chốt nhanh.')
      return
    }
    if (targets.length === 0) return

    const gateCodes = Array.from(new Set(targets.map(t => `G${t.gate.gateNumber}`))).join(', ')
    const autoSaveCount = targets.filter(t => t.needsSave).length
    const confirmed = await requestConfirmation({
      title: `Chốt nhanh ${targets.length} ô điểm (${scopeLabel})?`,
      description: `Hệ thống sẽ${autoSaveCount > 0 ? ` tự động lưu ${autoSaveCount} ô mới nhập rồi` : ''} chốt bất biến ${targets.length} ô điểm thuộc ${gateCodes}. Sau khi chốt không thể tự chỉnh sửa.`,
      confirmLabel: `Chốt nhanh (${targets.length})`,
    })
    if (confirmed === null) return

    setFinalizeBusy(true)
    setError(null)
    setNotice(null)
    setStaleConflict(false)

    const byGate = new Map<number, QuickFinalizeTarget[]>()
    for (const item of targets) {
      const list = byGate.get(item.gate.id)
      if (list) list.push(item)
      else byGate.set(item.gate.id, [item])
    }

    const touchedKeys = new Set<string>()
    let finalizedTotal = 0
    try {
      for (const [gateId, gateTargets] of byGate.entries()) {
        const toSave = gateTargets.filter(t => t.needsSave)
        if (toSave.length > 0) {
          await api.batchSaveIndividualProcessScores(
            projectId,
            gateId,
            toSave.map(t => ({
              studentId: t.student.studentId,
              score: t.score,
              comments: t.comments,
              concurrencyToken: t.existing?.concurrencyToken ?? null,
            })),
          )
          for (const t of toSave) touchedKeys.add(`${gateId}:${t.student.studentId}`)
        }
        const studentIds = gateTargets.map(t => t.student.studentId)
        await api.batchFinalizeIndividualProcessScores(projectId, gateId, studentIds)
        for (const t of gateTargets) touchedKeys.add(`${gateId}:${t.student.studentId}`)
        finalizedTotal += gateTargets.length
      }
      setNotice(`Đã chốt nhanh bất biến ${finalizedTotal} ô điểm quá trình 20% (${gateCodes}).`)
      await load({ silent: true, savedKeys: touchedKeys })
    } catch (reason) {
      if (reason instanceof HttpError && reason.status === 409) {
        const code = reason.problem?.code ?? reason.problem?.errorCode
        if (code === 'STALE_CONCURRENCY_TOKEN') setStaleConflict(true)
      }
      const prefix = finalizedTotal > 0 ? `Đã chốt ${finalizedTotal} ô; cổng tiếp theo gặp lỗi: ` : ''
      setError(
        reason instanceof HttpError
          ? `${prefix}${reason.problem?.detail ?? 'Không thể chốt nhanh các ô điểm còn lại.'}`
          : `${prefix}Không thể chốt nhanh các ô điểm còn lại.`,
      )
      if (touchedKeys.size > 0) {
        await load({ silent: true, preserveError: true, savedKeys: touchedKeys })
      }
    } finally {
      setFinalizeBusy(false)
    }
  }

  if (loading) return <p role="status" className="text-sm text-ink-muted">Đang tải điểm 20% cá nhân quá trình…</p>
  if (error && !data) return <div role="alert" className="rounded-xl border border-status-error-border bg-status-error-bg p-4 text-sm text-status-error-text">{error}</div>
  if (!data) return null

  const roleLabel = VIEWER_ROLE_LABELS[data.viewerRole] ?? data.viewerRole
  const finalizePercent = summary.totalCells > 0 ? Math.round((summary.finalizedCells / summary.totalCells) * 100) : 0
  const isSingleGateMode = gateFilter !== 'ALL'

  return (
    <section className="space-y-5 pb-24" aria-label="Điểm 20% Cá nhân Quá trình">
      {confirmationDialog}

      {/* Top Header + Summary Strip */}
      <div className="rounded-xl border border-hairline bg-card p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-heading text-base font-bold text-ink">
                {isMentor ? 'Nhận xét Quá trình Tham khảo (G1–G3 · Mentor chuyên ngành)' : 'Bảng chấm điểm Cá nhân Quá trình (20%)'}
              </h3>
              <StatusBadge tone={data.canEdit ? 'info' : isMentor ? 'warning' : 'neutral'} label={roleLabel} />
              {!data.canEdit && <StatusBadge tone="neutral" label="Chế độ chỉ đọc" />}
            </div>
            <p className="text-xs text-ink-muted">
              {isMentor
                ? 'Nhập nhận xét tham khảo cho sinh viên thuộc chuyên ngành phụ trách qua các Gate G1–G3 (có thể lưu trước khi GVHD Chính nhập điểm). Điểm số do GVHD Chính quyết định và chốt.'
                : 'Nhập điểm 0.00–10.00 cho từng sinh viên qua G1–G3. Bạn có thể bấm "Lưu tất cả thay đổi" hoặc bấm "Chốt nhanh" để tự lưu và chốt một lượt toàn bộ các ô đã nhập điểm mà không bị tải lại trang.'}
            </p>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-hairline bg-canvas p-3.5">
            <span className="text-xs font-semibold text-ink-muted">Sinh viên trong phạm vi</span>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <strong className="text-lg font-extrabold tabular-nums text-ink">{summary.totalStudents}</strong>
              <span className="text-xs font-semibold text-ink-soft">
                {summary.completedStudents}/{summary.totalStudents} đủ điểm G1–G3
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-hairline bg-canvas p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink-muted">Tiến độ chốt điểm</span>
              <span className="text-xs font-bold tabular-nums text-primary">{finalizePercent}%</span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-hairline">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${finalizePercent}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs text-ink-muted tabular-nums">
              {summary.finalizedCells}/{summary.totalCells} ô đã chốt · {summary.draftCells} nháp đã lưu
            </p>
          </div>

          <div className="rounded-xl border border-hairline bg-canvas p-3.5">
            <span className="text-xs font-semibold text-ink-muted">Cơ cấu trọng số quá trình</span>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {data.gateWeights.map(w => (
                <span
                  key={w.gateNumber}
                  className="inline-flex items-center gap-1 rounded-md border border-hairline bg-card px-2 py-0.5 text-xs font-bold tabular-nums text-ink"
                >
                  <span className="text-primary">G{w.gateNumber}</span>
                  <span>{w.weightPercent}%</span>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Gate Focus Tabs + Bulk Save Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3.5">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc theo cổng kiểm duyệt">
            <button
              type="button"
              aria-pressed={gateFilter === 'ALL'}
              onClick={() => setGateFilter('ALL')}
              className={`min-h-9 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                gateFilter === 'ALL'
                  ? 'border-primary bg-primary text-white shadow-2xs'
                  : 'border-hairline bg-canvas text-ink-soft hover:border-line-strong hover:text-ink'
              }`}
            >
              Tất cả (G1–G3)
            </button>
            {gateInstances.map(gate => {
              const weight = weightByGateNumber.get(gate.gateNumber)
              const stats = summary.gateStats.get(gate.gateNumber)
              const active = gateFilter === gate.gateNumber
              const gateUnlocked = isMentor || isGatePassedForScoring(gate.id)
              return (
                <button
                  key={gate.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setGateFilter(gate.gateNumber)}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                    active
                      ? 'border-primary bg-primary text-white shadow-2xs'
                      : 'border-hairline bg-canvas text-ink-soft hover:border-line-strong hover:text-ink'
                  }`}
                >
                  {!gateUnlocked && (
                    <span className="material-symbols-outlined text-[14px]" aria-hidden="true" title="Cổng chưa đạt (PASSED)">lock</span>
                  )}
                  <span>G{gate.gateNumber}{weight != null ? ` (${weight}%)` : ''}</span>
                  {stats && (
                    <span className={`rounded-full px-1.5 py-0.5 text-xs tabular-nums ${active ? 'bg-card/20 text-white' : 'bg-card text-ink-muted border border-hairline'}`}>
                      {stats.finalized}/{stats.total}
                    </span>
                  )}
                </button>
              )
            })}
          </div>

          {data.canEdit && (
            <div className="flex flex-wrap items-center gap-2">
              {summary.dirtyEntries.length > 0 && (
                <span className="text-xs font-semibold text-status-warning-text">
                  {summary.dirtyEntries.length} ô chưa lưu
                </span>
              )}
              <Button
                size="sm"
                variant={summary.dirtyEntries.length > 0 ? 'primary' : 'secondary'}
                disabled={bulkBusy || finalizeBusy || busyKey != null || summary.dirtyEntries.length === 0}
                onClick={() => void handleSaveAllDirty()}
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">save</span>
                {bulkBusy
                  ? 'Đang lưu tất cả…'
                  : summary.dirtyEntries.length > 0
                    ? `Lưu tất cả thay đổi (${summary.dirtyEntries.length})`
                    : 'Đã lưu hết'}
              </Button>
              {!isMentor && (
                <Button
                  size="sm"
                  variant={visibleQuickFinalize.targets.length > 0 ? 'primary' : 'secondary'}
                  disabled={bulkBusy || finalizeBusy || busyKey != null || (visibleQuickFinalize.targets.length === 0 && Object.keys(visibleQuickFinalize.invalidErrors).length === 0)}
                  title={
                    visibleQuickFinalize.targets.length > 0
                      ? 'Tự động lưu nháp các ô mới nhập và chốt bất biến một lượt'
                      : 'Nhập ít nhất 1 ô điểm hợp lệ trên cổng đã đạt (PASSED) để chốt nhanh'
                  }
                  onClick={() => void handleQuickFinalize(
                    gateFilter === 'ALL' ? 'tất cả cổng đã đạt' : `G${gateFilter}`,
                    visibleGates,
                    data.students,
                  )}
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">done_all</span>
                  {finalizeBusy
                    ? 'Đang chốt nhanh…'
                    : gateFilter === 'ALL'
                      ? `Chốt nhanh tất cả (${visibleQuickFinalize.targets.length})`
                      : `Chốt nhanh G${gateFilter} (${visibleQuickFinalize.targets.length})`}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Feedback Alerts */}
      {notice && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-status-success-border bg-status-success-bg px-4 py-3 text-xs font-semibold text-status-success-text">
          <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">check_circle</span>
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-status-error-border bg-status-error-bg px-4 py-3 text-xs font-semibold text-status-error-text">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">error</span>
            <span>{error}</span>
          </div>
          {staleConflict && (
            <Button size="sm" variant="secondary" onClick={() => void load()}>
              Tải lại phiên bản mới nhất
            </Button>
          )}
        </div>
      )}

      {/* Student Cards */}
      <div className="space-y-4">
        {data.students.map(student => {
          const { displayName, majorTag } = parseStudentLabel(student.studentName)

          // Live projected cumulative score from current draft/finalized entries
          let weightedSum = 0
          let coveredWeight = 0
          for (const gate of gateInstances) {
            const existing = student.gateScores.find(g => g.gateInstanceId === gate.id)
            const key = `${gate.id}:${student.studentId}`
            const rawVal = drafts[key]?.score ?? (existing?.score != null ? String(existing.score) : '')
            const parsed = parseValidScore(rawVal)
            const weight = weightByGateNumber.get(gate.gateNumber) ?? existing?.gateWeightPercent ?? 0
            if (parsed != null && weight > 0) {
              weightedSum += parsed * (weight / 100)
              coveredWeight += weight
            }
          }
          const projectedScore = coveredWeight > 0 ? weightedSum : null

          return (
            <article key={student.studentId} className="rounded-xl border border-hairline bg-card shadow-2xs overflow-hidden">
              {/* Student Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-canvas px-4 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-xs font-extrabold text-primary">
                    {initialsOf(displayName)}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="truncate text-sm font-bold text-ink">{displayName}</strong>
                      {majorTag && (
                        <span className="rounded-md border border-hairline bg-card px-2 py-0.5 text-xs font-bold text-ink-soft">
                          {majorTag}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                      {gateInstances.map(g => {
                        const ex = student.gateScores.find(s => s.gateInstanceId === g.id)
                        const stateDot =
                          ex?.status === 'FINALIZED'
                            ? 'bg-status-success-text'
                            : ex?.score != null
                              ? 'bg-status-warning-text'
                              : 'bg-line-strong'
                        return (
                          <span key={g.id} className="inline-flex items-center gap-1 tabular-nums">
                            <span className={`h-2 w-2 rounded-full ${stateDot}`} aria-hidden="true" />
                            <span>G{g.gateNumber}{ex?.score != null ? `: ${ex.score.toFixed(2)}` : ''}</span>
                          </span>
                        )
                      })}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {data.canEdit && !isMentor && (() => {
                    const studentReady = collectQuickFinalizeTargets(visibleGates, [student])
                    if (studentReady.targets.length < 2) return null
                    return (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={bulkBusy || finalizeBusy || busyKey != null}
                        onClick={() => void handleQuickFinalize(displayName, visibleGates, [student])}
                      >
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">done_all</span>
                        Chốt nhanh ({studentReady.targets.length})
                      </Button>
                    )
                  })()}
                  {student.cumulativeScore == null && projectedScore != null && !isMentor && (
                    <span className="rounded-full border border-primary/30 bg-primary-subtle px-2.5 py-0.5 text-xs font-bold tabular-nums text-primary">
                      Tạm tính: {projectedScore.toFixed(2)}/10
                    </span>
                  )}
                  <StatusBadge
                    tone={student.isComplete ? 'success' : 'warning'}
                    label={
                      student.cumulativeScore != null
                        ? `Tích lũy 20%: ${student.cumulativeScore.toFixed(2)}/10`
                        : 'Chưa đủ điểm chốt G1–G3'
                    }
                  />
                </div>
              </div>

              {/* Gate Cells */}
              <div className={`p-4 ${isSingleGateMode ? 'space-y-3' : 'grid gap-3.5 lg:grid-cols-3'}`}>
                {visibleGates.map(gate => {
                  const existing = student.gateScores.find(g => g.gateInstanceId === gate.id)
                  const key = `${gate.id}:${student.studentId}`
                  const draft = drafts[key] ?? {
                    score: existing?.score != null ? String(existing.score) : '',
                    comments: existing?.comments ?? '',
                  }
                  const mentorDraft = mentorNotes[key] ?? existing?.mentorReferenceNotes ?? ''
                  const locked = existing?.status === 'FINALIZED'
                  const gateStatus = gateStatusById.get(gate.id)
                  const gatePassed = isGatePassedForScoring(gate.id)
                  const gateLockedForPrimary = !isMentor && !gatePassed
                  const dirty = isCellDirty(gate.id, student.studentId, existing)
                  const cellErr = cellErrors[key]
                  const primaryDisabled = !data.canEdit || locked || gateLockedForPrimary || busyKey === key || bulkBusy || finalizeBusy
                  const weight = weightByGateNumber.get(gate.gateNumber) ?? existing?.gateWeightPercent
                  const parsedScore = parseValidScore(draft.score)
                  const weightedContribution = parsedScore != null && weight ? (parsedScore * weight) / 100 : null

                  return (
                    <div
                      key={gate.id}
                      className={`flex flex-col rounded-xl border p-3.5 space-y-3 text-xs transition-colors ${
                        cellErr
                          ? 'border-status-error-border bg-status-error-bg/20'
                          : locked
                            ? 'border-status-success-border bg-status-success-bg/15'
                            : gateLockedForPrimary
                              ? 'border-hairline bg-canvas/80 opacity-90'
                              : dirty
                                ? 'border-primary/50 bg-primary-subtle/20'
                                : 'border-hairline bg-canvas/60'
                      }`}
                    >
                      {/* Gate Cell Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="rounded-md bg-card border border-hairline px-1.5 py-0.5 font-mono text-xs font-extrabold text-primary">
                            G{gate.gateNumber}
                          </span>
                          <span className="truncate font-bold text-ink">{gate.title}</span>
                          {weight != null && (
                            <span className="shrink-0 text-xs font-semibold tabular-nums text-ink-muted">
                              ({weight}%)
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          {dirty && <StatusBadge tone="warning" label="Chưa lưu" />}
                          {gateLockedForPrimary ? (
                            <StatusBadge tone="warning" label={gateStatus ? (GATE_STATUS_LABELS[gateStatus] ?? gateStatus) : 'Chưa đạt'} />
                          ) : existing ? (
                            <StatusBadge
                              tone={locked ? 'success' : existing.score == null ? 'neutral' : 'info'}
                              label={locked ? 'Đã chốt' : existing.score == null ? 'Chờ chấm' : 'Đã lưu nháp'}
                            />
                          ) : (
                            !dirty && <StatusBadge tone="neutral" label="Chưa chấm" />
                          )}
                        </div>
                      </div>

                      {gateLockedForPrimary && (
                        <div
                          role="note"
                          className="flex items-start gap-2 rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs font-medium text-status-warning-text"
                        >
                          <span className="material-symbols-outlined text-[16px] shrink-0 mt-0.5" aria-hidden="true">lock</span>
                          <span>Cổng cần đạt (PASSED) mới mở chấm điểm quá trình.</span>
                        </div>
                      )}

                      {!isMentor && (
                        <div className={`flex-1 ${isSingleGateMode ? 'grid gap-3 md:grid-cols-12 items-start' : 'space-y-3'}`}>
                          {/* Score Field */}
                          <label className={`block space-y-1 ${isSingleGateMode ? 'md:col-span-3' : ''}`}>
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-semibold text-ink-soft">Điểm (0–10)</span>
                              {weightedContribution != null && (
                                <span className="font-bold tabular-nums text-primary">
                                  +{weightedContribution.toFixed(2)}đ
                                </span>
                              )}
                            </div>
                            <div className="relative">
                              <input
                                type="number"
                                min="0"
                                max="10"
                                step="0.25"
                                placeholder="0.00"
                                aria-label={`Điểm G${gate.gateNumber} ${student.studentName}`}
                                aria-invalid={Boolean(cellErr)}
                                disabled={primaryDisabled}
                                value={draft.score}
                                onChange={e => {
                                  clearCellError(key)
                                  setDrafts(prev => ({ ...prev, [key]: { ...draft, score: e.target.value } }))
                                }}
                                className={`min-h-10 w-full rounded-lg border bg-card pl-3 pr-11 text-sm font-bold tabular-nums text-ink focus:border-primary focus:outline-none disabled:bg-canvas disabled:text-ink-muted ${
                                  cellErr ? 'border-status-error-border' : 'border-line-strong'
                                }`}
                              />
                              <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-semibold text-ink-muted">
                                / 10
                              </span>
                            </div>
                            {cellErr && (
                              <p className="text-xs font-semibold text-status-error-text">{cellErr}</p>
                            )}
                          </label>

                          {/* Comment Field */}
                          <label className={`block space-y-1 ${isSingleGateMode ? 'md:col-span-6' : ''}`}>
                            <span className="font-semibold text-ink-soft">Nhận xét GVHD</span>
                            <textarea
                              rows={2}
                              aria-label={`Nhận xét G${gate.gateNumber} ${student.studentName}`}
                              disabled={primaryDisabled}
                              value={draft.comments}
                              placeholder="Nhận xét tiến độ, chất lượng đóng góp của sinh viên..."
                              onChange={e => {
                                clearCellError(key)
                                setDrafts(prev => ({ ...prev, [key]: { ...draft, comments: e.target.value } }))
                              }}
                              className="w-full rounded-lg border border-line-strong bg-card px-3 py-2 text-xs leading-relaxed text-ink focus:border-primary focus:outline-none disabled:bg-canvas disabled:text-ink-muted"
                            />
                          </label>

                          {/* Mentor Reference Callout */}
                          {existing?.mentorReferenceNotes && (
                            <div className={`rounded-lg border border-primary/20 bg-primary-subtle/40 p-2.5 text-xs text-ink-soft space-y-0.5 ${isSingleGateMode ? 'md:col-span-3' : ''}`}>
                              <span className="flex items-center gap-1 font-bold text-primary">
                                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">school</span>
                                Tham chiếu Mentor
                              </span>
                              <p className="leading-relaxed">{existing.mentorReferenceNotes}</p>
                            </div>
                          )}

                          {/* Action Footer */}
                          {data.canEdit && !locked && (
                            <div className={`flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-2.5 ${isSingleGateMode ? 'md:col-span-12' : 'mt-auto'}`}>
                              <Button
                                size="sm"
                                variant={dirty ? 'primary' : 'secondary'}
                                disabled={gateLockedForPrimary || busyKey === key || bulkBusy || finalizeBusy}
                                onClick={() => void handleSave(gate.id, student.studentId, existing)}
                              >
                                {busyKey === key ? 'Đang lưu…' : 'Lưu nháp'}
                              </Button>
                              {existing && existing.score != null && (
                                <Button
                                  size="sm"
                                  variant={dirty ? 'secondary' : 'primary'}
                                  disabled={gateLockedForPrimary || busyKey === key || bulkBusy || finalizeBusy}
                                  title={
                                    gateLockedForPrimary
                                      ? 'Cổng cần đạt (PASSED) mới mở chấm điểm quá trình.'
                                      : dirty
                                        ? 'Bạn vừa sửa điểm — hãy lưu nháp nếu muốn chốt điểm mới'
                                        : undefined
                                  }
                                  onClick={() => void handleFinalize(gate.gateNumber, student.studentName, gate.id, student.studentId, existing)}
                                >
                                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">lock</span>
                                  Chốt G{gate.gateNumber}
                                </Button>
                              )}
                            </div>
                          )}

                          {locked && (
                            <div className={`flex items-center gap-1.5 border-t border-status-success-border pt-2 text-xs font-semibold text-status-success-text ${isSingleGateMode ? 'md:col-span-12' : 'mt-auto'}`}>
                              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">verified</span>
                              <span>Điểm G{gate.gateNumber} đã chốt bất biến</span>
                            </div>
                          )}
                        </div>
                      )}

                      {isMentor && (
                        <div className="flex-1 flex flex-col space-y-2.5">
                          {existing?.score != null && (
                            <div className="flex items-center justify-between rounded-lg border border-hairline bg-card px-2.5 py-1.5 text-xs text-ink-soft">
                              <span>Điểm GVHD Chính:</span>
                              <strong className="tabular-nums text-ink">
                                {existing.score.toFixed(2)}/10 ({locked ? 'Đã chốt' : 'Nháp'})
                              </strong>
                            </div>
                          )}
                          <label className="block space-y-1 flex-1">
                            <span className="font-semibold text-ink-soft">Nhận xét tham khảo gửi GVHD Chính</span>
                            <textarea
                              rows={3}
                              aria-label={`Nhận xét Mentor G${gate.gateNumber} ${student.studentName}`}
                              disabled={!data.canEdit || locked || busyKey === key || bulkBusy}
                              value={mentorDraft}
                              onChange={e => {
                                clearCellError(key)
                                setMentorNotes(prev => ({ ...prev, [key]: e.target.value }))
                              }}
                              placeholder="Đánh giá mức độ đóng góp chuyên ngành của sinh viên tại Gate này..."
                              className="w-full rounded-lg border border-line-strong bg-card p-2.5 text-xs leading-relaxed text-ink focus:border-primary focus:outline-none disabled:bg-canvas disabled:text-ink-muted"
                            />
                            {cellErr && (
                              <p className="text-xs font-semibold text-status-error-text">{cellErr}</p>
                            )}
                          </label>
                          {data.canEdit && !locked && (
                            <div className="flex justify-end border-t border-hairline pt-2 mt-auto">
                              <Button
                                size="sm"
                                variant={dirty ? 'primary' : 'secondary'}
                                disabled={busyKey === key || bulkBusy}
                                onClick={() => void handleSaveMentorNote(gate.id, student.studentId, existing)}
                              >
                                Lưu nhận xét tham khảo
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
