import { getSupabaseClient, getSupabaseConfig } from "./supabaseClient";
import type { Account, Owner, Transaction } from "./types";

// ── Pure Apple Pay Real-Time Reconciliation & Balance Adjustment Engine ───────
//
// Why this exists:
// Bank of America -> Plaid takes 2–6 hours (or overnight on weekends) to surface a
// new debit/credit swipe. iPhone Shortcuts' "Transaction" automation fires ~2 seconds
// after an Apple Pay tap and writes a temporary `provider = "apple_pay"`,
// `status = "pending"` row.
//
// This module guarantees TWO invariants:
// 1. ZERO DOUBLE-COUNTING: the instant Plaid delivers a matching pending or posted
//    expense on the same account/owner (exact amount ±$0.10 or restaurant tip up to
//    +35% with matching merchant keyword within ±4 days), the temporary Apple Pay
//    row is immediately hidden from all math & UI and queued for background cleanup.
// 2. ZERO BALANCE JUMP / DOUBLE-DEDUCTION: checking balances are reduced by active
//    Apple Pay taps ONLY while Bank of America hasn't synced the tap yet (detected
//    via `balanceSyncedAt` AND `pendingHold` vs itemized Plaid pending totals).

const STOP_WORDS = new Set([
  "THE", "AND", "INC", "LLC", "CORP", "STORE", "MARKET", "SHOP", "USA", "PHOENIX",
  "TEMPE", "MESA", "CHANDLER", "SCOTTSDALE", "GILBERT", "AZ", "APPLE", "PAY",
  "PURCHASE", "DEBIT", "CARD", "CHECKCARD", "POS", "SQ", "TST", "WWW", "COM",
]);

function normOwner(raw?: string | null): Owner {
  const s = (raw || "").trim().toLowerCase();
  if (s === "gino" || s === "geo") return "Gino";
  if (s === "xinyan") return "Xinyan";
  return "Joint";
}

function isLiquid(a: Account): boolean {
  const t = a.type.toLowerCase();
  return t === "checking" || t === "savings" || t === "cash" || t === "depository";
}

function isLiability(a: Account): boolean {
  const t = a.type.toLowerCase();
  return t.includes("credit") || t.includes("loan") || t.includes("debt");
}

function daysBetweenISO(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  const t1 = Date.UTC(ay || 2026, (am || 1) - 1, ad || 1);
  const t2 = Date.UTC(by || 2026, (bm || 1) - 1, bd || 1);
  return Math.round((t2 - t1) / 86_400_000);
}

function merchantTokens(text: string): Set<string> {
  const cleaned = text.toUpperCase().replace(/[^A-Z0-9\s]/g, " ");
  const out = new Set<string>();
  for (const w of cleaned.split(/\s+/)) {
    if (w.length >= 3 && !STOP_WORDS.has(w)) out.add(w);
  }
  return out;
}

export function sharesMerchantKeyword(a: string, b: string, rawB?: string): boolean {
  const ta = merchantTokens(a);
  if (ta.size === 0) return false;
  const tb = merchantTokens(`${b} ${rawB ?? ""}`);
  for (const tok of ta) {
    if (tb.has(tok)) return true;
    for (const bt of tb) {
      if (tok.length >= 4 && bt.length >= 4 && (bt.includes(tok) || tok.includes(bt))) {
        return true;
      }
    }
  }
  return false;
}

export function isApplePayTap(t: Transaction): boolean {
  return t.provider === "apple_pay";
}

export interface ReconciledApplePayResult {
  visibleTransactions: Transaction[];
  activeApplePayTaps: Transaction[];
  supersededPairs: { applePay: Transaction; plaid: Transaction }[];
  staleApplePayIds: string[];
}

