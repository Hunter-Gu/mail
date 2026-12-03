import { describe, expect, it } from "vitest"

import { buildSjrPayload } from "../gmail/actions"
import { parseOmniLabelsResponse } from "../gmail/labels"

describe("parseOmniLabelsResponse", () => {
  it("extracts custom user label names from view=omni JSON", () => {
    const sample = `)]}'\n\n[[["ub",[],0],["omni",[["Daily",0,1],["Work/Projects",2,0],["^smartlabel_promo",0,0],["Receipts",1,0]]]]]`

    expect(parseOmniLabelsResponse(sample)).toEqual([
      "Daily",
      "Receipts",
      "Work/Projects"
    ])
  })
})

describe("buildSjrPayload", () => {
  it("builds batched s_jr payload with action codes and label arrays", () => {
    const payload = buildSjrPayload(
      [
        {
          actionCode: 4,
          threadId: "1a21e8d016743094",
          messageId: "1a21e8d016743094",
          addLabels: ["Daily"],
          removeLabels: []
        },
        {
          actionCode: 3,
          threadId: "1a21e8d016743094",
          messageId: "1a21e8d016743094"
        }
      ],
      "9c978eb5f0"
    )

    expect(payload[2]).toBe(2)
    expect(payload[6]).toBe("9c978eb5f0")
    expect(Array.isArray(payload[1])).toBe(true)
    expect((payload[1] as unknown[]).length).toBe(3)
  })
})
