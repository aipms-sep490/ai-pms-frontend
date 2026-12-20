import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { StudentJourneyContext } from '../../app/context/StudentJourneyContext'
import { AssistantDock } from './AssistantDock'
import { assistantOpenEvent, assistantToggleEvent, floatingPanelEvent } from './assistant-dock-events'

const state = vi.hoisted(() => ({ session: { user: { id: 1, roles: ['STUDENT'] } } as { user: { id: number; roles: string[] } } | null, enabled: true, riskEnabled: true }))
vi.mock('../../app/config/env', () => ({ env: { get academicAiAssistantEnabled() { return state.enabled }, get aiProgressRiskEnabled() { return state.riskEnabled }, isMockMode: false } }))
vi.mock('../auth/context/useAuthSession', () => ({ useAuthSession: () => ({ session: state.session }) }))
vi.mock('./components/AcademicAssistantPanel', () => ({
  AcademicAssistantPanel: ({ projectId, canApplyProjectSetup, onUseDraft, externalPrompt }: { projectId?: number; canApplyProjectSetup?: boolean; onUseDraft?: unknown; externalPrompt?: { id: number; text: string } | null }) => (
    <>
      <label>Draft {projectId ?? 'general'}<textarea /></label>
      <span data-testid="dock-meta">{`${projectId ?? 'none'}|${Boolean(canApplyProjectSetup)}|${Boolean(onUseDraft)}`}</span>
      {externalPrompt && <span data-testid="dock-prompt">{externalPrompt.text}</span>}
    </>
  ),
}))
vi.mock('./components/ProjectProgressAnalysisPanel', () => ({ ProjectProgressAnalysisPanel: ({ projectId }: { projectId: number }) => <section aria-label={`Risk ${projectId}`}>Project risk {projectId}</section> }))
vi.mock('./components/WorkflowAssistancePanel', () => ({ WorkflowAssistancePanel: ({ projectId }: { projectId: number }) => <section aria-label={`Workflow ${projectId}`}>Workflow support</section> }))

beforeEach(() => {
  state.enabled = true; state.riskEnabled = true; state.session = { user: { id: 1, roles: ['STUDENT'] } }
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  Object.defineProperty(HTMLDialogElement.prototype, 'show', { configurable: true, value() { this.setAttribute('open', '') } })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.removeAttribute('open') } })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const tree = () => (
  <MemoryRouter initialEntries={['/profile']}>
    <button type="button" data-assistant-trigger>Header AI trigger</button>
    <AssistantDock />
  </MemoryRouter>
)