export function reconcileApplePayTransactions(
  transactions: Transaction[],
  accounts: Account[],
  nowMs = Date.now(),
): ReconciledApplePayResult {
  const apTaps = transactions.filter((t) => t.provider === "apple_pay");
  if (apTaps.length === 0) {
    return {
      visibleTransactions: transactions,
      activeApplePayTaps: [],
      supersededPairs: [],
      staleApplePayIds: [],
    };
  }

  const ownerByAcct = new Map<string, Owner>(accounts.map((a) => [a.id, normOwner(a.owner)]));
  const plaidExpenses = transactions.filter(
    (t) => t.provider === "plaid" && t.type === "expense",
  );

  const cutoff7dMs = nowMs - 7 * 86_400_000;
  const usedPlaidIds = new Set<string>();
  const hiddenIds = new Set<string>();
  const supersededPairs: { applePay: Transaction; plaid: Transaction }[] = [];
  const staleApplePayIds: string[] = [];
  const activeApplePayTaps: Transaction[] = [];

  for (const ap of apTaps) {
    const createdMs = new Date(ap.createdAt).getTime();
    if (Number.isFinite(createdMs) && createdMs < cutoff7dMs) {
      staleApplePayIds.push(ap.id);
      hiddenIds.add(ap.id);
      continue;
    }

    const apAmt = Math.abs(Number(ap.amount || 0));
    const apOwner = ap.accountId ? ownerByAcct.get(ap.accountId) : undefined;

    const match = plaidExpenses.find((pl) => {
      if (usedPlaidIds.has(pl.id)) return false;
      const dayGap = Math.abs(daysBetweenISO(ap.date, pl.date));
      if (dayGap > 4) return false;

      const plAmt = Math.abs(Number(pl.amount || 0));
      const sameAcct = Boolean(ap.accountId && pl.accountId && ap.accountId === pl.accountId);
      const plOwner = pl.accountId ? ownerByAcct.get(pl.accountId) : undefined;
      const sameOwner = Boolean(
        apOwner && plOwner && (apOwner === plOwner || apOwner === "Joint" || plOwner === "Joint"),
      );
      if (!sameAcct && !sameOwner) return false;

      const exactAmt = Math.abs(plAmt - apAmt) <= 0.10;
      const tipAmt = plAmt >= apAmt - 0.05 && plAmt <= apAmt * 1.35 + 0.50;
      const merchantHit = sharesMerchantKeyword(ap.description, pl.description, pl.rawDescription);

      if (sameAcct && exactAmt) return true;
      if (exactAmt && merchantHit) return true;
      if (sameAcct && tipAmt && merchantHit) return true;
      if (sameOwner && exactAmt && dayGap <= 2) return true;
      return false;
    });

    if (match) {
      usedPlaidIds.add(match.id);
      hiddenIds.add(ap.id);
      supersededPairs.push({ applePay: ap, plaid: match });
    } else {
      activeApplePayTaps.push(ap);
    }
  }

  return {
    visibleTransactions:
      hiddenIds.size > 0 ? transactions.filter((t) => !hiddenIds.has(t.id)) : transactions,
    activeApplePayTaps,
    supersededPairs,
    staleApplePayIds,
  };
}

export interface ApplePayBalanceAdjustments {
  checkingReductionByAccount: Map<string, number>;
  checkingReductionTotal: number;
  creditIncreaseByAccount: Map<string, number>;
  creditIncreaseTotal: number;
  activeTapCount: number;
}

/**
 * Computes exact live balance adjustments for active Apple Pay taps that Bank of America
 * has NOT yet reflected in `accounts.balance` (so cash drops in 2 seconds, and NEVER
 * double-drops once BofA's available balance / pending hold catches up).
 */
