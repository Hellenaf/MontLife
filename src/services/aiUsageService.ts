import { getFirestoreDb } from "@/lib/firebaseAdmin";
import { AiUsageFeature } from "@/lib/aiUsageContext";
import {
  HELLEN_MASTER_ID,
  isHellenUser,
  sanitizeForFirestore,
} from "@/services/taskService";

export interface AiUsageLogEntry {
  id: string;
  timestamp: string;
  feature: AiUsageFeature;
  model: string;
  prompt_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cost_usd: number;
  cost_brl: number;
  cached: boolean;
  status: "success" | "error";
  error_code?: string;
}

export interface AiUsageBucket {
  requests: number;
  errors: number;
  prompt_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cost_usd: number;
}

export interface AiUsageDailyPoint {
  date: string; // YYYY-MM-DD
  prompt_tokens: number;
  output_tokens: number;
  total_tokens: number;
  requests: number;
  errors: number;
  cost_usd: number;
  cost_brl: number;
}

export interface AiUsageMonthlyPoint {
  month: string; // YYYY-MM
  prompt_tokens: number;
  output_tokens: number;
  total_tokens: number;
  requests: number;
  errors: number;
  cost_usd: number;
  cost_brl: number;
}

export interface AiBillingTransaction {
  id: string;
  date: string; // YYYY-MM-DD
  type: "topup" | "invoice" | "adjustment";
  description: string;
  amount_brl: number; // + for top-up, - for billed invoice
  reference?: string;
}

export interface AiBillingConfig {
  monthly_budget_brl: number; // ex: 25.00
  usd_to_brl_rate: number; // ex: 5.80
  prepaid_balance_brl: number; // Saldo configurado pelo usuário (ex: 7.58)
  prepaid_balance_updated_at: string; // ISO timestamp de quando o saldo foi informado
  spent_since_balance_update_usd: number; // Gasto acumulado desde o ajuste do saldo
  tier_label: string; // ex: "Nível 1 (Pago)"
}

export interface AiModelRateLimitSummary {
  model: string;
  requests: number;
  errors: number;
  prompt_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cost_usd: number;
  cost_brl: number;
  peak_rpm: number;
  limit_rpm: number;
  peak_tpm: number;
  limit_tpm: number;
  peak_rpd: number;
  limit_rpd: number;
}

export interface AiUsageStats {
  user_id: string;
  updated_at: string;
  billing: AiBillingConfig;
  totals: {
    prompt_tokens: number;
    output_tokens: number;
    total_tokens: number;
    requests: number;
    errors: number;
    success_rate_pct: number;
    cache_hits: number;
    estimated_tokens_saved: number;
    estimated_savings_brl: number;
    cost_usd: number;
    cost_brl: number;
  };
  today: AiUsageDailyPoint;
  current_month: AiUsageMonthlyPoint & {
    days_elapsed: number;
    days_in_month: number;
    daily_avg_cost_brl: number;
    daily_avg_tokens: number;
    projected_month_cost_brl: number;
    projected_month_tokens: number;
    budget_used_pct: number;
    projected_budget_pct: number;
    remaining_budget_brl: number;
    avg_cost_per_request_brl: number;
    estimated_remaining_requests_in_budget: number | null;
  };
  prepaid: {
    configured_balance_brl: number;
    spent_since_update_brl: number;
    estimated_remaining_brl: number;
    estimated_days_remaining: number | null;
    updated_at: string;
    total_recharged_brl: number;
  };
  transactions: AiBillingTransaction[];
  error_breakdown: Record<string, number>;
  by_feature: Record<string, AiUsageBucket & { cost_brl: number }>;
  by_model: Record<string, AiModelRateLimitSummary>;
  daily_history: AiUsageDailyPoint[]; // last 90 days
  monthly_history: AiUsageMonthlyPoint[]; // sorted newest first
  recent_logs: AiUsageLogEntry[]; // last 30 calls
  estimated_cost_usd: number;
  estimated_cost_brl: number;
}

interface StoredModelPeaks {
  peak_rpm: number;
  peak_tpm: number;
  peak_rpd: number;
  last_minute_key?: string;
  last_minute_reqs?: number;
  last_minute_tokens?: number;
  last_day_key?: string;
  last_day_reqs?: number;
}

interface StoredAiUsageDoc {
  user_id: string;
  updated_at: string;
  baseline_seeded_v1?: boolean;
  billing: AiBillingConfig;
  transactions: AiBillingTransaction[];
  totals: {
    prompt_tokens: number;
    output_tokens: number;
    total_tokens: number;
    requests: number;
    errors: number;
    cache_hits: number;
    estimated_tokens_saved: number;
    cost_usd: number;
  };
  error_breakdown: Record<string, number>;
  by_feature: Record<string, AiUsageBucket>;
  by_model: Record<string, AiUsageBucket>;
  model_peaks: Record<string, StoredModelPeaks>;
  daily_map: Record<
    string,
    {
      date: string;
      prompt_tokens: number;
      output_tokens: number;
      total_tokens: number;
      requests: number;
      errors: number;
      cost_usd: number;
    }
  >;
  monthly_map: Record<
    string,
    {
      prompt_tokens: number;
      output_tokens: number;
      total_tokens: number;
      requests: number;
      errors: number;
      cost_usd: number;
    }
  >;
  recent_logs: AiUsageLogEntry[];
}

