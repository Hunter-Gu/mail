import { triageEmailsBatch } from "../src/ai/triage"
import { fetchUnreadAtomFeed } from "../src/gmail/atom"
import { fetchEmailBodyText, getGmailIk } from "../src/gmail/content"
import { DEFAULT_TAGS, loadCache, saveCache } from "../src/storage/cache"
import type {
  BackgroundRequest,
  BackgroundResponse,
  TagRule,
  TriageState
} from "../src/types"

let hydrated = false

let state: TriageState = {
  unread: [],
  triageById: {},
  tags: [...DEFAULT_TAGS],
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
    syncedAt: cache.syncedAt
  }
  hydrated = true
  updateBadge(state.totalUnreadCount)
}

async function handleRequest(
  request: BackgroundRequest
): Promise<BackgroundResponse> {
  await ensureHydrated()

  switch (request.type) {
    case "state:get":
      return { state }
    case "inbox:sync":
      return { state: await syncInbox() }
    case "inbox:sort":
      return { state: await sortInbox(Boolean(request.forceAll)) }
    case "email:open":
      await openEmailInGmail(request.messageId)
      return { state }
    case "tags:save":
      return { state: await saveTags(request.tags, Boolean(request.resort)) }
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
      syncedAt: Date.now(),
      syncing: false,
      error: null
    })
    updateBadge(fullCount)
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

async function openEmailInGmail(messageId: string): Promise<void> {
  const url = `https://mail.google.com/mail/u/0/#inbox/${encodeURIComponent(messageId)}`

  const gmailTabs = await browser.tabs.query({
    url: "https://mail.google.com/*",
    currentWindow: true
  })

  const targetTab = gmailTabs.find((tab) => tab.active) ?? gmailTabs[0]
  if (targetTab?.id !== undefined) {
    await browser.tabs.update(targetTab.id, { url, active: true })
    return
  }

  await browser.tabs.create({ url })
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
