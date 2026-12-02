import { describe, expect, it } from "vitest"

import { parseAtomFeedXml } from "../gmail/atom"
import { extractPlainTextFromPrintView } from "../gmail/content"

describe("parseAtomFeedXml", () => {
  it("parses unread entries and fullcount from Gmail Atom XML", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<feed version="0.3" xmlns="http://purl.org/atom/ns#">
  <fullcount>12</fullcount>
  <entry>
    <title>Re: Q3 &amp; Q4 Roadmap</title>
    <summary>Can we move Thursday&#39;s review to 10am?</summary>
    <link rel="alternate" href="https://mail.google.com/mail?account_id=me@gmail.com&amp;message_id=1a22f85374163628&amp;view=conv" type="text/html"/>
    <issued>2026-06-01T15:20:00Z</issued>
    <author>
      <name>David Chen</name>
      <email>david@acme.io</email>
    </author>
  </entry>
</feed>`

    const result = parseAtomFeedXml(xml)
    expect(result.fullCount).toBe(12)
    expect(result.emails).toHaveLength(1)
    expect(result.emails[0]).toEqual({
      id: "1a22f85374163628",
      subject: "Re: Q3 & Q4 Roadmap",
      summary: "Can we move Thursday's review to 10am?",
      senderName: "David Chen",
      senderEmail: "david@acme.io",
      issued: "2026-06-01T15:20:00Z",
      link: "https://mail.google.com/mail?account_id=me@gmail.com&message_id=1a22f85374163628&view=conv",
      isUnread: true
    })
  })
})

describe("extractPlainTextFromPrintView", () => {
  it("strips scripts, styles, and tags cleanly", () => {
    const html = `<html><head><style>body{color:red}</style></head>
      <body><div class="maincontent"><p>Hello &amp; welcome!</p><br/><p>Line 2</p></div></body></html>`

    expect(extractPlainTextFromPrintView(html)).toBe("Hello & welcome!\n\nLine 2")
  })
})
