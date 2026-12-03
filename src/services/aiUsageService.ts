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
  cached: boolean;
}

export interface AiUsageBucket {
  requests: number;
  prompt_tokens: number;
  output_tokens: number;
  total_tokens: number;
}

export interface AiUsageDailyPoint {
  date: string; // YYYY-MM-DD
  prompt_tokens: number;
  output_tokens: number;
  total_tokens: number;
  requests: number;
}

export interface AiUsageStats {
  user_id: string;
  updated_at: string;
  totals: {
    prompt_tokens: number;
    output_tokens: number;
    total_tokens: number;
    requests: number;
    cache_hits: number;
    estimated_tokens_saved: number;
  };
  today: {
    date: string;
    prompt_tokens: number;
    output_tokens: number;
    total_tokens: number;
    requests: number;
  };
  current_month: {
    month: string; // YYYY-MM
    prompt_tokens: number;
    output_tokens: number;
    total_tokens: number;
    requests: number;
  };
  by_feature: Record<string, AiUsageBucket>;
  by_model: Record<string, AiUsageBucket>;
  daily_history: AiUsageDailyPoint[];
  recent_logs: AiUsageLogEntry[];
  estimated_cost_usd: number;
}

interface StoredAiUsageDoc {
  user_id: string;
  updated_at: string;
  totals: AiUsageStats["totals"];
  by_feature: Record<string, AiUsageBucket>;
  by_model: Record<string, AiUsageBucket>;
  daily_map: Record<string, AiUsageDailyPoint>;
  monthly_map: Record<
    string,
    { prompt_tokens: number; output_tokens: number; total_tokens: number; requests: number }
  >;
  recent_logs: AiUsageLogEntry[];
}

const memoryUsageStore = new Map<string, StoredAiUsageDoc>();

function resolveTargetUserId(userId: string): string {
  return isHellenUser(userId) ? HELLEN_MASTER_ID : userId;
}

function getTodayDateKey(d: Date = new Date()): string {
  return d.toISOString().slice(0, 10);
}

function getMonthKey(d: Date = new Date()): string {
  return d.toISOString().slice(0, 7);
}

function createEmptyDoc(userId: string): StoredAiUsageDoc {
  return {
    user_id: userId,
    updated_at: new Date().toISOString(),
    totals: {
      prompt_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
      requests: 0,
      cache_hits: 0,
      estimated_tokens_saved: 0,
    },
    by_feature: {},
    by_model: {},
    daily_map: {},
    monthly_map: {},
    recent_logs: [],
  };
}

/**
 * Estimates Gemini API cost in USD from actual token counts per model.
 * Reference public standard-tier pricing (USD per 1M tokens):
 * - gemini-2.5-flash-lite / lite: $0.10 input / $0.40 output
 * - gemini-2.5-flash / flash:     $0.15 input / $0.60 output
 * - gemini-2.5-pro / pro:         $1.25 input / $10.00 output
 */
export function estimateGeminiCostUsd(
  byModel: Record<string, AiUsageBucket>
): number {
  let usd = 0;
  for (const [modelName, bucket] of Object.entries(byModel || {})) {
    const lower = modelName.toLowerCase();
    let inRate = 0.15;
    let outRate = 0.6;
    if (lower.includes("lite")) {
      inRate = 0.1;
      outRate = 0.4;
    } else if (lower.includes("pro")) {
      inRate = 1.25;
      outRate = 10.0;
    }
    usd +=
      (bucket.prompt_tokens / 1_000_000) * inRate +
      (bucket.output_tokens / 1_000_000) * outRate;
  }
  return Math.round(usd * 100000) / 100000;
}

function toPublicStats(doc: StoredAiUsageDoc): AiUsageStats {
  const todayKey = getTodayDateKey();
  const monthKey = getMonthKey();

  const todayEntry = doc.daily_map?.[todayKey] || {
    date: todayKey,
    prompt_tokens: 0,
    output_tokens: 0,
    total_tokens: 0,
    requests: 0,
  };

  const monthEntry = doc.monthly_map?.[monthKey] || {
    prompt_tokens: 0,
    output_tokens: 0,
    total_tokens: 0,
    requests: 0,
  };

  // Build sorted 14-day series
  const dailyHistory: AiUsageDailyPoint[] = [];
  const now = new Date();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86_400_000);
    const key = getTodayDateKey(d);
    const point = doc.daily_map?.[key];
    dailyHistory.push(
      point || {
        date: key,
        prompt_tokens: 0,
        output_tokens: 0,
        total_tokens: 0,
        requests: 0,
      }
    );
  }

  return {
    user_id: doc.user_id,
    updated_at: doc.updated_at,
    totals: doc.totals,
    today: todayEntry,
    current_month: {
      month: monthKey,
      ...monthEntry,
    },
    by_feature: doc.by_feature || {},
    by_model: doc.by_model || {},
    daily_history: dailyHistory,
    recent_logs: (doc.recent_logs || []).slice(0, 20),
    estimated_cost_usd: estimateGeminiCostUsd(doc.by_model || {}),
  };
}

