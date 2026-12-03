import { triageEmailsBatch } from "../src/ai/triage"
import {
  markEmailsReadApi,
  moveEmailsToLabelApi
} from "../src/gmail/actions"
import { fetchUnreadAtomFeed } from "../src/gmail/atom"
import { fetchEmailBodyText, getGmailIk } from "../src/gmail/content"
import { fetchGmailLabels } from "../src/gmail/labels"
import {
  parsePageNumberFromHash,
  parseSyncBvResponse
} from "../src/gmail/sync-parser"
import { DEFAULT_TAGS, loadCache, saveCache } from "../src/storage/cache"
import type {
  BackgroundRequest,
  BackgroundResponse,
  TagRule,
  TriageState
} from "../src/types"

let hydrated = false
const pagesByNumber = new Map<number, TriageState["unread"]>()

let state: TriageState = {
  unread: [],
  triageById: {},
  tags: [...DEFAULT_TAGS],
  gmailLabels: [],
  page: 1,
  source: "atom",
  syncedAt: null,
  syncing: false,
  sorting: false,
  error: null,
  totalUnreadCount: 0
}

export default defineBackground(() => {
  configureSidePanel()

  browser.runtime.onMessage.addListener(
    (request: BackgroundRequest, _sender, sendResponse) => {
      handleRequest(request)
        .then((response) => sendResponse(response))
        .catch((err) => {
          sendResponse({
            state,
            error: err instanceof Error ? err.message : String(err)
          })
        })
      return true
    }
  )
})

async function ensureHydrated(): Promise<void> {
  if (hydrated) return
  const cache = await loadCache()
  state = {
    ...state,
    unread: cache.unread,
    totalUnreadCount: cache.totalUnreadCount,
    triageById: cache.triageById,
    tags: cache.tags,
    page: cache.page,
    source: cache.source,
    syncedAt: cache.syncedAt
  }
  hydrated = true
  if (state.unread.length > 0) {
    pagesByNumber.set(state.page, state.unread)
  }
  updateBadge(state.totalUnreadCount)
}

async function handleRequest(
  request: BackgroundRequest
): Promise<BackgroundResponse> {
  await ensureHydrated()

  switch (request.type) {
    case "state:get":
      if (state.gmailLabels.length === 0) {
        void refreshGmailLabels()
      }
      return { state }
    case "inbox:sync":
      return { state: await syncInbox() }
    case "inbox:sort":
      return { state: await sortInbox(Boolean(request.forceAll)) }
    case "inbox:page":
      return { state: await navigateToPage(request.page) }
    case "labels:fetch":
      return { state: await refreshGmailLabels() }
    case "email:open":
      await openEmailInGmail(request.messageId)
      return { state }
    case "email:mark_read":
      return { state: await markEmailsRead(request.messageIds) }
    case "email:move_to_label":
      return {
        state: await moveEmailsToLabel(request.messageIds, request.labelName)
      }
    case "tags:save":
      return { state: await saveTags(request.tags, Boolean(request.resort)) }
    case "gmail:sync_payload":
      return { state: await handleGmailSyncPayload(request.hash, request.text) }
    case "gmail:rows_read":
      return { state: await handlePassiveRowsRead(request.ids) }
    default:
      return { state }
  }
}

async function syncInbox(): Promise<TriageState> {
  if (state.syncing) return state

  setState({ syncing: true, error: null })
  try {
    const { emails, fullCount } = await fetchUnreadAtomFeed()
    setState({
      unread: emails,
      totalUnreadCount: fullCount,
      page: 1,
      source: "atom",
      syncedAt: Date.now(),
      syncing: false,
      error: null
    })
    updateBadge(fullCount)
    void refreshGmailLabels()
    await persistState()
  } catch (err) {
    setState({
      syncing: false,
      error: err instanceof Error ? err.message : String(err)
    })
  }
  return state
}

