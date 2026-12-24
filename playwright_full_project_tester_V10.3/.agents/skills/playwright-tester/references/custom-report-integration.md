# Optional standalone HTML report integration

Use for comprehensive one-command QA unless an alternative is explicitly requested, or when standalone reporting is requested. The bundled package is ordinary Node.js + Playwright code, not AI or Allure. Copy it once; never regenerate the renderer. It reproduces the supplied design's CSS and layout from a generic JSON contract. Browser visual comparison and collector verification require an installed browser. The shipped API/report pipeline was verified on a synthetic service, not all target frameworks.

## Install without executing tests
1. Run `python <skill>/scripts/install_report.py <project-root>` (existing conflicting files are not overwritten). Keep the files project-owned; the project must run without the skill installed.
2. Copy/adapt the bundled example to root `qa-report.config.json`. Set project name, base URL and approved QA origins. For verified isolated synthetic QA, generate `"captureText": true` by default: collect all available request/response payloads, headers and observed diagnostic text without field allowlists or secret-pattern masking. Never assume localhost proves isolation. For mixed, production or unknown data keep captureText false; respect restrictions. Enable screenshots when requested and authorized. Full capture can contain credentials, cookies, personal data and large payloads; keep reports private and local. Do not publish them. Legacy safeFields/safeErrorFields keys disable full capture until consciously removed (see migration below).
3. Merge `['./qa/report/reporter.cjs']` into existing Playwright reporter configuration, e.g. `reporter: [['list'], ['./qa/report/reporter.cjs']]`. Use the project's installed Playwright, no Allure or new runtime reporting dependencies. Preserve other reporting unless instructed to replace.
4. Reuse existing test base/auth/fixtures: extend existing base with `withEvidence(existingTest, expect)` exported by `qa/report/evidence.cjs`. Otherwise import its `test` and `expect` in generated tests. Adjust JS/TS interop and fixture types using installed runner conventions; don't overwrite custom context fixtures. Existing uninstrumented tests still provide native results but may not provide network/actual values.
5. Preserve existing package scripts and server setup. Set `"qa": "node qa/report/run-qa.cjs"`, `"qa:report": "node qa/report/render.cjs"` and optionally `"qa:serve": "node qa/report/report-server.cjs"`. Read `references/one-command-qa.md` to generate the project-owned execution plan. Reuse existing Playwright webServer OR configure managed services, never both for the same port. If an existing runner must be called, configure testCommand as an explicit executable/argument array (e.g. `["node","tests/e2e/run.mjs"]`); verify reporter registration and no recursive npm run qa. Preserve exit status and arguments. Add qa-reports/ and local QA caches to ignored paths as appropriate.
6. Configure requested browser using actual channel, headed mode and requested screenshot capture only when safe. Report fixtures take a screenshot before page disposal for approved origins; use explicit step attachments for important states if safe. No install, server, test execution or report generation unless authorized.

## Test metadata & evidence

Add explicit metadata from the coverage plan at declaration time (no duplicates):
```js
const {test, expect} = require('./qa/report/evidence.cjs'); // adjust relative path
test('Create employee', {
  annotation: [{type:'qa', description:JSON.stringify({
    id:'employee.create', module:'Employees', type:'crud',
    route:'/employees', expected:'Created employee persists',
    requirementIds:['employee.create']
  })}]
}, async ({page, request, qa}) => {
  // Example only: use actual source-verified locators/contracts.
  await test.step('Verify creation', async () => {
    const response = await qa.api(request, 'GET', '/api/employees/42', {}, [200]);
    await qa.equal('HTTP response', response.status(), 200);
    // Prefer native retryable locator expect for UI conditions; never replace
    // it with a non-retryable snapshot solely to collect evidence.
  });
});
```
- qa.api(client,method,url,options,expectedStatuses) records approved direct API exchanges without changing native request semantics; returns original response. Declare supported exact status codes; use empty list when not established. Browser fetch/XHR activity is automatically collected for the extended context under configured origins. Correlate at attempt level unless step evidence is explicit; don't manufacture step links.
- qa.equal(title,actual,expected) records values and invokes native equality assertion, rethrows failure. For retryable locator assertions use native expect, then capture an explicitly observed UI value using qa.ui(text) if safe. Do not claim a post-assertion observation is the internal final retry value. Native assertions remain supported without rewriting tests. Capture meaningful scalar values with qa.equal or safe observed UI values with qa.ui at key business checkpoints, not every assertion. Native errors, expected/received lines, completed assertion steps and observed HTTP statuses automatically populate Actual result. V10 includes actual application response messages, explicit HTTP mismatches and observed UI validation (capture through `qa.ui(text, "validation")` before the failure assertion, when safe). Use that helper only at important UI-only rejection points; browser document/fetch/XHR capture requires no additional calls in each test; direct APIRequestContext calls need qa.api. Standard visible alerts/status/validation are observed at context teardown; transient messages may need qa.ui. Match endpoint references where available; otherwise label observations as uncorrelated. Never claim exact passing assertion values unless explicitly recorded.
- Metadata includes business module, stable scenario id, route, type, expectation, and requirementIds. Use `other` and unknown when unsupported. Map requirement IDs to coverage matrix entries; don't infer coverage from test count.
- The original schema is retained. Optional coverage summary is read separately from the planning matrix and explicitly labeled implementation coverage, not execution coverage. Internal backend/DB logs are optional; missing sources remain not captured. Single-browser metadata not assumed when unavailable.

## Run and recovery

