export interface TagRule {
  id: string
  name: string
  description: string
  highlight?: boolean
}

export interface UnreadEmail {
  id: string
  threadId?: string
  subject: string
  summary: string
  senderName: string
  senderEmail: string
  issued: string
  link: string
  isUnread?: boolean
}

export interface TriageResult {
  id: string
  tagIds: string[]
  scores: Record<string, number>
  urgencyScore: number
  highlighted: boolean
  sortedAt: number
}

export interface TriageState {
  unread: UnreadEmail[]
  triageById: Record<string, TriageResult>
  tags: TagRule[]
  gmailLabels: string[]
  page: number
  source: "atom" | "gmail"
  syncedAt: number | null
  syncing: boolean
  sorting: boolean
  error: string | null
  totalUnreadCount: number
}

export type BackgroundRequest =
  | { type: "state:get" }
  | { type: "inbox:sync" }
  | { type: "inbox:sort"; forceAll?: boolean }
  | { type: "inbox:page"; page: number }
  | { type: "labels:fetch" }
  | { type: "email:open"; messageId: string }
  | { type: "email:mark_read"; messageIds: string[] }
  | { type: "email:move_to_label"; messageIds: string[]; labelName: string }
  | { type: "tags:save"; tags: TagRule[]; resort?: boolean }
  | { type: "gmail:sync_payload"; hash: string; text: string }
  | { type: "gmail:rows_read"; ids: string[] }

export interface BackgroundResponse {
  state?: TriageState
  error?: string
}
