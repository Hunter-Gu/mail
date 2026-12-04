# Agents

Read ./README.md for more details about project.

## Project docs

- `docs/`: facts only, i.e. how things are now: the project's goals, direction and what it won't do; design, features, architecture, conventions, current state. Never plans, research, TODOs or "how we'll do X".
  - Only the current state: no dates, no history ("used to", "changed from", "tried"), nothing undecided or planned for later.
  - Never link to `tasks/`. Docs stand on their own; tasks may link to docs, not the other way round.
  - When something changes, rewrite the doc to the new state. The history lives in tasks and git.
  - No stale content. Whatever is no longer true (a removed feature, an old name, code or paths that no longer exist) is deleted, not kept or marked as old. When a change makes a doc wrong, fix or delete that part in the same change.
- `tasks/`: everything that has a process: plans, PRDs, research, marketing work, direction discussions, TODO lists. Rules below.

## Tasks

### What a task is

A task is one piece of work or one discussion with its own goal: a feature plan, a PRD, a research question, a marketing push, an investigation that needed decisions, a direction discussion. It records why, what was decided, what happened and what came out, so the work can be picked up later without the conversation it happened in.

Not a task: a trivial fix a commit message explains, or a fact (write facts in `docs/`).

### New file or existing one

- New goal: new file.
- Same goal, more work (next step, follow-up, rework): append to that task's Log. Don't open a second file.
- A task that replaces an older one says so at the top, and the older one gets a line pointing to the new one.

### File names

`tasks/YYYY_MM_DD-N-<name>.md`

- `YYYY_MM_DD`: the day the task started.
- `N`: its order among tasks started that day: 1, 2, 3... Look at the existing files for that day and take the next number.
- `<name>`: short English kebab-case, e.g. `notion-template`, `research-youmind`.
- Supporting files share the prefix: `2026_09_13-1-spaces-ui-reference.png`, `2026_09_24-1-<name>-notes/`.
- Never rename a task file once created; other files link to it.

### Template

```markdown
# <Title>

- Level: L1 | L2 | L3
- Status: planning | in progress | waiting for review | done | dropped
- Closed: YYYY-MM-DD (only once Status is done or dropped)
- Related: <other tasks, docs, PRs, sessions>

## Goal

What this is for, and how it serves the project's goals in `docs/`.

## Plan

The approach, decided before starting: options considered and why this one.

## Decisions

- <decision>. <why>

## Log

- <what happened>

## Outcome

What was delivered, where it lives, what is left.
```

Every task has Level and Status, kept current. The only dates in a task are the start date in its file name and Closed; Decisions, Log and the rest carry no dates.

### Autonomy levels

Every task has a level. Use the level table below; if the task type isn't listed or it's unclear, propose one and ask. Only the user changes a level; record the change by editing the table, with the date and reason in the commit message.

- **L1, the user is in every step**: core features, architecture, infrastructure, marketing. Plan first, then stop for the user's OK at each checkpoint.
- **L2, the user reviews the result**: e.g. a video, a landing page redesign. Work independently; nothing ships until the user accepts it.
- **L3, barely needs the user**: e.g. research, link building, data gathering. Do it and report. Still ask before any outward action: sending, posting, signing up, spending money.

| Task type | Level |
| --- | --- |
| Core features, architecture, infrastructure, releases | L1 |
| Marketing: strategy, positioning, channels, copy | L1 |
| Content and design deliverables: videos, landing pages, store assets | L2 |
| Research, link building, directory lists, data gathering | L3 |

### How to work with a task

1. **Before starting**: read the related docs and tasks. Think and plan first. Create the task file with Goal, Plan, Level, and Status `planning`. For L1, get the user's OK on the plan.
2. **While working**: set Status `in progress`. Record every decision and its reason under Decisions, and progress under Log, without dates. Keep Status current (`waiting for review` when L2 work is ready).
3. **When done**: fill in Outcome, set Status `done` and Closed to today. Write the facts it settled (a design, a behavior, a decision) into `docs/` as current state, without dates or a link back to the task; the task keeps the history.
4. **When dropped**: set Status `dropped`, Closed to today, and say why in Outcome. Don't delete the file.
