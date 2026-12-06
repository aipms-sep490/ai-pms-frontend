import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { StudentJourneyContext } from '../../app/context/StudentJourneyContext'
import { AssistantDock } from './AssistantDock'
import { assistantOpenEvent, chatDockExpandedEvent, chatDockStateRequestEvent, floatingPanelEvent } from './assistant-dock-events'
const state = vi.hoisted(() => ({ session: { user: { id: 1, roles: ['STUDENT'] } } as { user: { id: number; roles: string[] } } | null, enabled: true, riskEnabled: true }))
vi.mock('../../app/config/env', () => ({ env: { get academicAiAssistantEnabled() { return state.enabled }, get aiProgressRiskEnabled() { return state.riskEnabled }, isMockMode: false } }))
vi.mock('../auth/context/useAuthSession', () => ({ useAuthSession: () => ({ session: state.session }) }))
vi.mock('./components/AcademicAssistantPanel', () => ({
  AcademicAssistantPanel: ({ projectId, canApplyProjectSetup, onUseDraft }: { projectId?: number; canApplyProjectSetup?: boolean; onUseDraft?: unknown }) => (
    <>
      <label>Draft {projectId ?? 'general'}<textarea /></label>
      <span data-testid="dock-meta">{`${projectId ?? 'none'}|${Boolean(canApplyProjectSetup)}|${Boolean(onUseDraft)}`}</span>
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
const tree = () => <MemoryRouter initialEntries={['/profile']}><AssistantDock /></MemoryRouter>
function ChatPageNavigation() {
  const navigate = useNavigate()
  return <>
    <button onClick={() => navigate('/profile')}>Profile</button>
    <button onClick={() => navigate('/messages/9')}>Messages</button>
  </>
}
it.each(['/messages', '/messages/9'])('keeps the composer clear on %s and restores the launcher after navigation', path => {
  render(<MemoryRouter initialEntries={[path]}><ChatPageNavigation /><AssistantDock /></MemoryRouter>)
  expect(screen.queryByRole('button', { name: 'Mở trợ lý AI' })).toBeNull()
  fireEvent(window, new Event(assistantOpenEvent))
  expect(screen.getByRole('dialog', { name: 'Trợ lý AI' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Đóng trợ lý AI' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Mở trợ lý AI' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Profile' }))
  expect(screen.getByRole('button', { name: 'Mở trợ lý AI' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Messages' }))
  expect(screen.queryByRole('button', { name: 'Mở trợ lý AI' })).toBeNull()
})
it('hides the launcher during chat expansion and restores it when chat closes', () => {
  render(tree())
  fireEvent(window, new CustomEvent(chatDockExpandedEvent, { detail: true }))
  expect(screen.queryByRole('button', { name: 'Mở trợ lý AI' })).toBeNull()
  fireEvent(window, new CustomEvent(chatDockExpandedEvent, { detail: false }))
  expect(screen.getByRole('button', { name: 'Mở trợ lý AI' })).toBeTruthy()
})
it('requests current chat state on late mount and supports direct assistant opening', () => {
  const respond = () => window.dispatchEvent(new CustomEvent(chatDockExpandedEvent, { detail: true }))
  window.addEventListener(chatDockStateRequestEvent, respond)
  try {
    render(tree())
    expect(screen.queryByRole('button', { name: 'Mở trợ lý AI' })).toBeNull()
    fireEvent(window, new Event(assistantOpenEvent))
    expect(screen.getByRole('dialog', { name: 'Trợ lý AI' })).toBeTruthy()
    expect(document.querySelector('.assistant-launcher')).toBeTruthy()
  } finally { window.removeEventListener(chatDockStateRequestEvent, respond) }
})
it('opens in place, keeps draft when minimized, restores focus and resets on user switch', () => {
  const view = render(tree())
  fireEvent.click(screen.getByRole('button', { name: 'Mở trợ lý AI' }))
  expect(screen.getByRole('dialog', { name: 'Trợ lý AI' })).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Draft general'), { target: { value: 'My draft' } })
  fireEvent.click(screen.getByRole('button', { name: 'Đóng trợ lý AI' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Mở trợ lý AI' }))
  fireEvent.click(screen.getByRole('button', { name: 'Mở trợ lý AI' }))
  expect((screen.getByLabelText('Draft general') as HTMLTextAreaElement).value).toBe('My draft')
  state.session = { user: { id: 2, roles: ['STUDENT'] } }; view.rerender(tree())
  expect(screen.queryByLabelText('Draft general')).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()
})
it('minimizes when messages open', () => {
  render(tree()); fireEvent.click(screen.getByRole('button', { name: 'Mở trợ lý AI' }))
  fireEvent(window, new CustomEvent(floatingPanelEvent, { detail: 'messages' }))
  expect(screen.queryByRole('dialog')).toBeNull()
})
it.each(['ADMIN', 'LECTURER', 'DEPARTMENT_STAFF'])('is available to academic role %s', role => {
  state.session = { user: { id: 1, roles: [role] } }; render(tree())
  expect(screen.getByRole('button', { name: 'Mở trợ lý AI' })).toBeTruthy()
})
it('is absent for logged out, role-free and disabled sessions', () => {
  state.session = null; const view = render(tree()); expect(screen.queryByRole('button')).toBeNull()
  state.session = { user: { id: 1, roles: [] } }; view.rerender(tree()); expect(screen.queryByRole('button')).toBeNull()
  state.session = { user: { id: 1, roles: ['STUDENT'] } }; state.enabled = false; view.rerender(tree()); expect(screen.queryByRole('button')).toBeNull()
})

function ProjectNavigation() {
  const navigate = useNavigate()
  return <button onClick={() => navigate('/supervisor/projects/42/ai')}>Other project</button>
}

it('opens risk on demand, keeps chat drafts and clears the previous project on navigation', () => {
  state.session = { user: { id: 1, roles: ['LECTURER'] } }
  render(<MemoryRouter initialEntries={['/supervisor/projects/9/ai']}><ProjectNavigation /><AssistantDock /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Mở trợ lý AI' }))
  expect(screen.queryByLabelText('Risk 9')).toBeNull()
  fireEvent.change(screen.getByLabelText('Draft 9'), { target: { value: 'Keep this draft' } })
  fireEvent.click(screen.getByRole('button', { name: 'Rủi ro & tiến độ' }))
  expect(screen.getByRole('region', { name: 'Risk 9' })).toBeTruthy()
  expect(screen.queryByRole('textbox')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Trò chuyện' }))
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('Keep this draft')
  fireEvent.click(screen.getByRole('button', { name: 'Rủi ro & tiến độ' }))
  fireEvent.click(screen.getByRole('button', { name: 'Other project' }))
  expect(screen.queryByLabelText('Risk 9')).toBeNull()
  expect(screen.getByLabelText('Draft 42')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Rủi ro & tiến độ' }))
  expect(screen.getByRole('region', { name: 'Risk 42' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Cuộc trò chuyện mới' }))
  expect(screen.getByRole('textbox')).toBeTruthy()
})

it('hides risk without project context, for student-only sessions, or when its feature flag is off', () => {
  const view = render(tree())
  fireEvent.click(screen.getByRole('button', { name: 'Mở trợ lý AI' }))
  expect(screen.queryByRole('button', { name: 'Rủi ro & tiến độ' })).toBeNull()
  view.unmount()

  // V4.0: student-only sessions do not see risk tab even inside project context
  const studentView = render(<MemoryRouter initialEntries={['/project/ai']}><AssistantDock /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Mở trợ lý AI' }))
  expect(screen.queryByRole('button', { name: 'Rủi ro & tiến độ' })).toBeNull()
  studentView.unmount()

  state.session = { user: { id: 1, roles: ['DEPARTMENT_STAFF'] } }
  state.riskEnabled = false
  render(<MemoryRouter initialEntries={['/department/projects/9/risk']}><AssistantDock /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Mở trợ lý AI' }))
  expect(screen.queryByRole('button', { name: 'Rủi ro & tiến độ' })).toBeNull()
})

it('opens workflow support inside the dock while keeping the chat draft', () => {
  render(<MemoryRouter initialEntries={['/supervisor/projects/9/ai']}><AssistantDock /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Mở trợ lý AI' }))
  fireEvent.change(screen.getByLabelText('Draft 9'), { target: { value: 'Keep this' } })
  fireEvent.click(screen.getByRole('button', { name: 'Hỗ trợ nghiệp vụ' }))
  expect(screen.getByLabelText('Workflow 9')).toBeTruthy()
  expect(screen.queryByRole('textbox')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Trò chuyện' }))
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('Keep this')
})

it('hides floating dock on /academic/assistant and toggles via Alt+A shortcut', () => {
  const full = render(<MemoryRouter initialEntries={['/academic/assistant']}><AssistantDock /></MemoryRouter>)
  expect(screen.queryByRole('button', { name: 'Mở trợ lý AI' })).toBeNull()
  full.unmount()

  render(tree())
  fireEvent.keyDown(window, { key: 'a', altKey: true })
  expect(screen.getByRole('dialog', { name: 'Trợ lý AI' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Mở toàn màn hình' })).toBeTruthy()
  fireEvent.keyDown(window, { key: 'a', altKey: true })
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('renders the M4 blue octopus mascot in the floating launcher and dock header', () => {
  render(tree())
  const fabMascot = document.querySelector('.assistant-launcher img.assistant-mascot--fab') as HTMLImageElement
  expect(fabMascot).toBeTruthy()
  expect(fabMascot.getAttribute('src')).toBe('/aipms-bot-avatar.png')
  expect(document.querySelector('.assistant-launcher-online')).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: 'Mở trợ lý AI' }))
  const headerMascot = document.querySelector('.assistant-dock-header img.assistant-mascot--header') as HTMLImageElement
  expect(headerMascot).toBeTruthy()
  expect(headerMascot.getAttribute('src')).toBe('/aipms-bot-avatar.png')
  expect(document.querySelector('.assistant-launcher img.assistant-mascot--fab')).toBeNull()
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
  fireEvent.click(screen.getByRole('button', { name: 'Mở trợ lý AI' }))
  expect(screen.getByTestId('dock-meta').textContent).toBe('77|true|true')
})
