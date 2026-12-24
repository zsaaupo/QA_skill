# Playwright authoring patterns

## Preparation

- Check existing `.spec.ts`, `playwright.config.*`, `package.json`, data factories, and CI configuration. Reuse working conventions instead of recreating them.
- Establish `baseURL`, credentials from environment variables, isolated data, and predictable setup. Do not embed passwords or production endpoints.
- Structure by business area for large apps: `tests/e2e/<area>/<behavior>.spec.ts`. For small apps, 1–4 files may suffice.

## Meaningful assertions

- Happy path: perform action → check server/UI success → verify persisted state after reload or an independent read.
- Validation: submit invalid input → check rejection, message, and unchanged state.
- Permissions: use distinct authorized/unauthorized roles where configured → verify both access and denial.
- Business workflow: assert resulting state across modules, not simply initial form behavior.
- Accessibility: keyboard focus and semantic role checks are useful but not a complete accessibility audit.
- Network API: where request is part of UI behavior, check method/status and consequential UI state; do not assert that any 200 response proves correct business logic.

## Reliable execution

- Use `getByRole()` and `getByLabel()`; use real locators from source or live page inspection. Avoid speculative names.
- Avoid global shared records and parallel mutations against identical fixtures. Prefer unique identifiers and cleanup fixtures.
- Avoid arbitrary `waitForTimeout()`. Use locator assertions, navigation expectations, and specific network waits where warranted.
- Separate test setup/data factory failures from app behavior failures.
- Make destructive actions opt-in only on confirmed isolated QA databases; don't quietly skip everything without reporting blockers.
- Keep each test understandable and independent. A multi-step workflow can be one test when steps rely on one transaction chain; unrelated behaviors should remain separate.
- Scope locators to the intended row/dialog/table when matches can be ambiguous; do not hide ambiguity with arbitrary first()/nth().
- Register the specific response wait before the triggering action. For browser Response (page.waitForResponse), assert response.ok() or supported status(); use expect(apiResponse).toBeOK() only with APIRequestContext APIResponse.
- For a one-time simulated API failure, keep the route handler registered with a per-test flag; fulfill once, then fallback for subsequent or nonmatching requests. Never unroute an active handler before fulfilling it. Verify the simulated failure, unchanged state and real retry when supported. Keep real success tests separate from mocked errors; do not mask existing app defects.

## Existing-test reuse

Where a backend suite already proves isolated model methods, do not recreate unit checks in Playwright. Browser tests should verify UI behavior and cross-layer integration. Record reuse in coverage evidence; report backend results independently if executed.

## Full-project behavior

Do not cap comprehensive testing at 10–15 tests. Prioritize and implement until scope is addressed or constraints are reached. When constraints block coverage, save unfinished coverage entries and report them. A smoke suite is only a first layer, not completion.

## One-command execution

- Preserve existing package scripts. For comprehensive QA with the bundled report, use `"qa": "node qa/report/run-qa.cjs"` and generate the execution plan using `references/one-command-qa.md`. Honor an explicit alternative runner/report. For non-Node applications, a minimal QA package.json can coexist with the existing stack.
- Reuse verified project setup; configure Playwright webServer or existing startup tooling when appropriate. Use isolated test database/fixtures, environment variables, readiness checks and cleanup for processes the runner starts. Never mutate production or automatically migrate an unverified database. Document any prerequisites that cannot safely be automated.
- Forward arguments after `npm run qa --` to Playwright; use the local Playwright dependency declared in the project QA manifest. Install missing dependencies only on authorized manual QA execution via the configured plan; do not use global binaries or implicit npx downloads. Make independent scenarios continue despite unrelated failures (avoid fail-fast unless explicitly requested). Preserve the original nonzero test exit code and attempt configured report finalization even when tests fail. Report setup/report failures rather than swallowing them. Avoid shell-specific syntax where practical.
- Keep reporter/browser choices in the project or user prompt. Optional `qa:report` and browser-install commands are useful only when required. For explicit browser selections, use the exact requested browser or channel and verify launch with the browser preflight in the one-command QA reference.
- Provide unavoidable host prerequisites, `npm run qa`, filtering and optional report-only commands. The configured QA runner handles dependency installation, application startup, teardown and local report hosting; do not duplicate startup with Playwright webServer. Do not run them, start servers or generate reports without execution authorization.
