import { Check } from "lucide-react"

import { cn } from "@/src/lib/utils"
import type { UnreadEmail } from "../types"

interface EmailRowProps {
  email: UnreadEmail
  active: boolean
  highlighted?: boolean
  read?: boolean
  selected?: boolean
  otherTagNames?: string[]
  onToggleSelect: (messageId: string) => void
  onMarkRead: (messageId: string) => void
  onOpen: (messageId: string) => void
}

export function EmailRow({
  email,
  active,
  highlighted = false,
  read = false,
  selected = false,
  otherTagNames = [],
  onToggleSelect,
  onMarkRead,
  onOpen
}: EmailRowProps) {
  return (
    <div
      className={cn(
        "group relative flex w-full min-w-0 items-start gap-2.5 border-b border-border px-3.5 py-2.5 transition-colors hover:bg-accent",
        highlighted && "bg-muted/35",
        read && "opacity-55",
        active && "bg-accent"
      )}
    >
      {highlighted ? (
        <span
          aria-hidden="true"
          className="absolute inset-y-2 left-0 w-[2.5px] rounded-r-full bg-destructive"
        />
      ) : null}

      <input
        type="checkbox"
        checked={selected}
        onChange={() => onToggleSelect(email.id)}
        aria-label={`Select ${email.subject}`}
        className="mt-1 size-3.5 shrink-0 cursor-pointer accent-foreground"
      />

      <button
        type="button"
        onClick={() => onOpen(email.id)}
        className="min-w-0 flex-1 text-left"
      >
        <div className="flex min-w-0 items-baseline justify-between gap-2">
          <span className="flex min-w-0 flex-1 items-center gap-1.5">
            {highlighted ? (
              <span
                className="size-1.5 shrink-0 rounded-full bg-destructive"
                title="Worth reading"
              />
            ) : null}
            <span
              className={cn(
                "min-w-0 truncate text-[13px] text-foreground",
                read ? "font-normal" : "font-semibold"
              )}
            >
              {email.senderName}
            </span>
          </span>

          <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground/75 group-hover:hidden">
            {formatShortTime(email.issued)}
          </span>
        </div>

        <div className="mt-0.5 truncate text-[12.5px] text-foreground/90">
          {email.subject}
        </div>

        {email.summary ? (
          <div className="mt-1 line-clamp-2 break-words text-[12px] leading-snug text-muted-foreground">
            {email.summary}
          </div>
        ) : null}

        {otherTagNames.length > 0 ? (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {otherTagNames.map((name) => (
              <span
                key={name}
                className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground"
              >
                {name}
              </span>
            ))}
          </div>
        ) : null}
      </button>

      <button
        type="button"
        onClick={() => onMarkRead(email.id)}
        title="Mark as read"
        aria-label="Mark as read"
        className="mt-0.5 hidden size-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-background hover:text-foreground group-hover:inline-flex"
      >
        <Check className="size-3.5" />
      </button>
    </div>
  )
}

export function formatShortTime(iso: string): string {
  if (!iso) return ""
  const ts = Date.parse(iso)
  if (Number.isNaN(ts)) return ""

  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000))
  if (diffMin < 1) return "now"
  if (diffMin < 60) return `${diffMin}m`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h`
  const diffDay = Math.floor(diffHr / 24)
  if (diffDay < 7) return `${diffDay}d`

  return new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric"
  })
}