async function sortInbox(forceAll: boolean): Promise<TriageState> {
  if (state.sorting) return state

  const targets = forceAll
    ? state.unread
    : state.unread.filter((email) => !state.triageById[email.id])

  if (targets.length === 0) return state

  setState({ sorting: true, error: null })

  try {
    const ik = await getGmailIk().catch(() => null)
    const items = await Promise.all(
      targets.map(async (email) => {
        const bodyText = ik
          ? await fetchEmailBodyText(email.id, ik).catch(() => "")
          : ""
        return { email, bodyText }
      })
    )

    const results = await triageEmailsBatch(items, state.tags)
    const nextTriage = forceAll ? {} : { ...state.triageById }
    for (const item of results) {
      nextTriage[item.id] = item
    }

    setState({
      triageById: nextTriage,
      sorting: false,
      error: null
    })
    await persistState()
  } catch (err) {
    setState({
      sorting: false,
      error: err instanceof Error ? err.message : String(err)
    })
  }

  return state
}

async function saveTags(
  tags: TagRule[],
  resort: boolean
): Promise<TriageState> {
  const cleaned = tags
    .map((t) => ({
      id: t.id.trim() || `tag_${Date.now()}`,
      name: t.name.trim(),
      description: t.description.trim(),
      highlight: Boolean(t.highlight)
    }))
    .filter((t) => t.name.length > 0)

  setState({ tags: cleaned })
  await persistState()

  if (resort && state.unread.length > 0) {
    return sortInbox(true)
  }

  return state
}

async function handleGmailSyncPayload(
  hash: string,
  text: string
): Promise<TriageState> {
  const emails = parseSyncBvResponse(text)
  if (emails.length < 2) return state

  const pageFromHash = parsePageNumberFromHash(hash)
  const page = state.syncing ? state.page : pageFromHash
  const unreadOnPage = emails.filter((e) => e.isUnread)
  const nextList = unreadOnPage.length > 0 ? unreadOnPage : emails

  pagesByNumber.set(page, nextList)
  setState({
    unread: nextList,
    totalUnreadCount: Math.max(state.totalUnreadCount, nextList.length),
    page,
    source: "gmail",
    syncedAt: Date.now(),
    syncing: false,
    error: null
  })
  await persistState()
  return state
}

async function navigateToPage(targetPage: number): Promise<TriageState> {
  const page = Math.max(1, Math.floor(targetPage))

  // If currently only showing Atom's 20 items on Page 1, load full Gmail Page 1 (1-50) first
  // so emails 21-50 are never skipped.
  const upgradingFromAtom = state.source === "atom" && page > 1
  const direction = upgradingFromAtom
    ? "load_page1"
    : page > state.page
      ? "older"
      : "newer"

  if (!upgradingFromAtom && page === state.page) return state

  if (state.unread.length > 0 && state.source === "gmail") {
    pagesByNumber.set(state.page, state.unread)
  }

  const gmailTabs = await browser.tabs.query({
    url: "https://mail.google.com/*",
    currentWindow: true
  })
  const targetTab = gmailTabs.find((tab) => tab.active) ?? gmailTabs[0]

  if (targetTab?.id === undefined) {
    setState({ error: "Open Gmail in this window to switch pages." })
    return state
  }

  setState({ syncing: true, error: null })

  let landedOnPage1 = false
  try {
    const res = await sendToGmailTab<{
      ok?: boolean
      landedOnPage1?: boolean
      error?: string
    }>(targetTab.id, {
      type: "gmail:paginate",
      direction
    })

    if (!res?.ok) {
      setState({
        syncing: false,
        error: res?.error || "Could not switch Gmail page."
      })
      return state
    }
    landedOnPage1 = Boolean(res.landedOnPage1)
  } catch {
    setState({
      syncing: false,
      error: "Refresh your Gmail tab once to enable pagination."
    })
    return state
  }

  const nextPage = landedOnPage1 ? 1 : page
  const cachedPage = pagesByNumber.get(nextPage)
  setState({
    page: nextPage,
    ...(cachedPage ? { unread: cachedPage, syncing: false } : {})
  })
  if (cachedPage) {
    await persistState()
  }

  // Stop spinner if Gmail serves the page from its own cache without a new XHR
  setTimeout(() => {
    if (state.syncing) {
      setState({ syncing: false })
    }
  }, 2500)

  return state
}