const memoryUsageStore = new Map<string, StoredAiUsageDoc>();

const DEFAULT_BILLING: AiBillingConfig = {
  monthly_budget_brl: 25,
  usd_to_brl_rate: 5.8,
  prepaid_balance_brl: 0,
  prepaid_balance_updated_at: "",
  spent_since_balance_update_usd: 0,
  tier_label: "Nível 1 (Pago)",
};

function resolveTargetUserId(userId: string): string {
  return isHellenUser(userId) ? HELLEN_MASTER_ID : userId;
}

function getSaoPauloDateParts(d: Date = new Date()): {
  dateKey: string;
  monthKey: string;
  minuteKey: string;
  dayOfMonth: number;
  daysInMonth: number;
} {
  try {
    const fmtDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);
    const fmtMin = new Intl.DateTimeFormat("en-GB", {
      timeZone: "America/Sao_Paulo",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(d);
    const [yrStr, moStr, dyStr] = fmtDate.split("-");
    const yr = Number(yrStr);
    const mo = Number(moStr);
    const dy = Number(dyStr);
    const daysInMonth = new Date(yr, mo, 0).getDate();
    return {
      dateKey: fmtDate,
      monthKey: `${yrStr}-${moStr}`,
      minuteKey: `${fmtDate}T${fmtMin}`,
      dayOfMonth: Math.max(1, dy),
      daysInMonth: Math.max(28, daysInMonth),
    };
  } catch {
    const iso = d.toISOString();
    const yr = d.getUTCFullYear();
    const mo = d.getUTCMonth() + 1;
    const dy = d.getUTCDate();
    return {
      dateKey: iso.slice(0, 10),
      monthKey: iso.slice(0, 7),
      minuteKey: iso.slice(0, 16),
      dayOfMonth: Math.max(1, dy),
      daysInMonth: new Date(yr, mo, 0).getDate(),
    };
  }
}

/**
 * Reference USD pricing per 1M tokens (Gemini API Paid Tier 1).
 */
export function getModelUnitPricingUsd(modelName: string): {
  inputPerMillion: number;
  outputPerMillion: number;
  limitRpm: number;
  limitTpm: number;
  limitRpd: number;
} {
  const lower = (modelName || "").toLowerCase();
  if (lower.includes("lite")) {
    return {
      inputPerMillion: 0.1,
      outputPerMillion: 0.4,
      limitRpm: 4000,
      limitTpm: 4_000_000,
      limitRpd: 150_000,
    };
  }
  if (lower.includes("pro")) {
    return {
      inputPerMillion: 1.25,
      outputPerMillion: 10.0,
      limitRpm: 150,
      limitTpm: 2_000_000,
      limitRpd: 10_000,
    };
  }
  // Gemini Flash (2.5 / 3.x Flash standard tier)
  return {
    inputPerMillion: 0.3,
    outputPerMillion: 2.5,
    limitRpm: 1000,
    limitTpm: 2_000_000,
    limitRpd: 10_000,
  };
}

export function calculateCallCostUsd(
  modelName: string,
  promptTokens: number,
  outputTokens: number
): number {
  const { inputPerMillion, outputPerMillion } = getModelUnitPricingUsd(modelName);
  const usd =
    (Math.max(0, promptTokens) / 1_000_000) * inputPerMillion +
    (Math.max(0, outputTokens) / 1_000_000) * outputPerMillion;
  return Math.round(usd * 1_000_000) / 1_000_000;
}

function roundBrl(val: number): number {
  return Math.round(val * 10000) / 10000;
}

function createEmptyDoc(userId: string): StoredAiUsageDoc {
  return {
    user_id: userId,
    updated_at: new Date().toISOString(),
    baseline_seeded_v1: false,
    billing: { ...DEFAULT_BILLING },
    transactions: [],
    totals: {
      prompt_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
      requests: 0,
      errors: 0,
      cache_hits: 0,
      estimated_tokens_saved: 0,
      cost_usd: 0,
    },
    error_breakdown: {},
    by_feature: {},
    by_model: {},
    model_peaks: {},
    daily_map: {},
    monthly_map: {},
    recent_logs: [],
  };
}

/**
 * Seeds Hellen's verified initial Google Cloud Billing history (Nov/2026) once:
 * - 02/11/2026: +R$ 30,00 prepaid top-up (Mastercard •••• 7455)
 * - 01–30/11/2026: -R$ 22,42 billed Google Cloud usage (Fatura #5763134051; 17.019 in / 13.128 out / 29 reqs)
 * - Remaining prepaid balance as of 03/12/2026: R$ 7,58
 * - Monthly budget cap: R$ 25,00 (December starts at R$ 0,00 so live projections stay 100% accurate!)
 * Strictly isolated to HELLEN_MASTER_ID and runs idempotently only once.
 */
function applyHellenInitialBaselineIfNeeded(doc: StoredAiUsageDoc): boolean {
  if (doc.user_id !== HELLEN_MASTER_ID || doc.baseline_seeded_v1) {
    return false;
  }

  const rate = doc.billing.usd_to_brl_rate > 0 ? doc.billing.usd_to_brl_rate : 5.8;
  const novCostBrl = 22.42;
  const novCostUsd = Math.round((novCostBrl / rate) * 1_000_000) / 1_000_000;

  doc.baseline_seeded_v1 = true;

  // Set prepaid balance to R$ 7,58 (R$ 30,00 - R$ 22,42) if not manually configured yet
  if (!doc.billing.prepaid_balance_brl || doc.billing.prepaid_balance_brl <= 0) {
    doc.billing.prepaid_balance_brl = 7.58;
    doc.billing.prepaid_balance_updated_at = "2026-12-03T12:00:00.000Z";
    doc.billing.spent_since_balance_update_usd = 0;
  }
  if (!doc.billing.monthly_budget_brl || doc.billing.monthly_budget_brl <= 0) {
    doc.billing.monthly_budget_brl = 25;
  }

  // Register verified initial transactions (first top-up + Nov invoice)
  const initialTxs: AiBillingTransaction[] = [
    {
      id: "tx-2026-11-30-invoice",
      date: "2026-11-30",
      type: "invoice",
      description: "Consumo faturado Google Cloud (1 – 30 nov. 2026)",
      amount_brl: -22.42,
      reference: "Fatura #5763134051",
    },
    {
      id: "tx-2026-11-02-topup",
      date: "2026-11-02",
      type: "topup",
      description: "Recarga pré-paga inicial (Google Cloud)",
      amount_brl: 30.0,
      reference: "Mastercard •••• 7455",
    },
  ];

  const existingIds = new Set((doc.transactions || []).map((t) => t.id));
  for (const tx of initialTxs) {
    if (!existingIds.has(tx.id)) {
      doc.transactions.push(tx);
    }
  }
  doc.transactions.sort((a, b) => b.date.localeCompare(a.date));

  // Add Nov/2026 historical month entry (without touching Dec/2026 current month!)
  if (!doc.monthly_map["2026-11"]) {
    doc.monthly_map["2026-11"] = {
      prompt_tokens: 17019,
      output_tokens: 13128,
      total_tokens: 30147,
      requests: 29,
      errors: 0,
      cost_usd: novCostUsd,
    };

    // Add to lifetime accumulated totals
    doc.totals.prompt_tokens += 17019;
    doc.totals.output_tokens += 13128;
    doc.totals.total_tokens += 30147;
    doc.totals.requests += 29;
    doc.totals.cost_usd = (doc.totals.cost_usd || 0) + novCostUsd;
  }

  // Record Nov 5 historical billing spike in daily_map so 90-day chart reflects reality
  if (!doc.daily_map["2026-11-05"]) {
    doc.daily_map["2026-11-05"] = {
      date: "2026-11-05",
      prompt_tokens: 17019,
      output_tokens: 13128,
      total_tokens: 30147,
      requests: 29,
      errors: 0,
      cost_usd: novCostUsd,
    };
  }

  return true;
}

function toPublicStats(doc: StoredAiUsageDoc): AiUsageStats {
  const { dateKey: todayKey, monthKey, dayOfMonth, daysInMonth } =
    getSaoPauloDateParts();

  const billing: AiBillingConfig = {
    ...DEFAULT_BILLING,
    ...(doc.billing || {}),
  };
  const rate = billing.usd_to_brl_rate > 0 ? billing.usd_to_brl_rate : 5.8;

  // Recompute total USD from by_model if stored cost_usd is 0 but tokens exist (migration from v1)
  let totalCostUsd = doc.totals.cost_usd || 0;
  if (totalCostUsd === 0 && doc.totals.total_tokens > 0) {
    for (const [mName, bucket] of Object.entries(doc.by_model || {})) {
      totalCostUsd += calculateCallCostUsd(
        mName,
        bucket.prompt_tokens || 0,
        bucket.output_tokens || 0
      );
    }
  }
  const totalCostBrl = roundBrl(totalCostUsd * rate);

  const rawToday = doc.daily_map?.[todayKey];
  const todayCostUsd =
    rawToday?.cost_usd !== undefined
      ? rawToday.cost_usd
      : rawToday
      ? calculateCallCostUsd(
          "gemini-2.5-flash",
          rawToday.prompt_tokens,
          rawToday.output_tokens
        )
      : 0;

  const todayPoint: AiUsageDailyPoint = {
    date: todayKey,
    prompt_tokens: rawToday?.prompt_tokens || 0,
    output_tokens: rawToday?.output_tokens || 0,
    total_tokens: rawToday?.total_tokens || 0,
    requests: rawToday?.requests || 0,
    errors: rawToday?.errors || 0,
    cost_usd: todayCostUsd,
    cost_brl: roundBrl(todayCostUsd * rate),
  };

  const rawMonth = doc.monthly_map?.[monthKey];
  const monthCostUsd =
    rawMonth?.cost_usd !== undefined
      ? rawMonth.cost_usd
      : rawMonth
      ? calculateCallCostUsd(
          "gemini-2.5-flash",
          rawMonth.prompt_tokens,
          rawMonth.output_tokens
        )
      : 0;
  const monthCostBrl = roundBrl(monthCostUsd * rate);
  const monthReqs = rawMonth?.requests || 0;
  const monthTokens = rawMonth?.total_tokens || 0;

  const dailyAvgCostBrl = dayOfMonth > 0 ? roundBrl(monthCostBrl / dayOfMonth) : 0;
  const dailyAvgTokens = dayOfMonth > 0 ? Math.round(monthTokens / dayOfMonth) : 0;
  const projectedMonthCostBrl = roundBrl(dailyAvgCostBrl * daysInMonth);
  const projectedMonthTokens = Math.round(dailyAvgTokens * daysInMonth);

  const budget = Math.max(0.01, billing.monthly_budget_brl || 25);
  const budgetUsedPct = Math.min(999, Math.round((monthCostBrl / budget) * 1000) / 10);
  const projectedBudgetPct =
    Math.min(999, Math.round((projectedMonthCostBrl / budget) * 1000) / 10);
  const remainingBudgetBrl = roundBrl(Math.max(0, budget - monthCostBrl));

  const avgCostPerReqBrl =
    monthReqs > 0
      ? roundBrl(monthCostBrl / monthReqs)
      : doc.totals.requests > 0
      ? roundBrl(totalCostBrl / doc.totals.requests)
      : 0;
  const estimatedRemainingRequestsInBudget =
    avgCostPerReqBrl > 0 ? Math.floor(remainingBudgetBrl / avgCostPerReqBrl) : null;

  // Prepaid balance calculation
  const spentSinceUpdateBrl = roundBrl(
    (billing.spent_since_balance_update_usd || 0) * rate
  );
  const estimatedRemainingPrepaidBrl = roundBrl(
    Math.max(0, (billing.prepaid_balance_brl || 0) - spentSinceUpdateBrl)
  );
  const estimatedDaysRemaining =
    dailyAvgCostBrl > 0 && estimatedRemainingPrepaidBrl > 0
      ? Math.floor(estimatedRemainingPrepaidBrl / dailyAvgCostBrl)
      : null;

  // Build 90-day series
  const dailyHistory: AiUsageDailyPoint[] = [];
  const now = new Date();
  for (let i = 89; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86_400_000);
    const { dateKey } = getSaoPauloDateParts(d);
    const pt = doc.daily_map?.[dateKey];
    const cUsd =
      pt?.cost_usd !== undefined
        ? pt.cost_usd
        : pt
        ? calculateCallCostUsd("gemini-2.5-flash", pt.prompt_tokens, pt.output_tokens)
        : 0;
    dailyHistory.push({
      date: dateKey,
      prompt_tokens: pt?.prompt_tokens || 0,
      output_tokens: pt?.output_tokens || 0,
      total_tokens: pt?.total_tokens || 0,
      requests: pt?.requests || 0,
      errors: pt?.errors || 0,
      cost_usd: cUsd,
      cost_brl: roundBrl(cUsd * rate),
    });
  }

  // Monthly history sorted newest first
  const monthlyHistory: AiUsageMonthlyPoint[] = Object.entries(doc.monthly_map || {})
    .map(([mKey, mVal]) => {
      const cUsd =
        mVal.cost_usd !== undefined
          ? mVal.cost_usd
          : calculateCallCostUsd(
              "gemini-2.5-flash",
              mVal.prompt_tokens || 0,
              mVal.output_tokens || 0
            );
      return {
        month: mKey,
        prompt_tokens: mVal.prompt_tokens || 0,
        output_tokens: mVal.output_tokens || 0,
        total_tokens: mVal.total_tokens || 0,
        requests: mVal.requests || 0,
        errors: mVal.errors || 0,
        cost_usd: cUsd,
        cost_brl: roundBrl(cUsd * rate),
      };
    })
    .sort((a, b) => b.month.localeCompare(a.month));

  // Ensure current month always appears at top of monthly history
  if (!monthlyHistory.some((m) => m.month === monthKey)) {
    monthlyHistory.unshift({
      month: monthKey,
      prompt_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
      requests: 0,
      errors: 0,
      cost_usd: 0,
      cost_brl: 0,
    });
  }

  // Feature breakdown with BRL
  const byFeature: Record<string, AiUsageBucket & { cost_brl: number }> = {};
  for (const [fKey, fVal] of Object.entries(doc.by_feature || {})) {
    const cUsd =
      fVal.cost_usd !== undefined
        ? fVal.cost_usd
        : calculateCallCostUsd(
            "gemini-2.5-flash",
            fVal.prompt_tokens || 0,
            fVal.output_tokens || 0
          );
    byFeature[fKey] = {
      requests: fVal.requests || 0,
      errors: fVal.errors || 0,
      prompt_tokens: fVal.prompt_tokens || 0,
      output_tokens: fVal.output_tokens || 0,
      total_tokens: fVal.total_tokens || 0,
      cost_usd: cUsd,
      cost_brl: roundBrl(cUsd * rate),
    };
  }

  // Model breakdown with Tier 1 rate limit comparison
  const byModel: Record<string, AiModelRateLimitSummary> = {};
  for (const [mKey, mVal] of Object.entries(doc.by_model || {})) {
    const pricing = getModelUnitPricingUsd(mKey);
    const peaks = doc.model_peaks?.[mKey];
    const cUsd =
      mVal.cost_usd !== undefined
        ? mVal.cost_usd
        : calculateCallCostUsd(mKey, mVal.prompt_tokens || 0, mVal.output_tokens || 0);
    byModel[mKey] = {
      model: mKey,
      requests: mVal.requests || 0,
      errors: mVal.errors || 0,
      prompt_tokens: mVal.prompt_tokens || 0,
      output_tokens: mVal.output_tokens || 0,
      total_tokens: mVal.total_tokens || 0,
      cost_usd: cUsd,
      cost_brl: roundBrl(cUsd * rate),
      peak_rpm: peaks?.peak_rpm || (mVal.requests > 0 ? 1 : 0),
      limit_rpm: pricing.limitRpm,
      peak_tpm: peaks?.peak_tpm || 0,
      limit_tpm: pricing.limitTpm,
      peak_rpd: peaks?.peak_rpd || (mVal.requests > 0 ? 1 : 0),
      limit_rpd: pricing.limitRpd,
    };
  }

  const totalAttempts = (doc.totals.requests || 0) + (doc.totals.errors || 0);
  const successRatePct =
    totalAttempts > 0
      ? Math.round(((doc.totals.requests || 0) / totalAttempts) * 1000) / 10
      : 100;

  const estimatedSavingsUsd = calculateCallCostUsd(
    "gemini-2.5-flash",
    Math.round((doc.totals.estimated_tokens_saved || 0) * 0.7),
    Math.round((doc.totals.estimated_tokens_saved || 0) * 0.3)
  );

  return {
    user_id: doc.user_id,
    updated_at: doc.updated_at,
    billing,
    totals: {
      prompt_tokens: doc.totals.prompt_tokens || 0,
      output_tokens: doc.totals.output_tokens || 0,
      total_tokens: doc.totals.total_tokens || 0,
      requests: doc.totals.requests || 0,
      errors: doc.totals.errors || 0,
      success_rate_pct: successRatePct,
      cache_hits: doc.totals.cache_hits || 0,
      estimated_tokens_saved: doc.totals.estimated_tokens_saved || 0,
      estimated_savings_brl: roundBrl(estimatedSavingsUsd * rate),
      cost_usd: Math.round(totalCostUsd * 100000) / 100000,
      cost_brl: totalCostBrl,
    },
    today: todayPoint,
    current_month: {
      month: monthKey,
      prompt_tokens: rawMonth?.prompt_tokens || 0,
      output_tokens: rawMonth?.output_tokens || 0,
      total_tokens: monthTokens,
      requests: monthReqs,
      errors: rawMonth?.errors || 0,
      cost_usd: monthCostUsd,
      cost_brl: monthCostBrl,
      days_elapsed: dayOfMonth,
      days_in_month: daysInMonth,
      daily_avg_cost_brl: dailyAvgCostBrl,
      daily_avg_tokens: dailyAvgTokens,
      projected_month_cost_brl: projectedMonthCostBrl,
      projected_month_tokens: projectedMonthTokens,
      budget_used_pct: budgetUsedPct,
      projected_budget_pct: projectedBudgetPct,
      remaining_budget_brl: remainingBudgetBrl,
      avg_cost_per_request_brl: avgCostPerReqBrl,
      estimated_remaining_requests_in_budget: estimatedRemainingRequestsInBudget,
    },
    prepaid: {
      configured_balance_brl: billing.prepaid_balance_brl || 0,
      spent_since_update_brl: spentSinceUpdateBrl,
      estimated_remaining_brl: estimatedRemainingPrepaidBrl,
      estimated_days_remaining: estimatedDaysRemaining,
      updated_at: billing.prepaid_balance_updated_at || "",
      total_recharged_brl: roundBrl(
        (doc.transactions || [])
          .filter((t) => t.type === "topup" && t.amount_brl > 0)
          .reduce((sum, t) => sum + t.amount_brl, 0)
      ),
    },
    transactions: [...(doc.transactions || [])].sort((a, b) =>
      b.date.localeCompare(a.date)
    ),
    error_breakdown: doc.error_breakdown || {},
    by_feature: byFeature,
    by_model: byModel,
    daily_history: dailyHistory,
    monthly_history: monthlyHistory,
    recent_logs: (doc.recent_logs || []).slice(0, 30).map((log) => ({
      ...log,
      cost_usd: log.cost_usd ?? 0,
      cost_brl: log.cost_brl ?? roundBrl((log.cost_usd ?? 0) * rate),
      status: log.status || "success",
    })),
    estimated_cost_usd: Math.round(totalCostUsd * 100000) / 100000,
    estimated_cost_brl: totalCostBrl,
  };
}

