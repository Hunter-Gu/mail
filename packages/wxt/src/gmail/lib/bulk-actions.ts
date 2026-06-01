import {
  MARK_READ_KEYWORDS,
  MARK_UNREAD_KEYWORDS,
  collectVisibleActionCandidateLabels
} from "./label-actions"
import { applyCustomLabelChanges } from "./list-label-as-actions"
import {
  buildExpectedLabelIds,
  cleanLegacyId,
  isCustomLabel,
  isToolbarHandledAdd,
  isToolbarHandledRemove,
  normalizeRequestedLabelChanges,
  unique
} from "./list-label-intents"
import type { BulkLabelActionReport } from "./list-label-types"
import {
  clearSelectedThreadRows,
  selectVisibleThreadRows
} from "./list-row-selection"
import { applyStarAction } from "./list-star-actions"
import { clickBulkToolbarAction } from "./list-toolbar-actions"
import { isLegacyThreadId } from "./thread-fallbacks"

export type { BulkLabelActionReport } from "./list-label-types"

export async function applyBulkListLabelActions(
  messageIds: string[],
  addLabelIds: string[],
  removeLabelIds: string[]
): Promise<BulkLabelActionReport> {
  const normalizedIds = unique(messageIds.map(cleanLegacyId).filter(isLegacyThreadId))
  const normalizedChanges = normalizeRequestedLabelChanges(addLabelIds, removeLabelIds)
  const normalizedAdds = normalizedChanges.adds
  const normalizedRemoves = normalizedChanges.removes
  const report = createBulkLabelActionReport()
  const log = (message: string) => report.logs.push(`[bulk-actions] ${message}`)
  normalizedChanges.logs.forEach(log)

  if (!validateBulkLabelRequest(normalizedIds, normalizedAdds, normalizedRemoves, report, log)) {
    return report
  }

  const selection = await selectVisibleThreadRows(normalizedIds, log)
  report.selectedIds = selection.selectedIds
  for (const id of selection.missingIds) {
    report.failed.push({
      id,
      error: "Thread row is not visible in the current Gmail list page."
    })
  }
  if (selection.missingIds.length > 0) {
    report.success = false
    report.missing.push(`visible rows: ${selection.missingIds.join(", ")}`)
    report.visibleActionCandidates = collectVisibleActionCandidateLabels()
    await clearSelectedThreadRows(selection.selectedRows)
    return report
  }

  await applySystemListLabelActions({
    normalizedAdds,
    normalizedRemoves,
    selectedRows: selection.selectedRows,
    report,
    log
  })

  const customAdds = normalizedAdds.filter(isCustomLabel)
  const customRemoves = normalizedRemoves.filter(isCustomLabel)
  if (customAdds.length > 0 || customRemoves.length > 0) {
    await applyCustomLabelChanges(customAdds, customRemoves, report, log)
  }

  report.success = report.missing.length === 0
  if (!report.success) {
    report.visibleActionCandidates = collectVisibleActionCandidateLabels()
    await clearSelectedThreadRows(selection.selectedRows)
    return report
  }

  report.updatedIds = normalizedIds
  report.messages = normalizedIds.map((id) => ({
    id,
    threadId: id,
    labelIds: buildExpectedLabelIds(normalizedAdds, normalizedRemoves)
  }))
  return report
}

function createBulkLabelActionReport(): BulkLabelActionReport {
  return {
    success: true,
    updatedIds: [],
    messages: [],
    failed: [],
    clicked: [],
    missing: [],
    selectedIds: [],
    logs: [],
    visibleActionCandidates: []
  }
}

