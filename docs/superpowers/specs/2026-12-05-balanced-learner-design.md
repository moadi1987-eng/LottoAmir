# Balanced learner: approved change

The user approved the research recommendation on 2026-12-05 and explicitly requested implementation, preservation of saved tickets, and publication after tests.

## Intent and approach

Use the exact research template (seed 20261205) for newly generated learner arms: 14 distinct lines, all 37 numbers, maximum exposure 3, maximum pairwise overlap 2, 280 unique triples. Map template positions to descending ordinary-number frequencies in the selected prior-only window, numeric ascending ties. Preserve the existing strong-number rotation. Keep the existing window policy, including its original baseline-form scoring, 200-target sample and 20-target review interval.

Alternatives considered in the research were the current generator and a balanced generator with its own adaptive window. Both balanced variants achieved 204/400 historical successes; the user selected balanced generation with the existing window rule. No prediction, profitability, or guaranteed 51% claim belongs in the product.

## Preservation and compatibility

Never regenerate or replace a stored snapshot, including the currently pending ticket. New generation takes effect only when the existing controller would append a new target. Preserve old experiment identity, versions, decisions, observations, prizes, archived states and PIN storage. No reset, migration, schema change or bulk rewrite.

Tag new snapshots with a new core version. Storage must explicitly recognize both the existing exact version and the new version, while still rejecting unknown versions. The experiment header retains its creation version; each snapshot records its actual generator. Old browser code encountering a new snapshot remains safely read-only.

## Scope

Learning core generation, storage version compatibility, a small visible method label, cache-versioned learning assets, tests and documentation. Do not modify shared baseline/Backtest/PIN generators, prize calculations, lottery source files, or unrelated work. Reuse the existing managed worktree and current remote main. Publish a non-force fast-forward only after the test/review gates, then verify GitHub Pages deployment and served assets.

## Efficiency

Compute frequency ranks and the fixed template mapping directly; do not invoke expensive baseline diversification merely to copy strong numbers. Use the existing exported strong-rotation function with independently accumulated frequencies. No unproven full-snapshot cache or other algorithm tuning.
