#!/usr/bin/env python3
"""Canonical CLI runner for Little Steps Maze opaque-box E2E tests.

Usage examples:
    python3 tests/e2e/runner.py --tier 1
    python3 tests/e2e/runner.py --tier 1 2 -v 2
    python3 tests/e2e/runner.py --tier 3 --tier 4 --failfast
    python3 tests/e2e/runner.py --all
    python3 tests/e2e/runner.py --list
    python3 tests/e2e/runner.py --tier 1 -k test_dpad
"""

from __future__ import annotations

import argparse
from collections import OrderedDict
from fnmatch import fnmatchcase
import importlib
import importlib.util
from pathlib import Path
import sys
import time
import unittest

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from tests.e2e import TIER_MODULES as _BASE_TIER_MODULES  # noqa: E402

TIER_MODULES: dict[int, tuple[str, str]] = {
    **_BASE_TIER_MODULES,
    5: ("tests.e2e.test_tier5_adversarial", "Tier 5 — Adversarial Hardening"),
}


def _iter_leaf_tests(suite: unittest.TestSuite) -> list[unittest.TestCase]:
    leaves: list[unittest.TestCase] = []
    for item in suite:
        if isinstance(item, unittest.TestSuite):
            leaves.extend(_iter_leaf_tests(item))
        else:
            leaves.append(item)
    return leaves


def _matches_pattern(test_id: str, pattern: str | None) -> bool:
    if not pattern:
        return True
    pat_low = pattern.lower()
    tid_low = test_id.lower()
    if any(ch in pat_low for ch in ("*", "?", "[")):
        return fnmatchcase(tid_low, pat_low)
    return pat_low in tid_low


def _build_grouped_suite(tests: list[unittest.TestCase]) -> unittest.TestSuite:
    """Group filtered TestCase instances by class to preserve setUpClass reuse."""
    grouped: OrderedDict[type[unittest.TestCase], list[unittest.TestCase]] = OrderedDict()
    for t in tests:
        grouped.setdefault(t.__class__, []).append(t)
    outer = unittest.TestSuite()
    for class_tests in grouped.values():
        outer.addTest(unittest.TestSuite(class_tests))
    return outer


def _parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Run Little Steps Maze opaque-box E2E tests by tier."
    )
    parser.add_argument(
        "--tier",
        type=int,
        choices=sorted(TIER_MODULES.keys()),
        nargs="+",
        action="extend",
        help="Tier(s) to run (1, 2, 3, 4, 5). Repeatable or space-separated.",
    )
    parser.add_argument(
        "--all",
        action="store_true",
        help="Run all tiers (1 -> 2 -> 3 -> 4 -> 5).",
    )
    parser.add_argument(
        "--list",
        action="store_true",
        help="List matching tests grouped by tier without running them.",
    )
    parser.add_argument(
        "-v",
        "--verbosity",
        type=int,
        choices=[0, 1, 2],
        nargs="?",
        const=2,
        default=2,
        help="unittest verbosity level (0, 1, 2; default: 2).",
    )
    parser.add_argument(
        "-k",
        "--pattern",
        type=str,
        default=None,
        help="Filter tests by case-insensitive substring or glob pattern against test id.",
    )
    parser.add_argument(
        "--failfast",
        action="store_true",
        help="Stop on first test failure or error.",
    )
    return parser.parse_args(argv)


def _select_tiers(args: argparse.Namespace) -> list[int]:
    if args.all or not args.tier:
        return sorted(TIER_MODULES.keys())
    return sorted(set(args.tier))


