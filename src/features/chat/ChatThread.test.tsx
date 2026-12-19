import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthSessionContext, type AuthSessionContextValue } from '../auth/context/auth-session-context'
import { ChatThread } from './ChatThread'
import { HttpError } from '../../services/http/http-client'

const mocks = vi.hoisted(() => ({
  detail: vi.fn(), messages: vi.fn(), members: vi.fn(), send: vi.fn(), read: vi.fn(), aiSummary: vi.fn(), aiAssist: vi.fn(),
  loadOwnAssignments: vi.fn(),
  revision: 0, changedConversations: null as Set<string> | null, refresh: vi.fn(), on: vi.fn(), off: vi.fn(), invoke: vi.fn(),
  chatAiEnabled: true,
}))
vi.mock('../supervisors/utils/loadOwnSupervisorAssignments', () => ({
  loadOwnSupervisorAssignments: (...args: unknown[]) => mocks.loadOwnAssignments(...args),
}))
vi.mock('../../app/config/env', async importOriginal => {
  const actual = await importOriginal<typeof import('../../app/config/env')>()
  return {
    env: new Proxy(actual.env, {
      get(target, prop, receiver) {
        if (prop === 'chatAiEnabled') return mocks.chatAiEnabled
        return Reflect.get(target, prop, receiver)
      },
    }),
  }
})
vi.mock('./chat-api', async importOriginal => ({ ...(await importOriginal<object>()), chatApi: mocks }))
vi.mock('./ChatProvider', () => ({ useChat: () => ({ connection: mocks, state: 'connected', revision: mocks.revision, changedConversations:mocks.changedConversations, refresh: mocks.refresh }) }))
const message = { id: '1', conversationId: '9', sequence: '1', senderId: '2', senderName: 'Người hướng dẫn', clientMessageId: 'first', body: '<script>alert(1)</script>', createdAt: '2026-10-07T01:00:00Z', recalledAt: null, editedAt: null, reply: null, concurrencyToken: 'token', canEdit: true, canRecall: true }
const room = { sequence: '1', id: '9', title: 'Đồ án kiểm thử', kind: 'PROJECT', status: 'OPEN', canSend: true }
beforeEach(() => {
  vi.resetAllMocks()
  mocks.revision = 0
  mocks.changedConversations = null
  mocks.chatAiEnabled = true
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
  mocks.detail.mockResolvedValue(room)
  mocks.messages.mockResolvedValue({ items: [message], nextCursor: null, hasMore: false })
  mocks.members.mockResolvedValue({ items: [], nextCursor: null, hasMore: false })
  mocks.invoke.mockResolvedValue(undefined)
  mocks.read.mockResolvedValue(undefined)
  mocks.loadOwnAssignments.mockResolvedValue([])
  mocks.aiSummary.mockResolvedValue({ summary: 'Nhóm thống nhất hoàn thành API.', decisions: ['Dùng endpoint staging'], openQuestions: [], actionItems: [{ title: 'Hoàn thành API', ownerName: 'Nam', dueAt: '2026-11-07T00:00:00Z' }], generatedAt: '2026-11-06T10:00:00Z', generationStatus: 'COMPLETED' })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const mount = () => render(<MemoryRouter><ChatThread id="9" userId="3" /></MemoryRouter>)
describe('chat business and failure boundaries', () => {
  it('keeps conversation details collapsed and preserves a draft while viewing members', async () => {
    mocks.members.mockResolvedValue({ items: [{ userId: '2', fullName: 'Giảng viên A', lastReadSequence: null }], nextCursor: null, hasMore: false })
    const rendered = mount()
    await screen.findByText(message.body)
    const input = screen.getByRole('textbox', { name: 'Tin nhắn' })
    fireEvent.change(input, { target: { value: 'Đang soạn nội dung' } })
    const info = rendered.container.querySelector<HTMLDetailsElement>('.chat-info')!
    expect(info.open).toBe(false)
    fireEvent.click(within(info).getByText('Thông tin cuộc trò chuyện'))
    expect(info.open).toBe(true)
    expect(within(info).getByLabelText('Thông báo')).toBeTruthy()
    expect(within(info).getByText('Giảng viên A')).toBeTruthy()
    fireEvent.click(within(info).getByText('Thông tin cuộc trò chuyện'))
    expect(info.open).toBe(false)
    expect((input as HTMLTextAreaElement).value).toBe('Đang soạn nội dung')
  })

  it('keeps reply drafts when cancelled and focuses the composer', async () => {
    const rendered = mount()
    await screen.findByText(message.body)
    const input = screen.getByRole('textbox', { name: 'Tin nhắn' })
    fireEvent.change(input, { target: { value: 'Bản nháp đang viết' } })
    expect((rendered.container.querySelector('.chat-message-more') as HTMLDetailsElement).open).toBe(false)
    fireEvent.click(screen.getByLabelText('Thêm thao tác với tin nhắn'))
    fireEvent.click(screen.getByRole('button', { name: 'Trả lời' }))
    expect(document.activeElement).toBe(input)
    fireEvent.click(within(rendered.container.querySelector('.chat-reply-draft')!).getByRole('button', { name: 'Hủy' }))
    expect((input as HTMLTextAreaElement).value).toBe('Bản nháp đang viết')
    expect(rendered.container.querySelector('.chat-reply-draft')).toBeNull()
  })

  it('dismisses message actions with Escape before the surrounding dock', async () => {
    const closeDock = vi.fn()
    render(<div onKeyDown={closeDock}><MemoryRouter><ChatThread id="9" userId="3" /></MemoryRouter></div>)
    await screen.findByText(message.body)
    const toggle = screen.getByLabelText('Thêm thao tác với tin nhắn')
    fireEvent.click(toggle)
    fireEvent.keyDown(screen.getByRole('button', { name: 'Sửa tin nhắn' }), { key: 'Escape' })
    expect((toggle.parentElement as HTMLDetailsElement).open).toBe(false)
    expect(document.activeElement).toBe(toggle)
    expect(closeDock).not.toHaveBeenCalled()
  })

  it('opens edit and recall from the compact menu without submitting prematurely', async () => {
    const rendered = mount()
    await screen.findByText(message.body)
    const toggle = screen.getByLabelText('Thêm thao tác với tin nhắn')
    fireEvent.click(toggle)
    fireEvent.click(screen.getByRole('button', { name: 'Sửa tin nhắn' }))
    const input = screen.getByRole('textbox', { name: 'Tin nhắn' }) as HTMLTextAreaElement
    expect(input.value).toBe(message.body)
    expect(document.activeElement).toBe(input)
    expect((toggle.parentElement as HTMLDetailsElement).open).toBe(false)
    fireEvent.click(within(rendered.container.querySelector('.chat-reply-draft')!).getByRole('button', { name: 'Hủy' }))
    fireEvent.click(toggle)
    fireEvent.click(screen.getByRole('button', { name: 'Thu hồi tin nhắn' }))
    expect(screen.getByRole('group', { name: 'Xác nhận thu hồi' })).toBeTruthy()
    expect((toggle.parentElement as HTMLDetailsElement).open).toBe(false)
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it('sends once on Enter while allowing Shift+Enter and IME composition', async () => {
    mocks.send.mockResolvedValue({ ...message, id: '2', sequence: '2', body: 'Nội dung mới' })
    mount()
    await screen.findByText(message.body)
    const input = screen.getByRole('textbox', { name: 'Tin nhắn' })
    fireEvent.change(input, { target: { value: 'Nội dung mới' } })
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    expect(mocks.send).not.toHaveBeenCalled()
    fireEvent.keyDown(input, { key: 'Enter' })
    await screen.findByText('Nội dung mới')
    expect(mocks.send).toHaveBeenCalledTimes(1)
  })

  it('shows only server-recorded readers and keeps message actions in a compact menu', async () => {
    mocks.messages.mockResolvedValue({ items: [{ ...message, senderId: '3', senderName: 'Tôi' }], nextCursor: null, hasMore: false })
    mocks.members.mockResolvedValue({ items: [
      { userId: '2', fullName: 'Người đã đọc', lastReadSequence: '1' },
      { userId: '4', fullName: 'Người chưa đọc', lastReadSequence: '0' },
    ], nextCursor: null, hasMore: false })
    mount()
    const seen = await screen.findByRole('button', { name: /Xem người đã đọc tin nhắn/ })
    fireEvent.click(seen)
    const dialog = screen.getByRole('dialog', { name: 'Người đã xem tin nhắn' })
    expect(within(dialog).getByText('Người đã đọc')).toBeTruthy()
    expect(within(dialog).queryByText('Người chưa đọc')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Đóng hộp thoại' }))
    fireEvent.click(screen.getByLabelText('Thêm thao tác với tin nhắn'))
    expect(screen.getByRole('button', { name: 'Sửa tin nhắn' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Thu hồi tin nhắn' })).toBeTruthy()
  })
  it('hides chat AI controls when chatAiEnabled is disabled', async () => {
    mocks.chatAiEnabled = false
    mount()
    await screen.findByText(message.body)
    expect(screen.queryByRole('button', { name: 'Hỏi AI' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Gợi ý trả lời' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Hỏi đoạn chat' })).toBeNull()
  })

  it('asks AI for a summary and renders decisions and action items', async () => {
    mount()
    await screen.findByText(message.body)
    fireEvent.click(screen.getByRole('button', { name: 'Hỏi AI' }))
    await screen.findByText('Nhóm thống nhất hoàn thành API.')
    expect(mocks.aiSummary).toHaveBeenCalledWith('9')
    expect(screen.getByText('Dùng endpoint staging')).toBeTruthy()
    expect(screen.getByText('Hoàn thành API').parentElement?.textContent).toContain('Nam')
    expect(screen.getByText(/Hoàn tất/)).toBeTruthy()
  })

  it('shows a recoverable error when AI summary fails', async () => {
    mocks.aiSummary.mockRejectedValueOnce(new Error('unavailable'))
    mount()
    await screen.findByText(message.body)
    fireEvent.click(screen.getByRole('button', { name: 'Hỏi AI' }))
    await screen.findByRole('alert')
    expect(screen.getByRole('alert').textContent).toContain('Chưa thể phân tích')
  })
  it('bounds long history to 500 messages and returns to the newest page after sliding the window', async () => {
    mocks.messages.mockImplementation((_id: string, before?: string) => {
      const page = before ? Number(before) : 0
      return Promise.resolve({ items: Array.from({ length: 50 }, (_, index) => {
        const sequence = String(600 - page * 50 - index)
        return { ...message, id: sequence, sequence, body: `History ${sequence}` }
      }), nextCursor: page < 11 ? String(page + 1) : null, hasMore: page < 11 })
    })
    const mounted = mount(); await screen.findByText('History 600')
    const olderButton = screen.getByRole('button', { name: 'Xem tin trước' }) as HTMLButtonElement
    for (let page = 1; page <= 10; page++) {
      fireEvent.click(olderButton)
      await waitFor(() => {
        expect(mounted.container.querySelector(`[data-message-id="${600 - page * 50}"]`)).toBeTruthy()
        expect(olderButton.disabled).toBe(false)
      })
    }
    expect(document.querySelectorAll('[data-message-id]')).toHaveLength(500)
    expect(mounted.container.querySelector('[data-message-id="600"]')).toBeNull()
    fireEvent.click(mounted.container.querySelector('.chat-jump')!)
    await waitFor(() => expect(mounted.container.querySelector('[data-message-id="600"]')).toBeTruthy())
    expect(document.querySelectorAll('[data-message-id]')).toHaveLength(50)
  }, 60_000)
  it('repairs already loaded history pages without resetting the oldest cursor on realtime updates', async () => {
    mocks.messages.mockImplementation((_id:string,before?:string)=>Promise.resolve(before ? {items:[message],nextCursor:null,hasMore:false} : {items:[{...message,id:'2',sequence:'2',body:'Mới nhất'}],nextCursor:'older',hasMore:true}))
    const mounted=mount();await screen.findByText('Mới nhất')
    fireEvent.click(screen.getByRole('button',{name:'Xem tin trước'}));await screen.findByText(message.body)
    mocks.revision=1;mounted.rerender(<MemoryRouter><ChatThread id="9" userId="3" /></MemoryRouter>)
    await waitFor(()=>expect(mocks.messages.mock.calls.filter(call=>call[1]==='older')).toHaveLength(2))
    expect(screen.getByText(message.body)).toBeTruthy();expect(screen.queryByRole('button',{name:'Xem tin trước'})).toBeNull()
  })
  it('does not refetch an unrelated conversation after a scoped realtime event', async () => {
    const mounted=mount();await screen.findByText(message.body)
    mocks.revision=1;mocks.changedConversations=new Set(['10'])
    mounted.rerender(<MemoryRouter><ChatThread id="9" userId="3" /></MemoryRouter>)
    expect(mocks.detail).toHaveBeenCalledTimes(1)
  })
  it('keeps historical scroll position and exposes an incoming-message indicator', async () => {
    const rendered=mount();await screen.findByText(message.body)
    const history=screen.getByLabelText('Lịch sử tin nhắn')
    Object.defineProperties(history,{scrollHeight:{configurable:true,value:400},clientHeight:{configurable:true,value:100}})
    history.scrollTop=0;fireEvent.scroll(history)
    mocks.messages.mockResolvedValue({items:[message,{...message,id:'2',sequence:'2',body:'Tin mới'}],nextCursor:null,hasMore:false})
    mocks.revision=1;rendered.rerender(<MemoryRouter><ChatThread id="9" userId="3" /></MemoryRouter>)
    await screen.findByText('Tin mới');await screen.findByRole('button',{name:'1 tin mới ↓'})
    expect(history.scrollTop).toBe(0)
    fireEvent.click(screen.getByRole('button',{name:'1 tin mới ↓'}));expect(history.scrollTop).toBe(400)
  })
  it('does not fetch or mark a hidden minimized conversation as read', () => {
    render(<MemoryRouter><ChatThread id="9" userId="3" active={false} /></MemoryRouter>)
    expect(mocks.detail).not.toHaveBeenCalled();expect(mocks.read).not.toHaveBeenCalled()
    expect(mocks.invoke).not.toHaveBeenCalledWith('WatchConversation','9')
  })
  it('coalesces realtime changes without cancelling the current authorized history read', async () => {
    let resolveHistory!: (value: {items: typeof message[]; nextCursor: null; hasMore: boolean}) => void
    mocks.messages.mockImplementationOnce(() => new Promise(resolve => { resolveHistory = resolve }))
    const rendered = mount()
    await waitFor(() => expect(mocks.messages).toHaveBeenCalledTimes(1))
    const signal = mocks.detail.mock.calls[0][1] as AbortSignal
    mocks.revision = 1
    rendered.rerender(<MemoryRouter><ChatThread id="9" userId="3" /></MemoryRouter>)
    mocks.revision = 2
    rendered.rerender(<MemoryRouter><ChatThread id="9" userId="3" /></MemoryRouter>)
    expect(signal.aborted).toBe(false)
    expect(mocks.detail).toHaveBeenCalledTimes(1)
    await act(async () => resolveHistory({items:[message],nextCursor:null,hasMore:false}))
    await waitFor(() => expect(mocks.detail).toHaveBeenCalledTimes(2))
    await screen.findByText(message.body)
    expect(signal.aborted).toBe(false)
  })
  it('retries a lost response using the identical UUID/body/reply and renders plain text safely', async () => {
    mocks.send.mockRejectedValueOnce(new Error('lost response')).mockResolvedValueOnce({ ...message, id: '2', senderId: '3', sequence: '2' })
    mount()
    await screen.findByText(message.body)
    expect(document.querySelector('script')).toBeNull()
    fireEvent.change(screen.getByLabelText('Tin nhắn'), { target: { value: 'Nội dung giữ nguyên' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Gửi lại' }))
    await waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(2))
    expect(mocks.send.mock.calls[0]).toEqual(mocks.send.mock.calls[1])
    expect(mocks.send.mock.calls[0][1].clientMessageId).toMatch(/^[0-9a-f-]{36}$/)
  })
  it('disables all mutations in a read-only room even with stale cached capabilities', async () => {
    mocks.detail.mockResolvedValue({ ...room, status: 'READ_ONLY', canSend: true })
    mount()
    await screen.findByText(message.body)
    expect((screen.getByLabelText('Tin nhắn') as HTMLTextAreaElement).disabled).toBe(true)
    expect(screen.queryByLabelText('Thêm thao tác với tin nhắn')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Trả lời tin nhắn' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Thả cảm xúc' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Sửa tin nhắn' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Thu hồi tin nhắn' })).toBeNull()
    expect(mocks.send).not.toHaveBeenCalled()
  })
  it('clears protected messages and drafts immediately on access revocation', async () => {
    mount()
    await screen.findByText(message.body)
    fireEvent.change(screen.getByLabelText('Tin nhắn'), { target: { value: 'Bản nháp riêng' } })
    const revoke = mocks.on.mock.calls.find(([event]) => event === 'AccessRevoked')![1]
    act(() => revoke({ conversationId: '9', schemaVersion: 1 }))
    expect(screen.queryByText(message.body)).toBeNull()
    expect((screen.getByLabelText('Tin nhắn') as HTMLTextAreaElement).value).toBe('')
    expect((screen.getByLabelText('Tin nhắn') as HTMLTextAreaElement).disabled).toBe(true)
  })
  it('does not retain content when authorized REST returns a hidden resource', async () => {
    mocks.detail.mockRejectedValue(new HttpError('hidden', 404))
    mount()
    await screen.findByRole('alert')
    expect(screen.queryByText(message.body)).toBeNull()
    expect(mocks.read).not.toHaveBeenCalled()
  })
  it('renders advisory notice inside the AI summary panel', async () => {
    mocks.aiSummary = vi.fn().mockResolvedValue({
      summary: 'Tóm tắt nội dung họp',
      decisions: ['Chốt thời hạn'],
      openQuestions: [],
      actionItems: [],
      generationStatus: 'COMPLETED',
      generatedAt: new Date().toISOString(),
    })
    mount()
    await screen.findByText(message.body)
    const askButton = screen.getByRole('button', { name: /Hỏi AI/ })
    fireEvent.click(askButton)
    await screen.findByText('Tóm tắt AI')
    expect(screen.getByRole('note').textContent).toContain('Phản hồi chỉ có giá trị tham khảo/tư vấn')
  })

  it('suggests smart replies from quickbar and inserts selected chip into composer without sending', async () => {
    mocks.aiAssist.mockResolvedValue({
      conversationId: '9',
      mode: 'SUGGEST_REPLIES',
      answer: 'Chọn một câu gợi ý phù hợp:',
      suggestions: ['Em đã nhận thông tin và sẽ cập nhật báo cáo trước 18h ạ.', 'Nhóm mình thống nhất chốt phương án này nhé.'],
      references: [],
      generatedAt: '2026-11-22T04:00:00Z',
      generationStatus: 'COMPLETED',
    })
    mount()
    await screen.findByText(message.body)
    fireEvent.click(screen.getByRole('button', { name: 'Gợi ý trả lời' }))
    const chip = await screen.findByRole('button', { name: 'Em đã nhận thông tin và sẽ cập nhật báo cáo trước 18h ạ.' })
    expect(mocks.aiAssist).toHaveBeenCalledWith('9', expect.objectContaining({ mode: 'SUGGEST_REPLIES' }))
    fireEvent.click(chip)
    expect((screen.getByRole('textbox', { name: 'Tin nhắn' }) as HTMLTextAreaElement).value).toBe('Em đã nhận thông tin và sẽ cập nhật báo cáo trước 18h ạ.')
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it('polishes a rough draft and answers grounded thread questions with citations', async () => {
    mocks.aiAssist
      .mockResolvedValueOnce({
        conversationId: '9',
        mode: 'POLISH_DRAFT',
        answer: '3 phiên bản viết lại lịch sự hơn:',
        suggestions: ['Thầy ơi, em xin phép cập nhật lại phần đặc tả trước tối nay ạ.'],
        references: [],
        generatedAt: '2026-11-22T04:00:00Z',
        generationStatus: 'COMPLETED',
      })
      .mockResolvedValueOnce({
        conversationId: '9',
        mode: 'ASK_THREAD',
        answer: 'Nhóm đã thống nhất chốt API trong tuần này.',
        suggestions: [],
        references: [{ messageId: '1', senderName: 'Người hướng dẫn', excerpt: 'Chốt API trong tuần này' }],
        generatedAt: '2026-11-22T04:00:00Z',
        generationStatus: 'COMPLETED',
      })
    mount()
    await screen.findByText(message.body)
    const input = screen.getByRole('textbox', { name: 'Tin nhắn' })
    fireEvent.change(input, { target: { value: 'toi nay em nop nha thay' } })
    fireEvent.click(screen.getByRole('button', { name: 'Viết lịch sự' }))
    const polished = await screen.findByRole('button', { name: 'Thầy ơi, em xin phép cập nhật lại phần đặc tả trước tối nay ạ.' })
    expect(mocks.aiAssist).toHaveBeenCalledWith('9', expect.objectContaining({ mode: 'POLISH_DRAFT', draftText: 'toi nay em nop nha thay' }))
    fireEvent.click(polished)
    expect((input as HTMLTextAreaElement).value).toBe('Thầy ơi, em xin phép cập nhật lại phần đặc tả trước tối nay ạ.')

    fireEvent.click(screen.getByRole('button', { name: 'Hỏi đoạn chat' }))
    const askInput = await screen.findByLabelText('Hỏi AI về cuộc trò chuyện')
    fireEvent.change(askInput, { target: { value: 'Nhóm đã chốt gì?' } })
    fireEvent.click(screen.getByRole('button', { name: 'Hỏi' }))
    expect(await screen.findByText('Nhóm đã thống nhất chốt API trong tuần này.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Xem tin gốc' })).toBeTruthy()
  })

  it('routes Discipline Mentor task card clicks from /messages/:id to /mentor/projects/:pid/majors/:mid/tasks (T12)', async () => {
    function LocationProbe() {
      const loc = useLocation()
      return <output aria-label="chat-nav-dest">{`${loc.pathname}${loc.search}`}</output>
    }
    mocks.detail.mockResolvedValue({ ...room, projectId: '42' })
    mocks.messages.mockResolvedValue({
      items: [{
        ...message,
        links: [{ linkType: 'TASK', targetId: 77, targetCode: 'TASK-77', targetLabel: 'Kiểm thử API', liveStatus: 'IN_PROGRESS' }],
      }],
      nextCursor: null,
      hasMore: false,
    })
    mocks.loadOwnAssignments.mockResolvedValue([
      { id: 10, projectId: 42, isPrimary: false, assignmentType: 'DISCIPLINE_MENTOR', majorId: 3, endedAt: null },
    ])
    const lecturerAuth = {
      session: { user: { id: 8, roles: ['LECTURER'] } },
    } as unknown as AuthSessionContextValue

    render(
      <MemoryRouter initialEntries={['/messages/9']}>
        <AuthSessionContext.Provider value={lecturerAuth}>
          <ChatThread id="9" userId="8" />
          <LocationProbe />
        </AuthSessionContext.Provider>
      </MemoryRouter>,
    )

    const taskBtn = await screen.findByRole('button', { name: /TASK-77/ })
    await waitFor(() => expect(mocks.loadOwnAssignments).toHaveBeenCalledWith({ status: 'ACTIVE' }))
    fireEvent.click(taskBtn)
    expect(screen.getByLabelText('chat-nav-dest').textContent).toBe('/mentor/projects/42/majors/3/tasks?taskDetail=77')
  })
})
