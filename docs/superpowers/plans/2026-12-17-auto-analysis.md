# Automatic analysis Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax for tracking.

**Goal:** Remove the extra clicks on opening analysis and Backtest.

**Architecture:** Use the analyzer's existing source ownership, analysis completion, cache validation and worker. Route automatic and manual work through the same checks.

**Tech Stack:** Browser JS, Web Workers, Playwright, Node.

**Spec:** `docs/superpowers/specs/2026-12-17-auto-analysis-design.md`

## Global Constraints

No new learner algorithm, experiment reset, PIN replacement or forced navigation. Use existing canonical synchronization. Preserve manual controls.

## Review Focus

- Early Backtest entry during slow fetch starts once, only after successful analysis.
- Repeated navigation and cancellation cannot create duplicate workers.
- Current cache is reused; changed draws and ranges do not reuse stale results.
- Manual selection wins; a failed fetch or 501 draws allows recovery without loops.
- Active tracking settles saved rows; empty tracking stays empty. No surprise scrolling.

## Task 1: Startup through Backtest completion

Files: lotto_analyzer.html, Lotto_All_In_One.html, tests/verify-auto-analysis-playwright.js and relevant manual-flow regressions.

Interfaces: loadDefaultNumbersFile for canonical rows; runAnalysisWithRows for analysis; setAnalyzerWorkspace and startBacktest for entry and manual retry.

- [ ] Exercise the five cases above in browser tests. Run node tests/verify-auto-analysis-playwright.js; expect missing automatic loading before implementation.
- [ ] Add startup, guarded worker dispatch, manual overrides, status/error handling and iframe cache version. Keep previous manual tests meaningful.
- [ ] Run node tests/verify-auto-analysis-playwright.js and verify startup, real worker, cache, user control and recovery. Expect success.
- [ ] Commit the scoped changes. Validate the full JavaScript and Python suites, review the diff, then push without force and verify Pages before research.
