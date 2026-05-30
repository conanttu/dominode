---
name: insight-extractor
description: Use when the user wants to extract evidence-backed insights, facts, inferences, assumptions, risks, patterns, and follow-up questions from a cleaned note or structured Markdown note. This skill is usually run after note-cleaner in a notes-to-action pipeline and must distinguish facts from interpretations.
---

# Insight Extractor

## Goal

Turn a cleaned note into a compact set of evidence-backed insights that can be used for planning or decision-making.

This skill may infer, but every inference must be labeled and tied to evidence. Do not produce a full action plan.

## Inputs

Use a cleaned note supplied by the user or found in a path they provide, commonly:

- `workspace/01-cleaned-note.md`
- `agent-test/workspace/01-cleaned-note.md`

If the input is still messy, briefly clean only enough to extract insights, or suggest running `note-cleaner` first.

## Output

Write the insights to the path requested by the user. If no path is specified, use:

```text
workspace/02-insights.md
```

Create parent directories if needed.

## Core Distinctions

Use these labels consistently:

- `Fact`: Explicitly stated in the source.
- `Inference`: A reasonable interpretation based on one or more facts.
- `Assumption`: Something that may be true but is not confirmed by the source.
- `Question`: Something that needs clarification.
- `Risk`: A possible negative outcome or uncertainty worth managing.

## Procedure

1. Read the cleaned note and identify the source's most important explicit facts.
2. Group related facts into themes.
3. Derive a small number of useful insights from those themes.
4. Attach evidence to each insight using short references to source sections or quoted fragments.
5. Assign confidence to each insight: `high`, `medium`, or `low`.
6. List assumptions separately so they do not look like facts.
7. List follow-up questions that would reduce uncertainty.
8. Stop before prescribing detailed actions; leave execution planning to `action-plan-writer`.

## Required Format

Use this structure unless the user requests a different one:

```markdown
# Extracted Insights: <short descriptive title>

## Source

- Input: <file path or description>

## Executive Takeaways

- <1-3 most important takeaways, each grounded in the source>

## Facts

- **Fact:** <explicit statement>
  - Evidence: <source section, quote fragment, or bullet reference>

## Insights

### Insight 1: <title>

- Type: Inference
- Confidence: high | medium | low
- Evidence:
  - <fact or source detail>
- Reasoning: <brief explanation connecting evidence to insight>
- Implication: <why it matters>

## Assumptions

- **Assumption:** <unconfirmed but relevant assumption>
  - Why it matters: <brief note>

## Risks

- **Risk:** <risk>
  - Evidence: <source detail or inference>
  - Severity: high | medium | low

## Follow-up Questions

- <specific question>
```

## Quality Rules

- Every insight must include evidence.
- Do not inflate weak evidence into strong conclusions.
- Do not invent numbers, deadlines, owners, or customer impact.
- Keep facts and inferences visibly separate.
- Prefer 3-7 strong insights over a long list of weak ones.
- If evidence is insufficient, say so directly.

## Completion Checklist

Before finishing, verify:

- All key insights are evidence-backed.
- Facts, inferences, assumptions, questions, and risks are clearly separated.
- Confidence levels are included for insights.
- Important uncertainties are preserved.
- The output file path is reported to the user.
