import {
  computeApplePayBalanceAdjustments,
  reconcileApplePayTransactions,
} from "./applePaySync";
import { getCategory, guessCategory } from "./categories";
import type {
  Account,
  Cadence,
  Debt,
  MerchantRule,
  Owner,
  OwnerLens,
  Recurring,
  Transaction,
} from "./types";

// ── Local timezone-safe calendar helpers ──────────────────────────────────────

export function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function currentMonthKey(): string {
  return todayISO().slice(0, 7); // YYYY-MM
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [yStr, mStr] = monthKey.split("-");
  const d = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function formatMonthLabel(monthKey: string, lang: "en" | "zh" = "en"): string {
  const [yStr, mStr] = monthKey.split("-");
  const d = new Date(Number(yStr), Number(mStr) - 1, 1);
  if (lang === "zh") {
    return `${d.getFullYear()}年${d.getMonth() + 1}月`;
  }
  return d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

export function formatShortMonth(monthKey: string): string {
  const [yStr, mStr] = monthKey.split("-");
  const d = new Date(Number(yStr), Number(mStr) - 1, 1);
  return d.toLocaleDateString("en-US", { month: "short" });
}

export function daysInMonth(monthKey: string): number {
  const [yStr, mStr] = monthKey.split("-");
  return new Date(Number(yStr), Number(mStr), 0).getDate();
}

export function formatCurrency(amount: number, showSign = false): string {
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: abs >= 1000 && Math.abs(abs - Math.round(abs)) < 0.005 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  if (amount < -0.004) return `-${formatted}`;
  if (showSign && amount > 0.004) return `+${formatted}`;
  return formatted;
}

export function formatExactCurrency(amount: number): string {
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return amount < -0.004 ? `-${formatted}` : formatted;
}

// ── Household lens & transfer classification ──────────────────────────────────

export function normalizeOwner(raw?: string | null): Owner {
  const s = (raw || "").trim().toLowerCase();
  if (s === "gino" || s === "geo") return "Gino";
  if (s === "xinyan") return "Xinyan";
  return "Joint";
}

export function accountMatchesLens(acc: Account, lens: OwnerLens): boolean {
  if (lens === "All") return true;
  return normalizeOwner(acc.owner) === lens;
}

export function txnOwner(t: Transaction, accountsById: Map<string, Account>): Owner {
  if (t.accountId) {
    const acc = accountsById.get(t.accountId);
    if (acc) return normalizeOwner(acc.owner);
  }
  if (t.account) {
    const lower = t.account.toLowerCase();
    if (lower.includes("gino") || lower.includes("geo")) return "Gino";
    if (lower.includes("xinyan")) return "Xinyan";
    if (lower.includes("joint") || lower.includes("shared")) return "Joint";
  }
  return "Joint";
}

export function txnMatchesLens(
  t: Transaction,
  lens: OwnerLens,
  accountsById: Map<string, Account>,
): boolean {
  if (lens === "All") return true;
  return txnOwner(t, accountsById) === lens;
}

const CARD_PAYMENT_RE =
  /\b(MOBILE|ONLINE)\s+BANKING\s+PAYMENT\s+TO\s+CRD\s+\d{4}\b|\bPAYMENT\s+TO\s+ACCT\s*#\d{4}\b/i;

/**
 * True for internal moves, card payments, reconciliations, and set-aside/reimbursable
 * items so they NEVER double-count as household spending or inflate income.
 * Note: real pending purchases (Apple Pay Live Taps & Plaid pending charges) are NOT
 * transfers — they count seamlessly in spending without getting struck through.
 */
export function isExcludedFromCashflow(t: Transaction): boolean {
  if (t.flowOverride === "spent" || t.flowOverride === "earned") return false;
  if (t.flowOverride === "moved" || t.flowOverride === "repaid" || t.flowOverride === "returned") {
    return true;
  }
  const kind = t.appliesTo?.kind;
  if (kind === "transfer" || kind === "reconcile" || kind === "setaside") {
    return true;
  }
  const desc = `${t.description ?? ""} ${t.rawDescription ?? ""}`;
  if (CARD_PAYMENT_RE.test(desc)) {
    return true;
  }
  return false;
}

export function isSpendTransaction(t: Transaction): boolean {
  if (isExcludedFromCashflow(t)) return false;
  if (t.flowOverride === "spent") return true;
  if (t.flowOverride === "earned") return false;
  return t.type === "expense";
}

export function isIncomeTransaction(t: Transaction): boolean {
  if (t.pending) return false;
  if (isExcludedFromCashflow(t)) return false;
  if (t.flowOverride === "earned") return true;
  if (t.flowOverride === "spent") return false;
  return t.type === "income";
}

export function isLiquidAccount(a: Account): boolean {
  const t = a.type.toLowerCase();
  return t === "checking" || t === "savings" || t === "cash" || t === "depository";
}

export function isLiabilityAccount(a: Account): boolean {
  const t = a.type.toLowerCase();
  return t.includes("credit") || t.includes("loan") || t.includes("debt");
}

// ── Monthly summary & category breakdown ──────────────────────────────────────

export interface CategorySpendRow {
  categoryId: string;
  name: string;
  nameZh: string;
  color: string;
  icon: string;
  spent: number;
  budget: number;
  count: number;
  outsideBudget: boolean;
}

export interface MonthlySummary {
  monthKey: string;
  spendableCash: number;
  totalDebt: number;
  netPosition: number;
  income: number;
  spending: number;
  surplus: number;
  savingsRate: number;
  budgetedSpending: number;
  totalBudget: number;
  outsideBudgetSpending: number;
  excludedCount: number;
  pendingCount: number;
  needsReviewCount: number;
  liveTapCount: number;
  liveTapCheckingDelta: number;
  byCategory: CategorySpendRow[];
}

export function computeMonthlySummary(params: {
  transactions: Transaction[];
  accounts: Account[];
  debts: Debt[];
  budgets: Record<string, number>;
  monthKey: string;
  lens: OwnerLens;
}): MonthlySummary {
  const { transactions, accounts, debts, budgets, monthKey, lens } = params;
  const accountsById = new Map(accounts.map((a) => [a.id, a]));
  const { visibleTransactions } = reconcileApplePayTransactions(transactions, accounts);

  const scopedAccounts = accounts.filter((a) => accountMatchesLens(a, lens));
  const apAdj = computeApplePayBalanceAdjustments(scopedAccounts, visibleTransactions);

  const rawLiquidCash = scopedAccounts
    .filter(isLiquidAccount)
    .reduce((sum, a) => sum + Number(a.balance || 0), 0);
  const spendableCash = Math.round((rawLiquidCash - apAdj.checkingReductionTotal) * 100) / 100;

  // Open debts: use tracked `debts` table for All/Joint (avoiding double-count with linked credit cards),
  // plus any unlinked credit card balances in lens, plus active unposted Apple Pay card taps.
  const openDebts = debts.filter((d) => !d.closedAt && d.balance > 0.01);
  const linkedProviderIds = new Set(openDebts.map((d) => d.providerAccountId).filter(Boolean));

  let totalDebt = 0;
  if (lens === "All" || lens === "Joint") {
    totalDebt += openDebts.reduce((sum, d) => sum + Number(d.balance || 0), 0);
  }
  for (const acc of scopedAccounts) {
    if (isLiabilityAccount(acc)) {
      if (lens === "All" || lens === "Joint") {
        if (acc.providerAccountId && linkedProviderIds.has(acc.providerAccountId)) continue;
      }
      totalDebt += Math.abs(Number(acc.balance || 0));
    }
  }
  totalDebt = Math.round((totalDebt + apAdj.creditIncreaseTotal) * 100) / 100;

  const netPosition = Math.round((spendableCash - totalDebt) * 100) / 100;

  let income = 0;
  let spending = 0;
  let excludedCount = 0;
  let pendingCount = 0;
  let needsReviewCount = 0;

  const catTotals = new Map<string, { spent: number; count: number }>();

  for (const txn of visibleTransactions) {
    if (!txn.date.startsWith(monthKey)) continue;
    if (!txnMatchesLens(txn, lens, accountsById)) continue;

    if (txn.pending) {
      pendingCount++;
    }
    if (txn.needsReview && !txn.userCategorized) {
      needsReviewCount++;
    }
    if (isExcludedFromCashflow(txn)) {
      excludedCount++;
      continue;
    }

    if (isIncomeTransaction(txn)) {
      income += Number(txn.amount || 0);
      continue;
    }

    if (isSpendTransaction(txn)) {
      const amt = Number(txn.amount || 0);
      spending += amt;

      // Honor splits when present
      if (txn.splits && txn.splits.length > 0) {
        for (const sp of txn.splits) {
          const prev = catTotals.get(sp.categoryId) ?? { spent: 0, count: 0 };
          prev.spent += Number(sp.amount || 0);
          prev.count += 1;
          catTotals.set(sp.categoryId, prev);
        }
      } else {
        const catId = txn.categoryId || "other";
        const prev = catTotals.get(catId) ?? { spent: 0, count: 0 };
        prev.spent += amt;
        prev.count += 1;
        catTotals.set(catId, prev);
      }
    }
  }

  // Merge spent categories + budgeted categories
  const allCatIds = new Set<string>([...catTotals.keys(), ...Object.keys(budgets)]);
  const byCategory: CategorySpendRow[] = [];

  for (const catId of allCatIds) {
    const def = getCategory(catId);
    if (def.kind === "income") continue;
    const stats = catTotals.get(catId) ?? { spent: 0, count: 0 };
    const budget = Number(budgets[catId] ?? 0);
    if (stats.spent <= 0 && budget <= 0) continue;
    byCategory.push({
      categoryId: def.id,
      name: def.name,
      nameZh: def.nameZh,
      color: def.color,
      icon: def.icon,
      spent: Math.round(stats.spent * 100) / 100,
      budget,
      count: stats.count,
      outsideBudget: Boolean(def.outsideBudget),
    });
  }

  byCategory.sort((a, b) => b.spent - a.spent || b.budget - a.budget);

  const budgetedSpending = byCategory
    .filter((c) => !c.outsideBudget)
    .reduce((s, c) => s + c.spent, 0);
  const outsideBudgetSpending = byCategory
    .filter((c) => c.outsideBudget)
    .reduce((s, c) => s + c.spent, 0);
  const totalBudget = byCategory
    .filter((c) => !c.outsideBudget)
    .reduce((s, c) => s + c.budget, 0);

  const surplus = income - spending;
  const savingsRate = income > 0 ? Math.max(-100, Math.min(100, (surplus / income) * 100)) : 0;

  return {
    monthKey,
    spendableCash,
    totalDebt,
    netPosition,
    income,
    spending,
    surplus,
    savingsRate,
    budgetedSpending,
    totalBudget,
    outsideBudgetSpending,
    excludedCount,
    pendingCount,
    needsReviewCount,
    liveTapCount: apAdj.activeTapCount,
    liveTapCheckingDelta: apAdj.checkingReductionTotal,
    byCategory,
  };
}

// ── 6-month trend for charts ──────────────────────────────────────────────────

export interface TrendPoint {
  monthKey: string;
  label: string;
  income: number;
  spending: number;
  net: number;
}

export function computeSixMonthTrend(
  transactions: Transaction[],
  accounts: Account[],
  lens: OwnerLens,
  endMonthKey: string,
): TrendPoint[] {
  const accountsById = new Map(accounts.map((a) => [a.id, a]));
  const months: string[] = [];
  for (let i = 5; i >= 0; i--) {
    months.push(shiftMonthKey(endMonthKey, -i));
  }

  const map = new Map<string, { income: number; spending: number }>();
  for (const m of months) map.set(m, { income: 0, spending: 0 });
  const { visibleTransactions } = reconcileApplePayTransactions(transactions, accounts);

  for (const txn of visibleTransactions) {
    const mk = txn.date.slice(0, 7);
    const bucket = map.get(mk);
    if (!bucket) continue;
    if (!txnMatchesLens(txn, lens, accountsById)) continue;
    if (isExcludedFromCashflow(txn)) continue;

    if (isIncomeTransaction(txn)) {
      bucket.income += Number(txn.amount || 0);
    } else if (isSpendTransaction(txn)) {
      bucket.spending += Number(txn.amount || 0);
    }
  }

  return months.map((mk) => {
    const b = map.get(mk)!;
    const inc = Math.round(b.income);
    const spd = Math.round(b.spending);
    return {
      monthKey: mk,
      label: formatShortMonth(mk),
      income: inc,
      spending: spd,
      net: inc - spd,
    };
  });
}

// ── Recurring bills & conservative monthly income ─────────────────────────────

/**
 * Honors Accountant Brief Rule 1: biweekly income multiplies by 2 (not 26/12)
 * so 3-paycheck months stay pure upside rather than budgeted obligation.
 */
const CADENCE_MULTIPLIER: Record<Cadence, number> = {
  weekly: 4,
  biweekly: 2,
  semimonthly: 2,
  monthly: 1,
  quarterly: 1 / 3,
  semiannual: 1 / 6,
  yearly: 1 / 12,
};

function firesInMonth(r: Recurring, monthKey: string): boolean {
  const [yStr, mStr] = monthKey.split("-");
  const year = Number(yStr);
  const month = Number(mStr); // 1-12
  const firstDay = `${monthKey}-01`;
  const lastDay = `${monthKey}-${String(daysInMonth(monthKey)).padStart(2, "0")}`;

  if (!r.active) return false;
  if (r.startsOn && r.startsOn > lastDay) return false;
  if (r.endsOn && r.endsOn < firstDay) return false;

  if (r.cadence === "monthly" || r.cadence === "semimonthly" || r.cadence === "biweekly" || r.cadence === "weekly") {
    return true;
  }

  // Longer cadences MUST respect anchorDate (Rule 4: never bill a yearly item monthly!)
  if (!r.anchorDate) return true;
  const [ayStr, amStr] = r.anchorDate.split("-");
  const diffMonths = (year - Number(ayStr)) * 12 + (month - Number(amStr));
  if (diffMonths < 0) return false;

  if (r.cadence === "quarterly") return diffMonths % 3 === 0;
  if (r.cadence === "semiannual") return diffMonths % 6 === 0;
  if (r.cadence === "yearly") return diffMonths % 12 === 0;
  return true;
}

export interface ScheduledBill {
  id: string;
  name: string;
  amount: number;
  dueDay: number;
  owner: Owner;
  cadence: Cadence;
  categoryId: string;
  paid: boolean;
  variable: boolean;
}

export function getBillsForMonth(params: {
  recurring: Recurring[];
  debts: Debt[];
  transactions: Transaction[];
  monthKey: string;
  lens: OwnerLens;
}): ScheduledBill[] {
  const { recurring, debts, transactions, monthKey, lens } = params;
  const debtsById = new Map(debts.map((d) => [d.id, d]));

  // Find recurringIds paid via transactions in this month
  const paidRecurringIds = new Set<string>();
  for (const t of transactions) {
    if (t.appliesTo?.kind === "bill" && t.appliesTo.recurringId) {
      if (t.appliesTo.monthKey === monthKey || t.date.startsWith(monthKey)) {
        paidRecurringIds.add(t.appliesTo.recurringId);
      }
    }
  }

  const out: ScheduledBill[] = [];
  for (const r of recurring) {
    if (r.direction !== "out") continue;
    if (!firesInMonth(r, monthKey)) continue;

    // Rule 8: card-payment bills auto-hide when linked debt is paid off
    if (r.linkedDebtId) {
      const debt = debtsById.get(r.linkedDebtId);
      if (debt && (debt.closedAt || debt.balance <= 0.01)) continue;
    }

    const owner = normalizeOwner(r.owner);
    if (lens !== "All" && owner !== lens) continue;

    const amount = r.knownAmount != null ? r.knownAmount : r.amount;
    const dueDays = r.dueDays && r.dueDays.length > 0 ? r.dueDays : [1];
    const perInstallment = amount / dueDays.length;

    const firstDay = `${monthKey}-01`;
    const lastDay = `${monthKey}-${String(daysInMonth(monthKey)).padStart(2, "0")}`;

    for (const d of dueDays) {
      const clamped = Math.min(d, daysInMonth(monthKey));
      const iso = `${monthKey}-${String(clamped).padStart(2, "0")}`;
      if (r.startsOn && iso < r.startsOn) continue;
      if (r.endsOn && iso > r.endsOn) continue;
      if (iso < firstDay || iso > lastDay) continue;

      out.push({
        id: `${r.id}-${clamped}`,
        name: r.name,
        amount: Math.round(perInstallment * 100) / 100,
        dueDay: clamped,
        owner,
        cadence: r.cadence,
        categoryId: r.categoryId || "bills",
        paid: paidRecurringIds.has(r.id),
        variable: Boolean(r.variable),
      });
    }
  }

  out.sort((a, b) => a.dueDay - b.dueDay || b.amount - a.amount);
  return out;
}

export function computeExpectedMonthlyIncome(recurring: Recurring[], lens: OwnerLens): number {
  const today = todayISO();
  let sum = 0;
  for (const r of recurring) {
    if (r.direction !== "in" || !r.active) continue;
    if (r.startsOn && r.startsOn > today) continue;
    if (r.endsOn && r.endsOn < today) continue;
    const owner = normalizeOwner(r.owner);
    if (lens !== "All" && owner !== lens) continue;
    const base = r.knownAmount != null ? r.knownAmount : r.amount;
    sum += base * (CADENCE_MULTIPLIER[r.cadence] ?? 1);
  }
  return Math.round(sum * 100) / 100;
}

// ── Debt Payoff Simulator (Avalanche vs Snowball) ─────────────────────────────

export interface PayoffSimulation {
  monthsToFreedom: number;
  debtFreeDate: string;
  totalInterest: number;
  baselineMonths: number;
  monthsSaved: number;
  interestSaved: number;
  timeline: { month: number; label: string; balance: number; baselineBalance: number }[];
}

function runPayoffLoop(
  debts: Debt[],
  extraMonthly: number,
  strategy: "avalanche" | "snowball",
): { months: number; totalInterest: number; balances: number[] } {
  const items = debts
    .filter((d) => !d.closedAt && d.balance > 0.01)
    .map((d) => ({
      balance: Number(d.balance),
      apr: Number(d.apr ?? 0),
      min: Math.max(Number(d.minPayment ?? 0), Math.min(Number(d.balance), 25)),
    }));

  if (items.length === 0) return { months: 0, totalInterest: 0, balances: [0] };

  const balances: number[] = [Math.round(items.reduce((s, x) => s + x.balance, 0))];
  let totalInterest = 0;
  let month = 0;
  const MAX_MONTHS = 180;

  while (month < MAX_MONTHS && items.some((x) => x.balance > 0.01)) {
    month++;
    // 1. Accrue monthly interest
    for (const item of items) {
      if (item.balance <= 0) continue;
      const interest = (item.balance * (item.apr / 100)) / 12;
      item.balance += interest;
      totalInterest += interest;
    }

    // 2. Pay minimums + collect freed minimums from paid-off debts (snowball roll-up)
    let pool = Math.max(0, extraMonthly);
    for (const item of items) {
      if (item.balance <= 0) {
        pool += item.min;
        continue;
      }
      const pay = Math.min(item.balance, item.min);
      item.balance -= pay;
      if (pay < item.min) {
        pool += item.min - pay;
      }
    }

    // 3. Apply extra + rolled-up pool by strategy
    const active = items.filter((x) => x.balance > 0.01);
    active.sort((a, b) =>
      strategy === "avalanche" ? b.apr - a.apr || a.balance - b.balance : a.balance - b.balance || b.apr - a.apr,
    );
    for (const target of active) {
      if (pool <= 0.01) break;
      const pay = Math.min(target.balance, pool);
      target.balance -= pay;
      pool -= pay;
    }

    balances.push(Math.max(0, Math.round(items.reduce((s, x) => s + x.balance, 0))));
  }

  return { months: month, totalInterest: Math.round(totalInterest), balances };
}

export function simulateDebtPayoff(
  debts: Debt[],
  extraMonthly: number,
  strategy: "avalanche" | "snowball",
): PayoffSimulation {
  const baseline = runPayoffLoop(debts, 0, strategy);
  const boosted = runPayoffLoop(debts, extraMonthly, strategy);

  const now = new Date();
  const freeDate = new Date(now.getFullYear(), now.getMonth() + boosted.months, 1);
  const debtFreeDate =
    boosted.months === 0
      ? "Debt-Free Now"
      : freeDate.toLocaleDateString("en-US", { month: "short", year: "numeric" });

  const maxLen = Math.min(Math.max(boosted.balances.length, Math.min(baseline.balances.length, boosted.balances.length + 12)), 61);
  const step = maxLen > 24 ? Math.ceil(maxLen / 20) : 1;
  const timeline: PayoffSimulation["timeline"] = [];

  for (let i = 0; i < maxLen; i += step) {
    const dt = new Date(now.getFullYear(), now.getMonth() + i, 1);
    timeline.push({
      month: i,
      label: i === 0 ? "Now" : dt.toLocaleDateString("en-US", { month: "short", year: "2-digit" }),
      balance: boosted.balances[Math.min(i, boosted.balances.length - 1)] ?? 0,
      baselineBalance: baseline.balances[Math.min(i, baseline.balances.length - 1)] ?? 0,
    });
  }

  return {
    monthsToFreedom: boosted.months,
    debtFreeDate,
    totalInterest: boosted.totalInterest,
    baselineMonths: baseline.months,
    monthsSaved: Math.max(0, baseline.months - boosted.months),
    interestSaved: Math.max(0, baseline.totalInterest - boosted.totalInterest),
    timeline,
  };
}

// ── Goal Pace Calculator ──────────────────────────────────────────────────────

export function computeGoalPace(saved: number, target: number, targetDate?: string) {
  const remaining = Math.max(0, target - saved);
  const pct = target > 0 ? Math.min(100, Math.round((saved / target) * 100)) : 100;
  let monthsLeft: number | null = null;
  let monthlyNeeded: number | null = null;

  if (targetDate && remaining > 0) {
    const today = new Date();
    const [y, m, d] = targetDate.split("-").map(Number);
    if (y && m) {
      const end = new Date(y, m - 1, d || 1);
      const diffMs = end.getTime() - today.getTime();
      monthsLeft = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24 * 30.44)));
      monthlyNeeded = Math.ceil(remaining / monthsLeft);
    }
  }
  return { remaining, pct, monthsLeft, monthlyNeeded };
}

