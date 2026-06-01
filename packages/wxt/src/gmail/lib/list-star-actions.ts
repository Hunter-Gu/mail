import { delay } from "../state"
import { clickGmailButton, isVisible } from "./dom"
import type { BulkLabelActionReport, GmailActionLog } from "./list-label-types"
import { clickMoreMenuAction, getElementLabel } from "./list-more-menu"
import { getRowThreadIds } from "./list-row-selection"

export async function applyStarAction(args: {
  starred: boolean
  name: string
  requiredKeywords: string[]
  excludedKeywords?: string[]
  selectedRows: HTMLElement[]
  report: BulkLabelActionReport
  log: GmailActionLog
}): Promise<void> {
  const moreSucceeded = await clickMoreMenuAction({
    name: args.name,
    requiredKeywords: args.requiredKeywords,
    excludedKeywords: args.excludedKeywords,
    recordFailure: false,
    report: args.report,
    log: args.log
  })
  if (moreSucceeded) {
    const verified = await waitForRowsStarState(args.selectedRows, args.starred)
    if (verified) return
    args.log(`More menu item for "${args.name}" did not visibly update selected rows; falling back to row star controls.`)
  }

  args.log(`Falling back to visible row star controls for "${args.name}".`)
  const failedRows: string[] = []
  let clicked = 0

  for (const row of args.selectedRows) {
    const currentTarget = findRowStarControl(row, args.starred ? "not-starred" : "starred")
    if (currentTarget) {
      clickGmailButton(currentTarget)
      clicked++
      await delay(120)
      continue
    }

    const alreadySatisfied = findRowStarControl(row, args.starred ? "starred" : "not-starred")
    if (alreadySatisfied) {
      args.log(`Row ${getRowThreadIds(row)[0] || "(unknown)"} already satisfied "${args.name}".`)
      continue
    }

    failedRows.push(getRowThreadIds(row)[0] || "(unknown)")
  }

  if (failedRows.length > 0) {
    args.report.missing.push(args.name)
    args.log(`Could not find row star controls for: ${failedRows.join(", ")}.`)
    return
  }

  if (clicked > 0) {
    args.report.clicked.push(`${args.name} row controls`)
    args.log(`Clicked ${clicked} visible row star control(s) for "${args.name}".`)
  }
}

async function waitForRowsStarState(
  rows: HTMLElement[],
  starred: boolean,
  timeoutMs = 1800
): Promise<boolean> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (rows.every((row) =>
      Boolean(findRowStarControl(row, starred ? "starred" : "not-starred"))
    )) {
      return true
    }
    await delay(150)
  }
  return false
}

function findRowStarControl(
  row: HTMLElement,
  state: "starred" | "not-starred"
): HTMLElement | null {
  const candidates = Array.from(row.querySelectorAll<HTMLElement>(
    [
      '[aria-label*="Star"]',
      '[aria-label*="star"]',
      '[aria-label*="星标"]',
      '[aria-label*="星標"]',
      '[data-tooltip*="Star"]',
      '[data-tooltip*="star"]',
      '[data-tooltip*="星标"]',
      '[data-tooltip*="星標"]',
      '[title*="Star"]',
      '[title*="star"]',
      '[title*="星标"]',
      '[title*="星標"]',
      ".T-KT",
      ".zd"
    ].join(", ")
  ))
    .map((candidate) =>
      candidate.closest<HTMLElement>('[role="button"], button, .T-KT, .zd') ||
      candidate
    )
    .filter((candidate) =>
      isVisible(candidate) &&
      candidate.getAttribute("aria-disabled") !== "true" &&
      candidate.getAttribute("disabled") == null
    )

  return Array.from(new Set(candidates)).find((candidate) => {
    const label = getElementLabel(candidate)
    return state === "not-starred"
      ? isNotStarredLabel(label)
      : isStarredLabel(label)
  }) || null
}

function isNotStarredLabel(label: string): boolean {
  return (
    label.includes("not starred") ||
    label.includes("not star") ||
    label.includes("unstarred") ||
    label.includes("未加星标") ||
    label.includes("未加星標")
  )
}

function isStarredLabel(label: string): boolean {
  return (
    (
      label.includes("starred") ||
      label.includes("star") ||
      label.includes("已加星标") ||
      label.includes("已加星標")
    ) &&
    !isNotStarredLabel(label)
  )
}
