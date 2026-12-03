const UNREAD_SEARCH_HASH = "#search/in%3Ainbox+is%3Aunread"

interface MarkReadTarget {
  id: string
  threadId?: string
}

export default defineContentScript({
  matches: ["https://mail.google.com/*"],
  runAt: "document_start",
  main() {
    const win = window as Window & { __inboxTriageBridgeLoaded?: boolean }
    if (win.__inboxTriageBridgeLoaded) return
    win.__inboxTriageBridgeLoaded = true

    window.addEventListener("message", (event) => {
      if (event.source !== window) return
      if (event.data?.source !== "inbox-triage-net") return
      if (typeof event.data.text !== "string") return

      void browser.runtime
        .sendMessage({
          type: "gmail:sync_payload",
          hash:
            typeof event.data.hash === "string" ? event.data.hash : "#inbox",
          text: event.data.text
        })
        .catch(() => undefined)
    })

    browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type === "gmail:paginate") {
        const direction =
          message.direction === "newer"
            ? "newer"
            : message.direction === "load_page1"
              ? "load_page1"
              : "older"
        void paginateGmail(direction).then(sendResponse)
        return true
      }

      if (message?.type === "gmail:mark_read") {
        const targets: MarkReadTarget[] = Array.isArray(message.targets)
          ? message.targets.filter(
              (t: unknown): t is MarkReadTarget =>
                Boolean(t) &&
                typeof t === "object" &&
                typeof (t as MarkReadTarget).id === "string"
            )
          : []
        void markEmailsAsRead(targets).then(sendResponse)
        return true
      }

      return false
    })
  }
})

async function markEmailsAsRead(targets: MarkReadTarget[]): Promise<{
  ok: boolean
  markedIds: string[]
  error?: string
}> {
  if (targets.length === 0) {
    return { ok: true, markedIds: [] }
  }

  // Always return to the list view first if Gmail is currently showing a thread detail page
  if (isOnDetailView()) {
    returnToListView()
    await waitUntilListViewReady(2500)
  }

  const rows = getVisibleRows()
  if (rows.length === 0) {
    return {
      ok: false,
      markedIds: [],
      error: "Could not return to Gmail list view."
    }
  }

  // Map every alias (messageId + threadId) back to the canonical email ID in our side panel
  const aliasToCanonical = new Map<string, string>()
  for (const t of targets) {
    const idNorm = normalizeId(t.id)
    if (idNorm) aliasToCanonical.set(idNorm, t.id)
    if (t.threadId) {
      const thNorm = normalizeId(t.threadId)
      if (thNorm) aliasToCanonical.set(thNorm, t.id)
    }
  }

  const unreadMatches: Array<{ canonicalId: string; row: HTMLElement }> = []
  const alreadyReadIds: string[] = []
  const seenCanonical = new Set<string>()

  for (const row of rows) {
    const canonicalId = findMatchingCanonicalId(row, aliasToCanonical)
    if (!canonicalId || seenCanonical.has(canonicalId)) continue
    seenCanonical.add(canonicalId)

    // In Gmail DOM, tr.zA.zE = unread, tr.zA.yO = already read
    const isRowUnread =
      row.classList.contains("zE") || !row.classList.contains("yO")
    if (isRowUnread) {
      unreadMatches.push({ canonicalId, row })
    } else {
      alreadyReadIds.push(canonicalId)
    }
  }

  // If all matched rows are already read in Gmail (e.g. just opened in detail view), we're done
  if (unreadMatches.length === 0 && alreadyReadIds.length > 0) {
    return { ok: true, markedIds: alreadyReadIds }
  }

  if (unreadMatches.length === 0) {
    return {
      ok: false,
      markedIds: [],
      error: "Matching emails are not visible in Gmail's current list view."
    }
  }

  // Clear any previously checked rows
  for (const row of rows) {
    const cb = row.querySelector<HTMLElement>('[role="checkbox"]')
    if (cb && cb.getAttribute("aria-checked") === "true") {
      triggerClick(cb)
    }
  }

  // Select only the unread matched rows
  const selectedIds: string[] = []
  for (const { canonicalId, row } of unreadMatches) {
    const cb = row.querySelector<HTMLElement>('[role="checkbox"]')
    if (!cb) continue
    if (cb.getAttribute("aria-checked") !== "true") {
      triggerClick(cb)
    }
    selectedIds.push(canonicalId)
  }

  if (selectedIds.length === 0) {
    return {
      ok: false,
      markedIds: [],
      error: "Could not select email rows in Gmail."
    }
  }

  const markReadBtn = await waitForMarkReadButton(1500)
  if (!markReadBtn) {
    return {
      ok: false,
      markedIds: [],
      error: "Could not find Gmail's Mark as read button."
    }
  }

  triggerClick(markReadBtn)
  return { ok: true, markedIds: [...selectedIds, ...alreadyReadIds] }
}

function isOnDetailView(): boolean {
  const hashPath = (window.location.hash || "").split("?")[0]
  if (/\/[0-9a-zA-Z]{16,}$/.test(hashPath)) return true
  return Boolean(findBackButton())
}