async function loadRawDoc(targetUserId: string): Promise<StoredAiUsageDoc> {
  const db = getFirestoreDb();
  let loaded: StoredAiUsageDoc | null = null;

  if (db) {
    try {
      const snap = await db.collection("ai_usage").doc(targetUserId).get();
      if (snap.exists) {
        const data = snap.data() as Partial<StoredAiUsageDoc>;
        const base = createEmptyDoc(targetUserId);
        loaded = {
          ...base,
          ...data,
          baseline_seeded_v1: Boolean(data.baseline_seeded_v1),
          billing: { ...base.billing, ...(data.billing || {}) },
          transactions: Array.isArray(data.transactions) ? data.transactions : [],
          totals: { ...base.totals, ...(data.totals || {}) },
          error_breakdown: data.error_breakdown || {},
          by_feature: data.by_feature || {},
          by_model: data.by_model || {},
          model_peaks: data.model_peaks || {},
          daily_map: data.daily_map || {},
          monthly_map: data.monthly_map || {},
          recent_logs: Array.isArray(data.recent_logs) ? data.recent_logs : [],
        };
      }
    } catch (err) {
      console.warn("[AiUsage] Failed reading Firestore doc:", err);
    }
  }

  const doc = loaded || memoryUsageStore.get(targetUserId) || createEmptyDoc(targetUserId);
  if (applyHellenInitialBaselineIfNeeded(doc)) {
    await persistRawDoc(doc);
  }
  return doc;
}

