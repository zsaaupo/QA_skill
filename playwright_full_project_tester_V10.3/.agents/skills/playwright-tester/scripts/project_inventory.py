#!/usr/bin/env python3
"""Small standard-library source inventory; intentionally not a framework parser."""
import argparse
import json
import re
from pathlib import Path

IGNORE = {'.git', 'node_modules', '.venv', 'venv', 'dist', 'build', 'coverage', '__pycache__', '.next', 'vendor', '.qa', 'playwright-report', 'test-results'}
CODE_EXTS = {'.py', '.js', '.jsx', '.ts', '.tsx', '.vue', '.html', '.php'}
MARKERS = {
    'Django': ('manage.py',),
    'Laravel': ('artisan',),
    'Node/Frontend': ('package.json',),
}
PATTERNS = {
    'django_path': re.compile(r'\b(?:path|re_path)\s*\(\s*[\'\"]([^\'\"]*)'),
    'express_route': re.compile(r'\b(?:app|router)\.(?:get|post|put|patch|delete)\s*\(\s*[\'\"]([^\'\"]+)'),
    'laravel_route': re.compile(r'\bRoute::(?:get|post|put|patch|delete|resource|apiResource)\s*\(\s*[\'\"]([^\'\"]+)'),
}


def inventory(root, max_files=15000):
    roots = [p.name for p in root.iterdir()]
    frameworks = [name for name, marker in MARKERS.items() if all((root / part).exists() for part in marker)]
    files = []
    routes = []
    tests = []
    docs = []
    examined = 0
    truncated = False
    for p in root.rglob('*'):
        if any(part in IGNORE for part in p.relative_to(root).parts):
            continue
        if not p.is_file():
            continue
        examined += 1
        if examined > max_files:
            truncated = True
            break
        relative = p.relative_to(root).as_posix()
        if p.suffix.lower() in CODE_EXTS:
            files.append(relative)
        if p.name in {'QA_CONTEXT.md', 'SRS.md', 'PRD.md', 'README.md'}:
            docs.append(relative)
        if p.name.endswith(('.spec.ts', '.spec.js', '.test.ts', '.test.js')) or p.name.startswith('test_') and p.suffix == '.py':
            tests.append(relative)
        if p.suffix.lower() not in CODE_EXTS or p.stat().st_size > 1000000:
            continue
        if p.suffix == '.py' and p.name not in ('urls.py', 'routes.py'):
            continue
        if p.suffix == '.php' and 'routes' not in p.parts:
            continue
        if p.suffix in ('.html', '.vue'):
            continue
        try:
            content = p.read_text(encoding='utf-8', errors='replace')
        except OSError:
            continue
        for pattern_name, regex in PATTERNS.items():
            if (pattern_name == 'django_path' and p.suffix != '.py') or (pattern_name == 'laravel_route' and p.suffix != '.php') or (pattern_name == 'express_route' and p.suffix not in ('.js', '.ts')):
                continue
            for match in regex.finditer(content):
                routes.append({'source': relative, 'pattern': pattern_name, 'path_fragment': match.group(1)})
    return {
        'schema': 1, 'root': str(root), 'framework_hints': frameworks,
        'root_entries': sorted(roots), 'code_files_count': len(files),
        'code_files': sorted(files), 'existing_test_files': sorted(tests),
        'requirements_docs': sorted(docs), 'route_hints': routes,
        'examined_files': examined, 'truncated': truncated,
        'limitations': 'Heuristic inventory only; misses dynamic paths, routers, runtime behavior, nested mounts, and implicit requirements. Validate against source.'
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('project_root', type=Path)
    ap.add_argument('--out', type=Path)
    ap.add_argument('--max-files', type=int, default=15000)
    args = ap.parse_args()
    root = args.project_root.resolve()
    if not root.is_dir():
        ap.error(f'Not a directory: {root}')
    data = inventory(root, max_files=args.max_files)
    output = json.dumps(data, indent=2, ensure_ascii=False)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(output + '\n', encoding='utf-8')
        print(f'Inventory written: {args.out} | routes (heuristic): {len(data["route_hints"])} | test files: {len(data["existing_test_files"])}')
    else:
        print(output)


if __name__ == '__main__':
    main()