`npm run qa` prepares dependencies and starts the application per the execution plan, runs local Playwright, cleans up owned processes, finalizes the standalone report and serves/opens it on loopback even if tests fail. Hosting failure leaves the HTML available locally. `npm run qa -- --grep "feature"` forwards filters. The default report is `qa-reports/latest.html`; per-run JSON/HTML/journal remain under a unique run directory. `npm run qa:report -- qa-reports/<run-id>` regenerates from existing evidence. Never run these commands during generation-only tasks.

If execution is explicitly authorized, verify at most the prompt's representative-test budget; don't silently run the full suite. State missing/masked capture and actual browser availability. Do not claim visual fidelity or live browser verification until measured. The bundled fixed-contract validator checks the supplied schema subset and selected semantic integrity rules, not general-purpose validation. For advanced production use strengthen redaction, correlation, performance, recovery and validation based on actual requirements; do not add dependencies without reason.

## Updating an already integrated V3/V4 report
The V5 presentation assets retain the resizable suite navigator and embedded PT Root UI typeface, stack the selected test's sections in one full-width column (Developer details above QA steps, native Playwright diagnostics last), and automatically strip actual ANSI/VT terminal formatting from displayed text. Both themes, passed and failed results, and retry history remain available without hiding evidence.

Preserve the original normalized JSON, raw journal, structured API payloads and screenshots as evidence. Clean the presentation text only, before assigning text to HTML elements; preserve readable error messages, multiline stack traces, tabs, Unicode, redaction markers and literal backslash-escaped JSON values. Do not interpret captured terminal control sequences as HTML or execute them. No new runtime dependency or collector change is required.

Preserve all existing capture/config/runner files. Review and replace only the previous equivalent `template.html`, `template.css`, `client.js`, `render.cjs`, and add `fonts/` under the project's reporting folder if missing. For projects already using V4, only `client.js` and `template.css` have changed. The installer deliberately refuses to overwrite differing files. For existing runs, regenerate from the original run directory with the report-only command; this does not rerun tests. Open that run's updated HTML, or generate a new report on the next normal QA run. Respect existing custom modifications and never silently overwrite them.

## V6 execution update
Keep the V5 renderer, schema and evidence capture unchanged. For projects already integrated with V5, review and merge `config.cjs`, `run-qa.cjs`, the example config and README, and copy the new `execution.cjs` and `report-server.cjs`. Do not overwrite project-specific config. Generate the execution plan using `references/one-command-qa.md`. The installer still refuses to overwrite differing files.

## V7 actual-result correction
For V5/V6 projects, review and replace only `qa/report/normalize.cjs` (back up customizations). No schema, test fixture, browser, runner, layout or reporting dependency changes. Existing native Playwright failures use recorded error messages and failed steps; passing tests summarize completed native checks and observed HTTP exchanges, not invented actual values. A structured failed assertion takes priority over earlier passing assertions. HTTP observations do not determine the verdict; capture-policy redactions remain respected. Regenerate historical runs with the report-only command; no app or tests need to run.

## V10 reporting-only upgrade (from V9.2)
Back up/merge these project report files: `config.cjs`, `diagnostic-text.cjs`, `evidence.cjs`, `reporter.cjs`, `client.js`, `template.css`, `template.html`. Copy the new example/README for reference. The installer does not overwrite changed files. Preserve project-specific tests, coverage, browser settings, execution plan and npm commands. Keep the schema, normalization and runner unchanged.

In the root project config, remove legacy `safeFields` and `safeErrorFields` keys only after authorizing full capture in an isolated QA environment, and set `captureText: true`. Retaining either old key disables full text capture rather than silently broadening a restrictive old policy. Full capture preserves the original bodies exposed by Playwright (JSON, text, HTML, forms, binary as base64), full exposed header values, URLs and diagnostic text, without filtering fields. No additional dependency. Direct `qa.api` captures supplied options and actual response; it cannot see generated wire request headers/multipart encoding, and these limitations are labeled. Browser context collects approved document/XHR/fetch exchanges, not every static resource or WebSocket frame. Missing, empty, failed and disabled capture are distinct. API messages are extracted from returned content, not invented; raw payload remains available. Explicitly expected negative HTTP responses may pass. Do not equate HTTP errors with application defects.

The report retains overview, test selection, Expected/Actual, verdicts and retries. After Expected/Actual: resolved declared route or recorded navigation, observed message(s) newest first (scenario/check name when only functional failure), compact HTTP cards, screenshots, wrapped QA steps, assertions, investigation and native details. The report shows HTTP and transport errors first, then favors the latest API response, an HTML form response, or the latest HTTP response. Captured HTML shows extracted titles, headings, validation messages and form labels when available. View raw HTML displays the complete payload as literal text. Other responses and technical details expand on click. The approved rounded light/dark styling and frame-synchronized resize control are bundled. No horizontal scrollbar in QA steps.

For projects with an earlier V10 report, review and merge the bundled `client.js`, `template.css`, and `normalize.cjs`. The normalizer deduplicates identical screenshot references in the same attempt. The updated renderer summarizes saved HTML payloads without executing their markup or scripts. Regenerate existing evidence with the report-only command.

Regenerate historical HTML with `npm run qa:report -- qa-reports/<run-id>`; old redactions remain and omitted data cannot be recovered. Run affected tests again manually to collect new evidence. Do not run during generation-only tasks. Full capture increases report size; use isolated test data and keep the full report local. Backend messages that never reached Playwright still require separate backend logs.

## V10.3 targeted upgrade (from V10.2)
Review and merge only `client.js` and `browser-preflight.cjs` into existing project report files (preserve customizations). Identical displayed messages in the same attempt are combined with their distinct sources; raw evidence, capture, outcomes and layout are unchanged. Preflight uses the supported installer and must not run during generation-only tasks. Keep existing tests, config, runner and browser plan. Regenerate saved HTML from existing evidence when requested; no application tests are needed for a presentation-only update.
