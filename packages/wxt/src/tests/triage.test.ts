import { describe, expect, it } from "vitest"

import { parseMultiLabelDecisionsResponse } from "../ai/triage"
import type { TagRule } from "../types"

describe("parseMultiLabelDecisionsResponse", () => {
  it("assigns multiple tags and sets highlight from worth_reading probability", () => {
    const tags: TagRule[] = [
      { id: "action", name: "Action", description: "Needs reply", highlight: true },
      { id: "fyi", name: "FYI", description: "Bills and notices", highlight: true },
      { id: "promotions", name: "Promotions", description: "Promos", highlight: false }
    ]

    const results = parseMultiLabelDecisionsResponse(
      {
        answers: {
          m_0__t_0: { type: "noul", noul: 0.92, confidence: 0.92 },
          m_0__t_1: { type: "noul", noul: 0.85, confidence: 0.85 },
          m_0__t_2: { type: "noul", noul: 0.04, confidence: 0.96 },
          m_0__worth_reading: { type: "noul", noul: 0.91, confidence: 0.91 },

          m_1__t_0: { type: "noul", noul: 0.12, confidence: 0.88 },
          m_1__t_1: { type: "noul", noul: 0.08, confidence: 0.92 },
          m_1__t_2: { type: "noul", noul: 0.91, confidence: 0.91 },
          m_1__worth_reading: { type: "noul", noul: 0.06, confidence: 0.94 }
        }
      },
      ["id_a", "id_b"],
      tags
    )

    expect(results).toHaveLength(2)
    expect(results[0]).toMatchObject({
      id: "id_a",
      tagIds: ["action", "fyi"],
      urgencyScore: 0.91,
      highlighted: true
    })
    expect(results[1]).toMatchObject({
      id: "id_b",
      tagIds: ["promotions"],
      urgencyScore: 0.06,
      highlighted: false
    })
  })
})
