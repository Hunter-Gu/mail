import { useState } from "react"
import { Plus, Trash2, X } from "lucide-react"

import { Button } from "@/src/ui/button"
import { Input } from "@/src/ui/input"
import { Separator } from "@/src/ui/separator"
import { Textarea } from "@/src/ui/textarea"
import type { TagRule } from "../types"

interface TagConfigSheetProps {
  initialTags: TagRule[]
  sorting: boolean
  hasUnread: boolean
  onClose: () => void
  onSave: (tags: TagRule[], resort: boolean) => void
}

export function TagConfigSheet({
  initialTags,
  sorting,
  hasUnread,
  onClose,
  onSave
}: TagConfigSheetProps) {
  const [drafts, setDrafts] = useState<TagRule[]>(() =>
    initialTags.map((t) => ({ ...t }))
  )

  const handleUpdate = <K extends "name" | "description" | "highlight">(
    index: number,
    field: K,
    value: TagRule[K]
  ) => {
    setDrafts((prev) =>
      prev.map((item, i) => (i === index ? { ...item, [field]: value } : item))
    )
  }

  const handleRemove = (index: number) => {
    setDrafts((prev) => prev.filter((_, i) => i !== index))
  }

  const handleAdd = () => {
    setDrafts((prev) => [
      ...prev,
      {
        id: `tag_${Date.now()}_${prev.length}`,
        name: "",
        description: "",
        highlight: false
      }
    ])
  }

  const validTags = drafts.filter((t) => t.name.trim().length > 0)

  return (
    <div className="absolute inset-0 z-30 flex flex-col bg-background text-foreground">
      <header className="flex h-12 shrink-0 items-center justify-between px-4">
        <h2 className="text-[14px] font-semibold tracking-tight">Tags</h2>
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={onClose}
          aria-label="Close tags settings"
        >
          <X className="size-4" />
        </Button>
      </header>

      <Separator />

      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-3">
        <p className="mb-3 text-[12px] leading-relaxed text-muted-foreground">
          Each email is evaluated against every tag independently and can appear
          under multiple tags.
        </p>

        <div className="space-y-3">
          {drafts.map((tag, index) => (
            <div
              key={tag.id}
              className="rounded-lg border border-border bg-muted/30 p-3"
            >
              <div className="flex items-center gap-2">
                <Input
                  value={tag.name}
                  onChange={(e) => handleUpdate(index, "name", e.target.value)}
                  placeholder="Tag name (e.g. Action, FYI)"
                  className="bg-background font-medium"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => handleRemove(index)}
                  disabled={drafts.length <= 1}
                  aria-label="Delete tag"
                  className="shrink-0 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
              <Textarea
                value={tag.description}
                onChange={(e) =>
                  handleUpdate(index, "description", e.target.value)
                }
                rows={2}
                placeholder="Rule or description (what emails should match this tag?)"
                className="mt-2 min-h-14 resize-none bg-background text-[12px] leading-relaxed"
              />
              <label className="mt-2 flex cursor-pointer items-center gap-2 text-[11.5px] text-muted-foreground select-none">
                <input
                  type="checkbox"
                  checked={Boolean(tag.highlight)}
                  onChange={(e) =>
                    handleUpdate(index, "highlight", e.target.checked)
                  }
                  className="size-3.5 accent-foreground"
                />
                <span>Highlight worth-reading emails in this tag</span>
              </label>
            </div>
          ))}
        </div>

        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={handleAdd}
          className="mt-3 w-full"
        >
          <Plus className="size-3.5" />
          Add tag
        </Button>
      </div>

      <Separator />

      <footer className="flex shrink-0 items-center justify-between gap-2 px-4 py-2.5">
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={onClose}
          className="text-muted-foreground"
        >
          Cancel
        </Button>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={validTags.length === 0}
            onClick={() => onSave(validTags, false)}
          >
            Save
          </Button>
          <Button
            type="button"
            size="xs"
            disabled={validTags.length === 0 || sorting || !hasUnread}
            onClick={() => onSave(validTags, true)}
          >
            Save &amp; Re-sort
          </Button>
        </div>
      </footer>
    </div>
  )
}
