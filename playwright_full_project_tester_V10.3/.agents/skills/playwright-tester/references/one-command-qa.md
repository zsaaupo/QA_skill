# One-command QA: project execution plan

Use for comprehensive QA by default, or when requested. Reuse the V6 bundled runner; don't redesign it per project. The agent determines the stack and safe launch plan from actual manifests, lockfiles, existing CI/setup instructions and source **during generation**. The runner executes that plan locally, without AI, on manual `npm run qa`. No arbitrary framework guessing at runtime. If a project explicitly requests alternative reporting/runner, respect it.

## Generate only

1. Reuse the target's package manager and existing configuration. For a non-Node target, add a minimal QA package.json declaring a compatible, pinned local Playwright devDependency; retain existing scripts/lockfiles and never add the application to a new tech stack.
2. Install the bundled files into the project using `python <skill>/scripts/install_report.py <project-root>` (this copies files only). Merge the existing reporter and fixture setup per the custom report guide. Set scripts `"qa": "node qa/report/run-qa.cjs"`, `"qa:report": "node qa/report/render.cjs"`, `"qa:serve": "node qa/report/report-server.cjs"` when applicable.
3. Merge the example config into `qa-report.config.json`. Populate the execution plan below for **all** components, including QA's own Node dependencies, test database preparations and requested browser prerequisites. Use actual relative paths and launch commands; never fabricate dependencies, URLs, environment variable names or credentials.
4. Create/reuse an isolated QA database and test settings only when sanctioned and verified; never migrate, seed, reset or run destructive tests against an unknown/production database. If missing prerequisites cannot be safely automated, list them in `execution.blocked` and the QA context; don't bypass.
5. Add generated QA dependencies/caches, test DB, artifacts and secrets files to ignore patterns as appropriate. Keep scripts/config/docs project-owned. Provide the single run command and unavoidable host requirements. Do not install dependencies, start or execute anything unless asked.

## Plan format

`execution` is an object inside qa-report.config.json. Existing report fields stay unchanged. Steps run in listed order. A command is an explicit array of executable and arguments, not shell text. The default test is local Playwright; existing testCommand may be retained, but must propagate reporter environment and arguments and never call npm run qa recursively. Project-relative cwd defaults to root. Local Python launcher can be selected in `venvs`; the runner creates or reuses a verified venv and substitutes `{venv:<project-relative-path>}` as the executable (no activation shell needed).

Illustrative Django + Node plan **adapt commands, paths, URLs and env to actual source**:

```json
{
  "execution": {
    "blocked": [],
    "requiredEnv": [],
    "env": {},
    "venvs": [{"path": ".venv"}],
    "setup": [
      {"name": "Python dependencies", "command": ["{venv:.venv}", "-m", "pip", "install", "-r", "requirements.txt"]},
      {"name": "Node/QA dependencies", "command": ["npm", "ci", "--no-audit", "--no-fund"], "cache": {
        "inputs": ["package.json", "package-lock.json"],
        "outputs": ["node_modules/@playwright/test/package.json"]
      }},
      {"name": "Frontend dependencies", "cwd": "frontend", "command": ["npm", "ci", "--no-audit", "--no-fund"]},
      {"name": "QA database migration", "command": ["{venv:.venv}", "manage.py", "migrate", "--noinput"]}
    ],
    "services": [
      {"name": "Django", "command": ["{venv:.venv}", "manage.py", "runserver", "127.0.0.1:8000", "--noreload"], "readyUrl": "http://127.0.0.1:8000/health", "timeoutMs": 120000},
      {"name": "Frontend", "cwd": "frontend", "command": ["npm", "run", "dev"], "readyUrl": "http://127.0.0.1:5173/"}
    ]
  },
  "reportServer": {"enabled": true, "openBrowser": true, "port": 9323, "idleMinutes": 30}
}
```

The example assumes verified test DB settings, verified root and frontend npm lockfiles. Never copy it blindly. Omit unused branches. Set `execution.env` and per-step `env` to non-secret strings; secrets come from authorized environment variables listed by name in `requiredEnv`. `blocked` contains actionable unresolved prerequisites, not credentials. Optional venv launcher e.g. `["python3.12"]` or `["py","-3.12"]` when specifically required. Default auto-selects installed Python; no global install. Environment variables are inherited, then overridden; no shell interpolation. For dependency steps only, optional cache requires real manifest/lockfile `inputs` and installation marker `outputs` relative to step cwd; use enough markers to detect missing dependencies. Cache reuses unchanged successful installs; omit for dynamic installs, migrations and seeds. Native package managers reuse their own caches. Do not mark a phantom install as cached. Use step timeoutMs where needed (default setup 20 minutes).

## Native isolation examples