def main(argv: list[str] | None = None) -> int:
    args = _parse_args(argv)
    selected_tiers = _select_tiers(args)
    loader = unittest.TestLoader()

    loaded_tiers: list[tuple[int, str, list[unittest.TestCase]]] = []
    import_errors: list[tuple[int, str, str]] = []

    for tier in selected_tiers:
        module_name, label = TIER_MODULES[tier]
        spec = importlib.util.find_spec(module_name)
        if spec is None:
            if args.list:
                loaded_tiers.append((tier, f"{label} (module not yet created: {module_name})", []))
                continue
            import_errors.append((tier, module_name, f"Module not found: {module_name}"))
            continue

        try:
            mod = importlib.import_module(module_name)
            raw_suite = loader.loadTestsFromModule(mod)
            leaves = [
                t for t in _iter_leaf_tests(raw_suite) if _matches_pattern(t.id(), args.pattern)
            ]
            loaded_tiers.append((tier, label, leaves))
        except Exception as exc:  # noqa: BLE001
            import_errors.append((tier, module_name, f"{type(exc).__name__}: {exc}"))

    if import_errors:
        print("\n=== E2E IMPORT ERRORS ===", file=sys.stderr)
        for tier, mod_name, msg in import_errors:
            print(f"  Tier {tier} ({mod_name}): {msg}", file=sys.stderr)
        return 1

    if args.list:
        total_listed = 0
        for tier, label, leaves in loaded_tiers:
            print(f"\n[Tier {tier}] {label} ({len(leaves)} tests)")
            for t in leaves:
                print(f"  {t.id()}")
            total_listed += len(leaves)
        print(f"\nTOTAL LISTED: {total_listed}")
        if args.pattern and total_listed == 0:
            print(f"No tests matched pattern {args.pattern!r}.", file=sys.stderr)
            return 1
        return 0

    total_run = 0
    total_passed = 0
    total_failed = 0
    total_errors = 0
    total_skipped = 0
    all_successful = True
    summary_rows: list[tuple[int, str, int, int, int, int, int, float]] = []

    for tier, label, leaves in loaded_tiers:
        if not leaves:
            summary_rows.append((tier, label, 0, 0, 0, 0, 0, 0.0))
            continue

        print(f"\n{'=' * 72}")
        print(f"Running Tier {tier}: {label} ({len(leaves)} tests)")
        print(f"{'=' * 72}", flush=True)

        suite = _build_grouped_suite(leaves)
        runner = unittest.TextTestRunner(
            stream=sys.stdout,
            verbosity=args.verbosity,
            failfast=args.failfast,
        )
        t0 = time.monotonic()
        result = runner.run(suite)
        elapsed = time.monotonic() - t0

        def _canonical_test_id(test: object) -> str:
            base = getattr(test, "test_case", test)
            id_fn = getattr(base, "id", None)
            return str(id_fn()) if callable(id_fn) else str(base)

        run_cnt = result.testsRun
        fail_cnt = len(result.failures) + len(result.unexpectedSuccesses)
        err_cnt = len(result.errors)
        skip_cnt = len(result.skipped)
        leaf_ids = {t.id() for t in leaves}
        non_passing_ids = {
            cid
            for cid in (
                {_canonical_test_id(t) for t, _ in result.failures}
                | {_canonical_test_id(t) for t in result.unexpectedSuccesses}
                | {_canonical_test_id(t) for t, _ in result.errors}
                | {_canonical_test_id(t) for t, _ in result.skipped}
            )
            if cid in leaf_ids
        }
        pass_cnt = max(0, run_cnt - len(non_passing_ids))

        total_run += run_cnt
        total_passed += pass_cnt
        total_failed += fail_cnt
        total_errors += err_cnt
        total_skipped += skip_cnt
        if not result.wasSuccessful():
            all_successful = False

        summary_rows.append(
            (tier, label, run_cnt, pass_cnt, fail_cnt, err_cnt, skip_cnt, elapsed)
        )
        if args.failfast and not result.wasSuccessful():
            break

    print(f"\n{'=' * 72}")
    print("E2E SUMMARY")
    print(f"{'=' * 72}")
    for tier, label, run_cnt, pass_cnt, fail_cnt, err_cnt, skip_cnt, elapsed in summary_rows:
        print(
            f"  Tier {tier} | run={run_cnt:2d} pass={pass_cnt:2d} "
            f"fail={fail_cnt:2d} err={err_cnt:2d} skip={skip_cnt:2d} "
            f"({elapsed:.2f}s) — {label}"
        )
    print(f"{'-' * 72}")
    print(
        f"  TOTAL  | run={total_run:2d} pass={total_passed:2d} "
        f"fail={total_failed:2d} err={total_errors:2d} skip={total_skipped:2d}"
    )

    if total_run == 0 and total_errors == 0:
        print("ERROR: 0 tests executed (check --tier / -k pattern).", file=sys.stderr)
        return 1
    return 0 if (all_successful and total_failed == 0 and total_errors == 0) else 1


if __name__ == "__main__":
    raise SystemExit(main())
