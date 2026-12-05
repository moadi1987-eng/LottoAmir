# Balanced Learner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Append balanced learner tickets without changing any saved ticket, then test and publish.

**Architecture:** Keep the original generator for window-policy scoring; add a fixed-template generator for learner arms. Accept explicit old/new storage versions with immutable snapshot records. The existing controller retains ownership of append-only saves.

**Tech Stack:** Existing plain JavaScript, Web Worker, IndexedDB, Node assertions, Playwright; no new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-05-balanced-learner-design.md`

## Global Constraints

- 14 lines; all 37 numbers; exposure <=3; overlap <=2; 280 distinct triples.
- Prior-only frequencies, numeric ascending tie-break; unchanged strong rotation and original window scoring.
- Existing snapshots, archives, decisions, PINs and experiment identity remain immutable.
- No reset, migration, schema change, prize/data changes, force push or unrelated edits.

## Review Focus

- Existing old-version active experiment with a pending ticket: refresh preserves it byte-for-byte; new target is balanced.
- Mixed-version archive/export/import and unknown versions: known versions readable, unknown fail closed.
- Future/out-of-window result changes: no influence on generated ticket; ties deterministic.
- Existing policy boundaries and strong distribution: unchanged original counts, each strong twice.
- Asset caching/old worker: versioned scripts and worker import agree; unknown worker version rejected.

## Task 1: Balanced learner generation

Files: `lotto-learning-core.js`, `tests/verify-learning-balanced.js`, existing core/policy tests.
Produces: `generateBalancedPolicyForm(rows, cutoff, window)`, `LEGACY_CORE_VERSION`, `BALANCED_FORM_VERSION`, `SUPPORTED_CORE_VERSIONS`; new `CORE_VERSION`.

- [x] Write tests for exact research-template parity, geometry, cutoff isolation, deterministic ties, unchanged strong numbers and no baseline call for balanced generation. Run and observe failure.
- [x] Implement fixed template and frequency mapping; use only in `buildArms().learner`. Leave `generatePolicyForm` and `createPolicyRun` unchanged.
- [x] Update intentionally changed existing arm expectations, run core/balanced/policy checks and verify legacy/random/policy outputs unchanged.

## Task 2: Preservation, presentation and compatibility

Files: `lotto-learning-store.js`, `lotto-learning-ui.js`, `lotto-learning-worker.js`, `lotto_analyzer.html`, `Lotto_All_In_One.html`, `tests/verify-learning-balanced-playwright.js`, `docs/learning-experiment.md`.
Consumes: exact supported versions and balanced output from Task 1.

- [x] Browser test seeds an actual old-version stored state and PIN bytes; old refresh unchanged, next-target append balanced, old snapshot/metadata/decisions unchanged, old results scored from old lines; backups/archives preserved and unknown versions read-only. Observe failure before store/UI implementation.
- [x] Accept old/new versions explicitly in storage without mutating records. Label each displayed ticket old or balanced from its saved version, and explain pending old ticket remains until next target. Version changed learning scripts and worker import.
- [x] Run browser tests for preservation, fresh start, source refresh, readonly backup, unknown-version rejection and mobile presentation.

## Task 3: Release gate

- [x] Run every `tests/*.js` and Python unittest discovery, retain each exit code, plus `git diff --check`.
- [x] Fresh independent whole-branch code review; resolve important findings with regression tests.
- [ ] Commit only this change, fetch remote, incorporate any concurrent changes without rewriting history, rerun affected checks and push non-force to main.
- [ ] Confirm Pages built the pushed commit and live versioned core/UI assets match. Confirm original dirty checkout remains unchanged.
