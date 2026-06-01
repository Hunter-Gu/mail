import { delay } from "../state"
import { clickGmailButton, safeClick } from "./dom"
import { waitForGmailActionButton } from "./label-actions"
import type { BulkLabelActionReport, GmailActionLog } from "./list-label-types"
import {
  closeOpenMenu,
  findLabelMenuItem,
  waitForMenuItems
} from "./list-more-menu"
import { clickBulkRemoveLabelToolbarAction } from "./list-toolbar-actions"

export async function applyCustomLabelChanges(
  addLabels: string[],
  removeLabels: string[],
  report: BulkLabelActionReport,
  log: GmailActionLog
): Promise<void> {
  for (const label of addLabels) {
    await moveSelectedRowsToLabel(label, report, log)
  }
  for (const label of removeLabels) {
    await removeCustomLabelViaDirectToolbar(label, report, log)
  }
}

async function moveSelectedRowsToLabel(
  label: string,
  report: BulkLabelActionReport,
  log: GmailActionLog
): Promise<void> {
  const button = await waitForGmailActionButton(
    ["move to", "移至", "移到", "移动到", "移動到"],
    ["move to inbox", "show more messages", "older", "newer"],
    2500
  )
  if (!safeClick(button)) {
    report.missing.push(`move to ${label}`)
    log(`Could not find Gmail bulk toolbar Move to action for "${label}".`)
    return
  }

  report.clicked.push("move to")
  log(`Clicked Gmail bulk toolbar Move to action for "${label}".`)
  await delay(400)

  const target = findLabelMenuItem(label, await waitForMenuItems())
  if (!target) {
    report.missing.push(`move to ${label}`)
    log(`Could not find Move to menu item for "${label}".`)
    closeOpenMenu()
    return
  }

  clickGmailButton(target)
  report.clicked.push(`move to ${label}`)
  log(`Clicked Move to menu item for "${label}".`)
  await delay(600)
}

async function removeCustomLabelViaDirectToolbar(
  label: string,
  report: BulkLabelActionReport,
  log: GmailActionLog
): Promise<void> {
  const removed = await clickBulkRemoveLabelToolbarAction({ label, report, log })
  if (!removed) {
    report.missing.push(`remove label ${label}`)
    log(`Gmail did not show a direct remove-label toolbar action for "${label}".`)
  }
}
