import { currentMonthKey, shiftMonthKey } from "./financeMath";
import type { FinAntsData, GoalMeta } from "./types";

/**
 * Realistic preview household dataset used ONLY until you sign in to your live
 * Supabase vault. Zero real credentials, zero risk of mixing with real tables.
 */
export function buildDemoDataset(): {
  data: FinAntsData;
  goalMeta: Record<string, GoalMeta>;
} {
  const m0 = currentMonthKey();
  const m1 = shiftMonthKey(m0, -1);
  const m2 = shiftMonthKey(m0, -2);
  const m3 = shiftMonthKey(m0, -3);
  const m4 = shiftMonthKey(m0, -4);
  const m5 = shiftMonthKey(m0, -5);
  const nowIso = new Date().toISOString();

  const accounts: FinAntsData["accounts"] = [
    {
      id: "demo-acc-joint-chk",
      name: "BofA Joint Checking",
      owner: "Joint",
      last4: "4812",
      type: "checking",
      balance: 3842.5,
      sortOrder: 1,
      connectionId: "demo-conn-bofa",
      providerAccountId: "plaid-demo-bofa-1",
      pendingHold: 64.2,
      balanceSyncedAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: "demo-acc-joint-sav",
      name: "Ally High-Yield Savings",
      owner: "Joint",
      last4: "9024",
      type: "savings",
      balance: 6450.0,
      sortOrder: 2,
      connectionId: "demo-conn-ally",
      providerAccountId: "plaid-demo-ally-1",
      balanceSyncedAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: "demo-acc-gino-chk",
      name: "Gino Checking",
      owner: "Gino",
      last4: "1190",
      type: "checking",
      balance: 1428.75,
      sortOrder: 3,
      connectionId: "demo-conn-bofa",
      providerAccountId: "plaid-demo-bofa-2",
      balanceSyncedAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: "demo-acc-xinyan-chk",
      name: "Xinyan Checking",
      owner: "Xinyan",
      last4: "7341",
      type: "checking",
      balance: 1895.4,
      sortOrder: 4,
      connectionId: "demo-conn-chase",
      providerAccountId: "plaid-demo-chase-1",
      balanceSyncedAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: "demo-acc-chase-cc",
      name: "Chase Sapphire Preferred",
      owner: "Joint",
      last4: "6608",
      type: "credit",
      balance: 1245.8,
      sortOrder: 5,
      connectionId: "demo-conn-chase",
      providerAccountId: "plaid-demo-chase-2",
      balanceSyncedAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: "demo-acc-amex-cc",
      name: "Amex Blue Cash Everyday",
      owner: "Gino",
      last4: "3004",
      type: "credit",
      balance: 680.4,
      sortOrder: 6,
      connectionId: "demo-conn-amex",
      providerAccountId: "plaid-demo-amex-1",
      balanceSyncedAt: nowIso,
      createdAt: nowIso,
    },
  ];

  const connections: FinAntsData["connections"] = [
    {
      id: "demo-conn-bofa",
      owner: "Joint",
      provider: "plaid",
      institution: "Bank of America",
      status: "ok",
      lastSyncAt: new Date(Date.now() - 1000 * 60 * 24).toISOString(),
      consecutiveFailures: 0,
      createdAt: nowIso,
    },
    {
      id: "demo-conn-chase",
      owner: "Xinyan",
      provider: "plaid",
      institution: "Chase",
      status: "ok",
      lastSyncAt: new Date(Date.now() - 1000 * 60 * 48).toISOString(),
      consecutiveFailures: 0,
      createdAt: nowIso,
    },
    {
      id: "demo-conn-ally",
      owner: "Joint",
      provider: "plaid",
      institution: "Ally Bank",
      status: "ok",
      lastSyncAt: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
      consecutiveFailures: 0,
      createdAt: nowIso,
    },
    {
      id: "demo-conn-amex",
      owner: "Gino",
      provider: "plaid",
      institution: "American Express",
      status: "needs_reauth",
      lastSyncAt: new Date(Date.now() - 1000 * 60 * 60 * 38).toISOString(),
      lastError: "ITEM_LOGIN_REQUIRED: 2FA verification expired",
      consecutiveFailures: 1,
      createdAt: nowIso,
    },
  ];

  const debts: FinAntsData["debts"] = [
    {
      id: "demo-debt-sapphire",
      name: "Chase Sapphire Balance",
      balance: 1245.8,
      originalBalance: 2950,
      apr: 21.49,
      minPayment: 45,
      color: "#ef4444",
      providerAccountId: "plaid-demo-chase-2",
      createdAt: nowIso,
    },
    {
      id: "demo-debt-amex",
      name: "Amex Blue Cash",
      balance: 680.4,
      originalBalance: 1600,
      apr: 19.99,
      minPayment: 35,
      color: "#f97316",
      providerAccountId: "plaid-demo-amex-1",
      createdAt: nowIso,
    },
    {
      id: "demo-debt-civic",
      name: "2012 Honda Civic Loan",
      balance: 6940.0,
      originalBalance: 7168.4,
      apr: 11.9,
      minPayment: 232.67,
      color: "#0284c7",
      createdAt: nowIso,
    },
    {
      id: "demo-debt-closed",
      name: "Apple Card (Paid Off!)",
      balance: 0,
      originalBalance: 1120,
      apr: 0,
      minPayment: 0,
      color: "#10b981",
      closedAt: `${m1}-14`,
      createdAt: nowIso,
    },
  ];

  const goals: FinAntsData["goals"] = [
    {
      id: "demo-goal-emergency",
      name: "6-Month Emergency Cushion",
      saved: 6450,
      target: 10000,
      icon: "shield",
      color: "#0f766e",
      createdAt: nowIso,
    },
    {
      id: "demo-goal-filing",
      name: "Immigration Filing Fund",
      saved: 2450,
      target: 3005,
      icon: "file-check",
      color: "#2563eb",
      createdAt: nowIso,
    },
    {
      id: "demo-goal-travel",
      name: "China & Japan Family Trip",
      saved: 1380,
      target: 4500,
      icon: "plane",
      color: "#d97706",
      createdAt: nowIso,
    },
  ];

  const goalMeta: Record<string, GoalMeta> = {
    "demo-goal-emergency": {
      targetDate: shiftMonthKey(m0, 9) + "-01",
      monthlyTarget: 400,
      owner: "Joint",
      linkedAccountId: "demo-acc-joint-sav",
      note: "Auto-synced with Ally High-Yield Savings",
    },
    "demo-goal-filing": {
      targetDate: shiftMonthKey(m0, 2) + "-15",
      monthlyTarget: 300,
      owner: "Joint",
      note: "I-130 / I-485 / I-765 filing reserve",
    },
    "demo-goal-travel": {
      targetDate: shiftMonthKey(m0, 11) + "-01",
      monthlyTarget: 300,
      owner: "Joint",
      note: "Flights + hotels after semester wraps",
    },
  };

  const recurring: FinAntsData["recurring"] = [
    {
      id: "demo-rec-gino-pay",
      name: "Gino Paycheck (Floor)",
      amount: 1400,
      direction: "in",
      cadence: "semimonthly",
      categoryId: "salary",
      accountId: "demo-acc-gino-chk",
      owner: "Gino",
      active: true,
      dueDays: [15, 30],
      createdAt: nowIso,
    },
    {
      id: "demo-rec-xinyan-pay",
      name: "Xinyan ASU Stipend",
      amount: 1187.42,
      direction: "in",
      cadence: "biweekly",
      categoryId: "salary",
      accountId: "demo-acc-xinyan-chk",
      owner: "Xinyan",
      active: true,
      dueDays: [7, 21],
      createdAt: nowIso,
    },
    {
      id: "demo-rec-rent",
      name: "Apartment Rent",
      amount: 1732.16,
      direction: "out",
      cadence: "monthly",
      categoryId: "housing",
      accountId: "demo-acc-joint-chk",
      owner: "Joint",
      active: true,
      dueDays: [1],
      createdAt: nowIso,
    },
    {
      id: "demo-rec-civic",
      name: "Civic Car Payment",
      amount: 232.67,
      direction: "out",
      cadence: "monthly",
      categoryId: "bills",
      accountId: "demo-acc-joint-chk",
      owner: "Joint",
      active: true,
      dueDays: [28],
      linkedDebtId: "demo-debt-civic",
      createdAt: nowIso,
    },
    {
      id: "demo-rec-geico",
      name: "GEICO Auto Insurance",
      amount: 290.59,
      direction: "out",
      cadence: "monthly",
      categoryId: "bills",
      accountId: "demo-acc-joint-chk",
      owner: "Joint",
      active: true,
      dueDays: [18],
      createdAt: nowIso,
    },
    {
      id: "demo-rec-srp",
      name: "SRP Electric",
      amount: 108,
      knownAmount: 98,
      direction: "out",
      cadence: "monthly",
      categoryId: "utilities",
      accountId: "demo-acc-joint-chk",
      owner: "Joint",
      active: true,
      variable: true,
      dueDays: [12],
      createdAt: nowIso,
    },
    {
      id: "demo-rec-verizon",
      name: "Verizon Wireless & Fiber",
      amount: 93,
      direction: "out",
      cadence: "monthly",
      categoryId: "utilities",
      accountId: "demo-acc-joint-chk",
      owner: "Joint",
      active: true,
      dueDays: [24],
      createdAt: nowIso,
    },
    {
      id: "demo-rec-spotify",
      name: "Spotify Duo & iCloud+",
      amount: 26.98,
      direction: "out",
      cadence: "monthly",
      categoryId: "subscriptions",
      accountId: "demo-acc-chase-cc",
      owner: "Joint",
      active: true,
      dueDays: [19],
      createdAt: nowIso,
    },
  ];

  let seq = 1;
  const tx = (
    month: string,
    day: number,
    amount: number,
    type: "income" | "expense",
    categoryId: string,
    description: string,
    accountId: string,
    extras: Partial<FinAntsData["transactions"][number]> = {},
  ): FinAntsData["transactions"][number] => ({
    id: `demo-txn-${seq++}`,
    date: `${month}-${String(day).padStart(2, "0")}`,
    amount,
    type,
    categoryId,
    description,
    rawDescription: extras.rawDescription ?? `${description.toUpperCase()} PHOENIX AZ`,
    accountId,
    provider: "plaid",
    createdAt: nowIso,
    ...extras,
  });

  const transactions: FinAntsData["transactions"] = [
    // Current month (m0)
    tx(m0, 1, 1732.16, "expense", "housing", "Apartment Rent", "demo-acc-joint-chk", {
      appliesTo: { kind: "bill", recurringId: "demo-rec-rent", monthKey: m0 },
    }),
    tx(m0, 2, 148.62, "expense", "groceries", "Trader Joe's", "demo-acc-chase-cc"),
    tx(m0, 3, 46.8, "expense", "transport", "QT Fuel Station", "demo-acc-amex-cc", {
      rawDescription: "QUIKTRIP 0412 FUEL PUMP #6 TEMPE AZ",
    }),
    tx(m0, 4, 34.5, "expense", "dining", "Ramen Kagawa", "demo-acc-chase-cc"),
    tx(m0, 5, 1187.42, "income", "salary", "ASU Payroll Direct Deposit", "demo-acc-xinyan-chk"),
    tx(m0, 6, 86.25, "expense", "groceries", "H Mart Mesa", "demo-acc-xinyan-chk"),
    tx(m0, 7, 16.4, "expense", "dining", "Dutch Bros Coffee", "demo-acc-gino-chk"),
    tx(m0, 8, 62.19, "expense", "shopping", "Target Household Run", "demo-acc-chase-cc", {
      splits: [
        { categoryId: "shopping", amount: 39.19 },
        { categoryId: "groceries", amount: 23.0 },
      ],
    }),
    tx(m0, 9, 450.0, "expense", "bills", "Chase Card Autopay", "demo-acc-joint-chk", {
      appliesTo: { kind: "transfer" },
      rawDescription: "CHASE CREDIT CRD AUTOPAY PAYMENT THANK YOU",
    }),
    tx(m0, 10, 129.4, "expense", "groceries", "Costco Wholesale", "demo-acc-chase-cc"),
    tx(m0, 11, 98.0, "expense", "utilities", "SRP Electric", "demo-acc-joint-chk", {
      appliesTo: { kind: "bill", recurringId: "demo-rec-srp", monthKey: m0 },
    }),
    tx(m0, 12, 54.0, "expense", "entertainment", "Harkins Date Night", "demo-acc-gino-chk"),
    tx(m0, 13, 38.9, "expense", "transport", "Fry's Fuel Center", "demo-acc-amex-cc", {
      rawDescription: "FRYS FUEL CTR #0064 TEMPE AZ",
      needsReview: true,
    }),
    tx(m0, 14, 42.15, "expense", "pets", "Chewy Pet Supplies", "demo-acc-chase-cc"),
    tx(m0, 14, 64.2, "expense", "dining", "Pending: Postino WineCafe", "demo-acc-joint-chk", {
      pending: true,
    }),
    tx(m0, 15, 1685.0, "income", "salary", "Treasure of Tech Payroll", "demo-acc-gino-chk"),
    tx(m0, 15, 320.0, "income", "freelance", "Knotted Studios LLC", "demo-acc-gino-chk"),
    tx(m0, 15, 1187.42, "income", "salary", "ASU Payroll Direct Deposit", "demo-acc-xinyan-chk"),
  ];

  // Historical 5 months (m1..m5) for crisp multi-month trend & month switching
  const histMonths = [
    { m: m1, gPay: 3120, xPay: 2374.84, groc: 525, dine: 235, gas: 195, shop: 185, bills: 616, util: 205, fun: 120 },
    { m: m2, gPay: 2960, xPay: 2374.84, groc: 498, dine: 268, gas: 210, shop: 215, bills: 616, util: 224, fun: 145 },
    { m: m3, gPay: 3250, xPay: 3562.26, groc: 540, dine: 215, gas: 188, shop: 165, bills: 585, util: 252, fun: 110 },
    { m: m4, gPay: 2890, xPay: 2374.84, groc: 512, dine: 290, gas: 202, shop: 240, bills: 540, util: 278, fun: 160 },
    { m: m5, gPay: 3040, xPay: 2374.84, groc: 485, dine: 220, gas: 175, shop: 155, bills: 540, util: 260, fun: 95 },
  ];

  for (const h of histMonths) {
    transactions.push(
      tx(h.m, 1, 1732.16, "expense", "housing", "Apartment Rent", "demo-acc-joint-chk"),
      tx(h.m, 6, h.xPay / 2, "income", "salary", "ASU Payroll Direct Deposit", "demo-acc-xinyan-chk"),
      tx(h.m, 15, h.gPay / 2, "income", "salary", "Treasure of Tech Payroll", "demo-acc-gino-chk"),
      tx(h.m, 20, h.xPay / 2, "income", "salary", "ASU Payroll Direct Deposit", "demo-acc-xinyan-chk"),
      tx(h.m, 28, h.gPay / 2, "income", "salary", "Treasure of Tech Payroll", "demo-acc-gino-chk"),
      tx(h.m, 8, h.groc * 0.55, "expense", "groceries", "Trader Joe's & H Mart", "demo-acc-chase-cc"),
      tx(h.m, 21, h.groc * 0.45, "expense", "groceries", "Costco Wholesale", "demo-acc-chase-cc"),
      tx(h.m, 11, h.dine, "expense", "dining", "Restaurants & Coffee", "demo-acc-chase-cc"),
      tx(h.m, 14, h.gas, "expense", "transport", "Fuel & Parking", "demo-acc-amex-cc"),
      tx(h.m, 16, h.shop, "expense", "shopping", "Target & Amazon", "demo-acc-gino-chk"),
      tx(h.m, 18, h.bills, "expense", "bills", "Car Payment & GEICO", "demo-acc-joint-chk"),
      tx(h.m, 22, h.util, "expense", "utilities", "SRP Electric & Verizon", "demo-acc-joint-chk"),
      tx(h.m, 24, h.fun, "expense", "entertainment", "Date Nights & Outings", "demo-acc-xinyan-chk"),
      tx(h.m, 25, 26.98, "expense", "subscriptions", "Spotify Duo & iCloud+", "demo-acc-chase-cc"),
    );
  }

  transactions.sort((a, b) => b.date.localeCompare(a.date));

  const merchantRules: FinAntsData["merchantRules"] = [
    { id: "demo-rule-1", pattern: "TRADER JOE", kind: "variable", categoryId: "groceries", createdAt: nowIso },
    { id: "demo-rule-2", pattern: "FRYS FUEL", kind: "variable", categoryId: "transport", createdAt: nowIso },
    { id: "demo-rule-3", pattern: "H MART", kind: "variable", categoryId: "groceries", createdAt: nowIso },
  ];

  return {
    data: {
      accounts,
      transactions,
      debts,
      goals,
      recurring,
      connections,
      pendingPreviews: [],
      merchantRules,
      weekPlans: [
        {
          id: "demo-week-1",
          weekStart: "2026-12-13",
          lines: { groceries: 140, household: 50, dining: 46, gas: 46, pets: 28, misc: 36 },
          setBy: "gino",
        },
      ],
      greenCardItems: [
        {
          id: "demo-gc-1",
          phase: "step1_i130",
          title: "Marriage Certificate & Joint Proof (Lease, Bank, Car)",
          titleZh: "结婚证与联名婚姻证明",
          detail: "Verified clean PDFs ready to upload to my.uscis.gov.",
          urgent: false,
          done: true,
          owner: "Both",
          fee: 0,
          sortOrder: 10,
          updatedAt: nowIso,
        },
        {
          id: "demo-gc-2",
          phase: "step1_i130",
          title: "Submit Form I-130 Online ($625) & Save Receipt Notice",
          titleZh: "在线提交 I-130（$625）并保存收据",
          detail: "File online via Pay.gov (saves $50 vs paper).",
          urgent: false,
          done: false,
          owner: "Gino",
          fee: 625,
          edition: "Online",
          sortOrder: 20,
          updatedAt: nowIso,
        },
        {
          id: "demo-gc-3",
          phase: "step2_aos",
          title: "Complete Form I-485 ($1,440) + Form I-765 Work Permit ($260)",
          titleZh: "填写 I-485（$1,440）与 I-765 工卡（$260）",
          detail: "Mail with two separate Form G-1650 ACH forms.",
          urgent: false,
          done: false,
          owner: "Xinyan",
          fee: 1700,
          edition: "09/18/26",
          sortOrder: 30,
          updatedAt: nowIso,
        },
      ],
    },
    goalMeta,
  };
}
