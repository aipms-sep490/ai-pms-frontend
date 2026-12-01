import type { Topic } from '../../topics/api/topic-api'
import { Modal } from '../../../components/ui/Modal'

interface TopicDetailDrawerProps {
  topic: Topic | null
  isLoading: boolean
  error: Error | null
  onClose: () => void
  canSelect: boolean
  isOneStepCreate?: boolean
  selecting: boolean
  onSelectTopic: (topic: Topic) => void
}

export function TopicDetailDrawer({ topic, isLoading, error, onClose, canSelect, isOneStepCreate = false, selecting, onSelectTopic }: TopicDetailDrawerProps) {
  if (!isLoading && !error && !topic) return null
  const maxTeams = topic?.maxTeams ?? 1
  const selectedCount = topic?.selectedTeamCount ?? 0
  const remaining = Math.max(0, maxTeams - selectedCount)
  const isFull = remaining <= 0
  return <Modal open drawer title={topic?.title ?? 'Chi tiết đề tài'} description={topic?.code} busy={selecting} onClose={onClose}>
    {isLoading && <p className="text-sm text-ink-muted" role="status">Đang tải chi tiết đề tài…</p>}
    {error && <p role="alert" className="text-sm text-status-error-text">Chưa tải được chi tiết đề tài. Hãy thử lại.</p>}
    {topic && (
      <>
        <TopicDetail topic={topic} />
        {!canSelect && (
          <p className="mt-4 rounded-lg border border-hairline bg-canvas px-3.5 py-2.5 text-xs text-ink-muted">
            Cần bản nháp có thể chỉnh sửa (hoặc nhóm đủ điều kiện đăng ký) và quyền trưởng nhóm để chọn đề tài.
          </p>
        )}
        <footer className="app-modal__actions">
          <button type="button" disabled={selecting} onClick={onClose} className="app-modal__button">
            Đóng
          </button>
          {canSelect && (
            <button
              type="button"
              disabled={selecting || isFull}
              onClick={() => onSelectTopic(topic)}
              className="app-modal__button app-modal__button--primary"
            >
              {selecting ? 'Đang xử lý…' : isFull ? 'Đã đủ suất' : isOneStepCreate ? 'Chọn đề tài & Tạo bản nháp' : 'Chọn đề tài này'}
            </button>
          )}
        </footer>
      </>
    )}
  </Modal>
}

function TopicDetail({ topic }: { topic: Topic }) {
  const maxTeams = topic.maxTeams ?? 1
  const selectedCount = topic.selectedTeamCount ?? 0
  const remaining = Math.max(0, maxTeams - selectedCount)
  return (
    <div className="flex flex-col gap-4 text-sm text-ink-soft">
      <p className="leading-relaxed text-ink">{topic.description ?? 'Chưa có mô tả.'}</p>
      <div className="grid gap-3 rounded-lg border border-hairline bg-canvas p-3.5 sm:grid-cols-2">
        <Detail label="Chỉ tiêu suất đăng ký" value={remaining > 0 ? `Còn ${remaining}/${maxTeams} suất (đã chọn: ${selectedCount})` : `Đã đủ suất (${selectedCount}/${maxTeams})`} />
        <Detail label="Bộ môn chủ trì" value={topic.leadDepartmentName} />
        <Detail label="Chế độ đề tài" value={topic.projectMode === 'INTERDISCIPLINARY' ? 'Liên ngành' : 'Đơn ngành'} />
        {topic.domain && <Detail label="Lĩnh vực" value={topic.domain} />}
      </div>
      {topic.problemStatement && <Detail label="Bối cảnh & vấn đề" value={topic.problemStatement} />}
      <Detail label="Mục tiêu" value={topic.objectives ?? 'Chưa có nội dung.'} />
      <Detail label="Kết quả kỳ vọng" value={topic.expectedOutput ?? 'Chưa có nội dung.'} />
      {topic.technologies.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-ink-muted">Công nghệ gợi ý</h3>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {topic.technologies.map((tech) => (
              <span key={tech} className="rounded-md border border-hairline bg-canvas px-2 py-0.5 text-xs text-ink-soft">
                {tech}
              </span>
            ))}
          </div>
        </div>
      )}
      {topic.keywords.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-ink-muted">Từ khóa</h3>
          <p className="mt-1 text-xs text-ink-soft">{topic.keywords.join(', ')}</p>
        </div>
      )}
      {topic.requirements.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-ink-muted">Yêu cầu chuyên ngành</h3>
          <ul className="mt-2 divide-y divide-hairline rounded-lg border border-hairline bg-card px-3.5">
            {topic.requirements.map((requirement) => (
              <li key={requirement.majorId} className="py-3 text-xs">
                <strong className="text-ink">{requirement.majorCode} · {requirement.majorName}</strong>
                <span className="mt-0.5 block text-ink-muted">
                  {requirement.departmentName} · {requirement.minMembers}–{requirement.maxMembers} thành viên · {requirement.responsibility}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <h3 className="text-xs font-semibold text-ink-muted">{label}</h3>
      <p className="mt-1 text-xs leading-relaxed text-ink-soft">{value}</p>
    </div>
  )
}