async function persistRawDoc(doc: StoredAiUsageDoc): Promise<void> {
  // Retain 120 days of daily history to cover 90-day views comfortably
  const keys = Object.keys(doc.daily_map || {}).sort();
  if (keys.length > 120) {
    for (const oldKey of keys.slice(0, keys.length - 120)) {
      delete doc.daily_map[oldKey];
    }
  }
  doc.recent_logs = (doc.recent_logs || []).slice(0, 40);
  doc.updated_at = new Date().toISOString();

  memoryUsageStore.set(doc.user_id, doc);

  const db = getFirestoreDb();
  if (!db) return;
  try {
    await db
      .collection("ai_usage")
      .doc(doc.user_id)
      .set(sanitizeForFirestore(doc), { merge: false });
  } catch (err) {
    console.warn("[AiUsage] Failed writing Firestore doc:", err);
  }
}

export async function recordAiTokenUsage(params: {
  userId: string;
  feature: AiUsageFeature;
  model: string;
  promptTokens: number;
  outputTokens: number;
  totalTokens?: number;
}): Promise<void> {
  try {
    if (!params.userId) return;
    const targetUserId = resolveTargetUserId(params.userId);
    const promptTokens = Math.max(0, Math.round(params.promptTokens || 0));
    const outputTokens = Math.max(0, Math.round(params.outputTokens || 0));
    const totalTokens = Math.max(
      promptTokens + outputTokens,
      Math.round(params.totalTokens || 0)
    );
    if (totalTokens === 0) return;

    const now = new Date();
    const { dateKey: todayKey, monthKey, minuteKey } = getSaoPauloDateParts(now);
    const modelLabel = params.model || "gemini-2.5-flash";
    const featureKey = params.feature || "other";
    const callCostUsd = calculateCallCostUsd(modelLabel, promptTokens, outputTokens);

    const doc = await loadRawDoc(targetUserId);
    const rate = doc.billing?.usd_to_brl_rate > 0 ? doc.billing.usd_to_brl_rate : 5.8;
    const callCostBrl = roundBrl(callCostUsd * rate);

    doc.totals.prompt_tokens += promptTokens;
    doc.totals.output_tokens += outputTokens;
    doc.totals.total_tokens += totalTokens;
    doc.totals.requests += 1;
    doc.totals.cost_usd = (doc.totals.cost_usd || 0) + callCostUsd;

    if (doc.billing && doc.billing.prepaid_balance_brl > 0) {
      doc.billing.spent_since_balance_update_usd =
        (doc.billing.spent_since_balance_update_usd || 0) + callCostUsd;
    }

    // By feature
    if (!doc.by_feature[featureKey]) {
      doc.by_feature[featureKey] = {
        requests: 0,
        errors: 0,
        prompt_tokens: 0,
        output_tokens: 0,
        total_tokens: 0,
        cost_usd: 0,
      };
    }
    doc.by_feature[featureKey].requests += 1;
    doc.by_feature[featureKey].prompt_tokens += promptTokens;
    doc.by_feature[featureKey].output_tokens += outputTokens;
    doc.by_feature[featureKey].total_tokens += totalTokens;
    doc.by_feature[featureKey].cost_usd =
      (doc.by_feature[featureKey].cost_usd || 0) + callCostUsd;

    // By model
    if (!doc.by_model[modelLabel]) {
      doc.by_model[modelLabel] = {
        requests: 0,
        errors: 0,
        prompt_tokens: 0,
        output_tokens: 0,
        total_tokens: 0,
        cost_usd: 0,
      };
    }
    doc.by_model[modelLabel].requests += 1;
    doc.by_model[modelLabel].prompt_tokens += promptTokens;
    doc.by_model[modelLabel].output_tokens += outputTokens;
    doc.by_model[modelLabel].total_tokens += totalTokens;
    doc.by_model[modelLabel].cost_usd =
      (doc.by_model[modelLabel].cost_usd || 0) + callCostUsd;

    // Peak RPM / TPM / RPD tracking per model
    if (!doc.model_peaks[modelLabel]) {
      doc.model_peaks[modelLabel] = { peak_rpm: 0, peak_tpm: 0, peak_rpd: 0 };
    }
    const pk = doc.model_peaks[modelLabel];
    if (pk.last_minute_key === minuteKey) {
      pk.last_minute_reqs = (pk.last_minute_reqs || 0) + 1;
      pk.last_minute_tokens = (pk.last_minute_tokens || 0) + totalTokens;
    } else {
      pk.last_minute_key = minuteKey;
      pk.last_minute_reqs = 1;
      pk.last_minute_tokens = totalTokens;
    }
    if (pk.last_day_key === todayKey) {
      pk.last_day_reqs = (pk.last_day_reqs || 0) + 1;
    } else {
      pk.last_day_key = todayKey;
      pk.last_day_reqs = 1;
    }
    pk.peak_rpm = Math.max(pk.peak_rpm || 0, pk.last_minute_reqs || 1);
    pk.peak_tpm = Math.max(pk.peak_tpm || 0, pk.last_minute_tokens || totalTokens);
    pk.peak_rpd = Math.max(pk.peak_rpd || 0, pk.last_day_reqs || 1);

    // Daily
    if (!doc.daily_map[todayKey]) {
      doc.daily_map[todayKey] = {
        date: todayKey,
        prompt_tokens: 0,
        output_tokens: 0,
        total_tokens: 0,
        requests: 0,
        errors: 0,
        cost_usd: 0,
      };
    }
    doc.daily_map[todayKey].prompt_tokens += promptTokens;
    doc.daily_map[todayKey].output_tokens += outputTokens;
    doc.daily_map[todayKey].total_tokens += totalTokens;
    doc.daily_map[todayKey].requests += 1;
    doc.daily_map[todayKey].cost_usd =
      (doc.daily_map[todayKey].cost_usd || 0) + callCostUsd;

    // Monthly
    if (!doc.monthly_map[monthKey]) {
      doc.monthly_map[monthKey] = {
        prompt_tokens: 0,
        output_tokens: 0,
        total_tokens: 0,
        requests: 0,
        errors: 0,
        cost_usd: 0,
      };
    }
    doc.monthly_map[monthKey].prompt_tokens += promptTokens;
    doc.monthly_map[monthKey].output_tokens += outputTokens;
    doc.monthly_map[monthKey].total_tokens += totalTokens;
    doc.monthly_map[monthKey].requests += 1;
    doc.monthly_map[monthKey].cost_usd =
      (doc.monthly_map[monthKey].cost_usd || 0) + callCostUsd;

    // Recent log
    doc.recent_logs.unshift({
      id: `ai-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: now.toISOString(),
      feature: featureKey,
      model: modelLabel,
      prompt_tokens: promptTokens,
      output_tokens: outputTokens,
      total_tokens: totalTokens,
      cost_usd: callCostUsd,
      cost_brl: callCostBrl,
      cached: false,
      status: "success",
    });

    await persistRawDoc(doc);
  } catch (err) {
    console.warn("[AiUsage] recordAiTokenUsage warning:", err);
  }
}

export async function recordAiApiError(params: {
  userId: string;
  feature: AiUsageFeature;
  model: string;
  errorCode: string;
}): Promise<void> {
  try {
    if (!params.userId) return;
    const targetUserId = resolveTargetUserId(params.userId);
    const now = new Date();
    const { dateKey: todayKey, monthKey } = getSaoPauloDateParts(now);
    const code = (params.errorCode || "API_ERROR").slice(0, 40);
    const modelLabel = params.model || "gemini";
    const featureKey = params.feature || "other";

    const doc = await loadRawDoc(targetUserId);
    doc.totals.errors = (doc.totals.errors || 0) + 1;
    doc.error_breakdown[code] = (doc.error_breakdown[code] || 0) + 1;

    if (!doc.by_feature[featureKey]) {
      doc.by_feature[featureKey] = {
        requests: 0,
        errors: 0,
        prompt_tokens: 0,
        output_tokens: 0,
        total_tokens: 0,
        cost_usd: 0,
      };
    }
    doc.by_feature[featureKey].errors = (doc.by_feature[featureKey].errors || 0) + 1;

    if (!doc.by_model[modelLabel]) {
      doc.by_model[modelLabel] = {
        requests: 0,
        errors: 0,
        prompt_tokens: 0,
        output_tokens: 0,
        total_tokens: 0,
        cost_usd: 0,
      };
    }
    doc.by_model[modelLabel].errors = (doc.by_model[modelLabel].errors || 0) + 1;

    if (!doc.daily_map[todayKey]) {
      doc.daily_map[todayKey] = {
        date: todayKey,
        prompt_tokens: 0,
        output_tokens: 0,
        total_tokens: 0,
        requests: 0,
        errors: 0,
        cost_usd: 0,
      };
    }
    doc.daily_map[todayKey].errors = (doc.daily_map[todayKey].errors || 0) + 1;

    if (!doc.monthly_map[monthKey]) {
      doc.monthly_map[monthKey] = {
        prompt_tokens: 0,
        output_tokens: 0,
        total_tokens: 0,
        requests: 0,
        errors: 0,
        cost_usd: 0,
      };
    }
    doc.monthly_map[monthKey].errors = (doc.monthly_map[monthKey].errors || 0) + 1;

    doc.recent_logs.unshift({
      id: `err-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: now.toISOString(),
      feature: featureKey,
      model: modelLabel,
      prompt_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
      cost_usd: 0,
      cost_brl: 0,
      cached: false,
      status: "error",
      error_code: code,
    });

    await persistRawDoc(doc);
  } catch (err) {
    console.warn("[AiUsage] recordAiApiError warning:", err);
  }
}

