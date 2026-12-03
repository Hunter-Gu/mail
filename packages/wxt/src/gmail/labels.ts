import { getGmailIk } from "./content"

const GMAIL_HOME_URL = "https://mail.google.com/mail/u/0/"

export async function fetchGmailLabels(): Promise<string[]> {
  const ik = await getGmailIk()
  if (!ik) return []

  const url = `${GMAIL_HOME_URL}?ui=2&ik=${encodeURIComponent(ik)}&view=omni&rt=j`
  const response = await fetch(url, {
    credentials: "include",
    cache: "no-store"
  })
  if (!response.ok) return []

  const text = await response.text()
  return parseOmniLabelsResponse(text)
}

export function parseOmniLabelsResponse(rawText: string): string[] {
  const cleaned = rawText.trim().replace(/^\)\]\}'\s*/, "").trim()
  if (!cleaned) return []

  let parsed: unknown
  try {
    parsed = JSON.parse(cleaned)
  } catch {
    return []
  }

  const labels = new Set<string>()
  visitOmni(parsed, labels)
  return Array.from(labels).sort((a, b) => a.localeCompare(b))
}

function visitOmni(node: unknown, out: Set<string>): void {
  if (!Array.isArray(node)) return

  if (
    (node[0] === "omni" || node[0] === "ld") &&
    Array.isArray(node[1])
  ) {
    for (const entry of node[1]) {
      if (Array.isArray(entry) && typeof entry[0] === "string") {
        const name = entry[0].trim()
        if (looksLikeUserLabelName(name)) {
          out.add(name)
        }
      }
    }
    return
  }

  for (const child of node) {
    if (Array.isArray(child)) {
      visitOmni(child, out)
    }
  }
}

function looksLikeUserLabelName(value: string): boolean {
  return (
    value.length > 0 &&
    value.length < 120 &&
    !value.startsWith("^") &&
    !/[<>]/.test(value) &&
    !/^https?:\/\//i.test(value)
  )
}
