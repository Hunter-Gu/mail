import { labelIdToName, normalizeLabelId, systemLabels } from "./label-model"

export type NormalizedLabelChanges = {
  adds: string[]
  removes: string[]
  logs: string[]
}

export function normalizeRequestedLabelChanges(
  addLabelIds: string[],
  removeLabelIds: string[]
): NormalizedLabelChanges {
  const adds: string[] = []
  const removes: string[] = []
  const logs: string[] = []

  for (const label of addLabelIds) {
    applyRequestedLabelIntent(label, "add", adds, removes, logs)
  }
  for (const label of removeLabelIds) {
    applyRequestedLabelIntent(label, "remove", adds, removes, logs)
  }

  return {
    adds: unique(adds),
    removes: unique(removes),
    logs
  }
}

export function buildExpectedLabelIds(
  normalizedAdds: string[],
  normalizedRemoves: string[]
): string[] {
  return unique(normalizedAdds.filter((label) => !normalizedRemoves.includes(label)))
}

export function isToolbarHandledAdd(label: string): boolean {
  return label === "UNREAD" || label === "INBOX" || isMoreMenuHandledAdd(label)
}

export function isToolbarHandledRemove(label: string): boolean {
  return label === "UNREAD" || label === "INBOX" || isMoreMenuHandledRemove(label)
}

export function isCustomLabel(label: string): boolean {
  return Boolean(label) && !isKnownSystemLabel(label)
}

export function cleanLegacyId(value: string | undefined): string {
  return (value || "")
    .replace(/^#/, "")
    .replace(/^thread-[af]:/i, "")
    .replace(/^msg-[af]:/i, "")
}

export function unique<T>(values: T[]): T[] {
  return [...new Set(values)]
}

export function getLabelTargetAliases(target: string): string[] {
  const normalized = normalizeLabelId(target)
  return unique([
    target,
    normalized,
    labelIdToName(target),
    labelIdToName(normalized)
  ].map(cleanMenuText).filter(Boolean))
}

export function normalizeComparableLabel(value: string): string {
  return normalizeLabelId(cleanMenuText(value)).toLowerCase()
}

export function cleanMenuText(value: string | null | undefined): string {
  return (value || "")
    .replace(/\s+/g, " ")
    .replace(/\(\d+\)$/, "")
    .trim()
}

function applyRequestedLabelIntent(
  rawLabel: string,
  operation: "add" | "remove",
  adds: string[],
  removes: string[],
  logs: string[]
): void {
  let label = normalizeLabelId(rawLabel.trim())
  if (!label) return

  if (isArchiveAlias(label)) {
    if (operation === "add") {
      removes.push("INBOX")
      logs.push(`Mapped add ${rawLabel} to remove INBOX.`)
    } else {
      adds.push("INBOX")
      logs.push(`Mapped remove ${rawLabel} to add INBOX.`)
    }
    return
  }

  if (isReadAlias(label)) {
    if (operation === "add") {
      removes.push("UNREAD")
      logs.push(`Mapped add ${rawLabel} to remove UNREAD.`)
    } else {
      adds.push("UNREAD")
      logs.push(`Mapped remove ${rawLabel} to add UNREAD.`)
    }
    return
  }

  if (isUnreadAlias(label)) {
    if (operation === "add") {
      adds.push("UNREAD")
    } else {
      removes.push("UNREAD")
    }
    return
  }

  if (isStarAlias(label)) {
    label = "STARRED"
  }

  if (operation === "add") {
    adds.push(label)
  } else {
    removes.push(label)
  }
}

function isArchiveAlias(label: string): boolean {
  const normalized = label.trim().toLowerCase()
  return ["archive", "archived", "归档", "封存"].includes(normalized)
}

function isReadAlias(label: string): boolean {
  const normalized = label.trim().toLowerCase()
  return [
    "read",
    "read_label",
    "mark_read",
    "mark as read",
    "已读",
    "已讀"
  ].includes(normalized)
}

function isUnreadAlias(label: string): boolean {
  const normalized = label.trim().toLowerCase()
  return [
    "unread",
    "unread_label",
    "mark_unread",
    "mark as unread",
    "未读",
    "未讀"
  ].includes(normalized)
}

function isStarAlias(label: string): boolean {
  const normalized = label.trim().toLowerCase()
  return [
    "star",
    "starred",
    "add_star",
    "add star",
    "星标",
    "星標"
  ].includes(normalized)
}

function isMoreMenuHandledAdd(label: string): boolean {
  return label === "STARRED"
}

function isMoreMenuHandledRemove(label: string): boolean {
  return label === "STARRED"
}

function isKnownSystemLabel(label: string): boolean {
  const normalized = normalizeLabelId(label)
  return systemLabels.some((systemLabel) =>
    systemLabel.id === normalized ||
    normalizeLabelId(systemLabel.name) === normalized ||
    systemLabel.name.toLowerCase() === label.toLowerCase()
  )
}