export async function recordAiCacheHit(
  userId: string,
  feature: AiUsageFeature,
  estimatedTokensSaved: number = 450
): Promise<void> {
  try {
    if (!userId) return;
    const targetUserId = resolveTargetUserId(userId);
    const doc = await loadRawDoc(targetUserId);
    doc.totals.cache_hits += 1;
    doc.totals.estimated_tokens_saved += Math.max(0, Math.round(estimatedTokensSaved));
    doc.recent_logs.unshift({
      id: `cache-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: new Date().toISOString(),
      feature,
      model: "cache-local",
      prompt_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
      cost_usd: 0,
      cost_brl: 0,
      cached: true,
      status: "success",
    });
    await persistRawDoc(doc);
  } catch (err) {
    console.warn("[AiUsage] recordAiCacheHit warning:", err);
  }
}

export async function updateAiBillingConfig(
  userId: string,
  patch: Partial<{
    monthly_budget_brl: number;
    usd_to_brl_rate: number;
    prepaid_balance_brl: number;
    add_prepaid_topup_brl: number;
    topup_date: string;
    topup_description: string;
    topup_reference: string;
    tier_label: string;
  }>
): Promise<AiUsageStats> {
  const targetUserId = resolveTargetUserId(userId);
  const doc = await loadRawDoc(targetUserId);

  if (
    typeof patch.monthly_budget_brl === "number" &&
    Number.isFinite(patch.monthly_budget_brl) &&
    patch.monthly_budget_brl > 0
  ) {
    doc.billing.monthly_budget_brl = Math.round(patch.monthly_budget_brl * 100) / 100;
  }

  if (
    typeof patch.usd_to_brl_rate === "number" &&
    Number.isFinite(patch.usd_to_brl_rate) &&
    patch.usd_to_brl_rate > 0
  ) {
    doc.billing.usd_to_brl_rate = Math.round(patch.usd_to_brl_rate * 100) / 100;
  }

  if (
    typeof patch.add_prepaid_topup_brl === "number" &&
    Number.isFinite(patch.add_prepaid_topup_brl) &&
    patch.add_prepaid_topup_brl > 0
  ) {
    const topupAmount = Math.round(patch.add_prepaid_topup_brl * 100) / 100;
    const rate = doc.billing.usd_to_brl_rate > 0 ? doc.billing.usd_to_brl_rate : 5.8;
    const currentRem = Math.max(
      0,
      (doc.billing.prepaid_balance_brl || 0) -
        (doc.billing.spent_since_balance_update_usd || 0) * rate
    );
    doc.billing.prepaid_balance_brl =
      Math.round((currentRem + topupAmount) * 100) / 100;
    doc.billing.spent_since_balance_update_usd = 0;
    doc.billing.prepaid_balance_updated_at = new Date().toISOString();

    const { dateKey } = getSaoPauloDateParts();
    doc.transactions.unshift({
      id: `tx-topup-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      date:
        typeof patch.topup_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(patch.topup_date)
          ? patch.topup_date
          : dateKey,
      type: "topup",
      description:
        (typeof patch.topup_description === "string" && patch.topup_description.trim()) ||
        "Recarga pré-paga (Google Cloud)",
      amount_brl: topupAmount,
      ...(typeof patch.topup_reference === "string" && patch.topup_reference.trim()
        ? { reference: patch.topup_reference.trim() }
        : {}),
    });
  } else if (
    typeof patch.prepaid_balance_brl === "number" &&
    Number.isFinite(patch.prepaid_balance_brl) &&
    patch.prepaid_balance_brl >= 0
  ) {
    const newBal = Math.round(patch.prepaid_balance_brl * 100) / 100;
    const prevBal = doc.billing.prepaid_balance_brl || 0;
    doc.billing.prepaid_balance_brl = newBal;
    doc.billing.spent_since_balance_update_usd = 0;
    doc.billing.prepaid_balance_updated_at = new Date().toISOString();

    if (Math.abs(newBal - prevBal) >= 0.01) {
      const { dateKey } = getSaoPauloDateParts();
      doc.transactions.unshift({
        id: `tx-adj-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        date: dateKey,
        type: "adjustment",
        description: `Ajuste manual de saldo pré-pago (novo saldo: R$ ${newBal
          .toFixed(2)
          .replace(".", ",")})`,
        amount_brl: Math.round((newBal - prevBal) * 100) / 100,
      });
    }
  }

  if (typeof patch.tier_label === "string" && patch.tier_label.trim()) {
    doc.billing.tier_label = patch.tier_label.trim().slice(0, 40);
  }

  await persistRawDoc(doc);
  return toPublicStats(doc);
}

export async function getAiUsageStats(userId: string): Promise<AiUsageStats> {
  const targetUserId = resolveTargetUserId(userId);
  const doc = await loadRawDoc(targetUserId);
  return toPublicStats(doc);
}

export async function resetAiUsageStats(userId: string): Promise<AiUsageStats> {
  const targetUserId = resolveTargetUserId(userId);
  const existing = await loadRawDoc(targetUserId);
  const empty = createEmptyDoc(targetUserId);
  // Preserve user's billing budget, rate, baseline flag, and recharge ledger
  empty.baseline_seeded_v1 = existing.baseline_seeded_v1;
  empty.transactions = existing.transactions || [];
  empty.billing = {
    ...existing.billing,
    spent_since_balance_update_usd: 0,
  };
  await persistRawDoc(empty);
  return toPublicStats(empty);
}
