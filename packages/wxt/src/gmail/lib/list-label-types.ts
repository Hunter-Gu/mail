import type { GmailMessage } from "agent"

export type GmailActionLog = (message: string) => void

export type BulkLabelActionReport = {
  success: boolean
  updatedIds: string[]
  messages: GmailMessage[]
  failed: Array<{ id: string; error: string }>
  clicked: string[]
  missing: string[]
  selectedIds: string[]
  logs: string[]
  visibleActionCandidates: string[]
}
