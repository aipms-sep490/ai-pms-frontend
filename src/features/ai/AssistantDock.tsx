import { useContext, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import type { AssistantConversation, AssistantDraft } from './academic-ai-api'
import type { EvidenceReference } from './ai-api'
import { env } from '../../app/config/env'
import { StudentJourneyContext } from '../../app/context/StudentJourneyContext'
import { useAuthSession } from '../auth/context/useAuthSession'
import { AcademicAssistantPanel } from './components/AcademicAssistantPanel'
import { AssistantMascot } from './components/AssistantMascot'
import { ProjectProgressAnalysisPanel } from './components/ProjectProgressAnalysisPanel'
import { WorkflowAssistancePanel } from './components/WorkflowAssistancePanel'
import { assistantOpenEvent, assistantToggleEvent, floatingPanelEvent } from './assistant-dock-events'
import { resolveAssistantDraftPath, resolveAssistantTargetPath } from './assistant-target-routes'
import './assistant-dock.css'

export function getContextualAssistantChips(pathname: string): readonly string[] {
  if (/\/final-handover(?:\/|$)|\/final-submission(?:\/|$)/.test(pathname)) {
    return [
      'Tóm tắt điều kiện còn thiếu trước khi nộp EduNext',
      'Rà soát danh mục tệp bắt buộc trong gói bàn giao',
      'Kiểm tra trạng thái xác nhận của Cố vấn và GVHD',
    ]
  }
  if (/^\/department\/council-proposals(?:\/|$)/.test(pathname)) {
    return [
      'Tóm tắt xung đột H1–H6 Hội đồng',
      'Gợi ý cân bằng phân bổ giảng viên trong Hội đồng',
      'Kiểm tra điều kiện xuất tệp đề xuất Hội đồng (.xlsx)',
    ]
  }
  if (/\/stages(?:\/|$)|\/review-gates(?:\/|$)|\/stage-reviews(?:\/|$)/.test(pathname)) {
    return [
      'Rà soát minh chứng còn thiếu ở Chặng hiện tại',
      'Tóm tắt góp ý cần chỉnh sửa từ phản biện Chặng',
      'Kiểm tra điều kiện đạt Chặng trước hạn chót',
    ]
  }
  if (/\/tasks(?:\/|$)/.test(pathname)) {
    return [
      'Tóm tắt công việc bị chặn và quá hạn tuần này',
      'Rà soát công việc Trọng tâm tuần chưa hoàn thành',
    ]
  }
  return [
    'Tóm tắt tiến độ & rủi ro tuần này',
    'Kiểm tra các mốc và đầu việc sắp tới hạn',
  ]
}

export function AssistantDock({ showLauncher = false }: { showLauncher?: boolean }) {
  const { session } = useAuthSession()
  const journey = useContext(StudentJourneyContext)
  const { pathname, state } = useLocation()
  if (!env.academicAiAssistantEnabled || env.isMockMode || !session) return null
  if (pathname === '/academic/assistant') return null
  const roles = session.user.roles.map(role => role.toUpperCase())
  if (!roles.some(role => ['STUDENT', 'LECTURER', 'ADMIN', 'DEPARTMENT_STAFF'].includes(role))) return null
  const routeProject = pathname.match(/^\/(?:supervisor|mentor|department)\/projects\/(\d+)(?:\/|$)/)?.[1]
  const hasStudentProject = Boolean(roles.includes('STUDENT') && !journey?.isLoading && !journey?.error && journey?.project?.id)
  const studentProject = hasStudentProject ? journey?.project?.id : undefined
  const projectId = routeProject ? Number(routeProject) : studentProject
  const scopeKey = `${session.user.id}:${projectId ? journey?.semester?.id ?? 'none' : 'general'}:${projectId ?? 'general'}`
  const pageLabels: Record<string, string> = { tasks: 'Công việc', meetings: 'Cuộc họp', deliverables: 'Hạng mục bàn giao', overview: 'Tổng quan', milestones: 'Mốc tiến độ', evaluations: 'Đánh giá', results: 'Kết quả', team: 'Nhóm', ai: 'Trợ lý AI', workspace: 'Không gian làm việc', 'final-handover': 'Bàn giao cuối kỳ', stages: 'Đánh giá Chặng', timeline: 'Đánh giá Chặng', rubrics: 'Bộ tiêu chí' }
  const pageContext = pathname.split('/').map(part => pageLabels[part]).filter(Boolean).join(' / ') || 'Hỏi đáp chung'
  const routeBase = pathname.match(/^\/supervisor\/projects\/\d+/)?.[0]
    ?? ((pathname === '/project' || pathname.startsWith('/project/') || (!routeProject && hasStudentProject)) ? '/project' : undefined)
  const workflowBase = routeBase ?? pathname.match(/^\/department\/projects\/\d+/)?.[0] ?? pathname.match(/^\/mentor\/projects\/\d+\/majors\/\d+/)?.[0]
  const isStudentLeader = Boolean(routeBase === '/project' && journey?.team?.members.some(member => member.userId === session.user.id && member.isLeader))
  const canApplyProjectSetup = Boolean(projectId && (isStudentLeader || pathname.startsWith('/supervisor/projects/')))
  const canApplyRubricSetup = roles.includes('DEPARTMENT_STAFF')
  return createPortal(
    <SessionAssistantDock
      key={session.user.id}
      showLauncher={showLauncher}
      scopeKey={scopeKey}
      projectId={projectId}
      pathname={pathname}
      pageContext={pageContext}
      routeBase={routeBase}
      workflowBase={workflowBase}
      canApplyProjectSetup={canApplyProjectSetup}
      canApplyRubricSetup={canApplyRubricSetup}
      academicSemesterId={journey?.semester?.id}
      userDisplayName={session.user.fullName}
      userRoles={session.user.roles}
      autoOpen={state?.openAssistant === true}
    />,
    document.body,
  )
}

function SessionAssistantDock({
  showLauncher,
  scopeKey,
  projectId,
  pathname,
  autoOpen,
  pageContext,
  routeBase,
  workflowBase,
  canApplyProjectSetup,
  canApplyRubricSetup,
  academicSemesterId,
  userDisplayName,
  userRoles,
}: {
  showLauncher: boolean
  scopeKey: string
  projectId?: number
  pathname: string
  autoOpen: boolean
  pageContext: string
  routeBase?: string
  workflowBase?: string
  canApplyProjectSetup: boolean
  canApplyRubricSetup: boolean
  academicSemesterId?: number
  userDisplayName?: string
  userRoles?: readonly string[]
}) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [reset, setReset] = useState(0)
  const [assistantBusy, setAssistantBusy] = useState(false)
  const [justFinished, setJustFinished] = useState(false)
  const activeConversationRef = useRef<AssistantConversation | null>(null)
  const finishTimerRef = useRef<number | null>(null)
  const wasBusyRef = useRef(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const [headerSlot, setHeaderSlot] = useState<HTMLDivElement | null>(null)
  const [toolsOpen, setToolsOpen] = useState(false)
  const toolsButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!toolsOpen) return
    dialog.current?.querySelector<HTMLButtonElement>('#assistant-view-menu button')?.focus()
    const dismiss = (event: Event) => {
      if (event.target instanceof Element && !event.target.closest('#assistant-view-menu, [aria-controls="assistant-view-menu"]')) {
        setToolsOpen(false)
      }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [toolsOpen])

  const handleBusyChange = (nextBusy: boolean) => {
    setAssistantBusy(nextBusy)
    if (wasBusyRef.current && !nextBusy) {
      if (finishTimerRef.current !== null) window.clearTimeout(finishTimerRef.current)
      setJustFinished(true)
      finishTimerRef.current = window.setTimeout(() => {
        setJustFinished(false)
        finishTimerRef.current = null
      }, 850)
    }
    wasBusyRef.current = nextBusy
  }

  useEffect(() => () => {
    if (finishTimerRef.current !== null) window.clearTimeout(finishTimerRef.current)
  }, [])

  const show = () => {
    setMounted(true)
    setOpen(true)
    window.dispatchEvent(new CustomEvent(floatingPanelEvent, { detail: 'assistant' }))
  }
  const hide = () => {
    setOpen(false)
    document.querySelector<HTMLButtonElement>('[data-assistant-trigger]')?.focus()
  }

  const openFullScreen = () => {
    const params = new URLSearchParams()
    if (projectId) params.set('projectId', String(projectId))
    if (activeConversationRef.current?.id) params.set('conversationId', String(activeConversationRef.current.id))
    setOpen(false)
    navigate(`/academic/assistant${params.toString() ? `?${params}` : ''}`)
  }

  const useDraft = (draft: AssistantDraft) => {
    if (!routeBase || !projectId) return
    const dest = resolveAssistantDraftPath(routeBase, draft.kind)
    if (!dest) return
    hide()
    navigate(dest, { state: { assistantDraft: { ...draft, projectId } } })
  }

  const openTarget = (target: string, resourceId?: number | null) => {
    const base = routeBase ?? workflowBase
    if (!base || !projectId) return
    const dest = resolveAssistantTargetPath(base, target, resourceId)
    if (!dest) return
    hide()
    navigate(dest)
  }

  const openEvidence = (evidence: EvidenceReference) => {
    const url = evidence.referenceUrl ?? ''
    const detail = url.match(/^\/api\/v1\/(tasks|milestones|meetings|progress-reports)\/(\d+)$/)
    if (detail) {
      openTarget(detail[1] === 'progress-reports' ? 'reports' : detail[1], Number(detail[2]))
      return
    }
    if (/^\/api\/v1\/deliverables\/\d+$/.test(url)) { openTarget('deliverables'); return }
    if (url.includes('/review-gates')) { openTarget('timeline'); return }
    if (url.includes('/evidence')) { openTarget('files'); return }
  }

  const openRubrics = () => { hide(); navigate('/academic/rubrics') }

  useEffect(() => { if (autoOpen) show() }, [autoOpen])

  // Global keyboard shortcut: Alt + A toggles the assistant dock
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'a') {
        event.preventDefault()
        setOpen(prev => {
          if (prev) return false
          setMounted(true)
          window.dispatchEvent(new CustomEvent(floatingPanelEvent, { detail: 'assistant' }))
          return true
        })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    const openChat = () => show()
    const toggleChat = () => {
      setOpen(prev => {
        if (prev) return false
        setMounted(true)
        window.dispatchEvent(new CustomEvent(floatingPanelEvent, { detail: 'assistant' }))
        return true
      })
    }
    const otherPanel = (event: Event) => { if ((event as CustomEvent).detail !== 'assistant') setOpen(false) }
    window.addEventListener(assistantOpenEvent, openChat)
    window.addEventListener(assistantToggleEvent, toggleChat)
    window.addEventListener(floatingPanelEvent, otherPanel)
    return () => {
      window.removeEventListener(assistantOpenEvent, openChat)
      window.removeEventListener(assistantToggleEvent, toggleChat)
      window.removeEventListener(floatingPanelEvent, otherPanel)
    }
  }, [])

  useEffect(() => {
    const panel = dialog.current
    if (!panel) return
    const media = window.matchMedia('(max-width: 700px)')
    const previous = document.body.style.overflow
    let locked = false
    const sync = () => {
      if (panel.open) panel.close()
      if (locked) { document.body.style.overflow = previous; locked = false }
      if (open) {
        if (media.matches) { panel.showModal(); document.body.style.overflow = 'hidden'; locked = true } else panel.show()
        panel.querySelector<HTMLTextAreaElement>('textarea')?.focus()
      }
    }
    sync(); media.addEventListener('change', sync)
    return () => { media.removeEventListener('change', sync); if (panel.open) panel.close(); if (locked) document.body.style.overflow = previous }
  }, [open])

  useEffect(() => {
    const viewport = window.visualViewport
    const resize = () => {
      dialog.current?.style.setProperty('--assistant-height', `${viewport?.height ?? window.innerHeight}px`)
      dialog.current?.style.setProperty('--assistant-top', `${viewport?.offsetTop ?? 0}px`)
    }
    resize(); viewport?.addEventListener('resize', resize); viewport?.addEventListener('scroll', resize)
    return () => { viewport?.removeEventListener('resize', resize); viewport?.removeEventListener('scroll', resize) }
  }, [])

  return (
    <div className="assistant-dock">
      <dialog
        ref={dialog}
        id="assistant-dock-dialog"
        aria-labelledby="assistant-dock-title"
        className={`assistant-dock-dialog${expanded ? ' is-expanded' : ''}`}
        onClose={event => {
          if (!event.currentTarget.open) { setOpen(false); setToolsOpen(false) }
        }}
        onCancel={event => { if (event.target === event.currentTarget) { event.preventDefault(); hide() } }}
        onKeyDown={event => {
          if (event.key !== 'Escape' || event.defaultPrevented) return
          event.preventDefault()
          if (toolsOpen) { setToolsOpen(false); toolsButton.current?.focus(); return }
          hide()
        }}
      >
        <header className="assistant-dock-header">
          <span className={`assistant-avatar${assistantBusy ? ' is-thinking' : ''}`} aria-hidden="true">
            <AssistantMascot
              variant="header"
              mood={assistantBusy ? 'thinking' : justFinished ? 'celebrate' : 'idle'}
              interactive
            />
          </span>
          <div className="assistant-dock-heading">
            <div className="assistant-dock-title-row">
              <h2 id="assistant-dock-title">Trợ lý AI</h2>
            </div>
            <p>{projectId ? 'Đồ án · ' : ''}{pageContext}</p>
          </div>
          <div className="assistant-dock-header-actions">
            <div ref={setHeaderSlot} className="assistant-header-slot" />
            <button ref={toolsButton} type="button" aria-controls="assistant-view-menu" aria-expanded={toolsOpen}
              onClick={() => setToolsOpen(value => !value)} aria-label="Công cụ và gợi ý" title="Công cụ và gợi ý">
              <span className="material-symbols-outlined" aria-hidden="true">widgets</span>
            </button>
            <button type="button" aria-label="Cuộc trò chuyện mới" title="Cuộc trò chuyện mới" onClick={() => { activeConversationRef.current = null; setReset(value => value + 1) }}>
              <span className="material-symbols-outlined" aria-hidden="true">edit_square</span>
            </button>
            <button
              type="button"
              className="assistant-expand-btn"
              aria-label={expanded ? 'Thu gọn khung trợ lý' : 'Mở rộng khung trợ lý'}
              title={expanded ? 'Thu gọn khung' : 'Mở rộng khung'}
              onClick={() => setExpanded(value => !value)}
            >
              <span className="material-symbols-outlined" aria-hidden="true">{expanded ? 'close_fullscreen' : 'open_in_full'}</span>
            </button>
            <button type="button" aria-label="Mở toàn màn hình" title="Mở không gian AI toàn màn hình" onClick={openFullScreen}>
              <span className="material-symbols-outlined" aria-hidden="true">open_in_new</span>
            </button>
            <button type="button" aria-label="Đóng trợ lý AI" title="Đóng (Esc)" onClick={hide}>
              <span className="material-symbols-outlined" aria-hidden="true">close</span>
            </button>
          </div>
        </header>
        {mounted && (
          <AssistantDockContent
            headerSlot={headerSlot}
            toolsOpen={toolsOpen}
            closeTools={() => { setToolsOpen(false); toolsButton.current?.focus() }}
            key={scopeKey}
            projectId={projectId}
            pathname={pathname}
            reset={reset}
            workflowBase={workflowBase}
            onNavigate={path => { hide(); navigate(path) }}
            allowReportForm={routeBase === '/project'}
            canApplyProjectSetup={canApplyProjectSetup}
            canApplyRubricSetup={canApplyRubricSetup}
            academicSemesterId={academicSemesterId}
            userDisplayName={userDisplayName}
            userRoles={userRoles}
            onConversationChange={conv => { activeConversationRef.current = conv }}
            onBusyChange={handleBusyChange}
            pageContext={pageContext}
            onUseDraft={routeBase && projectId ? useDraft : undefined}
            onOpenEvidence={(routeBase ?? workflowBase) && projectId ? openEvidence : undefined}
            onOpenTarget={(routeBase ?? workflowBase) && projectId ? openTarget : undefined}
            onOpenRubrics={canApplyRubricSetup ? openRubrics : undefined}
          />
        )}
      </dialog>
      {showLauncher && (
        <div className="assistant-launcher-wrap">
          <button
            type="button"
            className="assistant-launcher"
            aria-label={open ? 'Thu nhỏ trợ lý AI' : 'Mở trợ lý AI'}
            aria-expanded={open}
            aria-controls="assistant-dock-dialog"
            onClick={open ? hide : show}
          >
            {open
              ? <span className="material-symbols-outlined" aria-hidden="true">expand_more</span>
              : <AssistantMascot variant="fab" mood={assistantBusy ? 'thinking' : 'idle'} />}
            <span className="assistant-launcher-badge" aria-hidden="true">AI</span>
          </button>
          {!open && <span className="assistant-launcher-teaser" aria-hidden="true">Trợ lý AI · Alt + A</span>}
        </div>
      )}
    </div>
  )
}

