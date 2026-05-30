---
name: note-cleaner
description: Use when the user wants to turn messy raw notes, meeting transcripts, interview notes, voice-to-text dumps, research snippets, or scattered thoughts into a clean, structured Markdown note without adding new facts. This skill is the first step in a notes-to-action pipeline and should preserve uncertainty, speakers, dates, decisions, problems, and source details.
---

# Note Cleaner

## Goal

Convert messy raw notes into a clearer Markdown note that downstream skills can use.

Do not analyze deeply, recommend actions, or infer new conclusions. This skill only cleans and structures what is already present.

## Inputs

Use the raw note supplied by the user or found in a path they provide, commonly:

- `agent-test/inbox/raw-note.md`
- `inbox/raw-note.md`
- pasted text in the conversation

If multiple raw notes are provided, process each separately unless the user asks to merge them.

## Output

Write the cleaned note to the path requested by the user. If no path is specified, use:

```text
workspace/01-cleaned-note.md
```

Create parent directories if needed.

## Procedure

1. Read the raw note fully before editing.
2. Identify explicit facts, participants, dates, events, issues, decisions, and unresolved questions.
3. Reorganize the content into stable Markdown sections.
4. Preserve uncertainty from the source. Keep phrases such as "maybe", "seems", "they think", and "not sure" as uncertain rather than converting them into facts.
5. Keep source-specific details that may matter later, such as customer names, product names, quoted phrases, metrics, deadlines, and mentioned competitors.
6. Do not add facts, owners, deadlines, priorities, root causes, or recommendations that are not in the source.
7. If the raw note contains contradictions, keep both versions and mark them as a conflict.

## Required Format

Use this structure unless the user requests a different one:

```markdown
# Cleaned Note: <short descriptive title>

## Source

- Input: <file path or "pasted text">
- Cleaned at: <date if known, otherwise omit>

## Summary

A short 2-4 bullet summary of what the note is about. Do not introduce new claims.

## People / Organizations

- <name or role>: <what the source says about them>

## Timeline / Dates

- <date or relative time>: <event or deadline>

## Key Points

- <explicit point from the source>

## Problems / Frictions

- <explicitly mentioned problem>

## Decisions / Commitments

- <decision or commitment explicitly present in the source>
- None mentioned.

## Open Questions

- <unresolved question or unclear point>

## Uncertainties / Conflicts

- <uncertain statement or conflict>
- None identified.

## Source Details Worth Preserving

- <quote, metric, detail, product name, competitor, or constraint>
```

## Quality Rules

- Prefer concise bullets over long prose.
- Keep wording neutral and evidence-based.
- Do not remove important details because they look messy.
- Do not convert opinions into facts.
- Do not create action items; leave that to `action-plan-writer`.
- Do not extract high-level insights; leave that to `insight-extractor`.

## Completion Checklist

Before finishing, verify:

- The cleaned note is easier to scan than the original.
- No unsupported fact was added.
- Important dates, people, metrics, and named entities were preserved.
- Uncertainty and conflicts were explicitly marked.
- The output file path is reported to the user.
