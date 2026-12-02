const UNREAD_SEARCH_HASH = "#search/in%3Ainbox+is%3Aunread"

export default defineContentScript({
  matches: ["https://mail.google.com/*"],
  runAt: "document_start",
  main() {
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

async function paginateGmail(
  direction: "older" | "newer" | "load_page1"
): Promise<{
  ok: boolean
  landedOnPage1?: boolean
  error?: string
}> {
  // Explicitly open the standard 50-per-page unread list on Page 1 (never skips 21-50)
  if (direction === "load_page1") {
    window.location.hash = UNREAD_SEARCH_HASH
    const ready = await waitForPagerButton("older", 2500)
    return ready
      ? { ok: true, landedOnPage1: true }
      : { ok: true, landedOnPage1: true }
  }

  let button = findPagerButton(direction)

  // If on Priority Inbox / Unread First or a thread detail view (no Older/Newer buttons),
  // switch to the standard 50/page unread search list at Page 1 first so 21-50 are not skipped.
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
