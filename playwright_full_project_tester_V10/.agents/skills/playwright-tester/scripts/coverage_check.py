#!/usr/bin/env python3
"""Validate scenario coverage and summarize confidence, implementation and execution."""
import argparse
from collections import Counter
import json
from pathlib import Path

KINDS = {'smoke', 'functional', 'validation', 'permission', 'business-workflow', 'accessibility', 'integration'}
AXES = {
    'confidence': {'confirmed', 'inferred', 'unknown'},
    'implementation': {'planned', 'implemented', 'needs-spec', 'blocked'},
    'execution': {'not-executed', 'passed', 'failed', 'skipped', 'blocked'},
}
LEGACY = {'planned', 'implemented', 'passed', 'failed', 'skipped', 'blocked', 'not-executed', 'needs-spec'}


def validate(payload):
    errors = []
    totals = {}
    if not isinstance(payload, dict) or not isinstance(payload.get('items'), list):
        return ['Expected JSON object containing items array'], totals
    version = payload.get('version', 1)
    if version not in (1, 2):
        return ['Unsupported coverage version'], totals
    fields = {'status': LEGACY} if version == 1 else AXES
    counts = {key: Counter() for key in fields}
    seen = set()
    for n, item in enumerate(payload['items']):
        label = f'items[{n}]'
        if not isinstance(item, dict):
            errors.append(f'{label} is not an object')
            continue
        for field in ('id', 'area', 'behavior', 'kind', 'priority', 'evidence'):
            if not isinstance(item.get(field), str) or not item[field].strip():
                errors.append(f'{label}.{field} missing/blank')
        identifier = item.get('id')
        if isinstance(identifier, str):
            if identifier in seen:
                errors.append(f'Duplicate id: {identifier}')
            seen.add(identifier)
        kind = item.get('kind')
        if not isinstance(kind, str) or kind not in KINDS:
            errors.append(f'{label}.kind invalid')
        for axis, allowed in fields.items():
            value = item.get(axis)
            if not isinstance(value, str) or value not in allowed:
                errors.append(f'{label}.{axis} invalid')
                counts[axis]['invalid'] += 1
            else:
                counts[axis][value] += 1
        mapped = isinstance(item.get('test_file'), str) and bool(item['test_file'].strip())
        if version == 1:
            if item.get('status') in ('implemented', 'passed', 'failed', 'skipped', 'not-executed') and not mapped:
                errors.append(f'{label} missing test_file')
        else:
            confidence, impl, execution = (item.get(k) for k in AXES)
            if impl == 'implemented' and not mapped:
                errors.append(f'{label} implemented but missing test_file')
            if execution in ('passed', 'failed', 'skipped') and impl != 'implemented':
                errors.append(f'{label} executed without implemented test')
            if confidence == 'unknown' and (impl != 'needs-spec' or execution != 'not-executed'):
                errors.append(f'{label} unknown requires needs-spec and not-executed')
            if impl == 'needs-spec' and confidence != 'unknown':
                errors.append(f'{label} needs-spec requires unknown confidence')
    totals = {key: dict(sorted(count.items())) for key, count in counts.items()}
    return errors, totals


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('coverage', type=Path)
    args = ap.parse_args()
    try:
        data = json.loads(args.coverage.read_text(encoding='utf-8'))
    except (OSError, json.JSONDecodeError) as ex:
        ap.error(str(ex))
    errors, totals = validate(data)
    items = data.get('items') if isinstance(data, dict) else None
    summary = {'discovered_items': len(items) if isinstance(items, list) else 0,
               'validation_errors': errors}
    if 'status' in totals:
        summary['statuses'] = totals['status']
    else:
        summary.update(totals)
    print(json.dumps(summary, indent=2))
    if errors:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
