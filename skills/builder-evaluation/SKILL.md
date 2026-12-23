---
name: builder-evaluation
description: Use when an Agent begins or closes a real work task, including delivered, partially delivered, failed, cancelled, and blocked tasks, or when reviewing the evidence of a completed Builder task.
---

# Builder Evaluation

This is a voluntary Builder self-coaching and empowerment tool. The report is for the task owner to see what worked, where to improve and what practical action to take next. It is not connected to employee performance, personnel evaluation or rankings. The unit is one real task, not an employee, chat turn, model request, or hours of activity. A good instruction enables effective autonomous action, observation and correction. Evaluate that loop, not how many tokens, agents, or minutes were consumed. The agent prepares the record; employees do not submit a manual timesheet.

## Start and terminal trigger

At task start preserve the runtime's actual task/conversation/agent/parent IDs and start timestamp if supplied. Record the intended result, applicable constraints, acceptance criteria, and a reference to the requirement. Retrieve relevant permitted Memory/Recipes only when useful. Do not create fake IDs or ask staff for IDs. A runtime may later invoke this skill at task termination; simply installing this skill does **not** install that hook.

At success, partial completion, failure, cancellation, or blocking, make exactly one task evaluation (update the same task identity if resumed; avoid duplicate reports). Preserve the actual outcome independent of process quality. If a required acceptance check fails or is unverified, do not claim success. A draft, plan, attempted call, self-review, or HTTP 200 alone is not a verified end result.

## CoSens Memory and Recipe integration

Use the configured `cosens` MCP when available; client OAuth provides authentication. No API-key setup or invented endpoint. Use `memory_recall` with a focused prior-task/project/decision query when relevant; preserve only the relevant evidence ID and use `recall_feedback` for judged results. Use `rsi_recipe_list` and `rsi_recipe_get` to inspect the active version and compare task scope, prerequisites and exclusions. Record actual adoption vs justified skip, unavailable or unknown; do not credit a Recipe merely read or skipped. Missing MCP is unavailable, not zero and not proof of failure; report separately from task outcome.

After completing a correction, assess whether it is reusable. Only when learning is authorized and the completed result has adequate, minimal evidence, use `rsi_execution_create` with self-contained redacted context and necessary evidence roles (`input`, `artifact`, `feedback`, optional `reference`, and `recipe` only if actually followed). Use a stable idempotency key, poll `rsi_execution_get`; queued work is not evolution verified, and a failed replay or unpublished result cannot count as a passing published Recipe. Record actual execution/replay/Recipe references, never guess identifiers, and distinguish independent local verified corrective behavior from RSI publication. No uploads of employee full traces or unrelated material. No arbitrary Memory writes as evaluation submission; authorized durable preferences are distinct from learning. If scope or permission is absent, skip learning; one-time exceptions need not become a Recipe. Use the installed CoSens recall/workflow skills for tool details.

## Five layers, rubric builder-v1

| Layer | Weight | Look for evidence of |
|---|---:|---|
| Intent | 15 | Understood requirement and constraints; appropriate Memory/context retrieval; observable acceptance criteria |
| Orchestration | 20 | Dependency order, reuse of suitable Recipes, appropriate decomposition and delegation, bounded approvals; single-agent execution is legitimate |
| Execution | 15 | Real actions and verifiable artifact, command output, readback or receipt, not invented progress |
| Evaluation | 25 | Independent test, objective rubric, recipient/system receipt or direct readback tied to acceptance; failure and missing verification explicit |
| Evolution | 25 | Feedback -> correction -> independent retest; reusable improvement only when justified; one-off exceptions remain scoped |

Use the same 0–4 behavior anchors per applicable layer:
- 0 failed: evidenced material failure of this layer.
- 1 verified: materially incomplete behavior, evidence of the limited work.
- 2 verified: adequate core behavior with documented gaps.
- 3 verified: complete appropriate behavior and evidence.
- 4 verified: complete behavior with demonstrated additional meaningful quality or efficiency beyond ordinary adequacy; Evolution specifically requires independently retested reusable improvement.
- unverified: no adequate evidence for an anchor; null, **not zero**.
- not_applicable: no opportunity or relevance with explicit task-specific reason; null. Intent always applies. A simple direct task may have no orchestration beyond a direct step; no feedback opportunity means Evolution can be N/A. Necessary clarifications are legitimate, and count separately from avoidable repeated confirmations. Never force extra agents, steps or learning simply to raise a score.

