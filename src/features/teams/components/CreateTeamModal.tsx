import { useEffect, useState, type FormEvent } from 'react'
import { Modal } from '../../../components/ui/Modal'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import { getSemesterTrackPresets, type AcademicTrackCode, type SemesterTrackPresetDto } from '../../academic/api/academic-blueprints-api'

interface CreateTeamModalProps {
  isOpen: boolean
  semesterId?: number | null
  semesterName: string
  maxTeamSize?: number | null
  onClose: () => void
  majors?: Array<{ id: number; name: string; departmentId?: number | null }>
  defaultMajorId?: number | null
  onSubmit: (data: { code: string; name: string; description?: string; academicScope?: { projectMode: 'SINGLE_MAJOR' | 'INTERDISCIPLINARY'; primaryMajorId: number | null; leadDepartmentId: number; trackCode?: AcademicTrackCode | null; hasIntegrationDeliverable?: boolean; requirements: Array<{ majorId: number; minMembers: number; maxMembers: number; responsibility: string }> } }) => Promise<void>
}

const trackLabels: Record<AcademicTrackCode, string> = {
  IT_ONLY: 'Đơn ngành Công nghệ thông tin',
  MKT_ONLY: 'Đơn ngành Marketing',
  IT_MKT: 'Liên ngành CNTT × Marketing',
}

