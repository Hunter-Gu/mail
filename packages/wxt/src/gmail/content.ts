import { decodeXmlEntities } from "./atom"

const GMAIL_HOME_URL = "https://mail.google.com/mail/u/0/"
const MAX_BODY_CHARS = 1500

let cachedIk: string | null = null

export async function getGmailIk(): Promise<string | null> {
  if (cachedIk) return cachedIk

  const response = await fetch(GMAIL_HOME_URL, {
    credentials: "include",
    cache: "no-store"
  })
  if (!response.ok) return null

  const html = await response.text()
  const match =
    html.match(/GM_ID_KEY\s*=\s*["']([^"']+)["']/) ||
    html.match(/"ik":"([^"]+)"/) ||
    html.match(/GLOBALS\s*=\s*\[(?:[^,\]]*,){9}\s*"([^"]+)"/)

  if (match?.[1]) {
    cachedIk = match[1]
    return cachedIk
  }

  return null
}

export async function fetchEmailBodyText(
  messageId: string,
  ik: string
): Promise<string> {
  const url = `${GMAIL_HOME_URL}?ui=2&ik=${encodeURIComponent(ik)}&view=pt&search=all&th=${encodeURIComponent(messageId)}`

  const response = await fetch(url, {
    credentials: "include",
    cache: "no-store"
  })

  if (!response.ok) return ""

  const html = await response.text()
  return extractPlainTextFromPrintView(html).slice(0, MAX_BODY_CHARS)
}

export function extractPlainTextFromPrintView(html: string): string {
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<head[\s\S]*?<\/head>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")

  return decodeXmlEntities(cleaned)
    .replace(/[ \t]+/g, " ")
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}
