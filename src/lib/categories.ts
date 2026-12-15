import type { CategoryDef } from "./types";

/**
 * Matches all existing Homebase Supabase category_id slugs so zero historical
 * transactions break, while presenting clean modern labels & bilingual zh names.
 */
export const CATEGORIES: CategoryDef[] = [
  // Core budgeted household spending (tuned to real Gino & Xinyan plan: $1,500/mo variable + real fixed bills)
  { id: "groceries", name: "Groceries", nameZh: "买菜日杂", icon: "shopping-cart", color: "#10b981", kind: "expense", defaultBudget: 600 },
  { id: "dining", name: "Dining & Coffee", nameZh: "外食咖啡", icon: "utensils", color: "#f97316", kind: "expense", defaultBudget: 200 },
  { id: "transport", name: "Gas & Transit", nameZh: "加油出行", icon: "fuel", color: "#0ea5e9", kind: "expense", defaultBudget: 200 },
  { id: "housing", name: "Housing & Rent", nameZh: "房租住房", icon: "home", color: "#4f46e5", kind: "expense", defaultBudget: 1732 },
  { id: "utilities", name: "Utilities & Internet", nameZh: "水电网费", icon: "zap", color: "#eab308", kind: "expense", defaultBudget: 230 },
  { id: "shopping", name: "Household & Care", nameZh: "居家日用", icon: "shopping-bag", color: "#ec4899", kind: "expense", defaultBudget: 220 },
  { id: "subscriptions", name: "Subscriptions", nameZh: "订阅会员", icon: "repeat", color: "#8b5cf6", kind: "expense", defaultBudget: 240 },
  { id: "entertainment", name: "Fun & Date Night", nameZh: "娱乐约会", icon: "sparkles", color: "#a855f7", kind: "expense", defaultBudget: 80 },
  { id: "pets", name: "Pets", nameZh: "宠物", icon: "paw-print", color: "#f472b6", kind: "expense", defaultBudget: 120 },
  { id: "kids", name: "Family", nameZh: "家庭", icon: "users", color: "#db2777", kind: "expense", defaultBudget: 0 },
  { id: "travel", name: "Travel", nameZh: "旅行", icon: "plane", color: "#06b6d4", kind: "expense", defaultBudget: 0 },
  { id: "education", name: "Education", nameZh: "教育学费", icon: "graduation-cap", color: "#65a30d", kind: "expense", defaultBudget: 0 },
  { id: "bills", name: "Bills & Fixed", nameZh: "固定账单", icon: "receipt", color: "#0284c7", kind: "expense", defaultBudget: 465 },
  { id: "other", name: "Other Spending", nameZh: "其他消费", icon: "tag", color: "#64748b", kind: "expense", defaultBudget: 80 },

  // Special carve-out categories (visible in spending analysis, flagged clearly)
  { id: "car", name: "Car Ownership", nameZh: "养车维修", icon: "car", color: "#ca8a04", kind: "special", outsideBudget: true },
  { id: "electronics", name: "Electronics & Gear", nameZh: "电子设备", icon: "monitor", color: "#6366f1", kind: "special", outsideBudget: true },
  { id: "interest", name: "Interest & Fees", nameZh: "利息手续费", icon: "percent", color: "#e11d48", kind: "special", outsideBudget: true },

  // Income
  { id: "salary", name: "Paychecks", nameZh: "工资收入", icon: "wallet", color: "#059669", kind: "income" },
  { id: "freelance", name: "Side & Business", nameZh: "副业收入", icon: "briefcase", color: "#0d9488", kind: "income" },
  { id: "gift", name: "Gifts", nameZh: "礼金红包", icon: "gift", color: "#22c55e", kind: "income" },
  { id: "refund", name: "Refunds", nameZh: "退款返现", icon: "rotate-ccw", color: "#84cc16", kind: "income" },
  { id: "other-income", name: "Other Income", nameZh: "其他收入", icon: "plus-circle", color: "#34d399", kind: "income" },
];

const CATEGORY_MAP = new Map<string, CategoryDef>(CATEGORIES.map((c) => [c.id, c]));

export function getCategory(id: string | undefined | null): CategoryDef {
  if (!id) return CATEGORY_MAP.get("other")!;
  return CATEGORY_MAP.get(id) ?? CATEGORY_MAP.get("other")!;
}

export function getExpenseCategories(): CategoryDef[] {
  return CATEGORIES.filter((c) => c.kind === "expense" || c.kind === "special");
}

export function getIncomeCategories(): CategoryDef[] {
  return CATEGORIES.filter((c) => c.kind === "income");
}

export function getDefaultBudgets(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of CATEGORIES) {
    if (c.kind === "expense" && c.defaultBudget && c.defaultBudget > 0) {
      out[c.id] = c.defaultBudget;
    }
  }
  return out;
}

/**
 * Clean heuristic categorizer for CSV imports & quick manual entries.
 */
