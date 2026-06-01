import { delay } from "../state"
import { clickGmailButton, isVisible } from "./dom"
import { cleanLegacyId, unique } from "./list-label-intents"
import type { GmailActionLog } from "./list-label-types"
import {
  getVisibleThreadRows,
  isLegacyThreadId
} from "./thread-fallbacks"

export type VisibleThreadRowSelection = {
  selectedIds: string[]
  missingIds: string[]
  selectedRows: HTMLElement[]
}

export async function selectVisibleThreadRows(
  messageIds: string[],
  log: GmailActionLog
): Promise<VisibleThreadRowSelection> {
  const selectedIds: string[] = []
  const missingIds: string[] = []
  const selectedRows: HTMLElement[] = []

  for (const id of messageIds) {
    const row = findVisibleThreadRow(id)
    if (!row) {
      missingIds.push(id)
      continue
    }

    if (!isThreadRowSelected(row)) {
      const checkbox = findThreadRowCheckbox(row)
      if (!checkbox) {
        missingIds.push(id)
        log(`Could not find row checkbox for ${id}.`)
        continue
      }
      clickGmailButton(checkbox)
      await waitForRowSelection(row, true)
    }

    if (isThreadRowSelected(row)) {
      selectedIds.push(id)
      selectedRows.push(row)
    } else {
      missingIds.push(id)
      log(`Gmail row for ${id} did not become selected after clicking.`)
    }
  }

  await delay(250)
  log(`Selected ${selectedIds.length}/${messageIds.length} visible Gmail row(s).`)
  return { selectedIds, missingIds, selectedRows }
}

export async function clearSelectedThreadRows(rows: HTMLElement[]): Promise<void> {
  for (const row of rows) {
    if (!isThreadRowSelected(row)) continue
    const checkbox = findThreadRowCheckbox(row)
    if (checkbox) {
      clickGmailButton(checkbox)
      await waitForRowSelection(row, false)
    }
  }
}

export function getRowThreadIds(row: HTMLElement): string[] {
  const ids = [
    row.dataset.threadId,
    row.dataset.legacyThreadId,
    row.getAttribute("data-thread-id") || undefined,
    row.getAttribute("data-legacy-thread-id") || undefined
  ]

  row.querySelectorAll<HTMLElement>("[data-thread-id], [data-legacy-thread-id], a[href]").forEach((el) => {
    ids.push(el.dataset.threadId)
    ids.push(el.dataset.legacyThreadId)
    const href = el.getAttribute("href") || ""
    const match = href.match(/(?:\/|%2F)([0-9a-fA-F]{16})(?:[/?#&]|$)/) ||
      href.match(/#\w+(?:\/[\w\-:;%]+)*\/([0-9a-fA-F]{16})/)
    if (match?.[1]) ids.push(match[1])
  })

  return unique(ids.map(cleanLegacyId).filter(isLegacyThreadId))
}

function findVisibleThreadRow(messageId: string): HTMLElement | null {
  const normalizedId = cleanLegacyId(messageId)
  for (const row of getVisibleThreadRows()) {
    if (getRowThreadIds(row).includes(normalizedId)) return row
  }
  return null
}

function findThreadRowCheckbox(row: HTMLElement): HTMLElement | null {
  const candidates = Array.from(row.querySelectorAll<HTMLElement>(
    [
      'div[role="checkbox"]',
      'span[role="checkbox"]',
      'input[type="checkbox"]',
      '[aria-label*="Select"]',
      '[data-tooltip*="Select"]',
      '[title*="Select"]',
      '[aria-label*="选择"]',
      '[data-tooltip*="选择"]',
      '[title*="选择"]'
    ].join(", ")
  ))

  return candidates.find((candidate) =>
    isVisible(candidate) &&
    !isStarCandidate(candidate) &&
    candidate.getAttribute("aria-disabled") !== "true" &&
    candidate.getAttribute("disabled") == null
  ) || null
}

function isThreadRowSelected(row: HTMLElement): boolean {
  if (row.classList.contains("x7")) return true
  return Boolean(
    row.querySelector('[role="checkbox"][aria-checked="true"], input[type="checkbox"]:checked')
  )
}

async function waitForRowSelection(
  row: HTMLElement,
  selected: boolean
): Promise<boolean> {
  const start = Date.now()
  while (Date.now() - start < 1500) {
    if (isThreadRowSelected(row) === selected) return true
    await delay(100)
  }
  return false
}

function isStarCandidate(el: HTMLElement): boolean {
  const label = [
    el.getAttribute("aria-label"),
    el.getAttribute("data-tooltip"),
    el.getAttribute("title")
  ].filter(Boolean).join(" ").toLowerCase()
  return label.includes("star") || label.includes("星标")
}
