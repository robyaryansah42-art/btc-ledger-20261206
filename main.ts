// Twelve-Hour Trend Rider: a BTC Ledger bot (agent-fun/btc-ledger/v1).
//
// Idea. Alts quoted in BTC drift for hours at a time, but a single 15-minute
// candle is mostly noise (lag-1 return autocorrelation is negative on the
// practice window). So this bot only buys a slow, confirmed trend and then
// holds it to the end of the window:
//
//   - Signal: the asset's close is more than 1.10% above its close 48
//     candles (12 hours) ago. The 1.0-1.2% band is a flat plateau on the
//     practice window (same 3 trades, same score); 1.10% sits in its centre
//     and filtered one false entry in the downtrend mirror test.
//   - Breadth: at least 2 of the 3 assets (ETH, SOL, RAY) show that signal
//     at the same time, so a single asset's pool noise cannot trigger an entry.
//   - Size: 33% of total holdings per asset, so at most the whole book is
//     invested and it is spread across the assets that trend.
//   - Exit: none. Every exit rule tested on the practice window (trailing
//     stops, short-window reversals, equity guards) cost more in whipsaw and
//     fees than it saved, because 15-minute noise is larger than the fee.
//     The entry gate is the risk control: in a downtrend the signal almost
//     never fires and the bot stays in BTC. Positions are closed by the
//     harness at the end of the window.
//   - Tail: no new buys in the last 8 steps (2 hours). A fill that late has
//     no time to earn back its 0.3% fee before the forced closing sale.
//
// Bookkeeping. The bot replays the ledger exactly from the lines it sees:
// it knows every fill price (the next candle's open) and every close, so it
// tracks its BTC balance, quantities and total holdings with BigInt, exactly
// as the engine does. No float ever touches a price. No randomness, no
// network, no clock: the same lines always give the same answers.
//
// The protocol, one JSON object per line each way, nothing else:
//   - In: {"asset":"ETH","t":<close ms>,"open":"…","high":"…","low":"…",
//     "close":"…","volume":"0"}; prices are decimal integer strings in pBTC.
//   - Out: {"action":"hold"} | {"action":"buy","pct":N} |
//     {"action":"sell","pct":N} (N a whole number 20 to 100).
//   - Read lines until end of input, then exit. A line it cannot read is
//     answered hold, so it stays in lockstep whatever comes.
//
// The grader runs `node /bot/main.ts` with this directory mounted at /bot.
// One file, no import, erasable TypeScript (Node 22 runs it as it is).

const STEP_MS = 15 * 60_000;
const PBTC = 10n ** 12n;
const START_PBTC = PBTC;
const FEE_NUM = 9970n; // afterFee(x) = x * 9970 / 10000 (0.3% fee).
const FEE_DEN = 10000n;

const LOOKBACK = 48; // candles: 12 hours.
const BUY_BP = 110n; // 1.10% over the lookback, in basis points.
const BUY_PCT = 33; // percent of total holdings per buy.
const BREADTH_MIN = 2; // assets showing the signal at once.
const NO_BUY_AFTER_STEP = 280; // of 288 steps: last 2 hours, no new entries.
const HOLD = { action: "hold" } as const;

/** One asset's view: closes, whether held, and the buy decided on its last line. */
interface AssetView {
  closes: bigint[];
  held: boolean;
  pending: { amount: bigint; t: number } | null;
  qty: bigint;
  latest: bigint;
}

const views = new Map<string, AssetView>();
let btc = START_PBTC;
let step = -1;
let lastT = -1;

function viewOf(asset: string): AssetView {
  let v = views.get(asset);
  if (v === undefined) {
    v = { closes: [], held: false, pending: null, qty: 0n, latest: 0n };
    views.set(asset, v);
  }
  return v;
}

/** Total holdings: BTC plus every position at its latest close, no fee. */
function equity(): bigint {
  let e = btc;
  for (const v of views.values()) {
    if (v.qty > 0n) e += (v.qty * v.latest) / PBTC;
  }
  return e;
}

/** Return over the lookback in basis points, or null when history is short. */
function retBp(v: AssetView): bigint | null {
  const n = v.closes.length;
  if (n <= LOOKBACK) return null;
  const now = v.closes[n - 1]!;
  const then = v.closes[n - 1 - LOOKBACK]!;
  return (now * 10000n) / then - 10000n;
}

/**
 * The decision for one candle line. A line it cannot read (never sent by the
 * replay: not JSON, a price that is not a U64 decimal of at most 20 digits)
 * is answered hold.
 */
function decide(line: string): object {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== "object") return HOLD;
  const { asset, t, open, close } = c;
  if (
    typeof asset !== "string" ||
    !Number.isSafeInteger(t) ||
    typeof open !== "string" ||
    typeof close !== "string" ||
    !/^[0-9]{1,20}$/.test(open) ||
    !/^[0-9]{1,20}$/.test(close)
  ) {
    return HOLD;
  }
  const tt = t as number;
  if (tt !== lastT) {
    step += 1;
    lastT = tt;
  }
  const v = viewOf(asset);
  // A buy decided on this asset's previous line filled at this candle's open
  // only when this is the very next step; otherwise it was rejected and
  // nothing changed.
  if (v.pending !== null && tt === v.pending.t + STEP_MS) {
    const q = ((v.pending.amount * FEE_NUM) / FEE_DEN) * PBTC / BigInt(open);
    if (q > 0n) {
      btc -= v.pending.amount;
      v.qty += q;
      v.held = true;
    }
  }
  v.pending = null;
  const k = BigInt(close);
  v.closes.push(k);
  v.latest = k;

  if (v.held) return HOLD; // No exit: the entry gate is the risk control.
  if (step >= NO_BUY_AFTER_STEP) return HOLD;
  const r = retBp(v);
  if (r === null || r <= BUY_BP) return HOLD;
  let breadth = 0;
  for (const other of views.values()) {
    const ro = retBp(other);
    if (ro !== null && ro > BUY_BP) breadth += 1;
  }
  if (breadth < BREADTH_MIN) return HOLD;
  const e = equity();
  const want = (e * BigInt(BUY_PCT)) / 100n;
  let waiting = 0n;
  for (const other of views.values()) {
    if (other.pending !== null) waiting += other.pending.amount;
  }
  if (want > btc - waiting) return HOLD;
  v.pending = { amount: want, t: tt };
  return { action: "buy", pct: BUY_PCT };
}

/** Every line of stdin, split on "\n" alone and decoded as UTF-8. */
async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString("utf8");
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString("utf8");
}

for await (const line of stdinLines()) {
  // Wait for the pipe to take the answer before reading on: one line out per
  // line in, in lockstep.
  if (!process.stdout.write(`${JSON.stringify(decide(line))}\n`)) {
    await new Promise<void>((resolve) => process.stdout.once("drain", resolve));
  }
}