export function guessCategory(
  description: string,
  type: "income" | "expense",
  learnedRules: { pattern: string; kind: string; categoryId?: string }[] = [],
): { categoryId: string; isTransfer: boolean } {
  const upper = description.toUpperCase();

  // Check household learned rules first
  for (const r of learnedRules) {
    if (!r.pattern) continue;
    if (upper.includes(r.pattern.toUpperCase())) {
      if (r.kind === "skip") return { categoryId: "other", isTransfer: true };
      if (r.categoryId) return { categoryId: r.categoryId, isTransfer: false };
    }
  }

  // Transfer & card-payment guard
  if (
    /PAYMENT\s+THANK\s+YOU|ONLINE\s+TRANSFER|TRANSFER\s+(TO|FROM)|AUTOPAY\s+PAYMENT|CARD\s+SERVICES|EPAYMENT|ZELLE\s+TRANSFER\s+SELF/.test(
      upper,
    )
  ) {
    return { categoryId: "bills", isTransfer: true };
  }

  if (type === "income") {
    if (/PAYROLL|DIRECT\s+DEP|ASU|TREASURE\s+OF\s+TECH|GUSTO|ADP|SALARY/.test(upper)) {
      return { categoryId: "salary", isTransfer: false };
    }
    if (/REFUND|REVERSAL|CASHBACK|RETURN/.test(upper)) {
      return { categoryId: "refund", isTransfer: false };
    }
    return { categoryId: "other-income", isTransfer: false };
  }

  // Fuel pump check BEFORE grocery chain name (same brand can be pump vs store!)
  if (/FUEL|GAS\s+STATION|SHELL|CHEVRON|EXXON|CIRCLE\s*K|QT\s|QUIKTRIP|FRYS\s+FUEL|COSTCO\s+GAS|UBER(?!\s*EATS)|LYFT/.test(upper)) {
    return { categoryId: "transport", isTransfer: false };
  }
  if (/TRADER\s*JOE|WHOLE\s*FOODS|COSTCO|FRY'?S|KROGER|SPROUTS|H\s*MART|99\s*RANCH|ALDI|SAFEWAY|WALMART\s+SUPER|SAM'?S\s+CLUB/.test(upper)) {
    return { categoryId: "groceries", isTransfer: false };
  }
  if (/STARBUCKS|CHIPOTLE|DOORDASH|UBER\s*EATS|CAFE|COFFEE|BOBA|RAMEN|SUSHI|PIZZA|GRILL|TACO|BAKERY|RESTAURANT|PANDA|IN-N-OUT/.test(upper)) {
    return { categoryId: "dining", isTransfer: false };
  }
  if (/RENT|APARTMENT|MORTGAGE|HOA|LEASE/.test(upper)) {
    return { categoryId: "housing", isTransfer: false };
  }
  if (/SRP|APS|VERIZON|COX|COMCAST|T-MOBILE|AT&T|ELECTRIC|WATER|INTERNET/.test(upper)) {
    return { categoryId: "utilities", isTransfer: false };
  }
  if (/NETFLIX|SPOTIFY|APPLE\.COM|HULU|DISNEY|YOUTUBE|OPENAI|CLAUDE|CHATGPT|ICLOUD|PRIME\s+VIDEO|GYM/.test(upper)) {
    return { categoryId: "subscriptions", isTransfer: false };
  }
  if (/PETCO|PETSMART|CHEWY|VET/.test(upper)) {
    return { categoryId: "pets", isTransfer: false };
  }
  if (/GEICO|PROGRESSIVE|INSURANCE|CHERRY|AFFIRM|CIVIC|AUTO\s+LOAN/.test(upper)) {
    return { categoryId: "bills", isTransfer: false };
  }
  if (/DELTA|UNITED|SOUTHWEST|AMERICAN\s+AIR|HOTEL|AIRBNB|MARRIOTT/.test(upper)) {
    return { categoryId: "travel", isTransfer: false };
  }
  if (/ASU|UNIVERSITY|TUITION|ALEKS|BOOKSTORE/.test(upper)) {
    return { categoryId: "education", isTransfer: false };
  }
  if (/BEST\s*BUY|APPLE\s+STORE|MICRO\s*CENTER|NEWEGG/.test(upper)) {
    return { categoryId: "electronics", isTransfer: false };
  }
  if (/INTEREST\s+CHARGE|LATE\s+FEE|FINANCE\s+CHARGE/.test(upper)) {
    return { categoryId: "interest", isTransfer: false };
  }
  if (/TARGET|AMAZON|WALMART|CVS|WALGREENS|IKEA|HOME\s+DEPOT|ROSS|TJ\s*MAXX/.test(upper)) {
    return { categoryId: "shopping", isTransfer: false };
  }
  if (/AMC|HARKINS|CINEMA|STEAM|NINTENDO|BOWLING|CONCERT/.test(upper)) {
    return { categoryId: "entertainment", isTransfer: false };
  }
  return { categoryId: "other", isTransfer: false };
}
