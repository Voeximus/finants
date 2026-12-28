import {
  computeApplePayBalanceAdjustments,
  reconcileApplePayTransactions,
} from "./applePaySync";
import {
  daysInMonth,
  isLiquidAccount,
  normalizeOwner,
  todayISO,
} from "./financeMath";
import type {
  Account,
  Debt,
  Recurring,
  SavingsGoal,
  Transaction,
  WeekPlan,
} from "./types";

// ── Variable Weekly Budget Lines (Sun–Sat) ────────────────────────────────────

export type VariableLineKey = "groceries" | "household" | "dining" | "gas" | "pets" | "misc";

export interface VariableLineMeta {
  key: VariableLineKey;
  label: string;
  labelZh: string;
  color: string;
  defaultWeekly: number;
}

export const VARIABLE_LINES: VariableLineMeta[] = [
  { key: "groceries", label: "Groceries", labelZh: "买菜", color: "#10b981", defaultWeekly: 140 },
  { key: "household", label: "Household", labelZh: "日用", color: "#ec4899", defaultWeekly: 50 },
  { key: "dining", label: "Dining", labelZh: "外食", color: "#f97316", defaultWeekly: 46 },
  { key: "gas", label: "Gas", labelZh: "加油", color: "#0ea5e9", defaultWeekly: 46 },
  { key: "pets", label: "Pets", labelZh: "宠物", color: "#f472b6", defaultWeekly: 28 },
  { key: "misc", label: "Fun & Misc", labelZh: "自由消费", color: "#a855f7", defaultWeekly: 36 },
];

export const DEFAULT_WEEKLY_LINES: Record<VariableLineKey, number> = {
  groceries: 140,
  household: 50,
  dining: 46,
  gas: 46,
  pets: 28,
  misc: 36,
};

/**
 * Maps any transaction category_id into one of the 6 weekly variable buckets,
 * or null if it belongs to fixed bills / car ownership / debt interest / income.
 */
export function categoryToVariableLine(categoryId?: string | null): VariableLineKey | null {
  switch (categoryId) {
    case "groceries":
      return "groceries";
    case "shopping":
      return "household";
    case "dining":
      return "dining";
    case "transport":
      return "gas";
    case "pets":
      return "pets";
    case "entertainment":
    case "other":
    case "kids":
    case "travel":
    case "education":
      return "misc";
    default:
      return null;
  }
}

// ── Local Calendar Date Helpers (Zero UTC Drift) ──────────────────────────────

