const UNREAD_SEARCH_HASH = "#search/in%3Ainbox+is%3Aunread"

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

    installReadRowObserver()

    browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type !== "gmail:paginate") return false

      const direction =
        message.direction === "newer"
          ? "newer"
          : message.direction === "load_page1"
            ? "load_page1"
            : "older"
      void paginateGmail(direction).then(sendResponse)
      return true
    })
  }
})

function installReadRowObserver(): void {
  const pendingReadIds = new Set<string>()
  let flushTimer: number | null = null

  const scheduleFlush = () => {
    if (flushTimer !== null) return
    flushTimer = window.setTimeout(() => {
      flushTimer = null
      if (pendingReadIds.size === 0) return
      const ids = Array.from(pendingReadIds)
      pendingReadIds.clear()
      void browser.runtime
        .sendMessage({ type: "gmail:rows_read", ids })
        .catch(() => undefined)
    }, 250)
  }

  const start = () => {
    if (!document.body) return
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type !== "attributes" || m.attributeName !== "class") continue
        const target = m.target
        if (!(target instanceof HTMLElement)) continue
        if (!target.matches("tr.zA")) continue

        const oldClass = m.oldValue ?? ""
        const wasUnread = /\bzE\b/.test(oldClass)
        const isNowRead =
          target.classList.contains("yO") && !target.classList.contains("zE")

        if (wasUnread && isNowRead) {
          for (const id of extractRowIds(target)) {
            pendingReadIds.add(id)
          }
          scheduleFlush()
        }
      }
    })

    observer.observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ["class"],
      attributeOldValue: true
    })
  }

  if (document.body) {
    start()
  } else {
    document.addEventListener("DOMContentLoaded", start, { once: true })
  }
}

function extractRowIds(row: HTMLElement): string[] {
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

  return Array.from(candidates)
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

  button.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
  button.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }))
  button.click()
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

function isVisible(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0
}
