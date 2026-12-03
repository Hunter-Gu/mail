import type { TagRule, TriageResult, UnreadEmail } from "../types"

const DECISIONS_API_URL =
  "https://generativelanguage.googleapis.com/v1beta/decisions"
const DECISION_MODEL = "gemini-decision-1"
const MATCH_THRESHOLD = 0.5
const WORTH_READING_THRESHOLD = 0.5
const MAX_QUESTIONS_PER_CALL = 900

export interface EmailForTriage {
  email: UnreadEmail
  bodyText: string
}

interface DecisionAnswer {
  type?: string
  noul?: number
  confidence?: number
}

interface DecisionsApiResponse {
  answers?: Record<string, DecisionAnswer>
  error?: { message?: string }
}

interface NoulQuestion {
  type: "noul"
  instructions: string
  criteria: {
    true_description: string
    false_description: string
  }
}

export async function triageEmailsBatch(
  items: EmailForTriage[],
  tags: TagRule[]
): Promise<TriageResult[]> {
  if (items.length === 0) return []

  const activeTags = tags.filter((t) => t.name.trim().length > 0)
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
  const questions: Record<string, NoulQuestion> = {}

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

    questions[`m_${emailIdx}__worth_reading`] = {
      type: "noul",
      instructions: `Should email [m_${emailIdx}] be highlighted as worth opening and reading? Emails NOT highlighted will be pre-selected to mark as read. When uncertain or borderline, answer YES so important emails are never missed.`,
      criteria: {
        true_description:
          "The recipient needs, should, or would want to open and read this email (requires a reply or action, important bill/receipt/security alert, personal message, genuinely useful update, or any borderline/uncertain case).",
        false_description:
          "Clearly safe to pre-select and mark as read without opening (obvious marketing promos, sales discounts, one-time login codes, generic social notifications, or routine automated noise)."
      }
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
  worthReadingThreshold = WORTH_READING_THRESHOLD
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

    const worthAnswer = answers[`m_${emailIdx}__worth_reading`]
    const worthProb =
      typeof worthAnswer?.noul === "number" ? worthAnswer.noul : 0.5

    return {
      id,
      tagIds,
      scores,
      urgencyScore: worthProb,
      highlighted: worthProb >= worthReadingThreshold,
      sortedAt: now
    }
  })
}
