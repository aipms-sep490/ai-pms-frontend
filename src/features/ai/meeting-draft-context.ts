import { createContext } from 'react'
import type { AssistantMeetingDraft } from './academic-ai-api'

export interface MeetingEdits {
  title: string
  notes: string
  start: string
  end: string
  meeting: AssistantMeetingDraft
}

// Shared only by the signed-in layout. Never persist meeting details to browser storage.
export const MeetingDraftContext = createContext<Map<string, MeetingEdits> | null>(null)
