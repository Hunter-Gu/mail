import { getGmailIk } from "./content"

const GMAIL_HOME_URL = "https://mail.google.com/mail/u/0/"

export interface GmailActionTarget {
  id: string
  threadId?: string
}

interface SjrMutation {
  actionCode: number
  threadId: string
  messageId: string
  addLabels?: string[]
  removeLabels?: string[]
}

let cachedAt: string | null = null

export async function getGmailActionToken(): Promise<string | null> {
  try {
    const cookie = await browser.cookies.get({
      url: "https://mail.google.com/mail/u/0/",
      name: "GMAIL_AT"
    })
    if (cookie?.value) {
      cachedAt = cookie.value
      return cachedAt
    }

    const all = await browser.cookies.getAll({
      domain: "mail.google.com",
      name: "GMAIL_AT"
    })
    if (all[0]?.value) {
      cachedAt = all[0].value
      return cachedAt
    }
  } catch {
    // Fallback to bootstrap HTML below
  }

  if (cachedAt) return cachedAt

  const response = await fetch(GMAIL_HOME_URL, {
    credentials: "include",
    cache: "no-store"
  })
  if (!response.ok) return null

  const html = await response.text()
  const match =
    html.match(/GM_ACTION_TOKEN\s*=\s*["']([^"']+)["']/) ||
    html.match(/"at":"([^"]+)"/)
  if (match?.[1]) {
    cachedAt = match[1]
    return cachedAt
  }
  return null
}

export async function markEmailsReadApi(
  targets: GmailActionTarget[]
): Promise<void> {
  if (targets.length === 0) return

  const mutations: SjrMutation[] = targets.map((t) => ({
    actionCode: 1, // Mark as read
    threadId: t.threadId || t.id,
    messageId: t.id
  }))

  await sendSjrBatch(mutations)
}

export async function moveEmailsToLabelApi(
  targets: GmailActionTarget[],
  labelName: string
): Promise<void> {
  if (targets.length === 0 || !labelName.trim()) return
  const cleanLabel = labelName.trim()

  const mutations: SjrMutation[] = []
  for (const t of targets) {
    const threadId = t.threadId || t.id
    // 1. Apply custom label (actionCode = 4)
    mutations.push({
      actionCode: 4,
      threadId,
      messageId: t.id,
      addLabels: [cleanLabel],
      removeLabels: []
    })
    // 2. Archive out of Inbox (actionCode = 3)
    mutations.push({
      actionCode: 3,
      threadId,
      messageId: t.id
    })
  }

  await sendSjrBatch(mutations)
}

export function buildSjrPayload(
  mutations: SjrMutation[],
  ik: string
): unknown[] {
  const ops: unknown[] = mutations.map((m) => [
    null,
    null,
    null,
    [
      null,
      m.actionCode,
      m.threadId,
      m.messageId,
      "l:all",
      m.addLabels ?? [],
      m.removeLabels ?? [],
      null
    ]
  ])

  ops.push([null, null, null, null, null, null, [null, true, false]])

  return [null, ops, 2, null, null, null, ik]
}

async function sendSjrBatch(mutations: SjrMutation[]): Promise<void> {
  const [ik, at] = await Promise.all([getGmailIk(), getGmailActionToken()])
  if (!ik || !at) {
    throw new Error(
      `Could not read Gmail session tokens (ik=${Boolean(ik)}, at=${Boolean(at)}). Make sure you are signed in to Gmail.`
    )
  }

  const payload = buildSjrPayload(mutations, ik)
  const url = `${GMAIL_HOME_URL}s/?v=or&ik=${encodeURIComponent(ik)}&at=${encodeURIComponent(at)}&subui=chrome&hl=en&ts=${Date.now()}`

  const response = await fetch(url, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: `s_jr=${encodeURIComponent(JSON.stringify(payload))}`
  })

  if (!response.ok) {
    cachedAt = null
    throw new Error(`Gmail action API failed (${response.status}).`)
  }
}
