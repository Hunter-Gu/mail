export interface TagRule {
  id: string
  name: string
  description: string
  highlight?: boolean
}

export interface UnreadEmail {
  id: string
  subject: string
  summary: string
  senderName: string
  senderEmail: string
  issued: string
  link: string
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
  | { type: "email:open"; messageId: string }
  | { type: "tags:save"; tags: TagRule[]; resort?: boolean }

export interface BackgroundResponse {
  state?: TriageState
  error?: string
}
