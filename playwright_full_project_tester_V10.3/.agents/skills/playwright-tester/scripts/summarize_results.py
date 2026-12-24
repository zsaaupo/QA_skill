#!/usr/bin/env python3
"""Summarize native Playwright JSON; count final test outcomes, not retry attempts."""
import argparse
import json
from collections import Counter
from pathlib import Path


def flatten_suites(suites):
    for suite in suites:
        for spec in suite.get('specs', []):
            yield spec, suite.get('file')
        yield from flatten_suites(suite.get('suites', []))


def summarize(data):
    counts = Counter()
    failures = []
    for spec, file in flatten_suites(data.get('suites', [])):
        for test in spec.get('tests', []):
            status = test.get('status')
            if not status:
                results = test.get('results', [])
                status = results[-1].get('status', 'unknown') if results else 'unknown'
            final = {'expected': 'passed', 'unexpected': 'failed', 'flaky': 'flaky', 'skipped': 'skipped'}.get(status, status)
            counts[final] += 1
            if final in ('failed', 'timedOut', 'interrupted', 'flaky', 'unknown'):
                err = next((r.get('error', {}).get('message') for r in reversed(test.get('results', [])) if isinstance(r.get('error'), dict)), None)
                failures.append({'file': file, 'title': spec.get('title'), 'project': test.get('projectName'), 'status': final, 'error_excerpt': (err or '')[:600]})
    if not counts and isinstance(data.get('stats'), dict):
        stats = data['stats']
        for key in ('expected', 'unexpected', 'flaky', 'skipped'):
            counts[{'expected': 'passed', 'unexpected': 'failed'}.get(key, key)] = stats.get(key, 0)
    return {'total_tests': sum(counts.values()), 'outcomes': dict(sorted(counts.items())), 'failures_or_flaky': failures, 'runner_errors': [str(x)[:500] for x in data.get('errors', [])[:10]], 'limitations': 'Summarizes Playwright run results, not product requirement coverage. Update coverage mapping using verified test IDs.'}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('results', type=Path)
    ap.add_argument('--out', type=Path)
    args = ap.parse_args()
    try:
        data = json.loads(args.results.read_text(encoding='utf-8'))
    except (OSError, json.JSONDecodeError) as ex:
        ap.error(str(ex))
    result = json.dumps(summarize(data), indent=2)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(result + '\n', encoding='utf-8')
        print(f'Summary written: {args.out}')
    else:
        print(result)


if __name__ == '__main__':
    main()
