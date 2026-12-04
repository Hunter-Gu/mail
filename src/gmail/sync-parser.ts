import type { UnreadEmail } from "../types"

export interface ParsedSyncPage {
  emails: UnreadEmail[]
}

export function parseSyncBvResponse(rawText: string): UnreadEmail[] {
  const cleaned = rawText.trim().replace(/^\)\]\}'\s*/, "").trim()
  if (!cleaned) return []

  let parsed: unknown
  try {
    parsed = JSON.parse(cleaned)
  } catch {
    return []
  }

  const byId = new Map<string, UnreadEmail>()
  visitThreads(parsed, byId)

  return Array.from(byId.values()).sort((a, b) => {
    const ta = Date.parse(a.issued) || 0
    const tb = Date.parse(b.issued) || 0
    return tb - ta
  })
}

export function parsePageNumberFromHash(hash: string): number {
  const match = hash.match(/\/p(\d+)(?:[/?#]|$)/i)
  if (!match) return 1
  const n = Number.parseInt(match[1], 10)
  return Number.isFinite(n) && n >= 1 ? n : 1
}

function visitThreads(node: unknown, out: Map<string, UnreadEmail>): void {
  if (!Array.isArray(node)) return

  if (isThreadTuple(node)) {
    const email = extractThreadEmail(node)
    if (email && !out.has(email.id)) {
      out.set(email.id, email)
    }
    return
  }

  for (const child of node) {
    if (Array.isArray(child)) {
      visitThreads(child, out)
    }
  }
}

function isThreadTuple(arr: unknown[]): boolean {
  return (
    arr.length >= 5 &&
    typeof arr[0] === "string" &&
    typeof arr[1] === "string" &&
    typeof arr[2] === "number" &&
    typeof arr[3] === "string" &&
    /^thread-[af]:/i.test(arr[3]) &&
    Array.isArray(arr[4])
  )
}

function extractThreadEmail(thread: unknown[]): UnreadEmail | null {
  const subject = cleanText(String(thread[0] ?? "")) || "(No subject)"
  const threadSnippet = cleanText(String(thread[1] ?? ""))
  const threadTs = typeof thread[2] === "number" ? thread[2] : 0
  const threadId = normalizeGmailId(String(thread[3] ?? ""))

  const messages = Array.isArray(thread[4]) ? thread[4] : []
  const lastMsg = findBestMessage(messages)

  const msgId = lastMsg ? normalizeGmailId(String(lastMsg[0] ?? "")) : ""
  const id = msgId || threadId
  if (!id) return null

  const senderTuple = lastMsg && Array.isArray(lastMsg[1]) ? lastMsg[1] : []
  const senderEmail =
    typeof senderTuple[1] === "string" ? senderTuple[1].trim() : ""
  const senderName =
    (typeof senderTuple[2] === "string" && senderTuple[2].trim()) ||
    senderEmail ||
    "Unknown"

  const msgTs =
    lastMsg && typeof lastMsg[6] === "number" ? lastMsg[6] : threadTs
  const msgSnippet =
    lastMsg && typeof lastMsg[9] === "string" ? cleanText(lastMsg[9]) : ""

  const labels = lastMsg && Array.isArray(lastMsg[10]) ? lastMsg[10] : []
  const isUnread = labels.includes("^u")

  return {
    id,
    threadId: threadId || id,
    subject,
    summary: msgSnippet || threadSnippet,
    senderName,
    senderEmail,
    issued: msgTs > 0 ? new Date(msgTs).toISOString() : "",
    link: `https://mail.google.com/mail/u/0/#inbox/${id}`,
    isUnread
  }
}

function findBestMessage(messages: unknown[]): unknown[] | null {
  let fallback: unknown[] | null = null
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i]
    if (!Array.isArray(msg)) continue
    if (!fallback) fallback = msg
    if (Array.isArray(msg[10]) && msg[10].includes("^u")) {
      return msg
    }
  }
  return fallback
}

export function normalizeGmailId(raw: string): string {
  const stripped = raw.replace(/^(?:thread|msg)-[af]:/i, "").trim()
  if (/^[0-9a-f]{16}$/i.test(stripped)) {
    return stripped.toLowerCase()
  }
  if (/^\d+$/.test(stripped)) {
    try {
      return BigInt(stripped).toString(16)
    } catch {
      return ""
    }
  }
  return ""
}

function cleanText(value: string): string {
  return value
    .replace(/[\u034f\u200b-\u200f\u202a-\u202e\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim()
}
