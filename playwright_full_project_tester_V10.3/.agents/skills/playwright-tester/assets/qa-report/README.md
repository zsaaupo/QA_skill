# Optional standalone QA report

Bundled reusable implementation. No runtime reporting dependency beyond the project's Playwright and Node.js. Read the skill's custom-report-integration reference before installing.

Verified on a synthetic HTTP project: real request/response capture, native runner outcomes and retry history, expected/actual assertions, report after a failing run with exit code 1, original JSON Schema validation by an independent development-time checker, and JavaScript renderer logic using a DOM stub. Original report CSS and page structures are reused; actual browser visual comparison, UI event evidence and screenshots have not been verified because Chrome was unavailable. Not a production-certified reporting system. Project-specific safe capture settings/fixtures are required. Full backend/database log collection and arbitrary framework adaptation remain optional gaps.

HTML files are self-contained and generated from real normalized evidence, not template sample records. Missing information remains labeled. No AI integration or Allure.

## Layout update
The suite navigator can be resized using the draggable vertical separator. Arrow keys adjust it, Home/End set limits, and double-click or Enter restores the default. Narrow screens stack the panes; the selected test detail cards always form a single vertical column, with Developer details above QA steps and Playwright diagnostics at the bottom. The chosen width is saved locally when browser storage is available. PT Root UI VF (300–700, SIL OFL) is embedded during report generation. See fonts/OFL.txt. No CDN or font install is required.

## Terminal formatting cleanup
The HTML renderer strips actual ANSI/VT formatting before displaying captured text, even for regenerated historical runs. The report's CSS controls formatting; readable messages, stack traces, multiline text and redaction markers are preserved. Original normalized JSON, raw journal, structured payloads and binary screenshot evidence are not modified. No reporting dependency is added.

## One-command QA (V6)
Use `npm run qa` with the project-specific `execution` plan in qa-report.config.json. It prepares declared dependencies in their stack-native isolated locations, starts owned services and waits for readiness, invokes Playwright, stops owned processes, writes the report and hosts the final HTML at a loopback URL. The report stays available after the test process exits; the background server closes after 30 minutes of inactivity by default. If a graphical desktop is unavailable, open the printed URL on the execution host (or use the saved HTML). Configure `reportServer.enabled: false` or `openBrowser: false` for CI if needed. To serve an existing report in the foreground: `node qa/report/report-server.cjs qa-reports/latest.html` (Ctrl+C stops it). No external reporting/hosting dependency. Read the skill's one-command-qa reference for the execution plan and safety constraints.

## Actual results (V7)
Native Playwright errors, completed assertion steps and recorded HTTP exchanges now supply the Actual result summary when explicit structured evidence is absent. Failed attempts prioritize failed assertions and native errors, not successful earlier checks. Exact passing values are available only when explicitly captured. No verdict is inferred from HTTP status alone. Regenerate saved runs with `npm run qa:report -- qa-reports/<run-id>`; the journal and test outcomes remain unchanged.

## V10 — rounded report and full API evidence
For authorized isolated QA, set captureText true and remove legacy safeFields/safeErrorFields keys from the project config. Full available request/response payloads, header values, URLs, native and observed UI diagnostics are recorded without field allowlists or secret masking. Keep reports private; full capture can include secrets and personal data. CaptureText false retains status/timing while withholding payload text. Retaining legacy allowlist keys disables full text capture until explicitly migrated. Direct API requests record submitted options through qa.api, not wire-only headers. Empty/unavailable bodies remain labeled. No extra dependencies, no changed verdicts.

The approved rounded layout shows route and observed messages, compact HTTP/API responses (errors first, then the latest API or HTML form response when available), expandable history and technical metadata, screenshot zoom, wrapped QA steps, assertions, investigation, and Playwright details. The splitter updates once per animation frame. Captured HTML has a text summary and expandable raw source. Historical runs can be regenerated but omitted data requires a new run. Refer to custom-report-integration.md for migration and scope.

## V10.3 — targeted fixes
The Message section combines identical messages within one test attempt, preserving distinct source labels and original captured evidence. Browser preflight uses the supported local Playwright install command and must run only during authorized execution. Existing HTML detection, raw payload handling and report layout are unchanged.

Development checks: `node --test evals/*.test.cjs` from the skill root. Actual Chrome rendering and arbitrary framework compatibility require a real target environment.