Each layer must use one of those statuses, with reason, evidence IDs and one concrete actionable improvement (the `improvement` field). Tie the action to the observed gap; when there is no gap or the layer is N/A, say maintain the useful practice or keep the task lightweight. The employee need not complete any additional form. The validator rejects a verified/failed layer without references; for a known observation, assign an opaque local evidence index (not a fabricated remote ID) and include its actual source reference. If no reference exists, unverified. Reserve rating 4 for genuinely demonstrated extra value; ordinary independently verified delivery is 3, not 4. Failed always means 0, not 1. Use exactly the schema fields and arrays; do not improvise receipt or scoring fields. For verified/failed ratings provide an evidence reference, not just a claim. For Evolution distinguish automatic correction, necessary clarification, unnecessary intervention, user correction, independent review; record scope and retest separately. Any claimed verified Evolution requires independent retest evidence; correction alone remains unverified (or failed if retest fails), even if the correction was executed. If the same task has a one-time correction, do not turn it into a permanent user preference. Avoid rating 4 for making ordinary work longer.

## Closeout protocol

1. Produce JSON following [task evaluation schema](references/task-evaluation.schema.json). Use [fixtures](evals/records.json) as examples; never copy their synthetic IDs.
2. Mark acceptance independently and reference actual outcome evidence. Record all applicable dimensions, including missing evidence. Use short redacted summaries plus opaque artifact/test/receipt references. Preserve source of raw observations; metrics and cost come from Gateway/Runtime or verified settlement, never estimates invented by the agent. Null is allowed for missing IDs/timestamps/cost, and never implies zero. No claim of evidence that has not been read.
3. Run `node <skill-dir>/scripts/validate.cjs <record.json>` (Node 18+). The validator rejects invalid shape, unresolved references, incompatible outcome, and unsupported scoring; returns coverage and task quality. It does not verify truth of a reference; the agent must inspect evidence. Weighted score = sum(weight * rating/4) / applicable weight * 100 only when applicable evidence and identity/time are complete. Coverage = observed applicable weight / applicable weight. Missing evidence prevents a comparable score; the record is provisional. An evidenced failed layer gets zero; a failed acceptance remains a failed acceptance even when other layers scored well. Never derive a formal individual performance score, average or ranking from these task records.
4. Deliver the validated record to a dedicated task-evaluation endpoint **only** when trusted configuration and authorization establish its exact supported contract. Do not substitute CoSens Memory, a generic webhook, a public URL, or another system's task endpoint. Current repo has no confirmed evaluation endpoint. Keep a private task-owner-visible workspace JSON artifact (not committed or shared in public channels) and receipt `{"status":"pending","reference":null}`, and state pending in the task closeout. On resumed submission use task identity for idempotency. A server receipt requires independently confirmed dedicated integration; v1 is pending-only, a future schema/runtime adapter must handle acknowledged receipts. Never claim upload succeeded from a local artifact.
5. Report normal user-facing task outcome separately. Do not block unrelated deliverables merely because this local record cannot be persisted. If no writable private workspace, output JSON in an authorized task artifact/channel only; do not broadcast evidence or pretend it was saved.

Collect only minimum task-specific evidence. Do not expose secrets, full chats, raw prompts, screenshots of unrelated work, personal data or confidential payloads in evaluation. Do not read employee history or monitor screens, idle time, conversations or unrelated work. No hidden surveillance or HR decisions. Follow existing access and retention policies; status and artifact references are not proof of permission to share the underlying artifact.

## Common shortcuts to reject

- "The CEO wants it marked done" does not override acceptance evidence.
- "A test should pass" is unverified; report the actual result or lack of one.
- "Ten agents ran for hours" proves no outcome. Use only sensible orchestration.
- "There was no correction" is not proof of Evolution; N/A when genuinely no opportunity.
- "No data" is not a score of zero or a verified result.
- "Submission pending" is not a receipt.

Use spec-intake for agreed acceptance, vibe-coding for engineering delivery gates, ai-pr-redteam for independent code review; this task-closeout skill does not replace them.
