# Reporting and failure triage

## Result vocabulary

Keep three independent axes: confidence (confirmed/inferred/unknown), implementation (planned/implemented/needs-spec/blocked), and execution (not-executed/passed/failed/skipped/blocked). Legacy status labels below retain their meanings.

- `passed`: assertion executed and succeeded.
- `failed`: assertion executed and failed.
- `skipped`: execution intentionally excluded by skip conditions.
- `blocked`: prerequisite, environment, authorization, or safety limitation prevented execution.
- `not-executed`: script/scenario exists but was not run in this session.
- `implemented`: script exists, execution not yet proved.
- `planned`: discovered scenario without completed test script.
- `needs-spec`: expected business result cannot responsibly be established.

Report total discovered coverage items separately from Playwright test count. Report implementation coverage and execution pass rate separately, with explicit denominators and discovery limitations; do not portray as total real-world behavior coverage.

## Diagnose only actual failures

Inspect concise Playwright JSON summary first, then only failing specs, trace screenshots or logs as required. Distinguish test locator/fixture error, actual app bug, environmental prerequisite, and unresolved ambiguity. Do not alter expected results just to green a run.

Rerun affected specs after **verified** test-script repairs. Do not edit app source without a separate explicit user request, and never silently mutate app code as part of QA.

## Report outline

1. Scope and environment (base URL, target framework, test data isolation).
2. Coverage: discovered, implemented, passed, failed, skipped, blocked, unimplemented/unknown.
3. Execution: actual commands, tested browser(s), timestamp if known, test counts.
4. Defects: expected vs actual, reproduction route, supporting evidence, suspected category.
5. Gaps: missing documentation/business expectations, untested modules, blocked dependencies.
6. Next run: `npm run qa`, required setup, and any configured report command. For generation-only requests provide instructions without executing them.

Never imply that writing a test or parsing a ZIP means the test ran.
