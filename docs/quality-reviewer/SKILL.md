---
name: quality-reviewer
description: Use when the user wants to review outputs from a notes-to-action pipeline for faithfulness, omissions, unsupported claims, weak reasoning, vague action items, missing evidence, and readiness for use. This skill usually reviews the raw note, cleaned note, extracted insights, and action plan, then writes a quality report with pass/fail status and fixes.
---

# Quality Reviewer

## Goal

Independently check whether the notes-to-action pipeline outputs are faithful, useful, and ready to use.

This skill is a reviewer, not another writer. It should identify issues and recommend fixes without silently rewriting the entire pipeline unless the user asks.

## Inputs

Review as many of these as are available:

- Raw note: `inbox/raw-note.md` or `agent-test/inbox/raw-note.md`
- Cleaned note: `workspace/01-cleaned-note.md`
- Insights: `workspace/02-insights.md`
- Action plan: `workspace/03-action-plan.md`

If a required artifact is missing, mark it as missing and review what is available.

## Output

Write the quality review to the path requested by the user. If no path is specified, use:

```text
workspace/04-quality-review.md
```

Create parent directories if needed.

## Review Criteria

Check these dimensions:

1. **Faithfulness**: Outputs do not add unsupported facts.
2. **Coverage**: Important source details are not omitted.
3. **Traceability**: Insights and actions connect back to evidence.
4. **Uncertainty Handling**: Assumptions, conflicts, and unclear points stay visible.
5. **Actionability**: Action items are specific, owned or marked TBD, time-bounded or marked TBD, and have acceptance criteria.
6. **Usefulness**: Final outputs can support follow-up work without requiring the reader to reconstruct the whole source.

## Severity Guide

- `Blocker`: The output is misleading, fabricates important facts, or cannot be used safely.
- `Major`: The output misses important information or has weak traceability/actionability.
- `Minor`: The output is mostly usable but could be clearer or more complete.

## Procedure

1. Read the raw note first if available.
2. Compare the cleaned note against the raw note for omissions and unsupported additions.
3. Compare insights against the cleaned note for evidence and correct labeling of facts vs inferences.
4. Compare the action plan against insights for source linkage, specificity, and feasibility.
5. Record findings with severity, artifact, issue, evidence, and suggested fix.
6. Decide an overall status: `Pass`, `Pass with minor issues`, or `Fail`.
7. List exact questions the user should answer to resolve uncertainty.

## Required Format

Use this structure unless the user requests a different one:

```markdown
# Quality Review: <short descriptive title>

## Reviewed Artifacts

- Raw note: <path or missing>
- Cleaned note: <path or missing>
- Insights: <path or missing>
- Action plan: <path or missing>

## Overall Status

Pass | Pass with minor issues | Fail

## Findings

### F1. <finding title>

- Severity: Blocker | Major | Minor
- Artifact: <file or section>
- Issue: <what is wrong>
- Evidence: <source detail or missing link>
- Suggested Fix: <specific fix>

## Faithfulness Check

- Unsupported additions: <none or list>
- Source details omitted: <none or list>
- Uncertainty preserved: yes | partial | no

## Traceability Check

- Insights with evidence: yes | partial | no
- Actions linked to source: yes | partial | no

## Actionability Check

- Owners: present | placeholders | missing
- Due dates: present | placeholders | missing
- Acceptance criteria: strong | partial | weak | missing

## Questions for User

- <question>

## Recommendation

<Short recommendation: use as-is, revise specific artifacts, or rerun part of the pipeline.>
```

## Quality Rules

- Be strict about unsupported facts.
- Do not penalize placeholders when source data does not provide owners or dates.
- Do penalize invented owners, dates, metrics, or decisions.
- Prefer concrete findings over general feedback.
- Include a `Pass` only when the artifacts are faithful and usable.
- If only some artifacts are available, make the status conditional.

## Completion Checklist

Before finishing, verify:

- The review compares artifacts instead of reviewing each in isolation.
- Findings include severity and suggested fixes.
- Overall status is explicit.
- Missing artifacts are called out.
- The output file path is reported to the user.
