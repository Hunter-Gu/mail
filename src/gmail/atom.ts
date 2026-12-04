import type { UnreadEmail } from "../types"

const ATOM_FEED_URL = "https://mail.google.com/mail/u/0/feed/atom"

export interface AtomFeedResult {
  emails: UnreadEmail[]
  fullCount: number
}

export async function fetchUnreadAtomFeed(): Promise<AtomFeedResult> {
  const response = await fetch(ATOM_FEED_URL, {
    credentials: "include",
    cache: "no-store"
  })

  if (response.status === 401 || response.status === 403) {
    throw new Error("Please sign in to Gmail in this browser first.")
  }

  if (!response.ok) {
    throw new Error(`Failed to fetch Gmail feed (${response.status}).`)
  }

  const xml = await response.text()
  if (!xml.includes("<feed")) {
    throw new Error("Please sign in to Gmail in this browser first.")
  }

  return parseAtomFeedXml(xml)
}

export function parseAtomFeedXml(xml: string): AtomFeedResult {
  const fullCountMatch = xml.match(/<fullcount>(\d+)<\/fullcount>/i)
  const fullCount = fullCountMatch ? Number.parseInt(fullCountMatch[1], 10) : 0

  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/gi) ?? []
  const emails: UnreadEmail[] = []

  for (const entry of entries) {
    const linkMatch = entry.match(/<link[^>]*href="([^"]+)"/i)
    const link = decodeXmlEntities(linkMatch?.[1] ?? "")
    const idMatch =
      link.match(/message_id=([0-9a-f]+)/i) ||
      entry.match(/<id>[^<]*:([0-9a-f]+)<\/id>/i)
    const id = idMatch?.[1]

    if (!id) continue

    const subject =
      extractTagText(entry, "title") || "(No subject)"
    const summary = extractTagText(entry, "summary")
    const issued =
      extractTagText(entry, "issued") || extractTagText(entry, "modified")

    const authorBlock = entry.match(/<author>[\s\S]*?<\/author>/i)?.[0] ?? ""
    const senderEmail = extractTagText(authorBlock, "email")
    const senderName =
      extractTagText(authorBlock, "name") || senderEmail || "Unknown"

    emails.push({
      id,
      subject,
      summary,
      senderName,
      senderEmail,
      issued,
      link,
      isUnread: true
    })
  }

  return {
    emails,
    fullCount: fullCount || emails.length
  }
}

function extractTagText(xml: string, tag: string): string {
  const match = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"))
  if (!match) return ""
  return decodeXmlEntities(match[1]).replace(/\s+/g, " ").trim()
}

export function decodeXmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      String.fromCodePoint(Number.parseInt(dec, 10))
    )
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
}