function AssistantDockContent({
  headerSlot,
  toolsOpen,
  closeTools,
  projectId,
  pathname,
  reset,
  pageContext,
  allowReportForm,
  canApplyProjectSetup,
  canApplyRubricSetup,
  academicSemesterId,
  userDisplayName,
  userRoles,
  onConversationChange,
  onBusyChange,
  onUseDraft,
  onOpenEvidence,
  onOpenTarget,
  onOpenRubrics,
  workflowBase,
  onNavigate,
}: {
  headerSlot: HTMLElement | null
  toolsOpen: boolean
  closeTools: () => void
  projectId?: number
  pathname: string
  reset: number
  pageContext: string
  allowReportForm: boolean
  canApplyProjectSetup: boolean
  canApplyRubricSetup: boolean
  academicSemesterId?: number
  userDisplayName?: string
  userRoles?: readonly string[]
  onConversationChange?: (conv: AssistantConversation | null) => void
  onBusyChange?: (busy: boolean) => void
  workflowBase?: string
  onNavigate: (path: string) => void
  onUseDraft?: (draft: AssistantDraft) => void
  onOpenEvidence?: (evidence: EvidenceReference) => void
  onOpenTarget?: (target: string, resourceId?: number | null) => void
  onOpenRubrics?: () => void
}) {
  const [view, setView] = useState<'chat' | 'risk' | 'workflow'>('chat')
  const [riskOpened, setRiskOpened] = useState(false)
  const [externalPrompt, setExternalPrompt] = useState<{ id: number; text: string } | null>(null)
  const promptSeqRef = useRef(0)
  const normalizedRoles = (userRoles ?? []).map(role => role.toUpperCase())
  const isStudentOnly = normalizedRoles.includes('STUDENT') && !normalizedRoles.includes('LECTURER') && !normalizedRoles.includes('DEPARTMENT_STAFF')
  const hasRisk = env.aiProgressRiskEnabled && !!projectId && !isStudentOnly
  const showRisk = hasRisk && view === 'risk'
  const showWorkflow = !!projectId && view === 'workflow'
  const contextualChips = getContextualAssistantChips(pathname)
  useEffect(() => { setView('chat'); setExternalPrompt(null) }, [reset])

  const triggerContextChip = (text: string) => {
    setView('chat')
    promptSeqRef.current += 1
    setExternalPrompt({ id: promptSeqRef.current, text })
  }

  return (
    <>
      <div id="assistant-view-menu" hidden={!toolsOpen}
        onClick={e => { if ((e.target as Element).closest('button')) closeTools() }}>
        <div className="assistant-policy-strip" role="note" aria-label="Phạm vi hỗ trợ của Trợ lý AI">
          <span className="assistant-policy-badge">
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">verified_user</span>
            <span>AI hỗ trợ rà soát · Không chấm điểm</span>
          </span>
        </div>
        {projectId && (
          <nav className="assistant-view-switch" aria-label="Chức năng trợ lý">
            <button type="button" aria-pressed={!showRisk && !showWorkflow} onClick={() => setView('chat')}>
              <span className="material-symbols-outlined" aria-hidden="true">chat_bubble</span>Trò chuyện
            </button>
            {hasRisk && (
              <button type="button" aria-pressed={showRisk} onClick={() => { setRiskOpened(true); setView('risk') }}>
                <span className="material-symbols-outlined" aria-hidden="true">monitoring</span>Rủi ro &amp; tiến độ
              </button>
            )}
            <button type="button" aria-pressed={showWorkflow} onClick={() => setView('workflow')}>
              <span className="material-symbols-outlined" aria-hidden="true">checklist</span>Hỗ trợ nghiệp vụ
            </button>
          </nav>
        )}
        {!showRisk && !showWorkflow && contextualChips.length > 0 && (
          <div className="assistant-context-chips" role="group" aria-label="Gợi ý nhanh theo trang hiện tại">
            {contextualChips.map((chip) => (
              <button
                key={chip}
                type="button"
                className="assistant-context-chip"
                onClick={() => triggerContextChip(chip)}
              >
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">auto_awesome</span>
                <span>{chip}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="assistant-chat-view" hidden={showRisk || showWorkflow}>
        <AcademicAssistantPanel
          headerSlot={showRisk || showWorkflow ? null : headerSlot}
          allowReportForm={allowReportForm}
          canApplyProjectSetup={canApplyProjectSetup}
          canApplyRubricSetup={canApplyRubricSetup}
          academicSemesterId={academicSemesterId}
          userDisplayName={userDisplayName}
          userRoles={userRoles}
          externalPrompt={externalPrompt}
          onConversationChange={onConversationChange}
          onBusyChange={onBusyChange}
          key={reset}
          projectId={projectId}
          pageContext={pageContext}
          onUseDraft={onUseDraft}
          onOpenEvidence={onOpenEvidence}
          onOpenTarget={onOpenTarget}
          onOpenRubrics={onOpenRubrics}
          dock
        />
      </div>
      {hasRisk && riskOpened && (
        <div className="assistant-risk-view" hidden={!showRisk}>
          <ProjectProgressAnalysisPanel projectId={projectId!} dock />
        </div>
      )}
      {showWorkflow && (
        <WorkflowAssistancePanel projectId={projectId!} routeBase={workflowBase} onNavigate={onNavigate} onUseDraft={onUseDraft} />
      )}
    </>
  )
}