function validateBulkLabelRequest(
  normalizedIds: string[],
  normalizedAdds: string[],
  normalizedRemoves: string[],
  report: BulkLabelActionReport,
  log: (message: string) => void
): boolean {
  if (normalizedIds.length === 0) {
    report.success = false
    report.missing.push("message ids")
    log("No valid legacy Gmail thread ids were provided.")
    return false
  }

  const unsupportedAdds = normalizedAdds.filter((label) =>
    !isToolbarHandledAdd(label) && !isCustomLabel(label)
  )
  const unsupportedRemoves = normalizedRemoves.filter((label) =>
    !isToolbarHandledRemove(label) && !isCustomLabel(label)
  )
  if (unsupportedAdds.length > 0 || unsupportedRemoves.length > 0) {
    report.success = false
    report.missing.push(
      `unsupported list label actions: add=${unsupportedAdds.join(",") || "none"} remove=${unsupportedRemoves.join(",") || "none"}`
    )
    log("Supported list actions are read/unread, star/unstar, archive/move to inbox, one custom Move to target, and one direct custom remove-label action.")
    return false
  }

  const customAdds = normalizedAdds.filter(isCustomLabel)
  const customRemoves = normalizedRemoves.filter(isCustomLabel)
  if (customAdds.length > 1) {
    report.success = false
    report.missing.push(`custom label move target: ${customAdds.join(", ")}`)
    log("Custom label add uses Gmail's Move to menu and supports one destination label at a time.")
    return false
  }
  if (customRemoves.length > 1) {
    report.success = false
    report.missing.push(`direct remove label target: ${customRemoves.join(", ")}`)
    log("Custom label remove only supports one visible direct remove-label toolbar action at a time.")
    return false
  }
  if (customAdds.length > 0 && customRemoves.length > 0) {
    report.success = false
    report.missing.push("custom label add/remove combination")
    log("Cannot combine Gmail Move to custom-label add with direct custom-label removal in one list action.")
    return false
  }

  const conflictingLabels = normalizedAdds.filter((label) =>
    normalizedRemoves.includes(label)
  )
  if (conflictingLabels.length > 0) {
    report.success = false
    report.missing.push(`conflicting label changes: ${conflictingLabels.join(", ")}`)
    log("Cannot add and remove the same label in one bulk action.")
    return false
  }

  return true
}

async function applySystemListLabelActions(args: {
  normalizedAdds: string[]
  normalizedRemoves: string[]
  selectedRows: HTMLElement[]
  report: BulkLabelActionReport
  log: (message: string) => void
}): Promise<void> {
  if (args.normalizedRemoves.includes("UNREAD")) {
    await clickBulkToolbarAction({
      name: "mark read",
      requiredKeywords: MARK_READ_KEYWORDS,
      verifyKeywords: MARK_UNREAD_KEYWORDS,
      report: args.report,
      log: args.log
    })
  } else if (args.normalizedAdds.includes("UNREAD")) {
    await clickBulkToolbarAction({
      name: "mark unread",
      requiredKeywords: MARK_UNREAD_KEYWORDS,
      verifyKeywords: MARK_READ_KEYWORDS,
      report: args.report,
      log: args.log
    })
  }

  if (args.normalizedAdds.includes("STARRED")) {
    await applyStarAction({
      starred: true,
      name: "add star",
      requiredKeywords: ["add star", "star", "加星", "添加星标", "加上星标"],
      excludedKeywords: ["remove star", "unstar", "取消星标", "移除星标"],
      selectedRows: args.selectedRows,
      report: args.report,
      log: args.log
    })
  } else if (args.normalizedRemoves.includes("STARRED")) {
    await applyStarAction({
      starred: false,
      name: "remove star",
      requiredKeywords: ["remove star", "unstar", "取消星标", "移除星标"],
      selectedRows: args.selectedRows,
      report: args.report,
      log: args.log
    })
  }

  if (args.normalizedAdds.includes("INBOX")) {
    await clickBulkToolbarAction({
      name: "move to inbox",
      requiredKeywords: ["move to inbox", "移至收件箱", "移到收件箱"],
      report: args.report,
      log: args.log
    })
  } else if (args.normalizedRemoves.includes("INBOX")) {
    await clickBulkToolbarAction({
      name: "archive",
      requiredKeywords: ["archive", "归档"],
      report: args.report,
      log: args.log
    })
  }
}