function parseISO(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDaysISO(iso: string, days: number): string {
  const d = parseISO(iso);
  d.setDate(d.getDate() + days);
  return toISO(d);
}

export function diffDaysISO(a: string, b: string): number {
  const ms = parseISO(b).getTime() - parseISO(a).getTime();
  return Math.round(ms / (1000 * 60 * 60 * 24));
}

/**
 * Bank of America stamps holiday/weekend card swipes with Monday's business date
 * (e.g. `2026-12-28`) even when `rawDescription` explicitly embeds the real swipe
 * date (`PURCHASE 12/25 ...`, `MOBILE PURCHASE 1226 ...`, `CHECKCARD 1218 ...`).
 * Using the embedded swipe date when it sits 1–5 days before `t.date` prevents
 * last week's holiday/weekend spending from corrupting a brand-new week's budget.
 */
export function effectiveSpendDate(t: Transaction): string {
  const raw = t.rawDescription ?? "";
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(t.date)) return t.date;

  const m =
    raw.match(/\b(?:PURCHASE|CHECKCARD|DEBIT|WITHDRAWAL|ON)\s+(\d{1,2})\/(\d{1,2})\b/i) ??
    raw.match(/\b(?:PURCHASE|CHECKCARD)\s+(0[1-9]|1[0-2])([0-2]\d|3[01])\b/i) ??
    raw.match(/#\d+\s+(\d{1,2})\/(\d{1,2})\b/);
  if (!m) return t.date;

  const month = Number(m[1]);
  const day = Number(m[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return t.date;

  const [ty, tm] = t.date.split("-").map(Number);
  let year = ty;
  if (tm === 1 && month === 12) year = ty - 1;
  else if (tm === 12 && month === 1) year = ty + 1;

  const candidate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const parsed = parseISO(candidate);
  if (parsed.getMonth() + 1 !== month || parsed.getDate() !== day) return t.date;

  const lagDays = diffDaysISO(candidate, t.date);
  if (lagDays >= 1 && lagDays <= 5) return candidate;
  return t.date;
}

export function formatShortDate(iso: string): string {
  return parseISO(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function getWeekBounds(todayStr: string): {
  weekStart: string; // Sunday YYYY-MM-DD
  weekEnd: string;   // Saturday YYYY-MM-DD
  daysElapsed: number; // 1..7 (Sun=1, Sat=7)
  daysLeft: number;    // 7..1 inclusive of today
} {
  const d = parseISO(todayStr);
  const dow = d.getDay(); // 0 = Sun .. 6 = Sat
  const start = new Date(d);
  start.setDate(d.getDate() - dow);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return {
    weekStart: toISO(start),
    weekEnd: toISO(end),
    daysElapsed: dow + 1,
    daysLeft: 7 - dow,
  };
}

export function resolveActiveWeekPlan(
  weekPlans: WeekPlan[],
  weekStart: string,
): Record<VariableLineKey, number> {
  const sorted = [...weekPlans]
    .filter((w) => w.weekStart <= weekStart)
    .sort((a, b) => b.weekStart.localeCompare(a.weekStart));

  const latest = sorted[0];
  if (!latest) return { ...DEFAULT_WEEKLY_LINES };

  const out: Record<VariableLineKey, number> = { ...DEFAULT_WEEKLY_LINES };
  for (const meta of VARIABLE_LINES) {
    const val = Number(latest.lines[meta.key]);
    if (Number.isFinite(val) && val >= 0) {
      out[meta.key] = val;
    }
  }
  return out;
}

// ── Effective Liquid Cash Today (Bank-Reported Available Spendable Cash) ──────
//
// IMPORTANT BANKING TRUTH (verified against live Plaid Edge Function `pickBalance`):
// For depository (checking/savings) accounts, `accounts.balance` already stores
// Plaid's `balances.available ?? balances.current` — meaning the bank has ALREADY
// credited available pending direct deposits AND ALREADY subtracted pending debit
// holds (`accounts.pendingHold` is informational `current - available` only).
// Adding pending inflows or subtracting pending holds a second time double-counts them!

export interface EffectiveCashBreakdown {
  postedCash: number;
  pendingInflows: number;
  pendingDebitOutflows: number;
  applePayAdjustment: number;
  effectiveCash: number;
  pendingInflowDates: Map<string, number>; // owner -> amount for deduping today's scheduled paycheck
}

export function computeEffectiveCash(
  accounts: Account[],
  transactions: Transaction[],
): EffectiveCashBreakdown {
  const { visibleTransactions } = reconcileApplePayTransactions(transactions, accounts);
  const apAdj = computeApplePayBalanceAdjustments(accounts, visibleTransactions);
  const liquidAccounts = accounts.filter(isLiquidAccount);
  const liquidIds = new Set(liquidAccounts.map((a) => a.id));
  const accountsById = new Map(accounts.map((a) => [a.id, a]));

  // Live spendable cash already reported by the bank across all checking/savings accounts
  const postedCash = Math.round(
    liquidAccounts.reduce((s, a) => s + Number(a.balance || 0), 0) * 100,
  ) / 100;

  let pendingInflows = 0;
  let pendingDebitOutflows = 0;
  let sawPendingDebitTxn = false;
  const pendingInflowDates = new Map<string, number>();

  for (const t of visibleTransactions) {
    if (!t.pending) continue;
    // Only pending entries on liquid checking/savings accounts
    if (t.accountId && !liquidIds.has(t.accountId)) continue;
    if (t.flowOverride === "moved" || t.flowOverride === "repaid" || t.flowOverride === "returned") {
      continue;
    }
    const isCardPay = /\b(MOBILE|ONLINE)\s+BANKING\s+PAYMENT\s+TO\s+CRD\s+\d{4}\b|\bPAYMENT\s+TO\s+ACCT\s*#\d{4}\b/i.test(
      `${t.description ?? ""} ${t.rawDescription ?? ""}`,
    );

    if (t.type === "income") {
      if (isCardPay || /PENDING\s+PAYMENT/i.test(t.description)) continue;
      pendingInflows += Number(t.amount || 0);
      const owner = t.accountId ? normalizeOwner(accountsById.get(t.accountId)?.owner) : "Joint";
      pendingInflowDates.set(owner, (pendingInflowDates.get(owner) ?? 0) + Number(t.amount || 0));
    } else if (t.type === "expense") {
      pendingDebitOutflows += Number(t.amount || 0);
      sawPendingDebitTxn = true;
    }
  }

  if (!sawPendingDebitTxn) {
    pendingDebitOutflows = liquidAccounts.reduce((s, a) => s + Math.max(0, Number(a.pendingHold || 0)), 0);
  }

  // Subtract ONLY active Apple Pay taps that Bank of America hasn't synced yet — never double-count Plaid holds!
  const effectiveCash = Math.round((postedCash - apAdj.checkingReductionTotal) * 100) / 100;
  return {
    postedCash,
    pendingInflows: Math.round(pendingInflows * 100) / 100,
    pendingDebitOutflows: Math.round(pendingDebitOutflows * 100) / 100,
    applePayAdjustment: apAdj.checkingReductionTotal,
    effectiveCash,
    pendingInflowDates,
  };
}

// ── Exact Day-Level Recurring Matcher (Honors All Accountant Brief Rules) ─────

function recurringFiresOnDate(r: Recurring, iso: string, debtsById: Map<string, Debt>): boolean {
  if (!r.active) return false;
  if (r.startsOn && iso < r.startsOn) return false;
  if (r.endsOn && iso > r.endsOn) return false;

  if (r.direction === "out" && r.linkedDebtId) {
    const debt = debtsById.get(r.linkedDebtId);
    if (debt && (debt.closedAt || debt.balance <= 0.01)) return false;
  }

  const ym = iso.slice(0, 7);
  const day = Number(iso.slice(8, 10));
  const lastDay = daysInMonth(ym);

  if (r.cadence === "biweekly") {
    if (r.anchorDate) {
      const diff = diffDaysISO(r.anchorDate, iso);
      return diff >= 0 && diff % 14 === 0;
    }
    const days = (r.dueDays ?? [15, 29]).map((d) => Math.min(d, lastDay));
    return days.includes(day);
  }

  if (r.cadence === "weekly") {
    if (r.anchorDate) {
      const diff = diffDaysISO(r.anchorDate, iso);
      return diff >= 0 && diff % 7 === 0;
    }
    return parseISO(iso).getDay() === 5;
  }

  if (r.cadence === "semimonthly") {
    const days = (r.dueDays ?? [15, 31]).map((d) => Math.min(d, lastDay));
    return days.includes(day);
  }

  if (r.cadence === "monthly") {
    const days = (r.dueDays ?? [1]).map((d) => Math.min(d, lastDay));
    return days.includes(day);
  }

  // Quarterly / Semiannual / Yearly MUST match anchor month (Rule 4!)
  if (r.anchorDate) {
    const [ay, am] = r.anchorDate.split("-").map(Number);
    const [cy, cm] = ym.split("-").map(Number);
    const diffM = (cy - ay) * 12 + (cm - am);
    if (diffM < 0) return false;
    const mod = r.cadence === "quarterly" ? 3 : r.cadence === "semiannual" ? 6 : 12;
    if (diffM % mod !== 0) return false;
    const targetDay = Math.min(r.dueDays?.[0] ?? Number(r.anchorDate.slice(8, 10)), lastDay);
    return day === targetDay;
  }

  return false;
}

// ── 35-Day Cash Runway Simulator ──────────────────────────────────────────────

export interface RunwayDay {
  date: string;
  label: string;
  balance: number;
  events: string[];
}

export interface CashRunwayResult {
  today: string;
  cashBreakdown: EffectiveCashBreakdown;
  days: RunwayDay[];
  lowestPoint: {
    date: string;
    label: string;
    balance: number;
    reason: string;
  };
  nextPayday: {
    date: string;
    label: string;
    name: string;
    amount: number;
  } | null;
  upcomingBills14d: { date: string; name: string; amount: number }[];
  safeSweepToday: number; // Cash safely available today while keeping $750 operating floor across next 35 days
}

export function simulateCashRunway(params: {
  accounts: Account[];
  transactions: Transaction[];
  recurring: Recurring[];
  debts: Debt[];
  weeklyBudget: number;
  weekRemaining: number;
  daysLeftInWeek: number;
  todayStr?: string;
  horizonDays?: number;
  extraOutflowToday?: number;
  operatingFloor?: number;
}): CashRunwayResult {
  const today = params.todayStr ?? todayISO();
  const horizon = params.horizonDays ?? 35;
  const floor = params.operatingFloor ?? 750;
  const debtsById = new Map(params.debts.map((d) => [d.id, d]));
  const accountsById = new Map(params.accounts.map((a) => [a.id, a]));
  const cashBreakdown = computeEffectiveCash(params.accounts, params.transactions);

  // Track bills already paid in a month (by recurringId + monthKey + optional day)
  const paidBillKeys = new Set<string>();
  const paidBillAnyDay = new Set<string>();
  for (const t of params.transactions) {
    if (t.appliesTo?.kind === "bill" && t.appliesTo.recurringId) {
      const mk = t.appliesTo.monthKey || t.date.slice(0, 7);
      paidBillAnyDay.add(`${t.appliesTo.recurringId}|${mk}`);
      if (t.appliesTo.day != null) {
        paidBillKeys.add(`${t.appliesTo.recurringId}|${mk}|${t.appliesTo.day}`);
      }
    }
  }

  // Track recent posted or pending paychecks (within +-2 days) so we don't double-count today's paycheck
  const recentPaychecks = params.transactions.filter(
    (t) =>
      t.type === "income" &&
      (t.categoryId === "salary" || /PAYROLL/i.test(t.description)) &&
      Math.abs(diffDaysISO(t.date, today)) <= 2,
  );

  // Open credit-card minimums not covered by an active linked_debt_id recurring bill
  const linkedDebtIds = new Set(
    params.recurring.filter((r) => r.active && r.linkedDebtId).map((r) => r.linkedDebtId!),
  );
  const unlinkedCardMinTotal = params.debts
    .filter((d) => !d.closedAt && d.balance > 0.01 && !linkedDebtIds.has(d.id) && (d.minPayment ?? 0) > 0)
    .reduce((s, d) => s + Number(d.minPayment || 0), 0);

  let balance = cashBreakdown.effectiveCash - (params.extraOutflowToday ?? 0);

  // Account for any recent unpaid/in-flight bill due 1–7 days ago this month (e.g. holiday ACH delay like Cherry Dec 24)
  const todayYm = today.slice(0, 7);
  const todayDom = Number(today.slice(8, 10));
  const inFlightEvents: string[] = [];
  for (const r of params.recurring) {
    if (r.direction !== "out" || !r.active) continue;
    if (r.cadence !== "monthly" && r.cadence !== "semimonthly") continue;
    const dueDays = r.dueDays && r.dueDays.length > 0 ? r.dueDays : [1];
    const totalAmt = r.knownAmount != null ? r.knownAmount : r.amount;
    const installmentAmt = totalAmt / dueDays.length;
    for (const d of dueDays) {
      const lag = todayDom - d;
      if (lag < 1 || lag > 7) continue;
      const dueIso = `${todayYm}-${String(d).padStart(2, "0")}`;
      if (!recurringFiresOnDate(r, dueIso, debtsById)) continue;
      if (dueDays.length === 1 && paidBillAnyDay.has(`${r.id}|${todayYm}`)) continue;
      if (dueDays.length > 1 && paidBillKeys.has(`${r.id}|${todayYm}|${d}`)) continue;
      balance -= installmentAmt;
      inFlightEvents.push(`-${r.name} in-flight ($${Math.round(installmentAmt)})`);
    }
  }

  const days: RunwayDay[] = [];
  let lowest = {
    date: today,
    label: formatShortDate(today),
    balance: Math.round(balance * 100) / 100,
    reason: inFlightEvents[0] ? inFlightEvents[0].replace(/^-/, "After ") : "Today",
  };
  let nextPayday: CashRunwayResult["nextPayday"] = null;
  const upcomingBills14d: CashRunwayResult["upcomingBills14d"] = [];

  const thisWeekDailyVar =
    params.daysLeftInWeek > 0 ? Math.max(0, params.weekRemaining) / params.daysLeftInWeek : 0;
  const futureDailyVar = params.weeklyBudget / 7;

  for (let i = 0; i <= horizon; i++) {
    const iso = addDaysISO(today, i);
    const ym = iso.slice(0, 7);
    const dayOfMonth = Number(iso.slice(8, 10));
    const events: string[] = i === 0 ? [...inFlightEvents] : [];

    // 1. Scheduled Paychecks
    for (const r of params.recurring) {
      if (r.direction !== "in") continue;
      if (!recurringFiresOnDate(r, iso, debtsById)) continue;

      // Avoid double-counting a paycheck already posted or pending right around today
      if (i <= 2) {
        const owner = normalizeOwner(r.owner);
        const alreadySeen = recentPaychecks.some((pt) => {
          const pOwner = pt.accountId ? normalizeOwner(accountsById.get(pt.accountId)?.owner) : "Joint";
          return pOwner === owner && Math.abs(diffDaysISO(pt.date, iso)) <= 2;
        });
        if (alreadySeen) continue;
      }

      const amt = r.knownAmount != null ? r.knownAmount : r.amount;
      balance += amt;
      events.push(`+${r.name} ($${Math.round(amt)})`);
      if (!nextPayday && i > 0) {
        nextPayday = {
          date: iso,
          label: formatShortDate(iso),
          name: r.name,
          amount: Math.round(amt * 100) / 100,
        };
      }
    }

    // 2. Scheduled Fixed Bills
    for (const r of params.recurring) {
      if (r.direction !== "out") continue;
      if (!recurringFiresOnDate(r, iso, debtsById)) continue;

      const totalAmt = r.knownAmount != null ? r.knownAmount : r.amount;
      const dueDaysCount = r.dueDays && r.dueDays.length > 0 ? r.dueDays.length : 1;
      const installmentAmt = totalAmt / dueDaysCount;

      // Skip if already paid this month
      if (dueDaysCount === 1 && paidBillAnyDay.has(`${r.id}|${ym}`)) continue;
      if (dueDaysCount > 1 && paidBillKeys.has(`${r.id}|${ym}|${dayOfMonth}`)) continue;

      balance -= installmentAmt;
      events.push(`-${r.name} ($${Math.round(installmentAmt)})`);
      if (i <= 14) {
        upcomingBills14d.push({
          date: iso,
          name: r.name,
          amount: Math.round(installmentAmt * 100) / 100,
        });
      }
    }

    // 3. Card minimums on day 20
    if (dayOfMonth === 20 && unlinkedCardMinTotal > 0 && i > 0) {
      balance -= unlinkedCardMinTotal;
      events.push(`-Card minimums ($${Math.round(unlinkedCardMinTotal)})`);
    }

    // 4. Projected Variable Spending (skip day 0 if already at end of day, spread smoothly across remaining days)
    if (i > 0) {
      const dailyVar = i < params.daysLeftInWeek ? thisWeekDailyVar : futureDailyVar;
      balance -= dailyVar;
    }

    const rounded = Math.round(balance * 100) / 100;
    days.push({
      date: iso,
      label: i === 0 ? "Today" : formatShortDate(iso),
      balance: rounded,
      events,
    });

    if (rounded < lowest.balance) {
      const biggestOut = events.find((e) => e.startsWith("-"));
      lowest = {
        date: iso,
        label: i === 0 ? "Today" : formatShortDate(iso),
        balance: rounded,
        reason: biggestOut ? biggestOut.replace(/^-/, "After ") : "Variable spend",
      };
    }
  }

  const safeSweepToday = Math.max(0, Math.floor(lowest.balance - floor));

  return {
    today,
    cashBreakdown,
    days,
    lowestPoint: lowest,
    nextPayday,
    upcomingBills14d,
    safeSweepToday,
  };
}

// ── Real-Time Safe-to-Spend Gauge (Weekly + Daily Pace + Runway Guardrail) ────

export interface VariableLineStatus {
  key: VariableLineKey;
  label: string;
  labelZh: string;
  color: string;
  budget: number;
  spent: number;
  remaining: number;
  pct: number;
}

export interface SafeSpendState {
  weekStart: string;
  weekEnd: string;
  daysLeftInWeek: number;
  weekBudget: number;
  weekSpent: number;
  pendingVariableSpent: number;
  weekRemaining: number;
  safeThisWeek: number; // Capped by 35-day cash runway!
  safePerDay: number;
  cashConstrained: boolean;
  lines: VariableLineStatus[];
  runway: CashRunwayResult;
}

export function computeSafeSpend(params: {
  accounts: Account[];
  transactions: Transaction[];
  recurring: Recurring[];
  debts: Debt[];
  weekPlans: WeekPlan[];
  todayStr?: string;
}): SafeSpendState {
  const today = params.todayStr ?? todayISO();
  const bounds = getWeekBounds(today);
  const lineBudgets = resolveActiveWeekPlan(params.weekPlans, bounds.weekStart);
  const { visibleTransactions } = reconcileApplePayTransactions(params.transactions, params.accounts);

  const spentByLine: Record<VariableLineKey, number> = {
    groceries: 0,
    household: 0,
    dining: 0,
    gas: 0,
    pets: 0,
    misc: 0,
  };

  let pendingVariableSpent = 0;

  for (const t of visibleTransactions) {
    const spendDate = effectiveSpendDate(t);
    if (spendDate < bounds.weekStart || spendDate > bounds.weekEnd) continue;
    if (t.type !== "expense") continue;
    // Skip transfers/card payments/bills/reconcile/setaside (note: we DO include pending variable purchases so Today's Safe-to-Spend updates immediately!)
    if (t.flowOverride === "moved" || t.flowOverride === "repaid" || t.flowOverride === "returned") {
      continue;
    }
    const kind = t.appliesTo?.kind;
    if (kind === "transfer" || kind === "reconcile" || kind === "setaside" || kind === "bill" || kind === "debt") {
      continue;
    }
    if (/\b(MOBILE|ONLINE)\s+BANKING\s+PAYMENT\s+TO\s+CRD\s+\d{4}\b|\bPAYMENT\s+TO\s+ACCT\s*#\d{4}\b/i.test(`${t.description} ${t.rawDescription ?? ""}`)) {
      continue;
    }

    if (t.splits && t.splits.length > 0) {
      for (const sp of t.splits) {
        const line = categoryToVariableLine(sp.categoryId);
        if (line) {
          spentByLine[line] += Number(sp.amount || 0);
          if (t.pending) pendingVariableSpent += Number(sp.amount || 0);
        }
      }
    } else {
      const line = categoryToVariableLine(t.categoryId);
      if (line) {
        spentByLine[line] += Number(t.amount || 0);
        if (t.pending) pendingVariableSpent += Number(t.amount || 0);
      }
    }
  }

  const lines: VariableLineStatus[] = VARIABLE_LINES.map((meta) => {
    const budget = lineBudgets[meta.key];
    const spent = Math.round(spentByLine[meta.key] * 100) / 100;
    const remaining = Math.round((budget - spent) * 100) / 100;
    const pct = budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : spent > 0 ? 100 : 0;
    return {
      key: meta.key,
      label: meta.label,
      labelZh: meta.labelZh,
      color: meta.color,
      budget,
      spent,
      remaining,
      pct,
    };
  });

  const weekBudget = lines.reduce((s, l) => s + l.budget, 0);
  const weekSpent = Math.round(lines.reduce((s, l) => s + l.spent, 0) * 100) / 100;
  const weekRemaining = Math.round((weekBudget - weekSpent) * 100) / 100;

  const runway = simulateCashRunway({
    accounts: params.accounts,
    transactions: visibleTransactions,
    recurring: params.recurring,
    debts: params.debts,
    weeklyBudget: weekBudget,
    weekRemaining,
    daysLeftInWeek: bounds.daysLeft,
    todayStr: today,
  });

  // Never tell the couple they can safely spend money that upcoming Rent/bills need!
  // Since runway already subtracts `weekRemaining` over the remaining days of the week,
  // if runway.lowestPoint.balance < 0, we reduce safeThisWeek by that exact shortfall.
  const runwayShortfall = runway.lowestPoint.balance < 0 ? Math.abs(runway.lowestPoint.balance) : 0;
  const safeThisWeek = Math.max(0, Math.round((weekRemaining - runwayShortfall) * 100) / 100);
  const cashConstrained = runwayShortfall > 0.01 && weekRemaining > 0;
  const safePerDay = Math.round((safeThisWeek / bounds.daysLeft) * 100) / 100;

  return {
    weekStart: bounds.weekStart,
    weekEnd: bounds.weekEnd,
    daysLeftInWeek: bounds.daysLeft,
    weekBudget,
    weekSpent,
    pendingVariableSpent: Math.round(pendingVariableSpent * 100) / 100,
    weekRemaining,
    safeThisWeek,
    safePerDay,
    cashConstrained,
    lines,
    runway,
  };
}

// ── Live Auto-Updating Master Plan ────────────────────────────────────────────

export interface MasterPlanMilestone {
  id: string;
  kind: "goal" | "high_apr_debt" | "zero_apr_debt" | "low_apr_debt";
  name: string;
  remaining: number;
  apr?: number;
  estimatedDoneLabel: string;
  monthsFromNow: number;
  note: string;
}

export interface LiveMasterPlan {
  monthlyIncomeFloor: number;
  monthlyFixedBills: number;
  monthlyVariableBudget: number;
  monthlyCardMinimums: number;
  monthlySurplusFloor: number;
  highAprCardTotal: number;
  monthlyCardInterestBurn: number;
  highAprDebtFreeLabel: string;
  highAprMonths: number;
  milestones: MasterPlanMilestone[];
}

function estimateMonthlyFixedBills(recurring: Recurring[], debts: Debt[], refMonthKey: string): number {
  const debtsById = new Map(debts.map((d) => [d.id, d]));
  const lastDay = `${refMonthKey}-${String(daysInMonth(refMonthKey)).padStart(2, "0")}`;
  const firstDay = `${refMonthKey}-01`;
  let sum = 0;

  for (const r of recurring) {
    if (r.direction !== "out" || !r.active) continue;
    if (r.startsOn && r.startsOn > lastDay) continue;
    if (r.endsOn && r.endsOn < firstDay) continue;
    if (r.linkedDebtId) {
      const debt = debtsById.get(r.linkedDebtId);
      if (debt && (debt.closedAt || debt.balance <= 0.01)) continue;
    }
    const base = r.knownAmount != null ? r.knownAmount : r.amount;
    if (r.cadence === "yearly") sum += base / 12;
    else if (r.cadence === "semiannual") sum += base / 6;
    else if (r.cadence === "quarterly") sum += base / 3;
    else if (r.cadence === "biweekly" || r.cadence === "semimonthly") sum += base * 2;
    else if (r.cadence === "weekly") sum += base * 4;
    else sum += base;
  }
  return Math.round(sum * 100) / 100;
}

function estimateMonthlyIncomeFloor(recurring: Recurring[], today: string): number {
  let sum = 0;
  for (const r of recurring) {
    if (r.direction !== "in" || !r.active) continue;
    if (r.startsOn && r.startsOn > today) continue;
    if (r.endsOn && r.endsOn < today) continue;
    const base = r.knownAmount != null ? r.knownAmount : r.amount;
    // Rule 1: biweekly = x2 conservative floor (3-check months are bonus upside)
    if (r.cadence === "biweekly" || r.cadence === "semimonthly") sum += base * 2;
    else if (r.cadence === "weekly") sum += base * 4;
    else sum += base;
  }
  return Math.round(sum * 100) / 100;
}

export function computeMasterPlan(params: {
  recurring: Recurring[];
  debts: Debt[];
  goals: SavingsGoal[];
  weeklyBudget: number;
  safeSweepToday: number;
  todayStr?: string;
  extraDebtBump?: number; // used by What-If simulator when buying on credit card
  extraCashDrag?: number; // used by What-If simulator when spending cash outside budget
}): LiveMasterPlan {
  const today = params.todayStr ?? todayISO();
  const dt = parseISO(today);
  // Use next full month (e.g. Jan/Feb) for realistic steady-state fixed bills
  const nextMonthDt = new Date(dt.getFullYear(), dt.getMonth() + 2, 1);
  const steadyMonthKey = `${nextMonthDt.getFullYear()}-${String(nextMonthDt.getMonth() + 1).padStart(2, "0")}`;

  const monthlyIncomeFloor = estimateMonthlyIncomeFloor(params.recurring, today);
  const monthlyFixedBills = estimateMonthlyFixedBills(params.recurring, params.debts, steadyMonthKey);
  const monthlyVariableBudget = Math.round((params.weeklyBudget * 52) / 12);

  const openDebts = params.debts.filter((d) => !d.closedAt && d.balance > 0.01);
  const linkedDebtIds = new Set(
    params.recurring.filter((r) => r.active && r.linkedDebtId).map((r) => r.linkedDebtId!),
  );
  const monthlyCardMinimums = openDebts
    .filter((d) => !linkedDebtIds.has(d.id))
    .reduce((s, d) => s + Number(d.minPayment || 0), 0);

  const monthlySurplusFloor = Math.max(
    0,
    Math.round((monthlyIncomeFloor - monthlyFixedBills - monthlyVariableBudget - monthlyCardMinimums) * 100) / 100,
  );

  const highAprDebts = openDebts
    .filter((d) => (d.apr ?? 0) >= 12)
    .sort((a, b) => (b.apr ?? 0) - (a.apr ?? 0));
  const zeroAprDebts = openDebts.filter((d) => (d.apr ?? 0) === 0 || d.apr == null);
  const lowAprDebts = openDebts.filter((d) => (d.apr ?? 0) > 0 && (d.apr ?? 0) < 12);

  const highAprCardTotal = Math.round(highAprDebts.reduce((s, d) => s + d.balance, 0) * 100) / 100;
  const monthlyCardInterestBurn = Math.round(
    highAprDebts.reduce((s, d) => s + (d.balance * ((d.apr ?? 0) / 100)) / 12, 0),
  );

  // Month-by-month simulation of Goals -> High APR cards -> 0% Debts
  const goalsSim = params.goals
    .filter((g) => g.target - g.saved > 0.01)
    .map((g) => ({
      id: g.id,
      name: g.name,
      remaining: Math.max(0, g.target - g.saved),
      doneMonth: 0,
    }));

  const cardsSim = highAprDebts.map((d, idx) => ({
    id: d.id,
    name: d.name,
    apr: d.apr ?? 25,
    min: Math.max(25, Number(d.minPayment ?? 35)),
    balance: d.balance + (idx === 0 ? (params.extraDebtBump ?? 0) : 0),
    doneMonth: 0,
  }));

  const zeroSim = zeroAprDebts
    .filter((d) => !linkedDebtIds.has(d.id)) // skip Cherry since it's already in fixed bills!
    .map((d) => ({
      id: d.id,
      name: d.name,
      remaining: d.balance,
      doneMonth: 0,
    }));

  // Apply available safe cash sweep immediately on month 0 (minus any hypothetical cash drag)
  let initialPool = Math.max(0, params.safeSweepToday - (params.extraCashDrag ?? 0));
  let cashDeficit = Math.max(0, (params.extraCashDrag ?? 0) - params.safeSweepToday);

  for (const g of goalsSim) {
    if (initialPool <= 0) break;
    const pay = Math.min(g.remaining, initialPool);
    g.remaining -= pay;
    initialPool -= pay;
    if (g.remaining <= 0.01) g.doneMonth = 0;
  }

  let month = 0;
  const MAX_M = 60;
  const activeSurplus = Math.max(150, monthlySurplusFloor); // safe minimum modeling floor

  while (
    month < MAX_M &&
    (goalsSim.some((g) => g.remaining > 0.01) ||
      cardsSim.some((c) => c.balance > 0.01) ||
      zeroSim.some((z) => z.remaining > 0.01))
  ) {
    month++;
    // Accrue monthly card interest
    for (const c of cardsSim) {
      if (c.balance > 0.01) {
        c.balance += (c.balance * (c.apr / 100)) / 12;
      }
    }

    let pool = activeSurplus;
    // Recover any one-time cash purchase deficit before attacking goals/cards
    if (cashDeficit > 0) {
      const recoup = Math.min(pool, cashDeficit);
      pool -= recoup;
      cashDeficit -= recoup;
    }

    // Pay minimums + roll freed minimums from paid-off cards into pool
    for (const c of cardsSim) {
      if (c.balance <= 0.01) {
        pool += c.min;
      } else {
        const pay = Math.min(c.balance, c.min);
        c.balance -= pay;
        if (pay < c.min) pool += c.min - pay;
        if (c.balance <= 0.01 && !c.doneMonth) c.doneMonth = month;
      }
    }

    // Priority 1: Active Savings Goals (Green Card!)
    for (const g of goalsSim) {
      if (g.remaining <= 0.01 || pool <= 0.01) continue;
      const pay = Math.min(g.remaining, pool);
      g.remaining -= pay;
      pool -= pay;
      if (g.remaining <= 0.01 && !g.doneMonth) g.doneMonth = month;
    }

    // Priority 2: Highest APR Credit Cards
    for (const c of cardsSim) {
      if (c.balance <= 0.01 || pool <= 0.01) continue;
      const pay = Math.min(c.balance, pool);
      c.balance -= pay;
      pool -= pay;
      if (c.balance <= 0.01 && !c.doneMonth) c.doneMonth = month;
    }

    // Priority 3: 0% Family Debts (Mom)
    for (const z of zeroSim) {
      if (z.remaining <= 0.01 || pool <= 0.01) continue;
      const pay = Math.min(z.remaining, pool);
      z.remaining -= pay;
      pool -= pay;
      if (z.remaining <= 0.01 && !z.doneMonth) z.doneMonth = month;
    }
  }

  const labelForOffset = (m: number) => {
    if (m === 0) return "Ready Now";
    const d = new Date(dt.getFullYear(), dt.getMonth() + m, 1);
    return d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
  };

  const milestones: MasterPlanMilestone[] = [];
  for (const g of goalsSim) {
    const orig = params.goals.find((x) => x.id === g.id)!;
    milestones.push({
      id: g.id,
      kind: "goal",
      name: g.name,
      remaining: Math.max(0, orig.target - orig.saved),
      estimatedDoneLabel: labelForOffset(g.doneMonth),
      monthsFromNow: g.doneMonth,
      note: g.doneMonth === 0 ? "Cash runway covers this now" : "Priority #1 before extra card sweeps",
    });
  }
  for (const c of cardsSim) {
    const orig = highAprDebts.find((x) => x.id === c.id)!;
    milestones.push({
      id: c.id,
      kind: "high_apr_debt",
      name: c.name,
      remaining: orig.balance,
      apr: orig.apr,
      estimatedDoneLabel: labelForOffset(c.doneMonth || MAX_M),
      monthsFromNow: c.doneMonth || MAX_M,
      note: `${orig.apr}% APR — highest interest first`,
    });
  }
  for (const z of zeroSim) {
    const orig = zeroAprDebts.find((x) => x.id === z.id)!;
    milestones.push({
      id: z.id,
      kind: "zero_apr_debt",
      name: z.name,
      remaining: orig.balance,
      apr: 0,
      estimatedDoneLabel: labelForOffset(z.doneMonth || MAX_M),
      monthsFromNow: z.doneMonth || MAX_M,
      note: "0% flexible — clear right after cards",
    });
  }
  for (const l of lowAprDebts) {
    milestones.push({
      id: l.id,
      kind: "low_apr_debt",
      name: l.name,
      remaining: l.balance,
      apr: l.apr,
      estimatedDoneLabel: "Autopilot min",
      monthsFromNow: 48,
      note: `${l.apr ?? 8}% APR — pay $${Math.round(l.minPayment ?? 0)}/mo min until cards are $0`,
    });
  }

  const highAprMonths = cardsSim.reduce((mx, c) => Math.max(mx, c.doneMonth), 0);
  const highAprDebtFreeLabel =
    cardsSim.length === 0 ? "Debt-Free Now" : labelForOffset(highAprMonths || MAX_M);

  return {
    monthlyIncomeFloor,
    monthlyFixedBills,
    monthlyVariableBudget,
    monthlyCardMinimums,
    monthlySurplusFloor,
    highAprCardTotal,
    monthlyCardInterestBurn,
    highAprDebtFreeLabel,
    highAprMonths,
    milestones,
  };
}

// ── "Can I Buy This Today?" Deterministic What-If Engine ──────────────────────

export type WhatIfVerdict = "safe" | "tight" | "breaks_bills";

export interface PurchaseWhatIfResult {
  verdict: WhatIfVerdict;
  headline: string;
  explanation: string;
  weekRemainingBefore: number;
  weekRemainingAfter: number;
  lowestCashBefore: number;
  lowestCashAfter: number;
  lowestCashDateLabel: string;
  lowestCashReason: string;
  planDelayDays: number;
  extraCardInterest: number;
  debtFreeBefore: string;
  debtFreeAfter: string;
}

export function evaluatePurchaseWhatIf(params: {
  amount: number;
  method: "cash" | "credit";
  bucket: "variable" | "onetime";
  safeSpend: SafeSpendState;
  accounts: Account[];
  transactions: Transaction[];
  recurring: Recurring[];
  debts: Debt[];
  goals: SavingsGoal[];
  todayStr?: string;
}): PurchaseWhatIfResult {
  const amt = Math.max(0, Number(params.amount || 0));
  const { safeSpend } = params;

  const weekRemainingBefore = safeSpend.weekRemaining;
  const weekRemainingAfter =
    params.bucket === "variable"
      ? Math.round((weekRemainingBefore - amt) * 100) / 100
      : weekRemainingBefore;

  // How much EXTRA unbudgeted cash leaves checking compared to baseline runway?
  // For a variable cash buy INSIDE remaining weekly budget, runway already projected spending `weekRemaining`,
  // so only the OVERAGE beyond `max(0, weekRemaining)` reduces the 35-day cash floor!
  // For a one-time cash buy (outside weekly budget), the FULL `amt` reduces the 35-day cash floor!
  let extraRunwayOutflow = 0;
  if (params.method === "cash") {
    if (params.bucket === "onetime") {
      extraRunwayOutflow = amt;
    } else {
      const coveredByBudget = Math.max(0, Math.min(amt, Math.max(0, weekRemainingBefore)));
      extraRunwayOutflow = Math.max(0, amt - coveredByBudget);
    }
  }

  const runwayAfter =
    extraRunwayOutflow > 0
      ? simulateCashRunway({
          accounts: params.accounts,
          transactions: params.transactions,
          recurring: params.recurring,
          debts: params.debts,
          weeklyBudget: safeSpend.weekBudget,
          weekRemaining: safeSpend.weekRemaining,
          daysLeftInWeek: safeSpend.daysLeftInWeek,
          todayStr: params.todayStr,
          extraOutflowToday: extraRunwayOutflow,
        })
      : safeSpend.runway;

  const baselinePlan = computeMasterPlan({
    recurring: params.recurring,
    debts: params.debts,
    goals: params.goals,
    weeklyBudget: safeSpend.weekBudget,
    safeSweepToday: safeSpend.runway.safeSweepToday,
    todayStr: params.todayStr,
  });

  const afterPlan = computeMasterPlan({
    recurring: params.recurring,
    debts: params.debts,
    goals: params.goals,
    weeklyBudget: safeSpend.weekBudget,
    safeSweepToday: safeSpend.runway.safeSweepToday,
    todayStr: params.todayStr,
    extraDebtBump: params.method === "credit" ? amt : 0,
    extraCashDrag: params.method === "cash" ? extraRunwayOutflow : 0,
  });

  // Compute exact delay in days (smooth proportional estimate based on daily surplus firepower)
  const monthlyFire = Math.max(250, baselinePlan.monthlySurplusFloor);
  const effectiveDrag = params.method === "credit" ? amt : extraRunwayOutflow;
  const planDelayDays = effectiveDrag > 0 ? Math.max(1, Math.round((effectiveDrag / monthlyFire) * 30)) : 0;

  // Estimate extra interest if swiped onto highest-APR credit card (~27.49%)
  const topApr = Math.max(
    20,
    ...params.debts.filter((d) => !d.closedAt && d.balance > 0).map((d) => d.apr ?? 0),
  );
  const extraCardInterest =
    params.method === "credit"
      ? Math.round(amt * (topApr / 100) * (Math.max(1, afterPlan.highAprMonths) / 12))
      : 0;

  const lowestBefore = safeSpend.runway.lowestPoint.balance;
  const lowestAfter = runwayAfter.lowestPoint.balance;

  let verdict: WhatIfVerdict = "safe";
  let headline = "Safe — stays on your plan";
  let explanation =
    params.bucket === "variable"
      ? "Fits inside this week’s budget and keeps every upcoming bill covered."
      : "Covered by your cash cushion without risking rent or bills.";

  if (params.method === "cash" && lowestAfter < 0) {
    verdict = "breaks_bills";
    headline = "Breaks upcoming bills";
    explanation = `Pushes checking to -$${Math.abs(Math.round(lowestAfter)).toLocaleString()} on ${runwayAfter.lowestPoint.label} (${runwayAfter.lowestPoint.reason}). Wait until after payday or shrink the amount.`;
  } else if (params.method === "credit") {
    verdict = "tight";
    headline = `Adds ~${topApr.toFixed(1)}% card interest`;
    explanation = `Because the card carries a balance, this starts accruing daily interest immediately (~$${extraCardInterest} extra interest) and pushes debt-free back by ~${planDelayDays} days.`;
  } else if (lowestAfter < 400) {
    verdict = "tight";
    headline = "Tight cash squeeze ahead";
    explanation = `Leaves only $${Math.round(lowestAfter).toLocaleString()} on ${runwayAfter.lowestPoint.label} (${runwayAfter.lowestPoint.reason}) and delays goals/cards by ~${planDelayDays} days.`;
  } else if (params.bucket === "variable" && weekRemainingAfter < 0) {
    verdict = "tight";
    headline = `Over this week’s budget by $${Math.abs(Math.round(weekRemainingAfter))}`;
    explanation = `Bills stay safe ($${Math.round(lowestAfter).toLocaleString()} low point), but this slows your card payoff by ~${planDelayDays} days unless you trim next week.`;
  } else if (params.bucket === "onetime" && planDelayDays > 0) {
    verdict = "tight";
    headline = `Affordable, slows plan by ~${planDelayDays}d`;
    explanation = `Rent and bills stay safe ($${Math.round(lowestAfter).toLocaleString()} low point on ${runwayAfter.lowestPoint.label}), while shifting your next debt/goal milestone back ~${planDelayDays} days.`;
  }

  return {
    verdict,
    headline,
    explanation,
    weekRemainingBefore,
    weekRemainingAfter,
    lowestCashBefore: lowestBefore,
    lowestCashAfter: lowestAfter,
    lowestCashDateLabel: runwayAfter.lowestPoint.label,
    lowestCashReason: runwayAfter.lowestPoint.reason,
    planDelayDays,
    extraCardInterest,
    debtFreeBefore: baselinePlan.highAprDebtFreeLabel,
    debtFreeAfter: afterPlan.highAprDebtFreeLabel,
  };
}
