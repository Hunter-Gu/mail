import { delay } from "../state"
import { clickGmailButton, isVisible, safeClick } from "./dom"
import { waitForGmailActionButton } from "./label-actions"
import {
  cleanMenuText,
  getLabelTargetAliases,
  normalizeComparableLabel
} from "./list-label-intents"
import type { BulkLabelActionReport, GmailActionLog } from "./list-label-types"

export async function openMoreMenu(
  name: string,
  report: BulkLabelActionReport,
  log: GmailActionLog,
  recordFailure = true
): Promise<boolean> {
  const button = await waitForGmailActionButton(
    ["more email options", "more options", "more", "更多", "更多操作"],
    ["show more messages", "older", "newer"],
    2500
  )
  if (!safeClick(button)) {
    if (recordFailure) {
      report.missing.push(`more menu ${name}`)
    }
    log(`Could not find Gmail bulk toolbar More action for "${name}".`)
    return false
  }

  report.clicked.push("more")
  log(`Clicked Gmail bulk toolbar More action for "${name}".`)
  await delay(400)
  return true
}

export async function clickMoreMenuAction(args: {
  name: string
  requiredKeywords: string[]
  excludedKeywords?: string[]
  recordFailure?: boolean
  report: BulkLabelActionReport
  log: GmailActionLog
}): Promise<boolean> {
  if (!(await openMoreMenu(args.name, args.report, args.log, args.recordFailure !== false))) {
    return false
  }

  const menuItems = await waitForMenuItems()
  const target = menuItems.find((item) =>
    menuItemMatchesKeywords(
      item,
      args.requiredKeywords,
      args.excludedKeywords ?? []
    )
  )
  if (!target) {
    if (args.recordFailure !== false) {
      args.report.missing.push(args.name)
    }
    args.log(`Could not find More menu item for "${args.name}".`)
    closeOpenMenu()
    return false
  }

  clickGmailButton(target)
  args.report.clicked.push(args.name)
  args.log(`Clicked More menu item for "${args.name}".`)
  await delay(500)
  return true
}

export async function waitForMenuItems(): Promise<HTMLElement[]> {
  const start = Date.now()
  let items: HTMLElement[] = []
  while (Date.now() - start < 2500) {
    items = collectMenuItems()
    if (items.length > 0) return items
    await delay(150)
  }
  return items
}

export function collectMenuItems(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(
    [
      'div[role="menuitem"]',
      'div[role="menuitemcheckbox"]',
      "div.J-N"
    ].join(", ")
  )).filter((item) =>
    isVisible(item) &&
    item.getAttribute("aria-disabled") !== "true" &&
    item.getAttribute("disabled") == null
  )
}

export function getMenuItemLabelNames(item: HTMLElement): string[] {
  const values = new Set<string>()
  const add = (value: string | null | undefined) => {
    const text = cleanMenuText(value)
    if (text) values.add(text)
  }

  add(item.textContent)
  add(item.getAttribute("aria-label"))
  add(item.getAttribute("title"))
  item.querySelectorAll<HTMLElement>("[title], [aria-label], [data-tooltip]").forEach((el) => {
    add(el.textContent)
    add(el.getAttribute("aria-label"))
    add(el.getAttribute("title"))
    add(el.getAttribute("data-tooltip"))
  })
  return Array.from(values)
}

export function findLabelMenuItem(label: string, menuItems: HTMLElement[]): HTMLElement | null {
  return menuItems.find((item) =>
    labelNameMatches(label, getMenuItemLabelNames(item))
  ) || null
}

export function getElementLabel(el: HTMLElement): string {
  return [
    el.textContent,
    el.getAttribute("aria-label"),
    el.getAttribute("title"),
    el.getAttribute("data-tooltip")
  ].filter(Boolean).join(" ").replace(/\s+/g, " ").trim().toLowerCase()
}

export function menuItemMatchesKeywords(
  item: HTMLElement,
  requiredKeywords: string[],
  excludedKeywords: string[] = []
): boolean {
  const label = getMenuItemLabelNames(item)
    .join(" ")
    .replace(/\s+/g, " ")
    .toLowerCase()
  return requiredKeywords.some((keyword) => label.includes(keyword.toLowerCase())) &&
    !excludedKeywords.some((keyword) => label.includes(keyword.toLowerCase()))
}

export function revealSubmenu(item: HTMLElement): void {
  item.scrollIntoView({ block: "center", inline: "nearest" })
  for (const type of ["pointerover", "mouseover", "mouseenter", "mousemove"]) {
    item.dispatchEvent(new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      view: window
    }))
  }
}

export function closeOpenMenu(): void {
  document.dispatchEvent(new KeyboardEvent("keydown", {
    key: "Escape",
    bubbles: true,
    cancelable: true
  }))
}

function labelNameMatches(target: string, names: string[]): boolean {
  const targetAliases = getLabelTargetAliases(target)
  return names.some((name) => {
    const normalizedName = normalizeComparableLabel(name)
    return targetAliases.some((alias) =>
      normalizeComparableLabel(alias) === normalizedName ||
      cleanMenuText(alias).toLowerCase() === cleanMenuText(name).toLowerCase()
    )
  })
}