| Stack | Setup strategy (derive from repository) |
|---|---|
| Python/Django/Flask/FastAPI | Project .venv; interpreter -m pip install -r verified requirements or verified pyproject workflow |
| Node/MERN/Next/Vite | Project node_modules via declared npm/pnpm/yarn/Bun version and matching lockfile; npm ci for a valid npm lock, npm install for an unlocked npm project. Install each component or workspace root as appropriate. If adding Playwright made the original lock stale, use the matching non-frozen install on the first manual run so the lock is reconciled; do not choose npm ci against an inconsistent lock. |
| PHP/Laravel | Composer install in the application directory with vendor/; use existing QA env and database settings. |
| Java | Maven/Gradle wrapper or installed runtime; use project-owned dependency caches, e.g. Maven -Dmaven.repo.local=.qa/m2 or Gradle --gradle-user-home .qa/gradle. |
| .NET | dotnet restore --packages .qa/nuget (or an equivalent project-local cache); dotnet run --no-restore using verified launch settings. |
| Other or mixed stacks | Configure verified foreground commands, isolated native dependency directories and startup per component; do not invent adapters or globally install language runtimes. |

Native isolation is dependency separation, not a security sandbox. Only run trusted project code and manifests; package installation may execute repository/package scripts. Private registries, host runtimes, OS libraries, databases, message brokers, Chrome, and external integrations can require administrator/user preparation. Block if unavailable; do not modify the host or silently use a different browser. Apply the browser preflight below for explicitly requested browsers. Node 22+ recommended; Python 3.10+ for skill helpers.

## Verify the requested browsers

- Configure one Playwright project per explicitly requested browser or channel with the requested headed or headless mode. For Google Chrome and Microsoft Edge use the respective branded channels, such as `chrome` or `msedge`, with `browserName: "chromium"`. Use Playwright Chromium, Firefox and WebKit for requests for those engines. Report an unsupported browser as blocked and preserve its identity. WebKit does not stand in for Safari when the user explicitly requires Safari.
- Share a project-owned CommonJS browser plan between the Playwright config and the bundled `qa/report/browser-preflight.cjs`. Export an array of entries such as `{ name: "Google Chrome", use: { browserName: "chromium", channel: "chrome", headless: false } }`. Include the real executable override and launch options when configured. Use the entries' `name` and `use` when creating Playwright projects. Keep a consistent browser cache and launch mode for setup and test execution.
- Generate the preflight setup step without running it. Run preflight (including check-only launches) only during authorized execution, such as manual `npm run qa` or an explicitly permitted limited run. After installing the project's Playwright dependency, use `["node", "qa/report/browser-preflight.cjs", "qa/browsers.cjs", "--install-missing"]` (adapt the plan path). Omit `--install-missing` for a check-only run. The helper tries each requested browser, installs only a missing browser, then retries that browser's launch. It renders a local data URL and closes the browser. This check neither starts the application nor counts as a suite test.
- For managed browsers use the project's installed Playwright CLI and prefer a project-local `PLAYWRIGHT_BROWSERS_PATH` set consistently for installation and tests. For branded channels use a verified installed executable or an authorized installer. A plan entry may provide an `installCommand` executable and argument array for a trusted installer. For portable binaries specify a stable executable path shared by the check and tests. Google provides [Chrome for Testing](https://developer.chrome.com/docs/automation-and-testing/download-test-binaries). Set `installSystem: true` on an individual branded entry only when installing into the system default location is authorized. [Playwright's branded installers](https://playwright.dev/docs/browsers#installing-google-chrome--microsoft-edge) may replace a browser at that location and ignore `PLAYWRIGHT_BROWSERS_PATH`.
- When an installed browser fails to launch, diagnose the actual executable path, permissions, host libraries, or desktop availability before attempting a repair. Headed mode requires a usable display. Apply the justified fix and repeat the same launch probe. Follow platform approval for host changes. Never silently switch browser, channel or mode. Report any remaining installation or launch blocker and the result for each other selected browser.
- With a strict browser selection, disable automatic opening of the report in the OS default browser unless it matches the request. Keep the standalone HTML and local report URL available.

## Startup, testing and report

- Startup uses verified foreground commands. Prefer existing Playwright webServer when correct; leave those services out of execution.services so no double-start. Otherwise use one managed service per port, a loopback readiness URL (prefer a dedicated health endpoint) and timeout. If needed specify `readyStatuses` with explicitly permitted non-5xx codes, e.g. 401. Never treat 500 as ready. Refuse an already occupied readiness port. No external or production readiness targets. For databases/brokers use established safe QA tooling or explicit prerequisites; app HTTP readiness is not a generic database-health check.
- Runner forwards npm run qa -- arguments, keeps native test exit code, and finalizes reports for failures/blocked setup. Setup failure means no test discovery if Playwright could not run; do not invent failed test counts. Owned foreground service/process groups are stopped after tests; existing external services are not killed. Avoid daemonizing child processes; use single ownership of services and avoid concurrent QA runs against the same database/ports. Use native Playwright maxFailures policy only if requested.
- Generated HTML/JSON and journal are per run; latest.html is updated. Report server binds 127.0.0.1 only, serves only that standalone HTML, uses port 9323 or an available port, and opens the OS default browser when possible. It survives normal runner exit and closes after 30 idle minutes by default; no live app needed. Browser may not open in headless/cloud environments; print URL and HTML file. Cloud loopback is that host, not the developer's machine; download HTML or use an approved port tunnel. Disable hosting/auto-open for CI with reportServer fields. `npm run qa:serve -- qa-reports/latest.html` reopens an existing report without tests (foreground, Ctrl+C stops). On user cancellation, finalize local evidence where possible but skip browser launch.
- Review sanitized output before sharing; hosting local reports is not public deployment. No Allure, web framework, AI APIs or global QA packages are required.
