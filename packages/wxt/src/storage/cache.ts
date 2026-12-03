import type { TagRule, TriageResult, UnreadEmail } from "../types"

const STORAGE_KEY = "inbox_triage_cache_v4"
const PREV_STORAGE_KEY = "inbox_triage_cache_v3"
const MAX_CACHE_ENTRIES = 200

export const DEFAULT_TAGS: TagRule[] = [
  {
    id: "action",
    name: "Action",
    description:
      "Needs a reply, decision, approval, security confirmation, or has an upcoming deadline.",
    highlight: true
  },
  {
    id: "fyi",
    name: "FYI",
    description:
      "Important things to know without replying: bills, invoices, receipts, shipping updates, account notices, or PR/system alerts.",
    highlight: true
  },
  {
    id: "subscriptions",
    name: "Subscriptions",
    description:
      "Newsletters, digests, community subscriptions, and recurring content updates.",
    highlight: false
  },
  {
    id: "promotions",
    name: "Promotions",
    description:
      "Marketing emails, deals, discounts, product promotions, and sales campaigns.",
    highlight: false
  }
]

export interface PersistedCache {
  unread: UnreadEmail[]
  totalUnreadCount: number
  triageById: Record<string, TriageResult>
  tags: TagRule[]
  page: number
  source: "atom" | "gmail"
  syncedAt: number | null
}

const EMPTY_CACHE: PersistedCache = {
  unread: [],
  totalUnreadCount: 0,
  triageById: {},
  tags: DEFAULT_TAGS,
  page: 1,
  source: "atom",
  syncedAt: null
}

export async function loadCache(): Promise<PersistedCache> {
  try {
    const result = await browser.storage.local.get([
      STORAGE_KEY,
      PREV_STORAGE_KEY
    ])
    const raw = result[STORAGE_KEY] as Partial<PersistedCache> | undefined
    if (!raw) {
      // Preserve user-configured tags from v3, but clear stale v3 triage scores
      const prev = result[PREV_STORAGE_KEY] as
        | Partial<PersistedCache>
        | undefined
      const migratedTags =
        Array.isArray(prev?.tags) && prev.tags.length > 0
          ? prev.tags
          : [...DEFAULT_TAGS]
      return { ...EMPTY_CACHE, tags: migratedTags }
    }

    return {
      unread: Array.isArray(raw.unread) ? raw.unread : [],
      totalUnreadCount:
        typeof raw.totalUnreadCount === "number" ? raw.totalUnreadCount : 0,
      triageById:
        raw.triageById && typeof raw.triageById === "object"
          ? raw.triageById
          : {},
      tags:
        Array.isArray(raw.tags) && raw.tags.length > 0
          ? raw.tags
          : [...DEFAULT_TAGS],
      page: typeof raw.page === "number" && raw.page >= 1 ? raw.page : 1,
      source: raw.source === "gmail" ? "gmail" : "atom",
      syncedAt: typeof raw.syncedAt === "number" ? raw.syncedAt : null
    }
  } catch {
    return { ...EMPTY_CACHE, tags: [...DEFAULT_TAGS] }
  }
}

export async function saveCache(cache: PersistedCache): Promise<void> {
  const prunedTriage = pruneTriageCache(cache.triageById, cache.unread)
  await browser.storage.local.set({
    [STORAGE_KEY]: {
      ...cache,
      triageById: prunedTriage
    }
  })
}

function pruneTriageCache(
  triageById: Record<string, TriageResult>,
  currentUnread: UnreadEmail[]
): Record<string, TriageResult> {
  const entries = Object.values(triageById)
  if (entries.length <= MAX_CACHE_ENTRIES) return triageById

  const unreadIds = new Set(currentUnread.map((e) => e.id))
  const sorted = entries.sort((a, b) => {
    const aUnread = unreadIds.has(a.id) ? 1 : 0
    const bUnread = unreadIds.has(b.id) ? 1 : 0
    if (aUnread !== bUnread) return bUnread - aUnread
    return b.sortedAt - a.sortedAt
  })

  const next: Record<string, TriageResult> = {}
  for (const item of sorted.slice(0, MAX_CACHE_ENTRIES)) {
    next[item.id] = item
  }
  return next
}
