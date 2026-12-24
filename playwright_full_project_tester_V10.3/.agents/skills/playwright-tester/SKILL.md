---
name: playwright-tester
description: >
  Create, run, diagnose, and maintain persistent Playwright browser tests for web applications.
  Use for UI, form, authentication, navigation, end-to-end business workflows, validation,
  regression, and coverage-oriented QA, including requests to test an entire project.
  Prefer native Playwright execution over AI-driven clicking. Discover functionality from code
  and existing tests; use optional requirements documents when present, never require them.
---

# Playwright Tester — coverage-driven, low-token workflow (V10.3)

**Goal:** produce *meaningful, independently runnable* browser tests with traceable coverage, not just many page-load assertions. Reuse the original skill's persistent `.spec.ts` files, native Playwright execution, locators, independent tests, fix loop, and reporting. Keep AI focused on understanding and authoring; let deterministic tools run tests and count results.

## Scope and execution

- **Targeted** (default for a named feature/change): inspect and test the requested workflow, its validation, and relevant regressions.
- **Comprehensive** ("full test", "entire project", "complete QA"): inventory all discoverable browser-facing features first, then plan and implement tests for each verifiable critical workflow across modules. Do not silently substitute a small smoke suite for comprehensive QA. Continue module-by-module within available time/resources and list remaining gaps.
- **Run existing** ("run tests", "regression"): reuse existing tests; do not regenerate them unless broken by verified changes.
- **Swarm** (only explicitly requested and supported): delegate *disjoint* modules with shared inventory and nonoverlapping file ownership. Default to one agent to save tokens. The Playwright runner, not agents, handles parallel test execution.

**Execution is prompt-controlled:** Generate scripts, configuration and run commands without starting the app, installing dependencies, running tests or generating reports unless execution is explicitly requested. A request to test/run the application authorizes execution, subject to safety; a request to generate tests does not. Respect explicit do-not-run instructions over all later steps.

## Step 1 — Inspect once, reuse evidence

1. Read project instructions (`AGENTS.md` where present), applicable manifests, Playwright configuration, and existing tests. Do not recursively dump the whole codebase, vendor folders, or logs.
2. Run `python <skill>/scripts/project_inventory.py <project-root> --out <project-root>/.qa/playwright-inventory.json` for a **lightweight heuristic** file/route inventory; verify relevant findings against code. It is not a complete AST or framework analyzer. Skip if project already has a fresh equivalent inventory.
3. **Optionally** look for `QA_CONTEXT.md`, `SRS.md`, `PRD.md`, `README.md`, `docs/`, requirements and acceptance criteria. Read only relevant sections. If absent, proceed from source, forms, endpoints, and existing tests. Never require documentation. For comprehensive generation, create or refresh a concise project-owned `QA_CONTEXT.md` (reuse equivalent context if present) with feature map, workflows, expected outcomes, evidence references, unknowns and run prerequisites. Do not reproduce an existing SRS or treat inferred context as an approved specification. Preserve human-authored requirements and do not store secrets.
4. Reuse existing backend/API tests instead of duplicating their assertions in browser tests. If asked for full QA beyond Playwright, identify which backend/API suites should also run, but report their results separately; do not claim Playwright alone proves full backend coverage.
5. Check run prerequisites: app URL or startup command, framework dependencies, test accounts, safe test database, data factories/seed data, write permissions. Do not run destructive tests against production or unknown databases. Record missing prerequisites as **blocked**, not pass.

## Step 2 — Plan measurable coverage before writing

Read `references/coverage-rules.md` when creating or expanding tests. Reuse the existing `.qa/playwright-coverage.json` and mapped tests as the baseline; if absent, generate it before authoring. Apply the conditional coverage checklist to each discovered feature and add missing scenarios using stable IDs, evidence, expectation confidence, implementation and execution status (see reference). Prefer explicit user criteria, relevant requirements, then independent contracts and source evidence of intent. Distinguish intended behavior from current implementation; never encode a suspected bug as the expected result.

- Include smoke (page loads), **functional** (complete create/edit/delete or feature action), validation/negative, permission/auth, and critical cross-module/business workflows where applicable.
- For each significant feature, verify user-visible result **and persisted effect** (e.g. search/reload/API response or DB via approved fixture). A page returning 200 or a form adding a row is **not** end-to-end business coverage.
- Classify expectations as **confirmed** (explicit requirement or reliable independent contract), **inferred** (supported intent/common functional invariant), or **unknown** (insufficient evidence). Split mixed-confidence outcomes into separate rows. Test confirmed and defensible inferred outcomes; record unknowns as `needs-spec` and continue testing known portions. Use exact status codes, text and calculations only when justified; otherwise assert the supported invariant. A valid CRUD create returning HTTP 500 is a failure, not an expected outcome merely because code is defective.
- For comprehensive requests, avoid arbitrary ceilings such as "10–15 tests". Prioritize risk/criticality, continue across modules, and explicitly report items not implemented.
- Run `python <skill>/scripts/coverage_check.py <project-root>/.qa/playwright-coverage.json` to check planning status. Confirm each implemented row maps to a real test with the matching outcome; a valid matrix alone does not prove coverage. Plan completeness and actual execution are distinct.

## Step 3 — Author reusable tests

