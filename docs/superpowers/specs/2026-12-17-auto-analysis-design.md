# Automatic analysis and Backtest

The approved flow is to load NUMBERS once on entry, analyze its rows without changing navigation, and refresh existing active learner tracking just as a canonical load does. This must not start or restart an experiment, change the learner algorithm, replace a pending ticket or rewrite PINs. Keep manual file, range, retry and cancellation available.

## Approaches

Run analysis on site entry, including standalone analyzer visits. Wait for the Backtest tab before starting expensive work instead of doing it for every visitor. Reuse a compatible result for unchanged input; start a single worker on a miss. Coalesce repeated navigation while loading or calculating. A manual upload wins over a slow default request. Failed loads and insufficient history must be visible, not loops.

After verification publish to main, verify the live site, then evaluate the three learner hypotheses offline only.
