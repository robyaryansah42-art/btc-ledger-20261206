# Strategy: Twelve-Hour Trend Rider

## The game

The bot starts with 1 BTC of paper money and answers one decision per
15-minute candle line for ETH, SOL and RAY, each quoted in BTC. A buy or sell
is 20–100% of total holdings, fills at the asset's next candle open, and pays
a 0.3% fee. At the end of the window every position is sold at its latest
close with the same fee. Score = final BTC × (1 − worst drawdown). An entry
needs at least one filled trade to be prize-eligible.

## What the practice window taught

On the practice window (2026-12-01 → 2026-12-04, 288 steps):

- All three alts rose 7–10% against BTC, but 15-minute returns are noisy:
  lag-1 autocorrelation is slightly negative (−0.13 to −0.16), so following a
  single candle loses money. The kit's momentum baseline (buy 20% on an up
  candle, sell 100% on a down candle) scores **0.6209 BTC with 440 trades**.
- Holding scores 1.0000 BTC with 0 trades — but takes no prize.
- The signal that works is slow: a 12-hour (48-candle) return. It fires a
  few times per window, rides the drift, and barely trades.

## The rules

1. **Entry.** Buy an asset when its close is more than **1.10%** above its
   close 48 candles ago. The 1.0–1.2% band is a flat plateau on practice
   (same 3 trades, same score); 1.10% is its centre.
2. **Breadth.** At least **2 of the 3 assets** must show the signal at the
   same time. One asset's pool noise alone never triggers an entry.
3. **Size.** **33% of total holdings** per buy, so the book can be fully
   invested but is spread across every asset that trends.
4. **No exit.** Trailing stops (1–4%), short-window reversal sells, and
   equity guards were all tested and all lost: they fire on normal 15-minute
   pullbacks, pay the 0.3% fee twice, and re-enter higher. The entry gate is
   the risk control: in a downtrend the signal almost never fires and the bot
   stays in BTC (time-reversed practice window: score 0.9822, final 1.0025
   BTC, 2 trades).
5. **Tail.** No new buys in the last 8 steps (2 hours). A fill that late has
   no time to earn back its fee before the forced closing sale.

## Bookkeeping

The bot replays the ledger exactly from the lines it sees: it tracks its BTC
balance, quantities and total holdings with BigInt, exactly as the engine
does (a buy decided on a line fills at the next candle's open, if that is
the very next step; otherwise it was rejected). No float ever touches a
price. No randomness, no clock, no network: the same lines always give the
same answers, so the two grading runs agree.

## Local results (official `grade-local`, process driver)

| Bot | Score (BTC) | Final (BTC) | Worst DD | Trades |
| --- | --- | --- | --- | --- |
| Twelve-Hour Trend Rider | **1.0531** | 1.0819 | 2.67% | 3 |
| Kit momentum baseline | 0.6209 | 0.7880 | 21.20% | 440 |
| Hold | 1.0000 | 1.0000 | 0% | 0 (no prize) |

Stress checks (same bot, same parameters): time-reversed practice window
(downtrend mirror) 0.9822; 20 block-shuffled windows (choppy) mean 0.894,
worst 0.825 — the long lookback and the breadth gate lose the least of every
variant tested.
