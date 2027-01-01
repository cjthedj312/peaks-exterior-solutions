#!/usr/bin/env python3
"""Canonical verification runner for Peaks Exterior Solutions (Milestone T1)."""

from __future__ import annotations

import argparse
import os
from pathlib import Path
import sys
import time
import unittest

os.environ["NO_PROXY"] = "localhost,127.0.0.1"
os.environ["no_proxy"] = "localhost,127.0.0.1"

TESTS_DIR = Path(__file__).resolve().parent
if str(TESTS_DIR) not in sys.path:
    sys.path.insert(0, str(TESTS_DIR))

SUITES = [
    ("API, Chatbot & Workers (M2)", "test_api_and_chatbot"),
    ("Site Rendering, 3D, Chatbot UI & E2E Forms (M1)", "test_site_rendering"),
    ("SEO, AEO, A11y, Perf, Pricing & Security", "test_seo_aeo_and_security"),
    ("Launch Assets, Flyers, FB Posts & GBP Checklist (M3)", "test_launch_assets"),
]


def main() -> int:
    parser = argparse.ArgumentParser(description="Run all Peaks Exterior Solutions verification checks")
    parser.add_argument("--suite", help="Optional module name filter (e.g. test_api_and_chatbot)")
    args = parser.parse_args()

    selected = [s for s in SUITES if not args.suite or args.suite in s[1]]
    if not selected:
        print(f"No matching test suite for --suite={args.suite!r}", file=sys.stderr)
        return 2

    loader = unittest.TestLoader()
    summary: list[tuple[str, int, int, int, float]] = []
    overall_ok = True

    print("=" * 72)
    print("Peaks Exterior Solutions — Automated Verification Suite (T1)")
    print("=" * 72)

    for label, mod_name in selected:
        print(f"\n>>> Running [{label}] ({mod_name}.py)")
        t0 = time.monotonic()
        suite = loader.loadTestsFromName(mod_name)
        runner = unittest.TextTestRunner(verbosity=2, stream=sys.stdout)
        result = runner.run(suite)
        dt = time.monotonic() - t0
        fails = len(result.failures)
        errs = len(result.errors)
        if not result.wasSuccessful():
            overall_ok = False
        summary.append((label, result.testsRun, fails, errs, dt))

    print("\n" + "=" * 72)
    print("Verification Summary")
    print("=" * 72)
    for label, total, fails, errs, dt in summary:
        status = "PASS" if (fails == 0 and errs == 0 and total > 0) else "FAIL"
        print(f"  [{status}] {label}: {total} tests, {fails} failures, {errs} errors ({dt:.2f}s)")
    print("=" * 72)
    print(f"OVERALL RESULT: {'PASS' if overall_ok else 'FAIL'}")
    return 0 if overall_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