Read `references/test-generation.md` for patterns. Keep Playwright's original strengths:

- Use `@playwright/test` and persistent `.spec.ts` files under existing project convention (otherwise `tests/e2e/<area>/`).
- Prefer `getByRole`, `getByLabel`, `getByText`; use verified stable test IDs where needed. Avoid invented selectors, headings, views, or routes. Derive them from actual templates/components or a live check.
- Independent tests with isolated fixture data, safe cleanup, explicit assertions, and deterministic waits; avoid fixed sleeps. Cover happy path, required fields, invalid input, boundaries, errors, and accessible interactions where relevant.
- If a flow spans create → submit → approve/receive → downstream effects, test the *whole workflow* on authorized isolated data, not only its initial UI.
- Reuse existing tests, fixtures, auth, config, and naming. Record each generated test in coverage inventory. Do not modify application code to make a test pass.

**Standalone reporting:** For comprehensive one-command QA, or if explicitly requested, read `references/custom-report-integration.md` and copy the bundled `assets/qa-report/` via `scripts/install_report.py`. Integrate existing fixtures/config and use structured metadata/approved evidence capture for new tests. For authorized isolated QA, enable full text capture once (no field allowlists); reuse the collector and record important transient UI validation with qa.ui before assertions. Use the packaged rounded report: route/message, newest HTTP/API evidence, screenshots, QA steps, then technical details. Keep evidence private, reuse the renderer, and never execute/report without permission.

## Step 4 — Prepare a one-command QA run

Create or reuse a project-local `npm run qa` entry in `package.json`; preserve existing scripts. Use the smallest cross-platform command or Node runner that fits the project. Read the run-command guidance in `references/test-generation.md`. Include safe environment preparation, startup/teardown and test data isolation where supported; reuse existing setup. Forward Playwright arguments, preserve failures, and honor project/prompt reporting and browser settings. Do not hardcode Allure or any browser. Provide install/prerequisite and run instructions. For comprehensive QA, use the bundled one-command runner by default (unless the user requests another runner/report). Read `references/one-command-qa.md` and generate the project-specific execution plan once from verified manifests and startup instructions. On manual execution, install/reuse isolated dependencies, start and stop the QA app safely, run Playwright, and generate, locally serve and open the HTML report even after failures. Never guess missing prerequisites or install global runtimes. Reuse the bundled code.

For explicit browser selections, configure exactly the requested browsers and channels. During generation-only tasks, prepare the browser plan but do not run preflight, install or launch browsers. Only when execution is authorized (including manual `npm run qa`), use browser preflight to verify the requested mode, install a missing browser when authorized, and retry the launch check. Preserve test-execution limits.

Only execute if explicitly requested. Use `npm run qa` (optionally `npm run qa -- <Playwright arguments>`) or the verified existing native runner. Otherwise stop at generated artifacts and mark execution `not-executed`. Never claim validation by running when no run occurred. When authorized, capture Playwright JSON alongside other requested reporters if compatible; summarize with:

```bash
python <skill>/scripts/summarize_results.py .qa/playwright-results.json --out .qa/playwright-summary.json
```

Use the actual configured results path. If blocked or no result JSON exists, report this explicitly. Update execution statuses from observed evidence only.

## Step 5 — Triage failures sparingly

Read `references/reporting.md` when diagnosing/reporting. Inspect only failing cases and necessary traces. Classify as **test defect**, **application defect**, **environment/blocker**, or **unresolved**. A timeout or changed text is not automatically a test bug.

- Correct *verified* test defects, rerun only affected tests when execution is authorized, then relevant regression tests. Limit automated repair to **two focused attempts**; summarize unresolved failures rather than repeated AI loops.
- **Never automatically change application source code**, weaken assertions, alter expected results to match broken behavior, or suppress failures. Report suspected app defects with evidence and suggested remediation.
- Preserve independently executable tests after local failures; distinguish dependency/setup failure from application failures.

## Step 6 — Honest report and next run

Report: intended coverage scope; discovered requirement/feature count; implementation coverage, expectation confidence and execution counts separately; unknown/unimplemented gaps; environment and commands actually used (or manual instructions if not executed); key failures with evidence; remaining uncovered workflows; whether backend/API tests were separately run. Label evidence-based coverage as "discovered scope"—never promise mathematically complete testing of arbitrary apps.

For repeated runs, reuse inventory, scripts and previous evidence; inspect changed files and affected requirements first. Use native Playwright for routine regression with **no AI needed for test actions** (AI analysis of results still costs tokens).

## References and tools

- `references/coverage-rules.md` — scenario discovery, coverage JSON contract, optional business documentation
- `references/test-generation.md` — test structure, isolation, full-workflow checks
- `references/reporting.md` — statuses and failure analysis
- `references/custom-report-integration.md` — offline HTML reporter integration (load when selected)
- `references/one-command-qa.md` — project-specific dependency setup, startup and local report hosting
- `scripts/install_report.py` — copy bundled reporting assets without overwriting modified files
- `scripts/project_inventory.py` — cheap, **partial** deterministic discovery
- `scripts/coverage_check.py` — validate and summarize documented scenario coverage
- `scripts/summarize_results.py` — summarize Playwright JSON (not a coverage oracle)

Do not load every reference for every task; open only the sections necessary for the current phase.
