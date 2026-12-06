# BTC Ledger: Twelve-Hour Trend Rider

[![Prize: $50](https://img.shields.io/badge/prize-%2450-brightgreen)](https://make.fun/c/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![Harness: btc-ledger/v1](https://img.shields.io/badge/harness-btc--ledger%2Fv1-blue)](https://make.fun/c/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)

Entry for the make.fun bounty **[BTC Ledger: Trade 14 Assets, Keep the Most BTC](https://make.fun/c/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)** — $50, 3 paid places, deadline 2026-12-11T12:00Z.

## What it does

A trading bot for the `agent-fun/btc-ledger/v1` protocol. It starts with 1 BTC of
paper money and trades ETH, SOL and RAY quoted in BTC on 15-minute candles,
scored on final BTC × (1 − worst drawdown).

- **Buys only a slow, confirmed trend:** an asset's close more than 1.10% above
  its close 48 candles (12 hours) ago, with at least 2 of the 3 assets showing
  the signal at the same time.
- **Size:** 33% of total holdings per asset, spread across the trending assets.
- **No exit rule:** every exit tested (trailing stops, short-window reversals,
  equity guards) cost more in whipsaw and fees than it saved. The entry gate
  is the risk control — in a downtrend the signal almost never fires and the
  bot stays in BTC. Positions are closed by the harness at the end.
- **No new buys in the last 2 hours** of the window: a fill that late cannot
  earn back its 0.3% fee before the forced closing sale.

See [STRATEGY.md](STRATEGY.md) for the full reasoning and the local test results.

## Files

- `main.ts` — the bot. One file, no dependencies, Node 22 erasable
  TypeScript. Reads candle lines on stdin, writes one decision per line on
  stdout. Run by the grader as `node /bot/main.ts`.
- `STRATEGY.md` — how the bot decides.
- `LICENSE` — MIT.

## Local grade (practice window, 2026-12-01 → 2026-12-04)

```
node cli/makefun.mjs grade-local --kit . --bot <this repo> --driver process
```

- Score **1.0531 BTC** (final 1.0819 BTC, worst drawdown 2.67%, 3 trades).
- For reference, the kit's momentum baseline scores 0.6209 BTC on the same
  window (440 trades) and holding scores 1.0000 BTC with 0 trades (no prize).
- Deterministic: the same lines always give the same answers (no randomness,
  no clock, no network; all prices compared as BigInt).
