"""Opaque-box E2E test suite for Little Steps Maze (Playwright Chromium + unittest)."""

from pathlib import Path

E2E_DIR: Path = Path(__file__).resolve().parent
REPO_ROOT: Path = E2E_DIR.parent.parent

TIER_MODULES: dict[int, tuple[str, str]] = {
    1: ("tests.e2e.test_tier1_features", "Tier 1 — Feature Coverage"),
    2: ("tests.e2e.test_tier2_boundaries", "Tier 2 — Boundary & Corner Cases"),
    3: ("tests.e2e.test_tier3_combinations", "Tier 3 — Cross-Feature Pairwise Combinations"),
    4: ("tests.e2e.test_tier4_scenarios", "Tier 4 — Real-World End-User Scenarios"),
}

__all__ = ["E2E_DIR", "REPO_ROOT", "TIER_MODULES"]
