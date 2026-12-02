import type { TagRule, TriageResult, UnreadEmail } from "../types"

const DECISIONS_API_URL =
  "https://generativelanguage.googleapis.com/v1beta/decisions"
const DECISION_MODEL = "gemini-decision-1"
const MATCH_THRESHOLD = 0.5
const HIGHLIGHT_SCORE_THRESHOLD = 1.35
const MAX_QUESTIONS_PER_CALL = 900

export interface EmailForTriage {
  email: UnreadEmail
  bodyText: string
}

interface DecisionAnswer {
  type?: string
  noul?: number
  score?: number
  confidence?: number
}

interface DecisionsApiResponse {
  answers?: Record<string, DecisionAnswer>
  error?: { message?: string }
}

type DecisionQuestion =
  | {
      type: "noul"
      instructions: string
      criteria: {
        true_description: string
        false_description: string
      }
    }
  | {
      type: "score"
      instructions: string
      criteria: string[]
    }

const URGENCY_CRITERIA = [
  "Routine or low-stakes: no urgency, safe to check later or ignore.",
  "Notable: worth noticing soon, such as a normal bill, delivery, or teammate message.",
  "High-stakes or urgent: security alert, expiring domain/account, failed payment, large charge, or tight deadline."
]

export async function triageEmailsBatch(
  items: EmailForTriage[],
  tags: TagRule[]
): Promise<TriageResult[]> {
  if (items.length === 0) return []

  const activeTags = tags.filter((t) => t.name.trim().length > 0)
  if (activeTags.length === 0) {
    const now = Date.now()
    return items.map(({ email }) => ({
      id: email.id,
      tagIds: [],
      scores: {},
      urgencyScore: 0,
      highlighted: false,
      sortedAt: now
    }))
  }

  const apiKey = import.meta.env.WXT_GEMINI_API_KEY
  if (!apiKey) {
    throw new Error(
      "Missing WXT_GEMINI_API_KEY in packages/wxt/.env for Gemini Decisions API."
    )
  }

  const questionsPerEmail = activeTags.length + 1
  const maxEmailsPerBatch = Math.max(
    1,
    Math.floor(MAX_QUESTIONS_PER_CALL / questionsPerEmail)
  )
  const results: TriageResult[] = []

  for (let i = 0; i < items.length; i += maxEmailsPerBatch) {
    const chunk = items.slice(i, i + maxEmailsPerBatch)
    const chunkResults = await evaluateChunk(chunk, activeTags, apiKey)
    results.push(...chunkResults)
  }

  return results
}

async function evaluateChunk(
  items: EmailForTriage[],
  tags: TagRule[],
  apiKey: string
): Promise<TriageResult[]> {
  const input = buildSharedInput(items)
  const questions: Record<string, DecisionQuestion> = {}

  items.forEach((_, emailIdx) => {
    tags.forEach((tag, tagIdx) => {
      const key = `m_${emailIdx}__t_${tagIdx}`
      const desc =
        tag.description.trim() || `Emails that belong under "${tag.name}".`
      questions[key] = {
        type: "noul",
        instructions: `Does email [m_${emailIdx}] match the tag "${tag.name}"?`,
        criteria: {
          true_description: desc,
          false_description: `Email [m_${emailIdx}] does not match the "${tag.name}" criteria.`
        }
      }
    })

    questions[`m_${emailIdx}__urgency`] = {
      type: "score",
      instructions: `How urgent or high-stakes is email [m_${emailIdx}] for the recipient?`,
      criteria: URGENCY_CRITERIA
    }
  })

  const response = await fetch(DECISIONS_API_URL, {
    method: "POST",
    headers: {
      "x-goog-api-key": apiKey,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: DECISION_MODEL,
      input,
      questions
    })
  })

  const data = (await response.json().catch(() => ({}))) as DecisionsApiResponse
  if (!response.ok) {
    throw new Error(
      data.error?.message || `Gemini Decisions API error (${response.status}).`
    )
  }

  return parseMultiLabelDecisionsResponse(
    data,
    items.map((item) => item.email.id),
    tags
  )
}

function buildSharedInput(items: EmailForTriage[]): string {
  const blocks = items.map(({ email, bodyText }, index) => {
    const content = (bodyText || email.summary || "").trim()
    return [
      `[m_${index}]`,
      `From: ${email.senderName} <${email.senderEmail}>`,
      `Subject: ${email.subject}`,
      content ? `Content: ${content}` : ""
    ]
      .filter(Boolean)
      .join("\n")
  })

  return `Unread emails:\n\n${blocks.join("\n\n---\n\n")}`
}

export function parseMultiLabelDecisionsResponse(
  response: DecisionsApiResponse,
  emailIds: string[],
  tags: TagRule[],
  threshold = MATCH_THRESHOLD,
  highlightThreshold = HIGHLIGHT_SCORE_THRESHOLD
): TriageResult[] {
  const now = Date.now()
  const answers = response.answers ?? {}

  return emailIds.map((id, emailIdx) => {
    const tagIds: string[] = []
    const scores: Record<string, number> = {}

    tags.forEach((tag, tagIdx) => {
      const answer = answers[`m_${emailIdx}__t_${tagIdx}`]
      const prob = typeof answer?.noul === "number" ? answer.noul : 0
      scores[tag.id] = prob
      if (prob >= threshold) {
        tagIds.push(tag.id)
      }
    })

    const urgencyAnswer = answers[`m_${emailIdx}__urgency`]
    const urgencyScore =
      typeof urgencyAnswer?.score === "number" ? urgencyAnswer.score : 0

    return {
      id,
      tagIds,
      scores,
      urgencyScore,
      highlighted: urgencyScore >= highlightThreshold,
      sortedAt: now
    }
  })
}
