import { useEffect, useMemo, useState } from "react"
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Settings2
} from "lucide-react"

import { cn } from "@/src/lib/utils"
import { Button } from "@/src/ui/button"
import { Separator } from "@/src/ui/separator"
import { Skeleton } from "@/src/ui/skeleton"
import type {
  BackgroundRequest,
  BackgroundResponse,
  TagRule,
  TriageState,
  UnreadEmail
} from "../types"
import { EmailRow } from "./EmailRow"
import { TagConfigSheet } from "./TagConfigSheet"

const TAB_UNREAD = "__unread__"
const TAB_OTHER = "__other__"

async function sendBackground(
  request: BackgroundRequest
): Promise<BackgroundResponse> {
  return (await browser.runtime.sendMessage(request)) as BackgroundResponse
}

export function App() {
  const [state, setState] = useState<TriageState | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<string>(TAB_UNREAD)
  const [configOpen, setConfigOpen] = useState(false)
  const [moveMenuOpen, setMoveMenuOpen] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [preselectedApplied, setPreselectedApplied] = useState<Set<string>>(
    () => new Set()
  )

  useEffect(() => {
    let mounted = true

    const listener = (message: { type?: string; state?: TriageState }) => {
      if (message?.type === "state:changed" && message.state && mounted) {
        setState(message.state)
      }
    }
    browser.runtime.onMessage.addListener(listener)

    void sendBackground({ type: "state:get" }).then((res) => {
      if (!mounted || !res?.state) return
      setState(res.state)
      if (res.state.syncedAt === null) {
        void sendBackground({ type: "inbox:sync" }).then((syncRes) => {
          if (mounted && syncRes?.state) setState(syncRes.state)
        })
      }
    })

    return () => {
      mounted = false
      browser.runtime.onMessage.removeListener(listener)
    }
  }, [])

  const { unreadTabList, byTagId, other, unsorted, tagById } = useMemo(() => {
    const map = new Map<string, UnreadEmail[]>()
    const ruleMap = new Map<string, TagRule>()
    const unreadOnly: UnreadEmail[] = []
    const otherList: UnreadEmail[] = []
    const unsortedList: UnreadEmail[] = []

    const tags = state?.tags ?? []
    for (const tag of tags) {
      map.set(tag.id, [])
      ruleMap.set(tag.id, tag)
    }

    if (state) {
      for (const email of state.unread) {
        // Keep passively-read emails visible (dimmed) until refresh/page switch
        unreadOnly.push(email)

        const triage = state.triageById[email.id]
        if (!triage) {
          unsortedList.push(email)
          continue
        }

        let matchedAny = false
        for (const tagId of triage.tagIds) {
          const bucket = map.get(tagId)
          if (bucket) {
            bucket.push(email)
            matchedAny = true
          }
        }

        if (!matchedAny) {
          otherList.push(email)
        }
      }

      // Float highlighted emails to the top within tags that enable highlighting
      for (const tag of tags) {
        if (!tag.highlight) continue
        const bucket = map.get(tag.id)
        if (!bucket || bucket.length < 2) continue
        bucket.sort((a, b) => {
          const aHi = state.triageById[a.id]?.highlighted ? 1 : 0
          const bHi = state.triageById[b.id]?.highlighted ? 1 : 0
          if (aHi !== bHi) return bHi - aHi
          return 0
        })
      }
    }

    return {
      unreadTabList: unreadOnly,
      byTagId: map,
      other: otherList,
      unsorted: unsortedList,
      tagById: ruleMap
    }
  }, [state])

  const tabs = useMemo(() => {
    const list: Array<{ id: string; label: string; count: number }> = [
      { id: TAB_UNREAD, label: "Unread", count: unreadTabList.length },
      ...(state?.tags ?? []).map((tag) => ({
        id: tag.id,
        label: tag.name,
        count: byTagId.get(tag.id)?.length ?? 0
      })),
      { id: TAB_OTHER, label: "Other", count: other.length }
    ]
    return list
  }, [unreadTabList.length, state?.tags, byTagId, other.length])

  useEffect(() => {
    if (tabs.length === 0) return
    if (!tabs.some((t) => t.id === activeTab)) {
      setActiveTab(tabs[0].id)
    }
  }, [tabs, activeTab])

  // Auto-preselect newly sorted emails that are NOT highlighted (safe to mark as read)
  useEffect(() => {
    if (!state) return
    const unreadIds = new Set(state.unread.map((e) => e.id))

    setSelectedIds((prev) => {
      const next = new Set<string>()
      for (const id of prev) {
        if (unreadIds.has(id)) next.add(id)
      }
      for (const email of state.unread) {
        const triage = state.triageById[email.id]
        if (!triage) continue
        const safeToSkip =
          !triage.highlighted &&
          triage.urgencyScore < 0.35 &&
          !triage.tagIds.includes("action")
        if (!preselectedApplied.has(email.id) && safeToSkip) {
          next.add(email.id)
        }
      }
      return next
    })

    const newlySeen = state.unread
      .map((e) => e.id)
      .filter((id) => Boolean(state.triageById[id]) && !preselectedApplied.has(id))

    if (newlySeen.length > 0) {
      setPreselectedApplied((prev) => {
        const next = new Set(prev)
        for (const id of newlySeen) next.add(id)
        return next
      })
    }
  }, [state, preselectedApplied])

  const handleSync = () => {
    void sendBackground({ type: "inbox:sync" }).then((res) => {
      if (res?.state) setState(res.state)
    })
  }

  const handleSort = (forceAll = false) => {
    if (forceAll) {
      setPreselectedApplied(new Set())
      setSelectedIds(new Set())
    }
    void sendBackground({ type: "inbox:sort", forceAll }).then((res) => {
      if (res?.state) setState(res.state)
    })
  }

  const handleOpenEmail = (messageId: string) => {
    setActiveId(messageId)
    void sendBackground({ type: "email:open", messageId })
  }

  const handleToggleSelect = (messageId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(messageId)) next.delete(messageId)
      else next.add(messageId)
      return next
    })
  }

  const handleMarkRead = (messageIds: string[]) => {
    if (messageIds.length === 0) return
    setMoveMenuOpen(false)
    void sendBackground({ type: "email:mark_read", messageIds }).then((res) => {
      if (res?.state) setState(res.state)
      setSelectedIds((prev) => {
        const next = new Set(prev)
        for (const id of messageIds) next.delete(id)
        return next
      })
    })
  }

  const handleToggleMoveMenu = () => {
    const nextOpen = !moveMenuOpen
    setMoveMenuOpen(nextOpen)
    if (nextOpen && (!state?.gmailLabels || state.gmailLabels.length === 0)) {
      void sendBackground({ type: "labels:fetch" }).then((res) => {
        if (res?.state) setState(res.state)
      })
    }
  }

  const handleMoveToLabel = (messageIds: string[], labelName: string) => {
    setMoveMenuOpen(false)
    if (messageIds.length === 0) return
    void sendBackground({
      type: "email:move_to_label",
      messageIds,
      labelName
    }).then((res) => {
      if (res?.state) setState(res.state)
      setSelectedIds((prev) => {
        const next = new Set(prev)
        for (const id of messageIds) next.delete(id)
        return next
      })
    })
  }

  const handleSaveTags = (tags: TagRule[], resort: boolean) => {
    setConfigOpen(false)
    void sendBackground({ type: "tags:save", tags, resort }).then((res) => {
      if (res?.state) setState(res.state)
    })
  }

  const handlePage = (nextPage: number) => {
    void sendBackground({ type: "inbox:page", page: nextPage }).then((res) => {
      if (res?.state) setState(res.state)
    })
  }

  const currentPage = state?.page ?? 1

  const unreadCount = state?.totalUnreadCount ?? state?.unread.length ?? 0
  const syncing = state?.syncing ?? false
  const sorting = state?.sorting ?? false

  const activeTagRule = tagById.get(activeTab)
  const currentList =
    activeTab === TAB_UNREAD
      ? unreadTabList
      : activeTab === TAB_OTHER
        ? other
        : (byTagId.get(activeTab) ?? [])

  const selectedInCurrentList = useMemo(
    () => currentList.filter((e) => selectedIds.has(e.id)).map((e) => e.id),
    [currentList, selectedIds]
  )

  const allSelectedInTab =
    currentList.length > 0 && selectedInCurrentList.length === currentList.length
  const someSelectedInTab =
    selectedInCurrentList.length > 0 && !allSelectedInTab

  const handleToggleAllInTab = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (allSelectedInTab) {
        for (const e of currentList) next.delete(e.id)
      } else {
        for (const e of currentList) next.add(e.id)
      }
      return next
    })
  }

  const activeTabLabel =
    tabs.find((t) => t.id === activeTab)?.label ?? "this tab"

  return (
    <div className="relative flex h-full w-full min-w-0 flex-col overflow-hidden bg-background text-foreground">
      {/* Header */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 px-4">
        <div className="flex min-w-0 items-baseline gap-2">
          <h1 className="text-[14px] font-semibold tracking-tight">Inbox</h1>
          <span className="truncate text-[12px] tabular-nums text-muted-foreground">
            {unreadCount} unread
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={handleSync}
            disabled={syncing}
            title="Refresh unread list"
            aria-label="Refresh unread list"
          >
            <RefreshCw className={cn("size-3.5", syncing && "animate-spin")} />
          </Button>

          <Button
            variant="ghost"
            size="icon-xs"
            onClick={() => setConfigOpen(true)}
            title="Configure tags"
            aria-label="Configure tags"
          >
            <Settings2 className="size-3.5" />
          </Button>

          <Button
            size="xs"
            onClick={() => handleSort(false)}
            disabled={sorting || unsorted.length === 0}
            className="ml-0.5 h-7 px-2.5 text-[12px] tabular-nums"
          >
            {sorting
              ? "Sorting…"
              : unsorted.length > 0
                ? `Sort ${unsorted.length}`
                : "Sorted"}
          </Button>
        </div>
      </header>

      {/* Top Tag Tabs */}
      <nav
        aria-label="Inbox tags"
        className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "relative flex shrink-0 items-center gap-1.5 px-2.5 py-2 text-[12px] font-medium whitespace-nowrap transition-colors",
                isActive
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground/80"
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  "text-[11px] tabular-nums",
                  isActive ? "text-foreground/70" : "text-muted-foreground/65"
                )}
              >
                {tab.count}
              </span>
              {isActive ? (
                <span className="absolute inset-x-1.5 bottom-0 h-[2px] rounded-full bg-foreground" />
              ) : null}
            </button>
          )
        })}
      </nav>

      {/* Selection toolbar (Select all / Mark selected as read — never blind mark-all) */}
      {!sorting && currentList.length > 0 ? (
        <div className="flex h-8 shrink-0 items-center justify-between border-b border-border bg-muted/40 px-3.5 text-[11.5px] text-muted-foreground">
          <label className="flex cursor-pointer items-center gap-2 select-none">
            <input
              type="checkbox"
              checked={allSelectedInTab}
              ref={(el) => {
                if (el) el.indeterminate = someSelectedInTab
              }}
              onChange={handleToggleAllInTab}
              aria-label="Select all in current tab"
              className="size-3.5 cursor-pointer accent-foreground"
            />
            <span
              className={cn(
                "tabular-nums",
                selectedInCurrentList.length > 0 &&
                  "font-medium text-foreground"
              )}
            >
              {selectedInCurrentList.length > 0
                ? `${selectedInCurrentList.length} selected`
                : "Select all"}
            </span>
          </label>

          {selectedInCurrentList.length > 0 ? (
            <div className="relative flex items-center gap-3">
              <button
                type="button"
                onClick={handleToggleMoveMenu}
                className="inline-flex cursor-pointer items-center gap-0.5 font-medium text-foreground hover:underline"
              >
                <span>Move to</span>
                <ChevronDown className="size-3" />
              </button>

              <button
                type="button"
                onClick={() => handleMarkRead(selectedInCurrentList)}
                className="cursor-pointer font-medium text-foreground hover:underline"
              >
                Mark as read
              </button>

              {moveMenuOpen ? (
                <div className="absolute top-6 right-0 z-30 max-h-56 w-44 overflow-y-auto rounded-md border border-border bg-popover py-1 shadow-md">
                  {state?.gmailLabels && state.gmailLabels.length > 0 ? (
                    state.gmailLabels.map((label) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() =>
                          handleMoveToLabel(selectedInCurrentList, label)
                        }
                        className="block w-full cursor-pointer truncate px-3 py-1.5 text-left text-[12px] text-popover-foreground transition-colors hover:bg-accent"
                      >
                        {label}
                      </button>
                    ))
                  ) : (
                    <div className="px-3 py-2 text-[11.5px] text-muted-foreground">
                      Loading labels…
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Unsorted notice strip (manual trigger) */}
      {!sorting && unsorted.length > 0 ? (
        <div className="flex shrink-0 items-center justify-between border-b border-border bg-muted/50 px-4 py-1.5 text-[11.5px] text-muted-foreground">
          <span>
            {unsorted.length} unread email{unsorted.length > 1 ? "s" : ""} not
            sorted yet
          </span>
          <button
            type="button"
            onClick={() => handleSort(false)}
            className="cursor-pointer font-medium text-foreground hover:underline"
          >
            Sort now
          </button>
        </div>
      ) : null}

      {/* Error bar */}
      {state?.error ? (
        <div className="shrink-0 border-b border-border bg-muted px-4 py-2 text-[12px] text-destructive">
          {state.error}
        </div>
      ) : null}

      {/* Scrollable Tab Content */}
      <main className="min-h-0 w-full min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
        {sorting ? (
          <div className="space-y-3 p-4">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : currentList.length === 0 ? (
          <div className="px-4 py-16 text-center">
            <p className="text-[13px] font-medium text-foreground">
              {state?.unread.length === 0
                ? "All caught up"
                : `Nothing in ${activeTabLabel}`}
            </p>
            <p className="mt-1 text-[12px] text-muted-foreground">
              {state?.unread.length === 0
                ? "No unread emails in your inbox."
                : unsorted.length > 0
                  ? `Click Sort to classify ${unsorted.length} unread email${unsorted.length > 1 ? "s" : ""}.`
                  : "You're clear here."}
            </p>
          </div>
        ) : (
          <div className="w-full min-w-0">
            {currentList.map((email) => {
              const triage = state?.triageById[email.id]
              const highlighted = Boolean(
                triage?.highlighted &&
                  (activeTab === TAB_UNREAD ||
                    activeTab === TAB_OTHER ||
                    activeTagRule?.highlight !== false)
              )
              const otherTagNames =
                triage && activeTab !== TAB_OTHER
                  ? triage.tagIds
                      .filter((id) =>
                        activeTab === TAB_UNREAD ? true : id !== activeTab
                      )
                      .map((id) => tagById.get(id)?.name)
                      .filter((n): n is string => Boolean(n))
                  : []

              return (
                <EmailRow
                  key={`${activeTab}-${email.id}`}
                  email={email}
                  active={activeId === email.id}
                  highlighted={highlighted}
                  read={email.isUnread === false}
                  selected={selectedIds.has(email.id)}
                  otherTagNames={otherTagNames}
                  onToggleSelect={handleToggleSelect}
                  onMarkRead={(id) => handleMarkRead([id])}
                  onOpen={handleOpenEmail}
                />
              )
            })}
          </div>
        )}
      </main>

      <Separator />

      {/* Footer */}
      <footer className="flex h-9 shrink-0 items-center justify-between gap-2 px-4 text-[11px] text-muted-foreground">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={syncing || currentPage <= 1}
            onClick={() => handlePage(currentPage - 1)}
            title="Previous page"
            aria-label="Previous page"
            className="inline-flex size-5 cursor-pointer items-center justify-center rounded transition-colors hover:bg-accent hover:text-foreground disabled:cursor-default disabled:opacity-35"
          >
            <ChevronLeft className="size-3.5" />
          </button>
          <span className="min-w-10 text-center tabular-nums">
            Page {currentPage}
          </span>
          <button
            type="button"
            disabled={syncing}
            onClick={() => handlePage(currentPage + 1)}
            title="Next page"
            aria-label="Next page"
            className="inline-flex size-5 cursor-pointer items-center justify-center rounded transition-colors hover:bg-accent hover:text-foreground disabled:cursor-default disabled:opacity-35"
          >
            <ChevronRight className="size-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-3">
          {state && state.unread.length > 0 ? (
            <button
              type="button"
              disabled={sorting}
              onClick={() => handleSort(true)}
              className="cursor-pointer transition-colors hover:text-foreground disabled:opacity-50"
            >
              Re-sort all
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setConfigOpen(true)}
            className="cursor-pointer transition-colors hover:text-foreground"
          >
            Edit tags
          </button>
        </div>
      </footer>

      {/* Tag Config Form Overlay */}
      {configOpen && state ? (
        <TagConfigSheet
          initialTags={state.tags}
          sorting={sorting}
          hasUnread={state.unread.length > 0}
          onClose={() => setConfigOpen(false)}
          onSave={handleSaveTags}
        />
      ) : null}
    </div>
  )
}
