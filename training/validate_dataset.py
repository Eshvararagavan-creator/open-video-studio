#!/usr/bin/env python3
"""Validate Open Video Studio training JSONL before it enters a dataset or model job."""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from pathlib import Path
from urllib.parse import urlparse

ALLOWED_LICENSES = {
    "public_domain", "cc0", "cc_by", "cc_by_sa", "licensed_commercial",
    "owned", "user_consented", "synthetic_reviewed",
}
ALLOWED_TASKS = {"tamil_localization", "script_rewrite", "scene_plan", "subtitle_rewrite", "pronunciation", "safety_review"}
ALLOWED_SPLITS = {"train", "validation", "test"}
REQUIRED = {"id", "task", "source_language", "target_language", "input", "output", "license", "split"}


def validate(path: Path) -> int:
    errors: list[str] = []
    ids: set[str] = set()
    splits: Counter[str] = Counter()
    rows = 0

    for line_number, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not raw.strip():
            continue
        rows += 1
        try:
            item = json.loads(raw)
        except json.JSONDecodeError as exc:
            errors.append(f"line {line_number}: invalid JSON ({exc.msg})")
            continue
        if not isinstance(item, dict):
            errors.append(f"line {line_number}: record must be an object")
            continue

        missing = sorted(REQUIRED - item.keys())
        if missing:
            errors.append(f"line {line_number}: missing fields: {', '.join(missing)}")
        identifier = item.get("id")
        if not isinstance(identifier, str) or not identifier.strip():
            errors.append(f"line {line_number}: id must be a non-empty string")
        elif identifier in ids:
            errors.append(f"line {line_number}: duplicate id: {identifier}")
        else:
            ids.add(identifier)

        for field in ("input", "output"):
            if not isinstance(item.get(field), str) or not item[field].strip():
                errors.append(f"line {line_number}: {field} must be a non-empty string")
            elif len(item[field]) > 20000:
                errors.append(f"line {line_number}: {field} exceeds 20,000 characters")
        if item.get("task") not in ALLOWED_TASKS:
            errors.append(f"line {line_number}: unsupported task: {item.get('task')}")
        if item.get("license") not in ALLOWED_LICENSES:
            errors.append(f"line {line_number}: unsupported or missing license: {item.get('license')}")
        if item.get("split") not in ALLOWED_SPLITS:
            errors.append(f"line {line_number}: split must be train, validation, or test")
        else:
            splits[item["split"]] += 1
        if item.get("license") in {"licensed_commercial", "cc_by", "cc_by_sa"} and not item.get("source_url"):
            errors.append(f"line {line_number}: {item['license']} records require source_url")
        if item.get("source_url"):
            parsed = urlparse(str(item["source_url"]))
            if parsed.scheme not in {"http", "https"}:
                errors.append(f"line {line_number}: source_url must use http or https")

    if rows == 0:
        errors.append("dataset is empty")
    if rows and not splits["validation"]:
        errors.append("dataset must contain at least one validation record")
    if rows and not splits["test"]:
        errors.append("dataset must contain at least one test record")

    if errors:
        print("Dataset validation failed:", file=sys.stderr)
        for error in errors:
            print(f"- {error}", file=sys.stderr)
        return 1
    print(f"Dataset valid: {rows} records ({dict(splits)})")
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset", type=Path, help="Path to a UTF-8 JSONL dataset")
    args = parser.parse_args()
    raise SystemExit(validate(args.dataset))
