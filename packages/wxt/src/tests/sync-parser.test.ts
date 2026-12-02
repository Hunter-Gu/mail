import { describe, expect, it } from "vitest"

import {
  normalizeGmailId,
  parsePageNumberFromHash,
  parseSyncBvResponse
} from "../gmail/sync-parser"

describe("parseSyncBvResponse", () => {
  it("extracts thread metadata, hex ID, sender, snippet, and unread flag from i/bv payload", () => {
    const sample = `)]}'\n[0,null,[[["All the trusted picks","Order from these familiar favourites",1795525799341,"thread-f:1882745260121874645",[["msg-f:1882745260121874645",[1,"uber@uber.com","Uber Eats"],null,null,null,null,1795525799341,null,null,"Order from these familiar favourites \u034f \u034f",["^all","^i","^u"]]]]]]]`

    const emails = parseSyncBvResponse(sample)
    expect(emails).toHaveLength(1)
    expect(emails[0]).toMatchObject({
      id: normalizeGmailId("msg-f:1882745260121874645"),
      subject: "All the trusted picks",
      summary: "Order from these familiar favourites",
      senderName: "Uber Eats",
      senderEmail: "uber@uber.com",
      isUnread: true
    })
    expect(emails[0].id).toMatch(/^[0-9a-f]{16}$/)
  })
})

describe("parsePageNumberFromHash", () => {
  it("parses Gmail inbox page numbers", () => {
    expect(parsePageNumberFromHash("#inbox")).toBe(1)
    expect(parsePageNumberFromHash("#inbox/p2")).toBe(2)
    expect(parsePageNumberFromHash("#inbox/p12")).toBe(12)
  })
})