async function refreshGmailLabels(): Promise<TriageState> {
  const labels = await fetchGmailLabels().catch(() => [])
  setState({ gmailLabels: labels })
  return state
}

async function markEmailsRead(messageIds: string[]): Promise<TriageState> {
  if (messageIds.length === 0) return state

  const emailById = new Map(state.unread.map((e) => [e.id, e]))
  const targets = messageIds.map((id) => {
    const email = emailById.get(id)
    return { id, threadId: email?.threadId || id }
  })

  try {
    await markEmailsReadApi(targets)

    const markedSet = new Set(messageIds.map((id) => id.toLowerCase()))
    let removedUnread = 0
    const nextUnread = state.unread.filter((e) => {
      const removed = markedSet.has(e.id.toLowerCase())
      if (removed && e.isUnread !== false) removedUnread += 1
      return !removed
    })
    const nextTotal = Math.max(0, state.totalUnreadCount - removedUnread)

    if (state.source === "gmail") {
      pagesByNumber.set(state.page, nextUnread)
    }

    setState({
      unread: nextUnread,
      totalUnreadCount: nextTotal,
      error: null
    })
    updateBadge(nextTotal)
    await persistState()
  } catch (err) {
    setState({
      error: err instanceof Error ? err.message : String(err)
    })
  }

  return state
}

async function moveEmailsToLabel(
  messageIds: string[],
  labelName: string
): Promise<TriageState> {
  if (messageIds.length === 0 || !labelName.trim()) return state

  const emailById = new Map(state.unread.map((e) => [e.id, e]))
  const targets = messageIds.map((id) => {
    const email = emailById.get(id)
    return { id, threadId: email?.threadId || id }
  })

  try {
    await moveEmailsToLabelApi(targets, labelName.trim())

    const movedSet = new Set(messageIds.map((id) => id.toLowerCase()))
    let removedUnread = 0
    const nextUnread = state.unread.filter((e) => {
      const removed = movedSet.has(e.id.toLowerCase())
      if (removed && e.isUnread !== false) removedUnread += 1
      return !removed
    })
    const nextTotal = Math.max(0, state.totalUnreadCount - removedUnread)

    if (state.source === "gmail") {
      pagesByNumber.set(state.page, nextUnread)
    }

    setState({
      unread: nextUnread,
      totalUnreadCount: nextTotal,
      error: null
    })
    updateBadge(nextTotal)
    await persistState()
  } catch (err) {
    setState({
      error: err instanceof Error ? err.message : String(err)
    })
  }

  return state
}

async function sendToGmailTab<T>(tabId: number, payload: unknown): Promise<T> {
  try {
    return (await browser.tabs.sendMessage(tabId, payload)) as T
  } catch {
    await browser.scripting.executeScript({
      target: { tabId },
      files: ["/content-scripts/gmail-net.js"],
      world: "MAIN"
    })
    await browser.scripting.executeScript({
      target: { tabId },
      files: ["/content-scripts/gmail-bridge.js"]
    })
    return (await browser.tabs.sendMessage(tabId, payload)) as T
  }
}

async function handlePassiveRowsRead(rawIds: string[]): Promise<TriageState> {
  if (rawIds.length === 0) return state
  const idSet = new Set(rawIds.map((id) => id.toLowerCase()))

  let changed = false
  let newlyReadCount = 0
  const nextTriage = { ...state.triageById }

  const nextUnread = state.unread.map((email) => {
    const matches =
      idSet.has(email.id.toLowerCase()) ||
      (email.threadId && idSet.has(email.threadId.toLowerCase()))
    if (!matches) return email

    if (email.isUnread !== false) {
      changed = true
      newlyReadCount += 1
    }
    const existingTriage = nextTriage[email.id]
    if (existingTriage?.highlighted) {
      changed = true
      nextTriage[email.id] = { ...existingTriage, highlighted: false }
    }
    return { ...email, isUnread: false }
  })

  if (!changed) return state

  const nextTotal = Math.max(0, state.totalUnreadCount - newlyReadCount)
  if (state.source === "gmail") {
    pagesByNumber.set(state.page, nextUnread)
  }

  setState({
    unread: nextUnread,
    triageById: nextTriage,
    totalUnreadCount: nextTotal
  })
  updateBadge(nextTotal)
  await persistState()
  return state
}

