export type Owner = "Joint" | "Gino" | "Xinyan";
export type OwnerLens = "All" | Owner;
export type AppLang = "en" | "zh";
export type TabId = "home" | "spending" | "goals" | "greencard" | "banks";

export type TxnType = "income" | "expense";

export type AppliesToKind =
  | "bill"
  | "debt"
  | "income"
  | "goal"
  | "transfer"
  | "setaside"
  | "reconcile";

export interface AppliesTo {
  kind: AppliesToKind;
  recurringId?: string;
  debtId?: string;
  goalId?: string;
  monthKey?: string;
  day?: number;
  appliedAmount?: number;
  settled?: boolean;
  reason?: "excluded" | "reimbursable";
  settledByTxnId?: string;
  settledAt?: string;
  note?: string;
}

export interface TxnSplit {
  categoryId: string;
  amount: number;
}

export interface CategoryDef {
  id: string;
  name: string;
  nameZh: string;
  icon: string;
  color: string;
  kind: "expense" | "income" | "special";
  outsideBudget?: boolean;
  defaultBudget?: number;
}

export interface Account {
  id: string;
  name: string;
  owner: Owner;
  last4?: string;
  type: string; // "checking" | "savings" | "credit" | "investment" | "loan" | "cash"
  balance: number; // spendable balance for checking/savings; amount owed for credit cards
  sortOrder: number;
  connectionId?: string;
  providerAccountId?: string;
  pendingHold?: number;
  balanceSyncedAt?: string;
  createdAt: string;
}

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD (timezone-safe local calendar date)
  amount: number; // always positive; sign determined by `type`
  type: TxnType;
  categoryId: string;
  description: string;
  rawDescription?: string;
  account?: string;
  accountId?: string;
  appliesTo?: AppliesTo;
  flowOverride?: "earned" | "spent" | "moved" | "repaid" | "returned";
  splits?: TxnSplit[];
  pending?: boolean;
  provider?: string;
  recordOnly?: boolean;
  needsReview?: boolean;
  userCategorized?: boolean;
  createdAt: string;
}

export interface Debt {
  id: string;
  name: string;
  balance: number;
  originalBalance: number;
  apr?: number;
  minPayment?: number;
  color: string;
  providerAccountId?: string;
  trackPattern?: string;
  trackedBaseline?: number;
  trackedSince?: string;
  closedAt?: string;
  createdAt: string;
}

export interface SavingsGoal {
  id: string;
  name: string;
  saved: number;
  target: number;
  icon: string;
  color: string;
  createdAt: string;
}

/**
 * Rich FinAnts metadata stored cleanly in browser/prefs (additive without mutating DB schema).
 */
export interface GoalMeta {
  targetDate?: string; // YYYY-MM-DD
  monthlyTarget?: number;
  owner?: Owner;
  linkedAccountId?: string;
  note?: string;
}

export type RecurringDirection = "in" | "out" | "transfer";
export type Cadence =
  | "weekly"
  | "biweekly"
  | "semimonthly"
  | "monthly"
  | "quarterly"
  | "semiannual"
  | "yearly";

export interface Recurring {
  id: string;
  name: string;
  amount: number;
  direction: RecurringDirection;
  cadence: Cadence;
  categoryId?: string;
  accountId?: string;
  toAccountId?: string;
  owner?: string;
  active: boolean;
  variable?: boolean;
  note?: string;
  dueDays?: number[];
  anchorDate?: string;
  startsOn?: string;
  endsOn?: string;
  knownAmount?: number;
  linkedDebtId?: string;
  createdAt: string;
}

export interface BankConnection {
  id: string;
  owner: string;
  provider: string;
  institution?: string;
  itemId?: string;
  status: "ok" | "stale" | "needs_reauth" | "error" | string;
  lastSyncAt?: string;
  lastError?: string;
  consecutiveFailures: number;
  createdAt: string;
}

export interface PendingPreview {
  id: string;
  connectionId?: string;
  accountId?: string;
  date?: string;
  amount: number;
  description?: string;
  categoryId?: string;
  owner?: string;
}

export interface MerchantRule {
  id: string;
  pattern: string;
  kind: "variable" | "skip" | "bill";
  categoryId?: string;
  billName?: string;
  createdAt: string;
}

export interface WeekPlan {
  id: string;
  weekStart: string; // YYYY-MM-DD (Sunday)
  lines: Record<string, number>; // groceries | household | dining | gas | pets | misc
  setBy?: string;
}

export type GreenCardPhase = "step1_i130" | "step2_aos" | "step2_i864" | "post_filing";

export interface GreenCardItem {
  id: string;
  phase: GreenCardPhase;
  title: string;
  titleZh?: string;
  detail?: string;
  detailZh?: string;
  urgent: boolean;
  done: boolean;
  owner: "Gino" | "Xinyan" | "Both";
  fee: number;
  edition?: string;
  fileHint?: string;
  sortOrder: number;
  completedAt?: string;
  updatedAt: string;
}

export interface FinAntsData {
  accounts: Account[];
  transactions: Transaction[];
  debts: Debt[];
  goals: SavingsGoal[];
  recurring: Recurring[];
  connections: BankConnection[];
  pendingPreviews: PendingPreview[];
  merchantRules: MerchantRule[];
  weekPlans: WeekPlan[];
  greenCardItems: GreenCardItem[];
}

export interface FinAntsPrefs {
  budgets: Record<string, number>; // categoryId -> monthly budget ($)
  goalMeta: Record<string, GoalMeta>; // goalId -> FinAnts extras (targetDate, monthlyTarget, owner, note)
  txnNotes: Record<string, string>; // txnId -> household note
  lang: AppLang;
  deviceOwner: Owner;
}