// ── Bank CSV Statement Parser ─────────────────────────────────────────────────

export interface ParsedCsvRow {
  date: string;
  description: string;
  amount: number;
  type: "income" | "expense";
  categoryId: string;
  isTransfer: boolean;
}

function splitCsvLine(line: string): string[] {
  const cols: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cols.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

function normalizeDateString(raw: string): string | null {
  const s = raw.trim().replace(/^"|"$/g, "");
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const mdy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (mdy) {
    const m = mdy[1].padStart(2, "0");
    const d = mdy[2].padStart(2, "0");
    const y = mdy[3].length === 2 ? `20${mdy[3]}` : mdy[3];
    return `${y}-${m}-${d}`;
  }
  return null;
}

export function parseCsvTransactions(csvText: string, rules: MerchantRule[] = []): ParsedCsvRow[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const header = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const dateIdx = header.findIndex((h) => h.includes("date"));
  const descIdx = header.findIndex((h) =>
    /description|merchant|name|payee|memo|details/.test(h),
  );
  const amtIdx = header.findIndex((h) => h === "amount" || h.includes("amount"));
  const debitIdx = header.findIndex((h) => h.includes("debit") || h.includes("withdrawal"));
  const creditIdx = header.findIndex((h) => h.includes("credit") || h.includes("deposit"));

  if (dateIdx < 0 || descIdx < 0) return [];

  const rows: ParsedCsvRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const date = normalizeDateString(cols[dateIdx] ?? "");
    const desc = (cols[descIdx] ?? "").trim();
    if (!date || !desc) continue;

    let signed = 0;
    if (amtIdx >= 0 && cols[amtIdx]) {
      const cleaned = cols[amtIdx].replace(/[$,\s]/g, "");
      signed = Number(cleaned);
    } else {
      const debit = debitIdx >= 0 ? Number((cols[debitIdx] ?? "").replace(/[$,\s]/g, "")) : 0;
      const credit = creditIdx >= 0 ? Number((cols[creditIdx] ?? "").replace(/[$,\s]/g, "")) : 0;
      signed = (Number.isFinite(credit) ? credit : 0) - (Number.isFinite(debit) ? Math.abs(debit) : 0);
    }
    if (!Number.isFinite(signed) || Math.abs(signed) < 0.005) continue;

    const type: "income" | "expense" = signed > 0 ? "income" : "expense";
    const guessed = guessCategory(desc, type, rules);
    rows.push({
      date,
      description: desc,
      amount: Math.round(Math.abs(signed) * 100) / 100,
      type,
      categoryId: guessed.categoryId,
      isTransfer: guessed.isTransfer,
    });
  }
  return rows;
}