function findBackButton(): HTMLElement | null {
  const backSelectors = [
    '[role="button"][aria-label^="Back to"]',
    '[role="button"][data-tooltip^="Back to"]',
    '[aria-label^="Back to"]',
    '[aria-label^="返回"]'
  ]
  for (const selector of backSelectors) {
    const el = Array.from(document.querySelectorAll<HTMLElement>(selector)).find(
      isVisible
    )
    if (el) return el
  }
  return null
}

function returnToListView(): void {
  const backBtn = findBackButton()
  if (backBtn) {
    triggerClick(backBtn)
    return
  }
  const hashPath = (window.location.hash || "").split("?")[0]
  const stripped = hashPath.replace(/\/[0-9a-zA-Z]{16,}$/, "")
  if (stripped && stripped !== hashPath) {
    window.location.hash = stripped
    return
  }
  window.history.back()
}

async function waitUntilListViewReady(timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (!isOnDetailView() && getVisibleRows().length > 0) {
      await new Promise((r) => setTimeout(r, 80))
      return
    }
    await new Promise((r) => setTimeout(r, 100))
  }
}

function getVisibleRows(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>("tr.zA")).filter(
    isVisible
  )
}

function findMatchingCanonicalId(
  row: HTMLElement,
  aliasToCanonical: Map<string, string>
): string | null {
  const candidates = new Set<string>()

  const inspectEl = (el: HTMLElement) => {
    const attrs = [
      el.dataset.legacyThreadId,
      el.dataset.legacyLastMessageId,
      el.dataset.threadId,
      el.dataset.messageId
    ]
    for (const raw of attrs) {
      if (!raw) continue
      const normalized = normalizeId(raw)
      if (normalized) candidates.add(normalized)
    }
  }

  inspectEl(row)
  row
    .querySelectorAll<HTMLElement>(
      "[data-legacy-thread-id], [data-legacy-last-message-id], [data-thread-id], [data-message-id]"
    )
    .forEach(inspectEl)

  for (const id of candidates) {
    const canonical = aliasToCanonical.get(id)
    if (canonical) return canonical
  }
  return null
}

function normalizeId(raw: string): string {
  const cleaned = raw
    .replace(/^#/, "")
    .replace(/^(?:thread|msg)-[af]:/i, "")
    .trim()
  if (/^[0-9a-f]{16}$/i.test(cleaned)) return cleaned.toLowerCase()
  if (/^\d+$/.test(cleaned)) {
    try {
      return BigInt(cleaned).toString(16)
    } catch {
      return ""
    }
  }
  return ""
}

async function waitForMarkReadButton(
  timeoutMs: number
): Promise<HTMLElement | null> {
  const selectors = [
    '[role="button"][aria-label="Mark as read"]',
    '[role="button"][data-tooltip="Mark as read"]',
    '[aria-label="Mark as read"]',
    '[aria-label="标为已读"]'
  ]
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    for (const selector of selectors) {
      const el = Array.from(
        document.querySelectorAll<HTMLElement>(selector)
      ).find((node) => isVisible(node) && !node.closest("tr.zA"))
      if (el) return el
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  return null
}

async function paginateGmail(
  direction: "older" | "newer" | "load_page1"
): Promise<{
  ok: boolean
  landedOnPage1?: boolean
  error?: string
}> {
  if (direction === "load_page1") {
    window.location.hash = UNREAD_SEARCH_HASH
    await waitForPagerButton("older", 2500)
    return { ok: true, landedOnPage1: true }
  }

  const button = findPagerButton(direction)

  if (!button) {
    window.location.hash = UNREAD_SEARCH_HASH
    await waitForPagerButton("older", 2500)
    return { ok: true, landedOnPage1: true }
  }

  if (button.getAttribute("aria-disabled") === "true") {
    return {
      ok: false,
      error:
        direction === "older"
          ? "Already on the last page."
          : "Already on the first page."
    }
  }

  triggerClick(button)
  return { ok: true }
}

async function waitForPagerButton(
  direction: "older" | "newer",
  timeoutMs: number
): Promise<HTMLElement | null> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const btn = findPagerButton(direction)
    if (btn) return btn
    await new Promise((r) => setTimeout(r, 120))
  }
  return null
}

function findPagerButton(direction: "older" | "newer"): HTMLElement | null {
  const selectors =
    direction === "older"
      ? [
          '[role="button"][aria-label="Older"]',
          '[role="button"][data-tooltip="Older"]',
          '[aria-label="Older"]',
          '[aria-label="较旧"]',
          '[aria-label="较早"]'
        ]
      : [
          '[role="button"][aria-label="Newer"]',
          '[role="button"][data-tooltip="Newer"]',
          '[aria-label="Newer"]',
          '[aria-label="较新"]'
        ]

  for (const selector of selectors) {
    const el = Array.from(document.querySelectorAll<HTMLElement>(selector)).find(
      isVisible
    )
    if (el) return el
  }
  return null
}

function triggerClick(el: HTMLElement): void {
  el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
  el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }))
  el.click()
}

function isVisible(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0
}
