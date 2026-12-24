# Coverage planning rules

## Evidence, not guesses

1. Discover modules, routes, visible forms/actions, auth/permissions, existing tests, and cross-module operations. Inventory scripts are a starting point, not ground truth.
2. If available, use acceptance criteria in `SRS.md`, `PRD.md`, `README.md`, user stories, or framework tests. No documentation is mandatory. Reuse `QA_CONTEXT.md` as a source map, retaining the original authority and confidence of its evidence.
3. For features lacking requirements, derive testable *mechanics* (e.g. create then reload and find record). Do not assume business calculations, role authorization rules, payment semantics, or exact financial outcomes. Record `needs-spec` when the expected result is genuinely unknowable.
4. Use risk first: authentication, money, inventory, authorization, irreversible state changes, critical integrations, then core CRUD, then navigation and accessibility. Coverage should span all discoverable modules in comprehensive mode.
5. A successful HTTP response, visible page, or clicking Cancel is smoke/interaction coverage; it cannot satisfy a business workflow row.

## Expected behavior vs implementation

- **confirmed:** explicit user requirement, authoritative specification or reliable independent contract. Test the intended outcome even when current code contradicts it.
- **inferred:** supported by names, forms, API contracts, callers, schema constraints or ordinary functional invariants. State the inference and test only the justified precision. A valid create should succeed and persist data; without an explicit contract, prefer a successful 2xx response over assuming 201. A 500 is not success.
- **unknown:** no defensible expected outcome. Record the specific gap and continue testing known portions. Do not invent role rules, exact business calculations or status codes. Split mixed-confidence assertions into separate coverage items. A code-derived context document is not authoritative merely because it exists.

## Conditional coverage checklist

For every discovered feature/action, consider these cases before authoring. Include each applicable, independently verifiable outcome; do not add irrelevant tests or assume every feature is CRUD.

| Check | Expected evidence when applicable |
|---|---|
| Success | Real action, correct UI/API result, persisted values and downstream effects |
| Validation | Required/invalid/duplicate input and applicable limits; rejection leaves state unchanged |
| Cancel/dismiss | No unintended mutation; controls/draft behavior matches the contract |
| Integration failure | For each relevant read/write action: error feedback, safe unchanged state or recovery, retry when supported |
| Lists | Empty state, search/filter/sort, pagination boundaries; deleting the final record on a non-first page recovers correctly |
| Access/workflows | Authorized and denied access, state transitions, complete cross-module flows, relevant keyboard interactions |

Use separate scenarios for independently failing outcomes (e.g. delete confirmation vs cancellation). Keep dependent transaction steps together. Compare all saved/edited fields where meaningful, not just row existence. Record meaningful non-applicability briefly in existing QA_CONTEXT.md (no new coverage status or required file); unknown expected behavior remains a needs-spec row. For comprehensive scope, cover all applicable items or record the specific gap.

## Stable scenario IDs and reuse

- Use `<area>.<action>[.<condition>]` for new IDs: lowercase kebab-case segments, consistent area names, e.g. `employees.delete.cancel`, `employees.status.update-error`. Include the same ID in the test title or metadata; group descriptive steps inside a workflow. Preserve existing IDs, test paths and working conventions.
- Read the existing matrix, QA context and mapped tests before writing. Reconcile them with current source and the checklist: retain unchanged scenarios and tests, extend missing ones, update changed expectations only with evidence, and explain explicitly any scenario removed as obsolete. Do not regenerate solely because agent/model/report format changed.
- Keep independent coverage rows even when a test verifies multiple outcomes; reference each ID in its metadata/title or an explicit mapping. Check real assertions, not only file existence. Preserve evidence-backed past execution for unchanged tests; mark new/changed tests not-executed until verified. Store run history separately.

## JSON file contract

Write `.qa/playwright-coverage.json` as:

```json
{
  "version": 2,
  "scope": "comprehensive",
  "items": [
    {
      "id": "purchasing.receive-stock",
      "area": "purchasing",
      "behavior": "Receiving an order increases stock exactly once",
      "kind": "business-workflow",
      "priority": "high",
      "evidence": "SRS.md AC-03 or verified source references",
      "test_file": "tests/e2e/purchasing/receiving.spec.ts",
      "confidence": "confirmed",
      "implementation": "planned",
      "execution": "not-executed"
    }
  ]
}
```

Allowed `kind`: `smoke`, `functional`, `validation`, `permission`, `business-workflow`, `accessibility`, `integration`.
Allowed `confidence`: `confirmed`, `inferred`, `unknown`.
Allowed `implementation`: `planned`, `implemented`, `needs-spec`, `blocked`.
Allowed `execution`: `not-executed`, `passed`, `failed`, `skipped`, `blocked`.

Use `implemented` only when a real mapped test exists; keep `test_file` blank for unimplemented items. For unknown expectation rows, set `needs-spec` and `not-executed`. For known expectations blocked by environment, report the blocker and retain confidence. A row `passed` requires actual execution evidence; keep run evidence separately and never infer success from a generated script. Each row maps to a narrow outcome, not merely a file. Count test cases and requirement items separately. The validator still accepts legacy v1 status rows; migrate using actual evidence, never guessing confidence or prior execution.

## Concise QA_CONTEXT.md example (project-owned, not part of skill installation)

```markdown
# QA Context
Primary requirements: SRS.md (if present)
Application URL: http://127.0.0.1:8000
Environment: isolated test database, seeded test users
Write tests: allowed only against isolated environment
Critical scenarios:
- Purchase receiving: quantity 5 added to existing stock 2 -> stock 7; repeating does not duplicate stock.
Unknown expectations:
- Tax rounding rules: confirm with domain owner.
```

Generate or refresh concise context for comprehensive requests when useful; reuse equivalent existing context and preserve human-authored rules. Record provenance and confidence per inferred rule, and unknowns. Never assume the example's purchasing rule applies to another project.