export function CreateTeamModal({
  isOpen,
  semesterId = null,
  semesterName,
  maxTeamSize = null,
  onClose,
  onSubmit,
  majors = [],
  defaultMajorId = null,
}: CreateTeamModalProps) {
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [projectMode, setProjectMode] = useState<'SINGLE_MAJOR' | 'INTERDISCIPLINARY'>('SINGLE_MAJOR')
  const [selectedMajorIds, setSelectedMajorIds] = useState<number[] | null>(null)
  const [presets, setPresets] = useState<SemesterTrackPresetDto[]>([])
  const [selectedTrackCode, setSelectedTrackCode] = useState<AcademicTrackCode | ''>('')
  const [hasIntegrationDeliverable, setHasIntegrationDeliverable] = useState(false)

  useEffect(() => {
    if (!isOpen || !semesterId) return
    let active = true
    getSemesterTrackPresets(semesterId)
      .then((items) => {
        if (active) setPresets(items ?? [])
      })
      .catch(() => {
        if (active) setPresets([])
      })
    return () => { active = false }
  }, [isOpen, semesterId])

  if (!isOpen) return null

  const effectiveSelectedMajorIds = selectedMajorIds ?? (defaultMajorId ? [defaultMajorId] : [])
  const ownMajor = defaultMajorId ? majors.find((major) => major.id === defaultMajorId) : undefined
  const ownMajorName = ownMajor?.name
  const activePreset = presets.find((p) => p.trackCode === selectedTrackCode) ?? null
  const effectiveMaxMembers = Math.max(1, activePreset?.maxTeamSize ?? maxTeamSize ?? 5)

  const handleSelectTrack = (trackCode: AcademicTrackCode | '') => {
    setSelectedTrackCode(trackCode)
    setError(null)
    const preset = presets.find((p) => p.trackCode === trackCode)
    if (!preset) return
    setProjectMode(preset.projectMode)
    const presetMajorIds = preset.defaultMajorRequirements.map((r) => r.majorId)
    if (presetMajorIds.length > 0) {
      setSelectedMajorIds(presetMajorIds)
    }
  }

  const handleModeChange = (next: 'SINGLE_MAJOR' | 'INTERDISCIPLINARY') => {
    setSelectedTrackCode('')
    setProjectMode(next)
    setError(null)
    if (next === 'SINGLE_MAJOR') {
      setSelectedMajorIds(defaultMajorId ? [defaultMajorId] : effectiveSelectedMajorIds.slice(0, 1))
    } else if (defaultMajorId && !effectiveSelectedMajorIds.includes(defaultMajorId)) {
      setSelectedMajorIds([defaultMajorId, ...effectiveSelectedMajorIds])
    } else {
      setSelectedMajorIds(effectiveSelectedMajorIds)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!code.trim() || !name.trim()) {
      setError('Vui lòng điền đầy đủ Mã nhóm và Tên nhóm.')
      return
    }

    const selected = effectiveSelectedMajorIds.length ? effectiveSelectedMajorIds : (defaultMajorId ? [defaultMajorId] : [])
    if (majors.length > 0) {
      if (projectMode === 'SINGLE_MAJOR') {
        if (selected.length !== 1) {
          setError(ownMajorName
            ? `Nhóm Đơn ngành cần chọn đúng chuyên ngành của bạn (${ownMajorName}).`
            : 'Vui lòng chọn đúng 1 chuyên ngành trước khi tạo nhóm.')
          return
        }
        if (defaultMajorId && selected[0] !== defaultMajorId) {
          setError(ownMajorName
            ? `Nhóm Đơn ngành phải thuộc đúng chuyên ngành của bạn (${ownMajorName}). Nếu muốn ghép cùng ngành khác, hãy chuyển Phạm vi đồ án sang "Liên ngành".`
            : 'Nhóm Đơn ngành phải thuộc đúng chuyên ngành của bạn. Nếu muốn làm cùng ngành khác, hãy chuyển Phạm vi đồ án sang "Liên ngành".')
          return
        }
      } else {
        if (defaultMajorId && !selected.includes(defaultMajorId)) {
          setError(ownMajorName
            ? `Nhóm Liên ngành bắt buộc phải bao gồm chuyên ngành của bạn (${ownMajorName}). Hãy tích chọn thêm "${ownMajorName}".`
            : 'Nhóm Liên ngành bắt buộc phải bao gồm chuyên ngành của bạn.')
          return
        }
        if (selected.length < 2) {
          setError(ownMajorName
            ? `Nhóm Liên ngành cần chọn tối thiểu 2 chuyên ngành (bao gồm ngành của bạn: ${ownMajorName}).`
            : 'Nhóm Liên ngành cần chọn tối thiểu 2 chuyên ngành khác nhau.')
          return
        }
      }

      const leadDepartmentId = activePreset?.leadDepartmentId
        ?? (defaultMajorId && selected.includes(defaultMajorId) ? ownMajor?.departmentId : null)
        ?? majors.find((major) => selected.includes(major.id))?.departmentId
      if (!leadDepartmentId) {
        setError('Chuyên ngành đã chọn chưa gắn bộ môn chủ trì hợp lệ. Vui lòng chọn lại hoặc liên hệ bộ môn.')
        return
      }

      const orderedMajors = defaultMajorId && selected.includes(defaultMajorId)
        ? [defaultMajorId, ...selected.filter((id) => id !== defaultMajorId)]
        : selected
      const requirements = orderedMajors.map((majorId, index) => {
        const presetReq = activePreset?.defaultMajorRequirements.find((r) => r.majorId === majorId)
        return {
          majorId,
          minMembers: presetReq?.minMembers ?? 1,
          maxMembers: presetReq?.maxMembers ?? effectiveMaxMembers,
          responsibility: presetReq?.responsibility ?? (index === 0 ? 'Chủ trì' : 'Phối hợp'),
        }
      })

      setError(null)
      setIsLoading(true)
      try {
        await onSubmit({
          code: code.trim().toUpperCase(),
          name: name.trim(),
          description: description.trim() || undefined,
          academicScope: {
            projectMode,
            primaryMajorId: projectMode === 'SINGLE_MAJOR' ? orderedMajors[0] : null,
            leadDepartmentId,
            ...(selectedTrackCode ? { trackCode: selectedTrackCode } : {}),
            ...(projectMode === 'INTERDISCIPLINARY' || selectedTrackCode === 'IT_MKT'
              ? { hasIntegrationDeliverable }
              : {}),
            requirements,
          },
        })
        onClose()
      } catch (err) {
        setError(humanizeHttpError(err, 'Tạo nhóm thất bại.'))
      } finally {
        setIsLoading(false)
      }
      return
    }

    setError(null)
    setIsLoading(true)
    try {
      await onSubmit({
        code: code.trim().toUpperCase(),
        name: name.trim(),
        description: description.trim() || undefined,
      })
      onClose()
    } catch (err) {
      setError(humanizeHttpError(err, 'Tạo nhóm thất bại.'))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Modal open={isOpen} className="max-w-xl" title="Tạo nhóm đồ án" description={`Học kỳ: ${semesterName}`} busy={isLoading} onClose={onClose}>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="create-team-code" className="mb-1.5 block text-xs font-semibold text-ink-soft">
                Mã nhóm *
              </label>
              <input
                type="text"
                id="create-team-code"
                autoFocus
                disabled={isLoading}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Ví dụ: SE28 hoặc AI05"
                required
                className="min-h-11 w-full rounded-md border border-line-strong bg-card px-3.5 py-2.5 font-mono text-sm text-ink uppercase focus:border-primary focus:outline-hidden focus:ring-2 focus:ring-primary/20"
              />
              <p className="mt-1 text-xs text-ink-muted">
                Mã định danh nhóm trong học kỳ (chữ và số viết hoa).
              </p>
            </div>

            <div>
              <label htmlFor="create-team-name" className="mb-1.5 block text-xs font-semibold text-ink-soft">
                Tên nhóm *
              </label>
              <input
                type="text"
                id="create-team-name"
                disabled={isLoading}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ví dụ: Nhóm SE28 - Capstone đồ án"
                required
                className="min-h-11 w-full rounded-md border border-line-strong bg-card px-3.5 py-2.5 text-sm text-ink focus:border-primary focus:outline-hidden focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>

          {majors.length > 0 && <div className="space-y-3 rounded-xl border border-hairline bg-canvas/55 p-4">
            {presets.length > 0 && (
              <div>
                <label htmlFor="create-team-track" className="mb-1.5 block text-xs font-semibold text-ink-soft">
                  Lộ trình theo học kỳ (gợi ý tự động)
                </label>
                <select
                  id="create-team-track"
                  value={selectedTrackCode}
                  onChange={(event) => handleSelectTrack(event.target.value as AcademicTrackCode | '')}
                  className="min-h-11 w-full rounded-md border border-line-strong bg-card px-3.5 py-2.5 text-sm font-normal text-ink focus:border-primary focus:outline-hidden focus:ring-2 focus:ring-primary/20"
                  disabled={isLoading}
                >
                  <option value="">Tự cấu hình ngành</option>
                  {presets.map((preset) => (
                    <option key={preset.trackCode} value={preset.trackCode}>
                      {trackLabels[preset.trackCode] ?? preset.trackCode} ({preset.minTeamSize}–{preset.maxTeamSize} SV)
                    </option>
                  ))}
                </select>
                {activePreset && (
                  <div className="mt-1.5 space-y-1 text-xs text-ink-muted">
                    <p>
                      Định mức: {activePreset.minTeamSize}–{activePreset.maxTeamSize} thành viên · tối thiểu {activePreset.minDistinctMajors} chuyên ngành.
                    </p>
                    {activePreset.hasPublishedBlueprint && (
                      <p className="rounded-md border border-primary/20 bg-primary-subtle px-2.5 py-1.5 text-ink">
                        Khung kế hoạch học vụ cho đường chạy này đã được Khoa công bố. Khi đồ án chuyển sang Đang thực hiện, hệ thống sẽ tự tạo sẵn lịch các cổng kiểm duyệt (G1–G3), Sprint mẫu và công việc lõi bắt buộc.
                        {activePreset.trackCode === 'IT_MKT' && ' Lưu ý: đồ án Liên ngành bắt buộc khai báo ít nhất 1 sản phẩm tích hợp giữa 2 ngành (mã INT-*).'}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
            <div>
              <label htmlFor="create-team-mode" className="mb-1.5 block text-xs font-semibold text-ink-soft">Phạm vi đồ án *</label>
              <select id="create-team-mode" value={projectMode} onChange={(event) => handleModeChange(event.target.value as 'SINGLE_MAJOR' | 'INTERDISCIPLINARY')} className="min-h-11 w-full rounded-md border border-line-strong bg-card px-3.5 py-2.5 text-sm font-normal text-ink focus:border-primary focus:outline-hidden focus:ring-2 focus:ring-primary/20" disabled={isLoading}>
                <option value="SINGLE_MAJOR">Đơn ngành</option>
                <option value="INTERDISCIPLINARY">Liên ngành</option>
              </select>
              <p className="mt-1.5 text-xs text-ink-muted">
                {projectMode === 'SINGLE_MAJOR'
                  ? (ownMajorName ? `Nhóm Đơn ngành phải thuộc chuyên ngành của bạn (${ownMajorName}).` : 'Nhóm Đơn ngành phải thuộc đúng chuyên ngành của bạn.')
                  : (ownMajorName ? `Chọn tối thiểu 2 chuyên ngành, bắt buộc bao gồm chuyên ngành của bạn (${ownMajorName}).` : 'Chọn tối thiểu 2 chuyên ngành, bắt buộc bao gồm chuyên ngành của bạn.')}
              </p>
              <div className="mt-2.5 grid gap-2 text-sm sm:grid-cols-2">
                {majors.map((major) => {
                  const isOwn = defaultMajorId != null && major.id === defaultMajorId
                  const isChecked = effectiveSelectedMajorIds.includes(major.id)
                  return (
                    <label
                      key={major.id}
                      className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 transition-colors ${
                        isChecked
                          ? 'border-primary/40 bg-primary-subtle/60 text-ink'
                          : 'border-hairline bg-card text-ink-soft hover:border-line-strong'
                      }`}
                    >
                      <input
                        type={projectMode === 'SINGLE_MAJOR' ? 'radio' : 'checkbox'}
                        name="create-team-major"
                        checked={isChecked}
                        onChange={() => {
                          setError(null)
                          setSelectedMajorIds((current) => {
                            const base = current ?? effectiveSelectedMajorIds
                            return projectMode === 'SINGLE_MAJOR'
                              ? [major.id]
                              : base.includes(major.id) ? base.filter((id) => id !== major.id) : [...base, major.id]
                          })
                        }}
                        disabled={isLoading}
                        className="accent-primary"
                      />
                      <span className="min-w-0 flex-1 text-xs font-medium leading-snug">{major.name}</span>
                      {isOwn && (
                        <span className="shrink-0 rounded-full bg-primary-subtle px-2 py-0.5 text-xs font-semibold text-primary">
                          Ngành của bạn
                        </span>
                      )}
                    </label>
                  )
                })}
              </div>
              {(projectMode === 'INTERDISCIPLINARY' || selectedTrackCode === 'IT_MKT') && (
                <label className="mt-3 flex cursor-pointer items-start gap-2 rounded-lg border border-hairline bg-canvas p-3 text-xs text-ink-soft">
                  <input
                    type="checkbox"
                    checked={hasIntegrationDeliverable}
                    onChange={(e) => setHasIntegrationDeliverable(e.target.checked)}
                    disabled={isLoading}
                    className="mt-0.5 accent-primary"
                  />
                  <span>
                    <strong className="text-ink">Cam kết sản phẩm tích hợp liên ngành</strong>
                    <span className="mt-0.5 block text-ink-muted">
                      Đồ án liên ngành IT × MKT bắt buộc khai báo ít nhất 1 đầu ra tích hợp (INT-*) trước khi nộp đề cương.
                    </span>
                  </span>
                </label>
              )}
            </div>
          </div>}

          <div>
            <label htmlFor="create-team-description" className="mb-1.5 block text-xs font-semibold text-ink-soft">
              Mô tả nhóm (tùy chọn)
            </label>
            <textarea
              id="create-team-description"
              disabled={isLoading}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Định hướng nghiên cứu, mục tiêu đề tài của nhóm..."
              className="w-full rounded-md border border-line-strong bg-card px-3.5 py-2.5 text-sm text-ink focus:border-primary focus:outline-hidden focus:ring-2 focus:ring-primary/20"
            />
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-status-error-border bg-status-error-bg p-2.5 text-xs font-medium text-status-error-text">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">error</span>
              {error}
            </div>
          )}

          <div className="app-modal__actions">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="app-modal__button"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="app-modal__button app-modal__button--primary"
            >
              {isLoading ? 'Đang khởi tạo...' : 'Khởi tạo nhóm'}
            </button>
          </div>
        </form>
    </Modal>
  )
}
