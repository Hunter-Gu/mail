import { describe, expect, it } from "vitest"

import { buildSjrPayload } from "../gmail/actions"

describe("buildSjrPayload", () => {
  it("builds batched s_jr mark-as-read payload", () => {
    const payload = buildSjrPayload(
      [
        {
          actionCode: 1,
          threadId: "1a21e8d016743094",
          messageId: "1a21e8d016743094"
        }
      ],
      "9c978eb5f0"
    )

    expect(payload[2]).toBe(2)
    expect(payload[6]).toBe("9c978eb5f0")
    expect(Array.isArray(payload[1])).toBe(true)
    expect((payload[1] as unknown[]).length).toBe(2)
  })
})
