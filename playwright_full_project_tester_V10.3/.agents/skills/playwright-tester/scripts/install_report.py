#!/usr/bin/env python3
"""Copy optional, dependency-free reporting assets into a project's QA folder."""
import argparse
from pathlib import Path
import shutil

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project_root", type=Path)
    parser.add_argument("--destination", default="qa/report", help="Relative directory under project root")
    args = parser.parse_args()
    project = args.project_root.resolve()
    dest = (project / args.destination).resolve()
    if not project.is_dir() or not dest.is_relative_to(project) or dest == project:
        parser.error("Use an existing project and a reporting directory within it")
    assets = Path(__file__).resolve().parent.parent / "assets" / "qa-report"
    source_files = sorted(p for p in assets.rglob("*") if p.is_file())
    if not source_files:
        parser.error("Bundled report assets missing")
    conflicts = []
    for src in source_files:
        target = dest / src.relative_to(assets)
        if not target.resolve().is_relative_to(project) or target.is_symlink():
            conflicts.append(str(target))
        elif target.exists() and (not target.is_file() or src.read_bytes() != target.read_bytes()):
            conflicts.append(str(target))
    if conflicts:
        parser.error("Existing different files; inspect and merge rather than overwrite: " + ", ".join(conflicts))
    for src in source_files:
        target = dest / src.relative_to(assets)
        if not target.exists():
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, target)
    print(f"Copied/reused reporting assets at {dest}. Configure the project's existing runner and fixtures; no tests executed.")

if __name__ == "__main__":
    main()
