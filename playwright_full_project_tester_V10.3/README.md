# Playwright Tester Skill (V10.3)

## Introduction

Playwright Tester helps an AI coding assistant create and maintain reusable browser tests for your web app. Use it to test one feature, plan coverage across the whole app, or rerun an existing regression suite. The skill reads your code and existing tests to discover workflows. Requirements and acceptance criteria can help when available.

[Playwright](https://playwright.dev/docs/intro) is a browser automation framework. Its test runner can open a page, fill out a form, and verify what the user sees or what the app saved. The skill writes test files that you can rerun with Playwright from the terminal.

For a full-project QA request, the skill records discovered scenarios in `.qa/playwright-coverage.json` so you can see which workflows have tests, which tests ran, and where gaps remain.

## Read this first

Tell the assistant to generate tests scripts. This request prepares the tests, configuration, and run instructions.

**Basic configurations**

These are the settings that every QA user should understand.

| Configuration | Available options                                          | Purpose                                            |
| ------------- | ---------------------------------------------------------- | -------------------------------------------------- |
| Browser mode  | Headed, Headless                                           | Run with or without a visible browser window.      |
| Browser       | Chrome, Chromium, Firefox, Edge, WebKit                    | Select the testing browser.                        |
| Screenshot    | Off, On, Only on failure                                   | Capture visual evidence.                           |
| Video         | Off, On, Retain on failure, On first retry                 | Record test execution.                             |
| Trace         | Off, On, Retain on failure, On first retry, On all retries | Inspect test actions, network activity and errors. |
| Workers       | 1, 2, 4, 50%, etc.                                         | Control simultaneous test execution.               |
| Retries       | 0, 1, 2, etc.                                              | Automatically rerun failed tests.                  |
| Test timeout  | Milliseconds                                               | Maximum duration of an individual test.            |

Set these in your project's `playwright.config.ts` or include your preferences in the prompt. Headed runs require a display on the machine running the tests. Use the `chrome` or `msedge` channel for branded Chrome or Edge and make sure that browser is installed on the test machine. Retry-based capture requires at least one retry. for more details check playwight offical docs [Playwright configuration](https://playwright.dev/docs/test-configuration)
## How to add the skill

1. Copy the entire [`playwright-tester`](.agents/skills/playwright-tester/) folder from this package. Keep `SKILL.md`, `scripts/`, `references/`, and `assets/` together so the assistant can use the bundled helpers and report.
2. Paste the folder into the location for your assistant, relative to the root of the web app you want to test. Each branch below is a separate setup.

```text
your-app/
└── .github/skills/            GitHub Copilot
    └── playwright-tester/
        └── SKILL.md
```
```text
your-app/
├── .agents/skills/            Codex, Gemini
│   └── playwright-tester/
│       └── SKILL.md
```
```text
your-app/
├── .claude/skills/            Claude Code
│   └── playwright-tester/
│       └── SKILL.md
```
```text
your-app/
├── .cursor/skills/            Cursor
│   └── playwright-tester/
│       └── SKILL.md
```

| Assistant | How to invoke the skill |
| --- | --- |
| GitHub Copilot | Use Copilot in an environment that supports agent skills and ask it to use `playwright-tester`. [Copilot docs](https://docs.github.com/en/copilot/concepts/customizations/agent-skills) |
| OpenAI Codex | Type `$` and select `playwright-tester`, or run `/skills` to find it. [Codex docs](https://learn.chatgpt.com/docs/build-skills) |
| Gemini | Start your prompt with `/playwright-tester`. [Antigravity skill commands](https://antigravity.google/docs/slash-commands/) · [Editor setup](https://antigravity.google/docs/ide/extensions/) |
| Claude Code | Start your prompt with `/playwright-tester`. [Claude Code docs](https://code.claude.com/docs/en/skills) |
| Cursor | In Agent chat, type `/` and select `playwright-tester`, or ask Cursor to use the skill by name. [Cursor Agent Skills](https://prod.cursor.com/changelog/2-4#skills) |

### Run tests from the terminal

For local runs, have Node.js and npm available. The skill recommends Node.js 22 or newer and uses Python 3.10 or newer for its helper scripts. The app may have its own runtime, database, or browser setup requirements.

Once the assistant has prepared the `qa` script, run it from the web app project root. Use the second command to run only tests whose titles match `checkout`.

```sh
npm run qa
npm run qa -- --grep "checkout"
```

The bundled runner uses the project's execution plan to prepare dependencies, start the app, run Playwright, and stop services it started. Open `qa-reports/latest.html` for the latest results, including setup failures and any captured evidence. If the project has the `qa:serve` script, run `npm run qa:serve -- qa-reports/latest.html` to reopen the report without rerunning tests. For an existing suite with a different runner, use that project's test command. [One-command QA guide](.agents/skills/playwright-tester/references/one-command-qa.md)

## Master prompts

Paste a prompt into your assistant and replace the bracketed values with details from your project.

### Generate tests for the whole app

## #1
```text
Use the $playwright-tester skill to generate comprehensive functional QA test scripts for this project.

Configure Google Chrome only, headed mode, screenshots, failure traces, and the bundled standalone HTML report.

Prepare npm run qa for manual execution.

Execute a maximum of 3 representative tests to verify test-script reliability. Allow up to 2 focused repair attempts for verified test-script defects.

Do not execute the full test suite or modify application business logic.
```
## #2

```text
Use the playwright-tester skill to prepare Playwright tests for this entire app.
Inventory the browser-facing features and map them to existing and new tests.
Cover critical user journeys, validation, permissions, and saved results where relevant.
Configure headed Google Chrome only, screenshots for every test, and traces retained on failure.
Prepare npm run qa and the bundled HTML report setup. List coverage gaps and run prerequisites.
Generation only. Leave dependency installation, app startup, tests, and report generation for a later run.
```

For a limited first run, replace the last line with `Verify that headed Google Chrome launches, then run at most three representative tests against isolated QA data. List which tests ran and what remains unverified.`

### Generate and run tests for one feature

```text
Use the playwright-tester skill to write and run tests for [feature] at [test URL or startup command].
Use isolated QA data. Test the main workflow, invalid input, and whether changes persist after reload.
Run in headed Chromium with one worker, one retry, a 30000 ms test timeout,
screenshots only on failure, video off, and traces on the first retry.
Summarize the results and include the evidence for any failures.
```

### Rerun the existing regression suite

```text
Use the playwright-tester skill to run the existing suite against [test environment].
Use the project's established runner, configuration, and fixtures.
Summarize passed, failed, skipped, and blocked scenarios, and link to available reports or traces.
```

## Demo QA report

Open the standalone HTML file in your browser to explore the report. [Download the demo QA report](demo_test_report/qa-report.html)