async function openEmailInGmail(messageId: string): Promise<void> {
  const email = state.unread.find((e) => e.id === messageId)
  const openId = email?.threadId || messageId

  // Cancel highlight immediately & mark dimmed read when clicked
  const nextTriage = { ...state.triageById }
  let changed = false
  if (nextTriage[messageId]?.highlighted) {
    nextTriage[messageId] = { ...nextTriage[messageId], highlighted: false }
    changed = true
  }

  let newlyRead = 0
  const nextUnread = state.unread.map((e) => {
    if (e.id !== messageId) return e
    if (e.isUnread !== false) {
      newlyRead = 1
      changed = true
    }
    return { ...e, isUnread: false }
  })

  if (changed) {
    const nextTotal = Math.max(0, state.totalUnreadCount - newlyRead)
    if (state.source === "gmail") {
      pagesByNumber.set(state.page, nextUnread)
    }
    setState({
      unread: nextUnread,
      triageById: nextTriage,
      totalUnreadCount: nextTotal
    })
    updateBadge(nextTotal)
    await persistState()
  }

  const gmailTabs = await browser.tabs.query({
    url: "https://mail.google.com/*",
    currentWindow: true
  })

  const targetTab = gmailTabs.find((tab) => tab.active) ?? gmailTabs[0]
  if (targetTab?.id !== undefined) {
    const baseRoute = extractListRoute(targetTab.url)
    const url = `https://mail.google.com/mail/u/0/${baseRoute}/${encodeURIComponent(openId)}`
    await browser.tabs.update(targetTab.id, { url, active: true })
    return
  }

  await browser.tabs.create({
    url: `https://mail.google.com/mail/u/0/#inbox/${encodeURIComponent(openId)}`
  })
}

function extractListRoute(tabUrl?: string): string {
  if (!tabUrl) return "#inbox"
  const hashIdx = tabUrl.indexOf("#")
  if (hashIdx === -1) return "#inbox"

  const rawHash = tabUrl.slice(hashIdx).split("?")[0]
  // Strip trailing thread/message ID segment (e.g. #search/in%3Ainbox+is%3Aunread/1a22f8... -> #search/in%3Ainbox+is%3Aunread)
  const stripped = rawHash.replace(/\/[0-9a-zA-Z]{16,}$/, "")
  return stripped || "#inbox"
}

function setState(patch: Partial<TriageState>): void {
  state = { ...state, ...patch }
  void browser.runtime
    .sendMessage({ type: "state:changed", state })
    .catch(() => undefined)
}

async function persistState(): Promise<void> {
  await saveCache({
    unread: state.unread,
    totalUnreadCount: state.totalUnreadCount,
    triageById: state.triageById,
    tags: state.tags,
    page: state.page,
    source: state.source,
    syncedAt: state.syncedAt
  })
}

function updateBadge(count: number): void {
  const text = count > 0 ? (count > 99 ? "99+" : String(count)) : ""
  void browser.action.setBadgeText({ text }).catch(() => undefined)
  void browser.action
    .setBadgeBackgroundColor({ color: "#141413" })
    .catch(() => undefined)
}

function configureSidePanel(): void {
  const sidePanel = (
    globalThis as typeof globalThis & {
      chrome?: {
        sidePanel?: {
          setPanelBehavior(options: {
            openPanelOnActionClick: boolean
          }): Promise<void>
        }
      }
    }
  ).chrome?.sidePanel

  void sidePanel
    ?.setPanelBehavior({ openPanelOnActionClick: true })
    .catch(() => undefined)
}
