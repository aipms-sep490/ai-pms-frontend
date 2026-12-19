import { httpGet, httpGetBlob, httpPost, httpPostForm, httpPut, httpPatch, httpDelete } from '../../services/http/http-client'

export interface ChatPage<T> { items: T[]; nextCursor: string | null; hasMore: boolean }
export interface ChatPerson { userId: string; fullName: string; lastReadSequence: string | null }
/** File shared into a message. Reuses the project file store (FileParentType 'CHAT_MESSAGE'). */
export interface ChatAttachment { id: string; fileName: string; contentType: string; sizeBytes: number; sha256: string }
/** One emoji aggregate on a message. `reactedByMe` lets the UI render the current user's own reaction. */
export interface ChatReaction { emoji: string; count: number; reactedByMe: boolean }
export interface ChatMessageLink {
  id: number
  linkType: 'TASK' | 'DECISION' | 'TASK_EVIDENCE' | string
  targetId: number
  secondaryTaskId: number | null
  targetLabel: string | null
  liveStatus: string | null
  targetCode: string | null
}
export interface PromoteMessageToTaskRequest {
  title: string
  milestoneId: number
  description?: string | null
  sprintId?: number | null
  assigneeUserIds?: number[]
  priority?: string | null
  dueAt?: string | null
  pinWeeklyFocus?: boolean
  weekStartDate?: string | null
  disciplines?: Array<{ majorId: number; role: 'PRIMARY' | 'SUPPORTING' }> | null
  labels?: string[] | null
}
export interface PromoteMessageToDecisionRequest {
  title: string
  content?: string | null
}
export interface PromoteMessageToEvidenceRequest {
  attachmentId: string
  taskId: number
}
export interface ProjectDecisionSummary {
  id: number
  sourceType: 'MEETING' | 'CHAT' | 'MANUAL' | string
  meetingId: number | null
  sourceConversationId: number | null
  sourceMessageId: number | null
  title: string
  content: string
  decidedBy: number
  decidedByName: string
  decidedAt: string
}
export interface ChatMessage {
  id: string; conversationId: string; sequence: string; senderId: string; senderName: string
  clientMessageId: string; body: string | null; createdAt: string; editedAt: string | null
  recalledAt: string | null; concurrencyToken: string
  reply: { id: string; body: string | null; unavailable: boolean } | null
  canEdit: boolean; canRecall: boolean
  /** Optional until the backend ships them; absent renders as a plain text message. */
  attachments?: ChatAttachment[]; reactions?: ChatReaction[]; links?: ChatMessageLink[]
}
export interface ChatConversation {
  id: string; kind: string; title: string; status: string; teamId: string | null; projectId: string | null
  sequence: string; version: string; updatedAt: string; unreadCount: number
  lastMessage: ChatMessage | null; canSend: boolean
  /** Caller's own mute preference; null/absent means notifications are on. */
  mutedUntil?: string | null
}
export interface SendMessage { clientMessageId: string; body: string | null; replyToMessageId?: string; attachmentIds?: string[] }
export interface ChatAiActionItem { title: string; ownerName?: string | null; dueAt?: string | null; sourceMessageId?: string | null }
export interface ChatAiSuggestedMeeting { title: string; description?: string | null; suggestedTimeNote?: string | null; sourceMessageId?: string | null }
export interface ChatAiSummary {
  summary: string; decisions: string[]; openQuestions: string[]; actionItems: ChatAiActionItem[]
  generatedAt: string; generationStatus?: string
  blockers?: string[]; smartReplies?: string[]; suggestedMeeting?: ChatAiSuggestedMeeting | null
}
export type ChatAiAssistMode = 'SUGGEST_REPLIES' | 'POLISH_DRAFT' | 'ASK_THREAD'
export interface ChatAiAssistRequest { mode: ChatAiAssistMode; query?: string; draftText?: string; tone?: string; messageCount?: number }
export interface ChatAiReference { messageId: string; senderName: string; excerpt: string }
export interface ChatAiAssistResult {
  conversationId: string; mode: ChatAiAssistMode; answer: string; suggestions: string[]
  references: ChatAiReference[]; generatedAt: string; generationStatus: string
}
const root = '/v1/chat'
const query = (values: Record<string, string | undefined>) => {
  const p = new URLSearchParams()
  for (const [key, value] of Object.entries(values)) if (value) p.set(key, value)
  return `?${p.toString()}`
}
export const chatApi = {
  inbox: (cursor?: string, signal?: AbortSignal) => httpGet<ChatPage<ChatConversation>>(`${root}/conversations${query({ cursor })}`, signal),
  recipients: (search: string, cursor?: string, signal?: AbortSignal) => httpGet<ChatPage<ChatPerson>>(`${root}/recipients${query({ search, cursor })}`, signal),
  direct: (recipientUserId: string) => httpPost<ChatConversation>(`${root}/conversations/direct`, { recipientUserId }),
  group: (kind: 'teams' | 'projects', id: string) => httpPost<ChatConversation>(`${root}/${kind}/${encodeURIComponent(id)}/conversation`),
  detail: (id: string, signal?: AbortSignal) => httpGet<ChatConversation>(`${root}/conversations/${id}`, signal),
  members: (id: string, cursor?: string, signal?: AbortSignal) => httpGet<ChatPage<ChatPerson>>(`${root}/conversations/${id}/members${query({ cursor })}`, signal),
  messages: (id: string, before?: string, signal?: AbortSignal) => httpGet<ChatPage<ChatMessage>>(`${root}/conversations/${id}/messages${query({ before })}`, signal),
  send: (id: string, body: SendMessage) => httpPost<ChatMessage>(`${root}/conversations/${id}/messages`, body),
  edit: (id: string, message: ChatMessage, body: string) => httpPatch<ChatMessage>(`${root}/conversations/${id}/messages/${message.id}`, { body, concurrencyToken: message.concurrencyToken }),
  recall: (id: string, message: ChatMessage) => httpPost<ChatMessage>(`${root}/conversations/${id}/messages/${message.id}/recall`, { concurrencyToken: message.concurrencyToken }),
  read: (id: string, messageId: string) => httpPut<void>(`${root}/conversations/${id}/read`, { messageId }),
  // BE-N09 · verified against AIPMS.Api ChatController + ChatContracts.
  uploadAttachment: (id: string, file: File) => { const form = new FormData(); form.append('File', file); return httpPostForm<ChatAttachment>(`${root}/conversations/${id}/uploads`, form) },
  downloadAttachment: (conversationId: string, messageId: string, attachmentId: string, signal?: AbortSignal) =>
    httpGetBlob(`${root}/conversations/${conversationId}/messages/${messageId}/attachments/${attachmentId}/download`, { signal }),
  react: (id: string, messageId: string, emoji: string) => httpPut<ChatMessage>(`${root}/conversations/${id}/messages/${messageId}/reactions`, { emoji }),
  unreact: (id: string, messageId: string, emoji: string) => httpDelete<ChatMessage>(`${root}/conversations/${id}/messages/${messageId}/reactions${query({ emoji })}`),
  mute: (id: string, mutedUntil: string | null) => httpPut<ChatConversation>(`${root}/conversations/${id}/mute`, { mutedUntil }),
  aiSummary: (id: string, messageCount?: number) => httpPost<ChatAiSummary>(`${root}/conversations/${id}/ai/summary`, messageCount ? { messageCount } : {}),
  aiAssist: (id: string, body: ChatAiAssistRequest) => httpPost<ChatAiAssistResult>(`${root}/conversations/${id}/ai/assist`, body),
  promoteTask: (conversationId: string, messageId: string, body: PromoteMessageToTaskRequest) =>
    httpPost<ChatMessageLink, PromoteMessageToTaskRequest>(`${root}/conversations/${conversationId}/messages/${messageId}/promote-task`, body),
  promoteDecision: (conversationId: string, messageId: string, body: PromoteMessageToDecisionRequest) =>
    httpPost<ChatMessageLink, PromoteMessageToDecisionRequest>(`${root}/conversations/${conversationId}/messages/${messageId}/promote-decision`, body),
  promoteEvidence: (conversationId: string, messageId: string, body: PromoteMessageToEvidenceRequest) =>
    httpPost<ChatMessageLink, PromoteMessageToEvidenceRequest>(`${root}/conversations/${conversationId}/messages/${messageId}/promote-evidence`, body),
  projectDecisions: (projectId: number | string, signal?: AbortSignal) =>
    httpGet<ProjectDecisionSummary[]>(`/projects/${projectId}/decisions`, signal),
}

export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const rows = new Map(current.map(message => [message.id, message]))
  for (const message of incoming) rows.set(message.id, message)
  return [...rows.values()].sort((a, b) => BigInt(a.sequence) < BigInt(b.sequence) ? -1 : BigInt(a.sequence) > BigInt(b.sequence) ? 1 : 0)
}
