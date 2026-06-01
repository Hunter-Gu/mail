import { delay } from "../state"
import { safeClick } from "./dom"
import { waitForGmailActionButton } from "./label-actions"
import { getLabelTargetAliases } from "./list-label-intents"
import type { BulkLabelActionReport, GmailActionLog } from "./list-label-types"

export async function clickBulkToolbarAction(args: {
  name: string
  requiredKeywords: string[]
  verifyKeywords?: string[]
  report: BulkLabelActionReport
  log: GmailActionLog
}): Promise<void> {
  const button = await waitForGmailActionButton(args.requiredKeywords, [], 2500)
  if (!safeClick(button)) {
    args.report.missing.push(args.name)
    args.log(`Could not find Gmail bulk toolbar action "${args.name}".`)
    return
  }

  args.report.clicked.push(args.name)
  args.log(`Clicked Gmail bulk toolbar action "${args.name}".`)
  await delay(500)

  if (args.verifyKeywords) {
    const verified = await waitForGmailActionButton(args.verifyKeywords, [], 1500)
    if (!verified) {
      args.report.missing.push(`${args.name} verification`)
      args.log(`Could not verify Gmail toolbar changed state after "${args.name}".`)
    }
  }
}

export async function clickBulkRemoveLabelToolbarAction(args: {
  label: string
  report: BulkLabelActionReport
  log: GmailActionLog
}): Promise<boolean> {
  const button = await waitForGmailActionButton(
    getRemoveLabelToolbarKeywords(args.label),
    ["manage labels"],
    1200
  )
  if (!safeClick(button)) {
    args.log(`No direct Gmail toolbar remove-label action was visible for "${args.label}".`)
    return false
  }

  const name = `remove label ${args.label}`
  args.report.clicked.push(name)
  args.log(`Clicked Gmail bulk toolbar remove-label action for "${args.label}".`)
  await delay(500)
  return true
}

function getRemoveLabelToolbarKeywords(label: string): string[] {
  return getLabelTargetAliases(label).flatMap((name) => [
    `remove label "${name}"`,
    `remove label “${name}”`,
    `remove label '${name}'`,
    `移除标签 "${name}"`,
    `移除標籤 "${name}"`,
    `删除标签 "${name}"`
  ])
}