it('keeps its launcher hidden by default and opens via the header event', () => {
  render(tree())
  expect(document.querySelector('.assistant-launcher')).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()

  fireEvent(window, new Event(assistantOpenEvent))
  expect(screen.getByRole('dialog', { name: 'Trợ lý AI' })).toBeTruthy()
  const headerMascot = document.querySelector('.assistant-dock-header img.assistant-mascot--header') as HTMLImageElement
  expect(headerMascot).toBeTruthy()
  expect(headerMascot.getAttribute('src')).toBe('/aipms-bot-avatar.png')

  fireEvent(window, new Event(assistantToggleEvent))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('opens from the octopus and stays open when the pointer leaves the corner', () => {
  const view = render(<MemoryRouter><AssistantDock showLauncher /></MemoryRouter>)
  const button = screen.getByRole('button', { name: 'Mở trợ lý AI' })
  expect(button.querySelector('img')?.getAttribute('src')).toBe('/aipms-bot-avatar.png')
  fireEvent.click(button)
  view.rerender(<MemoryRouter><AssistantDock /></MemoryRouter>)
  expect(document.querySelector('.assistant-launcher')).toBeNull()
  expect(screen.getByRole('dialog', { name: 'Trợ lý AI' })).toBeTruthy()
})

it('opens in place, keeps draft when closed, restores focus to TopHeader trigger, and resets on user switch', () => {
  const view = render(tree())
  fireEvent(window, new Event(assistantOpenEvent))
  expect(screen.getByRole('dialog', { name: 'Trợ lý AI' })).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Draft general'), { target: { value: 'My draft' } })
  fireEvent.click(screen.getByRole('button', { name: 'Đóng trợ lý AI' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Header AI trigger' }))

  fireEvent(window, new Event(assistantOpenEvent))
  expect((screen.getByLabelText('Draft general') as HTMLTextAreaElement).value).toBe('My draft')

  state.session = { user: { id: 2, roles: ['STUDENT'] } }; view.rerender(tree())
  expect(screen.queryByLabelText('Draft general')).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('minimizes when messages open', () => {
  render(tree())
  fireEvent(window, new Event(assistantOpenEvent))
  expect(screen.getByRole('dialog', { name: 'Trợ lý AI' })).toBeTruthy()
  fireEvent(window, new CustomEvent(floatingPanelEvent, { detail: 'messages' }))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it.each(['ADMIN', 'LECTURER', 'DEPARTMENT_STAFF'])('is available to academic role %s via TopHeader event', role => {
  state.session = { user: { id: 1, roles: [role] } }; render(tree())
  fireEvent(window, new Event(assistantOpenEvent))
  expect(screen.getByRole('dialog', { name: 'Trợ lý AI' })).toBeTruthy()
})

it('is absent for logged out, role-free and disabled sessions', () => {
  state.session = null
  const view = render(<MemoryRouter initialEntries={['/profile']}><AssistantDock /></MemoryRouter>)
  fireEvent(window, new Event(assistantOpenEvent))
  expect(screen.queryByRole('dialog')).toBeNull()

  state.session = { user: { id: 1, roles: [] } }
  view.rerender(<MemoryRouter initialEntries={['/profile']}><AssistantDock /></MemoryRouter>)
  fireEvent(window, new Event(assistantOpenEvent))
  expect(screen.queryByRole('dialog')).toBeNull()

  state.session = { user: { id: 1, roles: ['STUDENT'] } }; state.enabled = false
  view.rerender(<MemoryRouter initialEntries={['/profile']}><AssistantDock /></MemoryRouter>)
  fireEvent(window, new Event(assistantOpenEvent))
  expect(screen.queryByRole('dialog')).toBeNull()
})

function ProjectNavigation() {
  const navigate = useNavigate()
  return <button onClick={() => navigate('/supervisor/projects/42/ai')}>Other project</button>
}

it('opens risk on demand, keeps chat drafts and clears the previous project on navigation', () => {
  state.session = { user: { id: 1, roles: ['LECTURER'] } }
  render(<MemoryRouter initialEntries={['/supervisor/projects/9/ai']}><ProjectNavigation /><AssistantDock /></MemoryRouter>)
  fireEvent(window, new Event(assistantOpenEvent))
  expect(screen.queryByLabelText('Risk 9')).toBeNull()
  fireEvent.change(screen.getByLabelText('Draft 9'), { target: { value: 'Keep this draft' } })
  fireEvent.click(screen.getByRole('button', { name: 'Công cụ và gợi ý' }))
  fireEvent.click(screen.getByRole('button', { name: 'Rủi ro & tiến độ' }))
  expect(screen.getByRole('region', { name: 'Risk 9' })).toBeTruthy()
  expect(screen.queryByRole('textbox')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Công cụ và gợi ý' }))
  fireEvent.click(screen.getByRole('button', { name: 'Trò chuyện' }))
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('Keep this draft')
  fireEvent.click(screen.getByRole('button', { name: 'Công cụ và gợi ý' }))
  fireEvent.click(screen.getByRole('button', { name: 'Rủi ro & tiến độ' }))
  fireEvent.click(screen.getByRole('button', { name: 'Other project' }))
  expect(screen.queryByLabelText('Risk 9')).toBeNull()
  expect(screen.getByLabelText('Draft 42')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Công cụ và gợi ý' }))
  fireEvent.click(screen.getByRole('button', { name: 'Rủi ro & tiến độ' }))
  expect(screen.getByRole('region', { name: 'Risk 42' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Cuộc trò chuyện mới' }))
  expect(screen.getByRole('textbox')).toBeTruthy()
})

it('hides risk without project context, for student-only sessions, or when its feature flag is off', () => {
  const view = render(tree())
  fireEvent(window, new Event(assistantOpenEvent))
  fireEvent.click(screen.getByRole('button', { name: 'Công cụ và gợi ý' }))
  expect(screen.queryByRole('button', { name: 'Rủi ro & tiến độ' })).toBeNull()
  view.unmount()

  const studentView = render(<MemoryRouter initialEntries={['/project/ai']}><AssistantDock /></MemoryRouter>)
  fireEvent(window, new Event(assistantOpenEvent))
  fireEvent.click(screen.getByRole('button', { name: 'Công cụ và gợi ý' }))
  expect(screen.queryByRole('button', { name: 'Rủi ro & tiến độ' })).toBeNull()
  studentView.unmount()

  state.session = { user: { id: 1, roles: ['DEPARTMENT_STAFF'] } }
  state.riskEnabled = false
  render(<MemoryRouter initialEntries={['/department/projects/9/risk']}><AssistantDock /></MemoryRouter>)
  fireEvent(window, new Event(assistantOpenEvent))
  fireEvent.click(screen.getByRole('button', { name: 'Công cụ và gợi ý' }))
  expect(screen.queryByRole('button', { name: 'Rủi ro & tiến độ' })).toBeNull()
})

it('opens workflow support inside the dock while keeping the chat draft', () => {
  render(<MemoryRouter initialEntries={['/supervisor/projects/9/ai']}><AssistantDock /></MemoryRouter>)
  fireEvent(window, new Event(assistantOpenEvent))
  fireEvent.change(screen.getByLabelText('Draft 9'), { target: { value: 'Keep this' } })
  fireEvent.click(screen.getByRole('button', { name: 'Công cụ và gợi ý' }))
  fireEvent.click(screen.getByRole('button', { name: 'Hỗ trợ nghiệp vụ' }))
  expect(screen.getByLabelText('Workflow 9')).toBeTruthy()
  expect(screen.queryByRole('textbox')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Công cụ và gợi ý' }))
  fireEvent.click(screen.getByRole('button', { name: 'Trò chuyện' }))
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('Keep this')
})

it('does not mount on /academic/assistant and toggles via Alt+A shortcut elsewhere', () => {
  const full = render(<MemoryRouter initialEntries={['/academic/assistant']}><AssistantDock /></MemoryRouter>)
  fireEvent.keyDown(window, { key: 'a', altKey: true })
  expect(screen.queryByRole('dialog')).toBeNull()
  full.unmount()

  render(tree())
  fireEvent.keyDown(window, { key: 'a', altKey: true })
  expect(screen.getByRole('dialog', { name: 'Trợ lý AI' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Mở toàn màn hình' })).toBeTruthy()
  fireEvent.keyDown(window, { key: 'a', altKey: true })
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('binds active student leader project and draft actions even outside /project routes', () => {
  const journeyValue = {
    isLoading: false,
    error: null,
    semester: { id: 5 },
    project: { id: 77 },
    team: { members: [{ userId: 1, isLeader: true }] },
  } as never
  render(
    <StudentJourneyContext.Provider value={journeyValue}>
      <MemoryRouter initialEntries={['/dashboard']}>
        <AssistantDock />
      </MemoryRouter>
    </StudentJourneyContext.Provider>,
  )
  fireEvent(window, new Event(assistantOpenEvent))
  expect(screen.getByTestId('dock-meta').textContent).toBe('77|true|true')
})

it('shows neutral non-grading AI badge and pathname-tailored contextual chips across key routes (T29)', () => {
  const routes: Array<[string, string[], string]> = [
    ['/project/final-handover', ['STUDENT'], 'Tóm tắt điều kiện còn thiếu trước khi nộp EduNext'],
    ['/department/council-proposals', ['DEPARTMENT_STAFF'], 'Tóm tắt xung đột H1–H6 Hội đồng'],
    ['/project/stages', ['STUDENT'], 'Rà soát minh chứng còn thiếu ở Chặng hiện tại'],
    ['/profile', ['STUDENT'], 'Tóm tắt tiến độ & rủi ro tuần này'],
  ]

  for (const [route, roles, expectedChip] of routes) {
    state.session = { user: { id: 1, roles } }
    const view = render(
      <MemoryRouter initialEntries={[route]}>
        <AssistantDock />
      </MemoryRouter>,
    )
    fireEvent(window, new Event(assistantOpenEvent))
    fireEvent.click(screen.getByRole('button', { name: 'Công cụ và gợi ý' }))
    expect(screen.getByText('AI hỗ trợ rà soát · Không chấm điểm')).toBeTruthy()
    const chipBtn = screen.getByRole('button', { name: expectedChip })
    fireEvent.click(chipBtn)
    expect(screen.getByTestId('dock-prompt').textContent).toBe(expectedChip)
    view.unmount()
  }
})