async function loadRawDoc(targetUserId: string): Promise<StoredAiUsageDoc> {
  const db = getFirestoreDb();
  if (db) {
    try {
      const snap = await db.collection("ai_usage").doc(targetUserId).get();
      if (snap.exists) {
        const data = snap.data() as Partial<StoredAiUsageDoc>;
        const base = createEmptyDoc(targetUserId);
        return {
          ...base,
          ...data,
          totals: { ...base.totals, ...(data.totals || {}) },
          by_feature: data.by_feature || {},
          by_model: data.by_model || {},
          daily_map: data.daily_map || {},
          monthly_map: data.monthly_map || {},
          recent_logs: Array.isArray(data.recent_logs) ? data.recent_logs : [],
        };
      }
    } catch (err) {
      console.warn("[AiUsage] Failed reading Firestore doc:", err);
    }
  }
  return memoryUsageStore.get(targetUserId) || createEmptyDoc(targetUserId);
}

async function persistRawDoc(doc: StoredAiUsageDoc): Promise<void> {
  // Prune daily_map older than 90 days to keep Firestore document compact
  const keys = Object.keys(doc.daily_map || {}).sort();
  if (keys.length > 90) {
    for (const oldKey of keys.slice(0, keys.length - 90)) {
      delete doc.daily_map[oldKey];
    }
  }
  doc.recent_logs = (doc.recent_logs || []).slice(0, 25);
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
    const todayKey = getTodayDateKey(now);
    const monthKey = getMonthKey(now);
    const modelKey = (params.model || "gemini-flash").replace(/\./g, "_");
    const modelLabel = params.model || "gemini-flash";
    const featureKey = params.feature || "other";

    const doc = await loadRawDoc(targetUserId);

    doc.totals.prompt_tokens += promptTokens;
    doc.totals.output_tokens += outputTokens;
    doc.totals.total_tokens += totalTokens;
    doc.totals.requests += 1;

    // By feature
    if (!doc.by_feature[featureKey]) {
      doc.by_feature[featureKey] = {
        requests: 0,
        prompt_tokens: 0,
        output_tokens: 0,
        total_tokens: 0,
      };
    }
    doc.by_feature[featureKey].requests += 1;
    doc.by_feature[featureKey].prompt_tokens += promptTokens;
    doc.by_feature[featureKey].output_tokens += outputTokens;
    doc.by_feature[featureKey].total_tokens += totalTokens;

    // By model (use safe display key — Firestore map keys can safely store strings without dots or with safe key)
    if (!doc.by_model[modelLabel]) {
      doc.by_model[modelLabel] = {
        requests: 0,
        prompt_tokens: 0,
        output_tokens: 0,
        total_tokens: 0,
      };
    }
    void modelKey;
    doc.by_model[modelLabel].requests += 1;
    doc.by_model[modelLabel].prompt_tokens += promptTokens;
    doc.by_model[modelLabel].output_tokens += outputTokens;
    doc.by_model[modelLabel].total_tokens += totalTokens;

    // Daily
    if (!doc.daily_map[todayKey]) {
      doc.daily_map[todayKey] = {
        date: todayKey,
        prompt_tokens: 0,
        output_tokens: 0,
        total_tokens: 0,
        requests: 0,
      };
    }
    doc.daily_map[todayKey].prompt_tokens += promptTokens;
    doc.daily_map[todayKey].output_tokens += outputTokens;
    doc.daily_map[todayKey].total_tokens += totalTokens;
    doc.daily_map[todayKey].requests += 1;

    // Monthly
    if (!doc.monthly_map[monthKey]) {
      doc.monthly_map[monthKey] = {
        prompt_tokens: 0,
        output_tokens: 0,
        total_tokens: 0,
        requests: 0,
      };
    }
    doc.monthly_map[monthKey].prompt_tokens += promptTokens;
    doc.monthly_map[monthKey].output_tokens += outputTokens;
    doc.monthly_map[monthKey].total_tokens += totalTokens;
    doc.monthly_map[monthKey].requests += 1;

    // Recent log
    doc.recent_logs.unshift({
      id: `ai-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: now.toISOString(),
      feature: featureKey,
      model: modelLabel,
      prompt_tokens: promptTokens,
      output_tokens: outputTokens,
      total_tokens: totalTokens,
      cached: false,
    });

    await persistRawDoc(doc);
  } catch (err) {
    console.warn("[AiUsage] recordAiTokenUsage warning:", err);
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
      cached: true,
    });
    await persistRawDoc(doc);
  } catch (err) {
    console.warn("[AiUsage] recordAiCacheHit warning:", err);
  }
}

export async function getAiUsageStats(userId: string): Promise<AiUsageStats> {
  const targetUserId = resolveTargetUserId(userId);
  const doc = await loadRawDoc(targetUserId);
  return toPublicStats(doc);
}

export async function resetAiUsageStats(userId: string): Promise<AiUsageStats> {
  const targetUserId = resolveTargetUserId(userId);
  const empty = createEmptyDoc(targetUserId);
  await persistRawDoc(empty);
  return toPublicStats(empty);
}