export function computeApplePayBalanceAdjustments(
  accounts: Account[],
  transactions: Transaction[],
  nowMs = Date.now(),
): ApplePayBalanceAdjustments {
  const reconciled = reconcileApplePayTransactions(transactions, accounts, nowMs);
  const checkingReductionByAccount = new Map<string, number>();
  const creditIncreaseByAccount = new Map<string, number>();

  if (reconciled.activeApplePayTaps.length === 0) {
    return {
      checkingReductionByAccount,
      checkingReductionTotal: 0,
      creditIncreaseByAccount,
      creditIncreaseTotal: 0,
      activeTapCount: 0,
    };
  }

  const accountsById = new Map(accounts.map((a) => [a.id, a]));
  const cutoff5dMs = nowMs - 5 * 86_400_000;

  // Compute itemized Plaid pending net outflow per checking account so we can detect
  // if BofA's `pendingHold` has ALREADY absorbed an unitemized tap during an interim sync.
  const plaidPendingNetByAcct = new Map<string, number>();
  for (const t of reconciled.visibleTransactions) {
    if (!t.pending || t.provider === "apple_pay" || !t.accountId) continue;
    const prev = plaidPendingNetByAcct.get(t.accountId) ?? 0;
    const delta = t.type === "expense" ? Number(t.amount || 0) : -Number(t.amount || 0);
    plaidPendingNetByAcct.set(t.accountId, prev + delta);
  }

  // Group active taps by account so multiple unposted taps share the hold-gap check accurately
  const tapsByAcct = new Map<string, Transaction[]>();
  let unlinkedCheckingReduction = 0;

  for (const tap of reconciled.activeApplePayTaps) {
    if (tap.type !== "expense") continue;
    if (tap.flowOverride === "moved" || tap.flowOverride === "repaid" || tap.flowOverride === "returned") {
      continue;
    }
    const createdMs = new Date(tap.createdAt).getTime();
    if (Number.isFinite(createdMs) && createdMs < cutoff5dMs) continue;

    if (!tap.accountId || !accountsById.has(tap.accountId)) {
      unlinkedCheckingReduction += Number(tap.amount || 0);
      continue;
    }
    const list = tapsByAcct.get(tap.accountId) ?? [];
    list.push(tap);
    tapsByAcct.set(tap.accountId, list);
  }

  for (const [accId, taps] of tapsByAcct.entries()) {
    const acc = accountsById.get(accId)!;
    const syncMs = acc.balanceSyncedAt ? new Date(acc.balanceSyncedAt).getTime() : 0;

    if (isLiquid(acc)) {
      // Unitemized BofA hold capacity = reportedHold - itemized Plaid pending net
      const reportedHold = Math.max(0, Number(acc.pendingHold ?? 0));
      const plaidPendingNet = plaidPendingNetByAcct.get(accId) ?? 0;
      let remainingUnitemizedHold = Math.max(0, reportedHold - plaidPendingNet);

      let reduction = 0;
      for (const tap of taps) {
        const amt = Number(tap.amount || 0);
        const tapMs = new Date(tap.createdAt).getTime();
        const tappedAfterSync = !syncMs || !Number.isFinite(tapMs) || tapMs > syncMs - 120_000;

        if (tappedAfterSync) {
          reduction += amt;
        } else if (remainingUnitemizedHold >= amt - 0.15) {
          // BofA's available balance already reduced by this hold during the newer sync
          remainingUnitemizedHold = Math.max(0, remainingUnitemizedHold - amt);
        } else {
          // Newer sync returned stale/cached bank balance without this tap yet
          reduction += amt;
        }
      }
      if (reduction > 0.004) {
        checkingReductionByAccount.set(accId, Math.round(reduction * 100) / 100);
      }
    } else if (isLiability(acc)) {
      let increase = 0;
      for (const tap of taps) {
        const amt = Number(tap.amount || 0);
        const tapMs = new Date(tap.createdAt).getTime();
        const tappedAfterSync = !syncMs || !Number.isFinite(tapMs) || tapMs > syncMs - 120_000;
        if (tappedAfterSync) {
          increase += amt;
        }
      }
      if (increase > 0.004) {
        creditIncreaseByAccount.set(accId, Math.round(increase * 100) / 100);
      }
    }
  }

  let checkingReductionTotal = unlinkedCheckingReduction;
  for (const v of checkingReductionByAccount.values()) checkingReductionTotal += v;

  let creditIncreaseTotal = 0;
  for (const v of creditIncreaseByAccount.values()) creditIncreaseTotal += v;

  return {
    checkingReductionByAccount,
    checkingReductionTotal: Math.round(checkingReductionTotal * 100) / 100,
    creditIncreaseByAccount,
    creditIncreaseTotal: Math.round(creditIncreaseTotal * 100) / 100,
    activeTapCount: reconciled.activeApplePayTaps.length,
  };
}

// ── Authenticated Edge Function Client (Fetches Per-Phone Tokens & Test Tap) ──

export interface ApplePayVaultConfig {
  webhookUrl: string;
  tokens: {
    Gino: string;
    Xinyan: string;
  };
  stats: {
    cleaned: number;
    activeCount: number;
    lastTapAt: string | null;
    lastTapMerchant: string | null;
  };
}

export async function fetchApplePayConfig(): Promise<{
  ok: boolean;
  config?: ApplePayVaultConfig;
  error?: string;
}> {
  const client = getSupabaseClient();
  const cfg = getSupabaseConfig();
  if (!client || cfg.source === "none") {
    return { ok: false, error: "Sign in to your Live Vault first." };
  }
  const { data: sess } = await client.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) return { ok: false, error: "Sign in to view your private tap token." };

  try {
    const res = await fetch(`${cfg.url}/functions/v1/apple-pay-tap`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: cfg.publishableKey,
      },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.ok) {
      return { ok: false, error: body.error || `HTTP ${res.status}` };
    }
    return {
      ok: true,
      config: {
        webhookUrl: body.webhookUrl,
        tokens: body.tokens,
        stats: body.stats ?? { cleaned: 0, activeCount: 0, lastTapAt: null, lastTapMerchant: null },
      },
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Network error" };
  }
}

export async function sendTestApplePayTap(input: {
  owner: "Gino" | "Xinyan";
  amount?: number;
  merchant?: string;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  const client = getSupabaseClient();
  const cfg = getSupabaseConfig();
  if (!client || cfg.source === "none") {
    return { ok: false, error: "Sign in to your Live Vault first." };
  }
  const { data: sess } = await client.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) return { ok: false, error: "Not signed in." };

  try {
    const res = await fetch(`${cfg.url}/functions/v1/apple-pay-tap`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: cfg.publishableKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        owner: input.owner,
        amount: input.amount ?? 1.0,
        merchant:
          input.merchant ??
          (input.owner === "Gino" ? "Google Wallet Test Tap" : "Apple Pay Test Tap"),
        card: input.owner === "Xinyan" ? "0366" : "4662",
        test: true,
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.ok) {
      return { ok: false, error: body.error || `HTTP ${res.status}` };
    }
    return { ok: true, id: body.id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Network error" };
  }
}
