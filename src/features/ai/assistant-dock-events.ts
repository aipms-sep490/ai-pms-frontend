export const assistantOpenEvent = 'aipms:assistant-open'
export const assistantToggleEvent = 'aipms:assistant-toggle'
export const floatingPanelEvent = 'aipms:floating-panel-open'
export const chatDockExpandedEvent = 'aipms:chat-dock-expanded'
export const chatDockStateRequestEvent = 'aipms:chat-dock-state-request'
export const chatDockOpenEvent = 'aipms:chat-dock-open'
export const chatDockToggleEvent = 'aipms:chat-dock-toggle'

export function openAssistant() {
  window.dispatchEvent(new Event(assistantOpenEvent))
}

export function toggleAssistant() {
  window.dispatchEvent(new Event(assistantToggleEvent))
}

export function openChatDock() {
  window.dispatchEvent(new Event(chatDockOpenEvent))
}

export function toggleChatDock() {
  window.dispatchEvent(new Event(chatDockToggleEvent))
}
