---
name: action-plan-writer
description: Use when the user wants to turn extracted insights, meeting conclusions, research findings, customer feedback, or strategic notes into a concrete action plan with priorities, owners, timelines, dependencies, risks, and acceptance criteria. This skill is usually run after insight-extractor in a notes-to-action pipeline.
---

# Action Plan Writer

## Goal

Convert insights into a practical action plan that someone can execute.

This skill should make work concrete while staying faithful to the evidence. If owners, dates, or priorities are missing, use placeholders and mark them as assumptions or needs-confirmation items.

## Inputs

Use extracted insights or a cleaned note supplied by the user or found in a path they provide, commonly:

- `workspace/02-insights.md`
- `agent-test/workspace/02-insights.md`

If no insights exist, derive only minimal planning context from the cleaned note and recommend running `insight-extractor` first.

## Output

Write the action plan to the path requested by the user. If no path is specified, use:

```text
workspace/03-action-plan.md
```

Create parent directories if needed.

## Procedure

1. Read the insights and identify the outcomes that need action.
2. Separate confirmed needs from inferred needs.
3. Create action items that are specific, observable, and small enough to execute.
4. Assign priority using `P0`, `P1`, or `P2`.
5. Use owner placeholders when owners are unknown, such as `<Owner: TBD>`.
6. Use time placeholders when dates are unknown, such as `<Due: TBD>` or `<Due: next planning cycle>`.
7. Add acceptance criteria that define done in observable terms.
8. Include risks, dependencies, and open questions from the insights.
9. Avoid pretending uncertain plans are confirmed commitments.

## Priority Guide

- `P0`: Urgent or blocking; needs immediate attention.
- `P1`: Important; should be scheduled soon.
- `P2`: Useful but not urgent.

## Required Format

Use this structure unless the user requests a different one:

```markdown
# Action Plan: <short descriptive title>

## Source

- Input: <file path or description>

## Objective

<1-2 sentences describing the intended outcome.>

## Plan Summary

- <short summary bullet>

## Action Items

### A1. <action title>

- Priority: P0 | P1 | P2
- Owner: <Owner: TBD>
- Due: <Due: TBD>
- Status: Proposed
- Based on: <fact, insight, or risk from source>
- Steps:
  - <concrete step>
- Acceptance Criteria:
  - <observable condition for completion>
- Dependencies:
  - <dependency or None identified>
- Risks:
  - <risk or None identified>

## Decision Points

- <decision needed, owner placeholder, and suggested timing>

## Open Questions

- <question that affects execution>

## Not Included

- <explicit non-goal or thing deferred>
```

## Quality Rules

- Every action item must connect back to a source insight, fact, or risk.
- Use placeholders instead of inventing owners or deadlines.
- Make acceptance criteria testable or observable.
- Do not create more than 7 action items unless the user asks for a large plan.
- Do not hide uncertainty; put it in open questions or decision points.
- Avoid vague actions like "improve process" unless broken into concrete steps.

## Completion Checklist

Before finishing, verify:

- Each action has priority, owner, due date, status, source basis, steps, and acceptance criteria.
- Unconfirmed owners or dates are marked as placeholders.
- Risks and dependencies are visible.
- The plan is executable without rereading all previous notes.
- The output file path is reported to the user.
