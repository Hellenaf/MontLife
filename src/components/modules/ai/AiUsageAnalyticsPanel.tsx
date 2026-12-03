"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Cpu,
  Coins,
  Wallet,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  RotateCcw,
  Loader2,
  SlidersHorizontal,
  ExternalLink,
  Activity,
  Sparkles,
  ShieldAlert,
  Gauge,
  Calendar,
  Plus,
  Check,
  X,
} from "lucide-react";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import type { AiUsageStats } from "@/services/aiUsageService";

type PeriodOption = "today" | "7d" | "14d" | "28d" | "month" | "90d";
type ChartMetric = "cost" | "tokens" | "requests";

const FEATURE_LABELS: Record<string, string> = {
  chat: "Chat Assistente IA",
  triage: "Triagem de Demandas",
  briefing: "Briefing Diário",
  notes: "Anotações com IA",
  task_assist: "Assistente na Demanda",
  categorize: "Categorização Automática",
  report_summary: "Parecer de Relatórios",
  wiki_guide: "Guia Wiki IA",
  other: "Outros recursos IA",
};

const PERIOD_OPTIONS: { id: PeriodOption; label: string }[] = [
  { id: "today", label: "Hoje" },
  { id: "7d", label: "7 dias" },
  { id: "14d", label: "14 dias" },
  { id: "28d", label: "28 dias" },
  { id: "month", label: "Mês atual" },
  { id: "90d", label: "90 dias" },
];

function fmtInt(n: number): string {
  return new Intl.NumberFormat("pt-BR").format(Math.round(n || 0));
}

function fmtCompact(n: number): string {
  if (!n) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return fmtInt(n);
}

function fmtBrl(n: number, decimals: number = 2): string {
  const val = Number.isFinite(n) ? n : 0;
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(val);
}

function fmtMonthLabel(ym: string): string {
  if (!ym || !ym.includes("-")) return ym;
  try {
    const [yr, mo] = ym.split("-");
    const d = new Date(Number(yr), Number(mo) - 1, 1);
    return format(d, "MMM/yyyy", { locale: ptBR });
  } catch {
    return ym;
  }
}

interface AiUsageAnalyticsPanelProps {
  onUsageLoaded?: (usage: AiUsageStats) => void;
  onNotify?: (message: string, variant?: "success" | "warning" | "danger") => void;
}

export function AiUsageAnalyticsPanel({
  onUsageLoaded,
  onNotify,
}: AiUsageAnalyticsPanelProps) {
  const [usage, setUsage] = useState<AiUsageStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [period, setPeriod] = useState<PeriodOption>("28d");
  const [chartMetric, setChartMetric] = useState<ChartMetric>("cost");

  // Financial config editor
  const [isEditingBilling, setIsEditingBilling] = useState(false);
  const [budgetInput, setBudgetInput] = useState("25");
  const [balanceInput, setBalanceInput] = useState("0");
  const [topupInput, setTopupInput] = useState("");
  const [rateInput, setRateInput] = useState("5.80");
  const [isSavingBilling, setIsSavingBilling] = useState(false);

  // Reset confirmation
  const [confirmReset, setConfirmReset] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const loadUsage = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/ai/usage", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.usage) {
          const u = data.usage as AiUsageStats;
          setUsage(u);
          setBudgetInput(String(u.billing.monthly_budget_brl ?? 25));
          setBalanceInput(String(u.prepaid.estimated_remaining_brl ?? 0));
          setRateInput(String(u.billing.usd_to_brl_rate ?? 5.8));
          onUsageLoaded?.(u);
        }
      }
    } catch {
      // ignore offline
    } finally {
      setIsLoading(false);
    }
  }, [onUsageLoaded]);

  useEffect(() => {
    loadUsage();
  }, [loadUsage]);

  const handleSaveBilling = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingBilling(true);
    try {
      const parseNum = (raw: string) =>
        Number(raw.trim().replace(",", "."));

      const budgetVal = parseNum(budgetInput);
      const rateVal = parseNum(rateInput);
      const topupVal = topupInput.trim() ? parseNum(topupInput) : 0;
      const balanceVal = parseNum(balanceInput);

      const body: Record<string, number> = {};
      if (Number.isFinite(budgetVal) && budgetVal > 0) {
        body.monthly_budget_brl = budgetVal;
      }
      if (Number.isFinite(rateVal) && rateVal > 0) {
        body.usd_to_brl_rate = rateVal;
      }
      if (Number.isFinite(topupVal) && topupVal > 0) {
        body.add_prepaid_topup_brl = topupVal;
      } else if (Number.isFinite(balanceVal) && balanceVal >= 0) {
        body.prepaid_balance_brl = balanceVal;
      }

      const res = await fetch("/api/ai/usage", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (res.ok && data.success && data.usage) {
        const u = data.usage as AiUsageStats;
        setUsage(u);
        setBudgetInput(String(u.billing.monthly_budget_brl));
        setBalanceInput(String(u.prepaid.estimated_remaining_brl));
        setRateInput(String(u.billing.usd_to_brl_rate));
        setTopupInput("");
        setIsEditingBilling(false);
        onUsageLoaded?.(u);
        onNotify?.("Orçamento mensal e saldo pré-pago salvos!", "success");
      }
    } finally {
      setIsSavingBilling(false);
    }
  };

  const handleResetCounters = async () => {
    setIsResetting(true);
    try {
      const res = await fetch("/api/ai/usage", { method: "DELETE" });
      const data = await res.json();
      if (res.ok && data.success && data.usage) {
        setUsage(data.usage);
        setConfirmReset(false);
        onUsageLoaded?.(data.usage);
        onNotify?.("Contadores de consumo zerados.", "success");
      }
    } finally {
      setIsResetting(false);
    }
  };

  // Filter daily series according to selected period
  const periodSeries = useMemo(() => {
    const all = usage?.daily_history || [];
    if (all.length === 0) return [];
    if (period === "today") return all.slice(-1);
    if (period === "7d") return all.slice(-7);
    if (period === "14d") return all.slice(-14);
    if (period === "28d") return all.slice(-28);
    if (period === "month") {
      const currentMonth = usage?.current_month.month || "";
      const filtered = all.filter((pt) => pt.date.startsWith(currentMonth));
      return filtered.length > 0 ? filtered : all.slice(-1);
    }
    return all; // 90d
  }, [usage, period]);

  const periodTotals = useMemo(() => {
    let prompt = 0;
    let output = 0;
    let total = 0;
    let reqs = 0;
    let errors = 0;
    let costUsd = 0;
    let costBrl = 0;

    for (const pt of periodSeries) {
      prompt += pt.prompt_tokens || 0;
      output += pt.output_tokens || 0;
      total += pt.total_tokens || 0;
      reqs += pt.requests || 0;
      errors += pt.errors || 0;
      costUsd += pt.cost_usd || 0;
      costBrl += pt.cost_brl || 0;
    }

    const attempts = reqs + errors;
    const successPct =
      attempts > 0 ? Math.round((reqs / attempts) * 1000) / 10 : 100;

    return {
      prompt,
      output,
      total,
      reqs,
      errors,
      successPct,
      costUsd,
      costBrl,
    };
  }, [periodSeries]);

  // Bucket 90-day view into 30 bars (3-day buckets) so it renders cleanly without cramping
  const chartBars = useMemo(() => {
    if (periodSeries.length <= 31) {
      return periodSeries.map((pt) => ({
        key: pt.date,
        label: pt.date.slice(5),
        value:
          chartMetric === "cost"
            ? pt.cost_brl
            : chartMetric === "tokens"
            ? pt.total_tokens
            : pt.requests + pt.errors,
        errors: pt.errors,
        tooltip: `${pt.date}: ${fmtBrl(pt.cost_brl, 4)} • ${fmtInt(
          pt.total_tokens
        )} tokens (${fmtInt(pt.prompt_tokens)} in / ${fmtInt(
          pt.output_tokens
        )} out) • ${pt.requests} ok / ${pt.errors} erro(s)`,
      }));
    }
    // 90d -> 30 buckets of 3 days
    const buckets: {
      key: string;
      label: string;
      value: number;
      errors: number;
      tooltip: string;
    }[] = [];
    for (let i = 0; i < periodSeries.length; i += 3) {
      const slice = periodSeries.slice(i, i + 3);
      const costBrl = slice.reduce((s, p) => s + p.cost_brl, 0);
      const tokens = slice.reduce((s, p) => s + p.total_tokens, 0);
      const reqs = slice.reduce((s, p) => s + p.requests, 0);
      const errs = slice.reduce((s, p) => s + p.errors, 0);
      const rangeLbl = `${slice[0].date.slice(5)}–${slice[slice.length - 1].date.slice(5)}`;
      buckets.push({
        key: slice[0].date,
        label: slice[0].date.slice(5),
        value:
          chartMetric === "cost"
            ? costBrl
            : chartMetric === "tokens"
            ? tokens
            : reqs + errs,
        errors: errs,
        tooltip: `${rangeLbl}: ${fmtBrl(costBrl, 4)} • ${fmtInt(
          tokens
        )} tokens • ${reqs} ok / ${errs} erro(s)`,
      });
    }
    return buckets;
  }, [periodSeries, chartMetric]);

  const maxChartVal = useMemo(() => {
    return Math.max(0.0001, ...chartBars.map((b) => b.value));
  }, [chartBars]);

  const featureRows = useMemo(() => {
    if (!usage?.by_feature) return [];
    return Object.entries(usage.by_feature)
      .map(([key, bucket]) => ({
        key,
        label: FEATURE_LABELS[key] || key,
        ...bucket,
      }))
      .sort((a, b) => b.cost_brl - a.cost_brl || b.total_tokens - a.total_tokens);
  }, [usage]);

  const modelRows = useMemo(() => {
    if (!usage?.by_model) return [];
    return Object.values(usage.by_model).sort(
      (a, b) => b.total_tokens - a.total_tokens
    );
  }, [usage]);

  const errorRows = useMemo(() => {
    if (!usage?.error_breakdown) return [];
    return Object.entries(usage.error_breakdown).sort((a, b) => b[1] - a[1]);
  }, [usage]);

  const cm = usage?.current_month;
  const billing = usage?.billing;
  const prepaid = usage?.prepaid;

  const projectionTone: "ok" | "warn" | "danger" =
    (cm?.projected_budget_pct || 0) >= 100
      ? "danger"
      : (cm?.projected_budget_pct || 0) >= 75
      ? "warn"
      : "ok";

  return (
    <div id="consumo-tokens" className="space-y-5">
      {/* 1. Header & Period Selector */}
      <section className="ml-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-[11px] bg-lavender-soft text-brand flex items-center justify-center shrink-0">
              <Cpu className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-ink">
                  Uso, Custos & Previsão Mensal da IA (API Gemini)
                </h2>
                <span className="px-2 py-0.5 rounded-[6px] bg-lavender-soft text-brand text-[10px] font-mono font-bold">
                  {billing?.tier_label || "Nível 1 (Pago)"}
                </span>
              </div>
              <p className="text-xs text-ink-muted mt-0.5">
                Acompanhe tokens reais (`usageMetadata`), projeção de gasto mensal em R$, saldo pré-pago, taxa de sucesso e limites por modelo.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsEditingBilling((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[9px] border text-xs font-semibold transition-colors cursor-pointer ${
                isEditingBilling
                  ? "bg-brand text-brand-fg border-brand"
                  : "bg-sidebar hover:bg-lavender-soft border-line text-ink"
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Orçamento & Saldo</span>
            </button>

            <button
              type="button"
              onClick={loadUsage}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[9px] bg-sidebar hover:bg-lavender-soft border border-line text-xs font-semibold text-ink cursor-pointer disabled:opacity-50"
            >
              {isLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-brand" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5 text-brand" />
              )}
              <span>Atualizar</span>
            </button>

            <a
              href="https://aistudio.google.com/spend"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[9px] bg-sidebar hover:bg-lavender-soft border border-line text-xs font-semibold text-brand"
              title="Abrir faturamento oficial no Google AI Studio"
            >
              <span>Fatura Cloud</span>
              <ExternalLink className="w-3 h-3" />
            </a>

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="p-1.5 rounded-[9px] bg-sidebar hover:bg-rose-500/10 border border-line text-ink-muted hover:text-rose-600 cursor-pointer"
                title="Zerar contadores de consumo"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            ) : (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleResetCounters}
                  disabled={isResetting}
                  className="px-2.5 py-1.5 rounded-[8px] bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                >
                  {isResetting ? "..." : "Zerar"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="p-1.5 rounded-[8px] bg-sidebar border border-line text-ink-muted cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Inline Budget & Prepaid Balance Config Form */}
        {isEditingBilling && (
          <form
            onSubmit={handleSaveBilling}
            className="p-4 rounded-[12px] bg-sidebar border border-brand/40 space-y-3 animate-in fade-in duration-150"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-ink">
                Configurar Teto Mensal, Saldo Pré-Pago e Cotação USD → BRL
              </p>
              <span className="text-[10px] text-ink-muted">
                Salvo na sua conta no Cloud Firestore
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-ink-muted block">
                  Gasto máximo mensal (R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={budgetInput}
                  onChange={(e) => setBudgetInput(e.target.value)}
                  placeholder="25,00"
                  className="w-full h-9 px-3 rounded-[9px] ml-input text-xs font-mono font-semibold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-ink-muted block">
                  Saldo pré-pago atual (R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={balanceInput}
                  onChange={(e) => setBalanceInput(e.target.value)}
                  placeholder="7,58"
                  className="w-full h-9 px-3 rounded-[9px] ml-input text-xs font-mono font-semibold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-ink-muted block">
                  Ou somar nova recarga (+ R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={topupInput}
                  onChange={(e) => setTopupInput(e.target.value)}
                  placeholder="Ex: 30,00"
                  className="w-full h-9 px-3 rounded-[9px] ml-input text-xs font-mono font-semibold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-ink-muted block">
                  Cotação dólar (1 USD = R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={rateInput}
                  onChange={(e) => setRateInput(e.target.value)}
                  placeholder="5,80"
                  className="w-full h-9 px-3 rounded-[9px] ml-input text-xs font-mono font-semibold"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <p className="text-[10px] text-ink-muted">
                Dica: informe o saldo atual da tela &ldquo;Faturamento da API Gemini&rdquo; (ex: R$ 7,58). A cada uso da IA, o MontLife descontará automaticamente o valor estimado.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditingBilling(false)}
                  className="px-3 py-1.5 rounded-[8px] bg-surface border border-line text-xs text-ink-muted cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingBilling}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[8px] bg-brand hover:bg-brand-hover text-brand-fg text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isSavingBilling ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>Salvar configuração</span>
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Period Filter Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-line">
          <div className="flex flex-wrap items-center gap-1">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`px-2.5 py-1 rounded-[8px] text-[11px] font-semibold transition-colors cursor-pointer ${
                  period === opt.id
                    ? "bg-brand text-brand-fg"
                    : "bg-sidebar text-ink-muted hover:text-ink hover:bg-lavender-soft border border-line"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <span className="text-[10px] font-mono text-ink-muted">
            Cotação ref.: US$ 1 = {fmtBrl(billing?.usd_to_brl_rate || 5.8)}
          </span>
        </div>
      </section>

      {/* 2. HERO FINANCIAL CONTROL ROW: Monthly Budget Forecast + Prepaid Credit Balance */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Card A: Gasto Mensal & Projeção até o fim do mês */}
        <div className="lg:col-span-7 ml-card p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-0.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-brand" />
                Gasto Máximo Mensal & Projeção ({fmtMonthLabel(cm?.month || "")})
              </span>
              <div className="flex items-baseline gap-2 flex-wrap pt-1">
                <span className="text-2xl sm:text-3xl font-black font-mono text-ink tabular">
                  {fmtBrl(cm?.cost_brl || 0)}
                </span>
                <span className="text-sm font-mono text-ink-muted">
                  / {fmtBrl(billing?.monthly_budget_brl || 25)}
                </span>
                <span className="text-xs font-mono font-bold text-brand">
                  ({(cm?.budget_used_pct || 0).toFixed(1)}%)
                </span>
              </div>
            </div>

            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[8px] text-[11px] font-semibold shrink-0 ${
                projectionTone === "danger"
                  ? "bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30"
                  : projectionTone === "warn"
                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30"
                  : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30"
              }`}
            >
              {projectionTone === "danger" ? (
                <AlertTriangle className="w-3.5 h-3.5" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>
                Projeção mês: {fmtBrl(cm?.projected_month_cost_brl || 0)}
              </span>
            </span>
          </div>

          {/* Progress Bar: Spent + Projected Ghost Bar */}
          <div className="space-y-1.5">
            <div className="relative h-2.5 rounded-full bg-lavender-soft overflow-hidden">
              {/* Projected marker bar */}
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-lavender-strong transition-all duration-300"
                style={{ width: `${Math.min(100, cm?.projected_budget_pct || 0)}%` }}
                title={`Projeção até o fim do mês: ${fmtBrl(cm?.projected_month_cost_brl || 0)}`}
              />
              {/* Actual spent bar */}
              <div
                className={`relative h-full rounded-full transition-all duration-300 ${
                  projectionTone === "danger"
                    ? "bg-rose-500"
                    : projectionTone === "warn"
                    ? "bg-amber-500"
                    : "bg-brand"
                }`}
                style={{ width: `${Math.min(100, cm?.budget_used_pct || 0)}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
              <span>
                Dia <strong className="font-mono text-ink">{cm?.days_elapsed || 1}</strong> de{" "}
                <strong className="font-mono text-ink">{cm?.days_in_month || 30}</strong> •
                Média diária:{" "}
                <strong className="font-mono text-ink">
                  {fmtBrl(cm?.daily_avg_cost_brl || 0, 4)}/dia
                </strong>
              </span>
              <span>
                Restam no teto:{" "}
                <strong className="font-mono text-emerald-600 dark:text-emerald-400">
                  {fmtBrl(cm?.remaining_budget_brl || 0)}
                </strong>
              </span>
            </div>
          </div>

          {/* 3 Mini Forecast Facts */}
          <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-line">
            <div className="p-2.5 rounded-[9px] bg-sidebar border border-line">
              <p className="text-[10px] text-ink-muted">Custo / chamada</p>
              <p className="text-xs font-bold font-mono text-ink mt-0.5">
                {fmtBrl(cm?.avg_cost_per_request_brl || 0, 4)}
              </p>
            </div>
            <div className="p-2.5 rounded-[9px] bg-sidebar border border-line">
              <p className="text-[10px] text-ink-muted">Projeção tokens/mês</p>
              <p className="text-xs font-bold font-mono text-brand mt-0.5">
                {fmtCompact(cm?.projected_month_tokens || 0)}
              </p>
            </div>
            <div className="p-2.5 rounded-[9px] bg-sidebar border border-line">
              <p className="text-[10px] text-ink-muted">Chamadas no teto</p>
              <p className="text-xs font-bold font-mono text-ink mt-0.5">
                {cm?.estimated_remaining_requests_in_budget !== null &&
                cm?.estimated_remaining_requests_in_budget !== undefined
                  ? `~${fmtCompact(cm.estimated_remaining_requests_in_budget)}`
                  : "Ilimitado"}
              </p>
            </div>
          </div>
        </div>

        {/* Card B: Saldo Pré-Pago & Autonomia */}
        <div className="lg:col-span-5 ml-card p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-brand" />
                Saldo de Crédito Pré-Pago
              </span>
              <button
                type="button"
                onClick={() => setIsEditingBilling(true)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] bg-lavender-soft hover:bg-lavender-mid text-brand text-[10px] font-semibold cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Ajustar / Recarga
              </button>
            </div>

            {prepaid && prepaid.configured_balance_brl > 0 ? (
              <>
                <div className="space-y-0.5">
                  <p className="text-2xl sm:text-3xl font-black font-mono text-ink tabular">
                    {fmtBrl(prepaid.estimated_remaining_brl)}
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    Base informada: <strong className="font-mono text-ink">{fmtBrl(prepaid.configured_balance_brl)}</strong> •
                    Descontado desde o ajuste:{" "}
                    <strong className="font-mono text-rose-600 dark:text-rose-400">
                      -{fmtBrl(prepaid.spent_since_update_brl, 4)}
                    </strong>
                  </p>
                </div>

                <div className="p-3 rounded-[10px] bg-sidebar border border-line space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-ink-muted font-medium">Autonomia estimada</span>
                    <strong className="font-mono text-brand">
                      {prepaid.estimated_days_remaining !== null
                        ? prepaid.estimated_days_remaining > 365
                          ? "> 1 ano"
                          : `~${prepaid.estimated_days_remaining} dias`
                        : "Ritmo baixíssimo"}
                    </strong>
                  </div>
                  <p className="text-[10px] text-ink-muted">
                    {prepaid.updated_at
                      ? `Saldo atualizado em ${format(
                          parseISO(prepaid.updated_at),
                          "dd/MM/yyyy 'às' HH:mm",
                          { locale: ptBR }
                        )}`
                      : "Baseado no ritmo médio diário deste mês."}
                  </p>
                </div>
              </>
            ) : (
              <div className="p-4 rounded-[10px] bg-sidebar border border-dashed border-line space-y-2.5">
                <p className="text-xs font-semibold text-ink">
                  Controle seu saldo pré-pago do Google Cloud aqui
                </p>
                <p className="text-[11px] text-ink-muted leading-relaxed">
                  Informe seu saldo atual de créditos da API Gemini (ex.: <strong>R$ 7,58</strong>) para acompanhar quanto ainda resta e quantos dias ele vai durar no seu ritmo atual.
                </p>
                <button
                  type="button"
                  onClick={() => setIsEditingBilling(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] bg-brand hover:bg-brand-hover text-brand-fg text-xs font-semibold cursor-pointer"
                >
                  <Wallet className="w-3.5 h-3.5" />
                  <span>Informar saldo pré-pago</span>
                </button>
              </div>
            )}
          </div>

          <div className="pt-2.5 border-t border-line flex items-center justify-between text-[11px] text-ink-muted">
            <span>Economia com cache local:</span>
            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
              {fmtCompact(usage?.totals.estimated_tokens_saved || 0)} tok (
              {fmtBrl(usage?.totals.estimated_savings_brl || 0, 4)})
            </span>
          </div>
        </div>
      </section>

      {/* 3. FOUR CORE METRIC CARDS FOR SELECTED PERIOD (Matching Google AI Studio) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="ml-card p-4 space-y-1">
          <span className="text-[11px] font-medium text-ink-muted">
            Tokens de entrada
          </span>
          <p className="text-xl sm:text-2xl font-black font-mono text-ink tabular">
            {fmtInt(periodTotals.prompt)}
          </p>
          <p className="text-[10px] font-mono text-ink-muted">
            Acumulado: {fmtCompact(usage?.totals.prompt_tokens || 0)}
          </p>
        </div>

        <div className="ml-card p-4 space-y-1">
          <span className="text-[11px] font-medium text-ink-muted">
            Tokens de saída
          </span>
          <p className="text-xl sm:text-2xl font-black font-mono text-brand tabular">
            {fmtInt(periodTotals.output)}
          </p>
          <p className="text-[10px] font-mono text-ink-muted">
            Acumulado: {fmtCompact(usage?.totals.output_tokens || 0)}
          </p>
        </div>

        <div className="ml-card p-4 space-y-1">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-ink-muted">
              Solicitações & Sucesso
            </span>
            <span
              className={`text-[10px] font-mono font-bold ${
                periodTotals.successPct >= 95
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-amber-600 dark:text-amber-400"
              }`}
            >
              {periodTotals.successPct}%
            </span>
          </div>
          <p className="text-xl sm:text-2xl font-black font-mono text-ink tabular">
            {fmtInt(periodTotals.reqs)}
          </p>
          <p className="text-[10px] font-mono text-ink-muted">
            {periodTotals.errors > 0 ? (
              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                {periodTotals.errors} erro(s) no período
              </span>
            ) : (
              "0 erros no período"
            )}
          </p>
        </div>

        <div className="ml-card p-4 space-y-1">
          <span className="text-[11px] font-medium text-ink-muted flex items-center justify-between">
            <span>Custo no período</span>
            <Coins className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          </span>
          <p className="text-xl sm:text-2xl font-black font-mono text-ink tabular">
            {fmtBrl(periodTotals.costBrl, 4)}
          </p>
          <p className="text-[10px] font-mono text-ink-muted">
            US$ {periodTotals.costUsd.toFixed(5)} • Total: {fmtBrl(usage?.estimated_cost_brl || 0)}
          </p>
        </div>
      </section>

      {/* 4. DAILY CHART + API ERRORS BREAKDOWN */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 ml-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-brand" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink">
                Evolução no período selecionado
              </h3>
            </div>
            <div className="inline-flex p-0.5 rounded-[8px] bg-canvas border border-line">
              {(
                [
                  { id: "cost", label: "Custo (R$)" },
                  { id: "tokens", label: "Tokens" },
                  { id: "requests", label: "Solicitações" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setChartMetric(m.id)}
                  className={`px-2.5 py-1 rounded-[6px] text-[10px] font-semibold cursor-pointer ${
                    chartMetric === m.id
                      ? "bg-surface text-brand shadow-xs-subtle"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div
            className="grid gap-1 items-end h-[112px] pt-2 border-b border-line pb-1"
            style={{
              gridTemplateColumns: `repeat(${Math.max(1, chartBars.length)}, minmax(0, 1fr))`,
            }}
          >
            {chartBars.map((b) => {
              const pct =
                b.value > 0
                  ? Math.max(10, Math.round((b.value / maxChartVal) * 100))
                  : 4;
              const barColor =
                chartMetric === "requests" && b.errors > 0
                  ? "bg-amber-500"
                  : b.value > 0
                  ? "bg-brand"
                  : "bg-lavender-soft";
              return (
                <div
                  key={b.key}
                  title={b.tooltip}
                  className="h-full flex flex-col justify-end items-center"
                >
                  <div
                    className={`w-full max-w-[18px] rounded-t-[3px] transition-all duration-200 ${barColor}`}
                    style={{ height: `${pct}%` }}
                  />
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between text-[10px] font-mono text-ink-muted">
            <span>{chartBars[0]?.label || ""}</span>
            <span>
              Pico:{" "}
              {chartMetric === "cost"
                ? fmtBrl(maxChartVal <= 0.0001 ? 0 : maxChartVal, 4)
                : fmtCompact(maxChartVal <= 0.0001 ? 0 : maxChartVal)}
            </span>
            <span>{chartBars[chartBars.length - 1]?.label || ""}</span>
          </div>
        </div>

        {/* API Errors & Health Card */}
        <div className="lg:col-span-4 ml-card p-5 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-brand" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-ink">
                  Saúde & Erros da API
                </h3>
              </div>
              <span className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                {usage?.totals.success_rate_pct ?? 100}% OK
              </span>
            </div>

            {errorRows.length === 0 ? (
              <div className="p-4 rounded-[10px] bg-sidebar border border-line text-center space-y-1">
                <CheckCircle2 className="w-5 h-5 text-emerald-500 mx-auto" />
                <p className="text-xs font-semibold text-ink">
                  Nenhum erro registrado
                </p>
                <p className="text-[11px] text-ink-muted">
                  A cascata Gemini agora evita modelos indisponíveis (404) e não aciona modelos Pro caros por acidente.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {errorRows.map(([code, cnt]) => (
                  <div
                    key={code}
                    className="px-3 py-2 rounded-[9px] bg-sidebar border border-line flex items-center justify-between text-xs"
                  >
                    <span className="font-mono text-rose-600 dark:text-rose-400 font-semibold">
                      {code}
                    </span>
                    <span className="font-mono font-bold text-ink">{cnt}x</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <p className="text-[10px] text-ink-muted border-t border-line pt-2.5">
            Proteção ativa: modelos com erro 404 são pulados automaticamente por 6h para reduzir falhas e latência.
          </p>
        </div>
      </section>

      {/* 5. RATE LIMITS (TIER 1) & COST PER MODEL */}
      <section className="ml-card p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gauge className="w-4 h-4 text-brand" />
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink">
                Limites de Taxa (Nível 1) & Custo por Modelo
              </h3>
              <p className="text-[11px] text-ink-muted">
                Pico de uso registrado no MontLife comparado aos limites do Nível 1 (RPM, TPM e RPD).
              </p>
            </div>
          </div>
        </div>

        {modelRows.length === 0 ? (
          <p className="text-xs text-ink-muted py-4 text-center bg-sidebar rounded-[10px] border border-line">
            Ainda não há chamadas registradas por modelo. Faça uma pergunta no Assistente IA ou crie uma demanda com Triagem IA para popular esta tabela.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border border-line rounded-[10px] overflow-hidden">
              <thead className="bg-sidebar border-b border-line text-[11px] text-ink-muted">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Modelo</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Chamadas</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Tokens (In / Out)</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Custo (R$)</th>
                  <th className="py-2.5 px-3 font-semibold">Pico RPM</th>
                  <th className="py-2.5 px-3 font-semibold">Pico TPM</th>
                  <th className="py-2.5 px-3 font-semibold">Pico RPD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {modelRows.map((m) => (
                  <tr key={m.model} className="hover:bg-sidebar transition-colors">
                    <td className="py-2.5 px-3 font-mono font-semibold text-ink whitespace-nowrap">
                      {m.model}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-right text-ink">
                      {fmtInt(m.requests)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-right text-ink-muted whitespace-nowrap">
                      {fmtCompact(m.prompt_tokens)} / {fmtCompact(m.output_tokens)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-right font-bold text-brand whitespace-nowrap">
                      {fmtBrl(m.cost_brl, 4)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-ink-muted whitespace-nowrap">
                      {fmtInt(m.peak_rpm)} / {fmtCompact(m.limit_rpm)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-ink-muted whitespace-nowrap">
                      {fmtCompact(m.peak_tpm)} / {fmtCompact(m.limit_tpm)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-ink-muted whitespace-nowrap">
                      {fmtInt(m.peak_rpd)} / {fmtCompact(m.limit_rpd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 6. COST BY FEATURE + MONTH-BY-MONTH LEDGER */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Cost & Tokens by MontLife Feature */}
        <div className="lg:col-span-6 ml-card p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-brand" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink">
                Onde você mais gasta IA no MontLife
              </h3>
            </div>
            <span className="text-[10px] font-mono text-ink-muted">
              Custo & tokens por recurso
            </span>
          </div>

          {featureRows.length === 0 ? (
            <p className="text-xs text-ink-muted py-6 text-center bg-sidebar rounded-[10px] border border-line">
              Nenhum recurso de IA acionado ainda.
            </p>
          ) : (
            <div className="space-y-2.5">
              {featureRows.map((f) => {
                const totalTok = Math.max(1, usage?.totals.total_tokens || 1);
                const share = Math.round((f.total_tokens / totalTok) * 100);
                return (
                  <div key={f.key} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-ink truncate">
                        {f.label}{" "}
                        <span className="text-[10px] font-mono text-ink-muted">
                          ({f.requests}x)
                        </span>
                      </span>
                      <span className="font-mono text-[11px] shrink-0">
                        <strong className="text-brand">{fmtBrl(f.cost_brl, 4)}</strong>{" "}
                        <span className="text-ink-muted">
                          • {fmtCompact(f.total_tokens)} ({share}%)
                        </span>
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-lavender-soft overflow-hidden">
                      <div
                        className="h-full rounded-full bg-brand"
                        style={{ width: `${Math.max(4, share)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Monthly Ledger (Mês a Mês) */}
        <div className="lg:col-span-6 ml-card p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-brand" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink">
                Fechamento Mensal (Mês a Mês)
              </h3>
            </div>
            <span className="text-[10px] font-mono text-ink-muted">
              Conferência com fatura GCP
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border border-line rounded-[10px] overflow-hidden">
              <thead className="bg-sidebar border-b border-line text-[11px] text-ink-muted">
                <tr>
                  <th className="py-2 px-3 font-semibold">Mês</th>
                  <th className="py-2 px-3 font-semibold text-right">Chamadas</th>
                  <th className="py-2 px-3 font-semibold text-right">Tokens</th>
                  <th className="py-2 px-3 font-semibold text-right">Est. (R$)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {(usage?.monthly_history || []).slice(0, 6).map((m) => (
                  <tr key={m.month} className="hover:bg-sidebar">
                    <td className="py-2 px-3 font-semibold text-ink capitalize">
                      {fmtMonthLabel(m.month)}
                    </td>
                    <td className="py-2 px-3 font-mono text-right text-ink">
                      {fmtInt(m.requests)}
                    </td>
                    <td className="py-2 px-3 font-mono text-right text-ink-muted">
                      {fmtCompact(m.total_tokens)}
                    </td>
                    <td className="py-2 px-3 font-mono text-right font-bold text-brand">
                      {fmtBrl(m.cost_brl, 4)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 6B. HISTÓRICO DE RECARGAS & FATURAS */}
      <section className="ml-card p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-brand" />
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink">
                Histórico de Recargas & Faturas (Pré-pago)
              </h3>
              <p className="text-[11px] text-ink-muted">
                Total recarregado:{" "}
                <strong className="font-mono text-ink">
                  {fmtBrl(prepaid?.total_recharged_brl || 0)}
                </strong>{" "}
                • Saldo estimado atual:{" "}
                <strong className="font-mono text-brand">
                  {fmtBrl(prepaid?.estimated_remaining_brl || 0)}
                </strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsEditingBilling(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] bg-brand hover:bg-brand-hover text-brand-fg text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Registrar recarga</span>
          </button>
        </div>

        {(usage?.transactions?.length || 0) === 0 ? (
          <p className="text-xs text-ink-muted py-4 text-center bg-sidebar rounded-[10px] border border-line">
            Nenhuma recarga registrada ainda. Clique em &ldquo;Registrar recarga&rdquo; acima quando adicionar créditos no Google Cloud.
          </p>
        ) : (
          <div className="divide-y divide-line border border-line rounded-[10px] overflow-hidden bg-surface">
            {usage!.transactions.map((tx) => {
              const isPositive = tx.amount_brl >= 0;
              let formattedDate = tx.date;
              try {
                formattedDate = format(parseISO(tx.date), "dd/MM/yyyy", {
                  locale: ptBR,
                });
              } catch {}
              return (
                <div
                  key={tx.id}
                  className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-sidebar transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-[11px] text-ink-muted shrink-0">
                      {formattedDate}
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-ink truncate">
                        {tx.description}
                      </p>
                      {tx.reference && (
                        <p className="text-[10px] font-mono text-ink-muted">
                          {tx.reference}
                        </p>
                      )}
                    </div>
                  </div>
                  <span
                    className={`font-mono font-bold shrink-0 ${
                      isPositive
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    {isPositive ? "+" : ""}
                    {fmtBrl(tx.amount_brl)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 7. EXPANDABLE RECENT CALL LOGS */}
      {(usage?.recent_logs?.length || 0) > 0 && (
        <details className="ml-card overflow-hidden">
          <summary className="px-4 py-3 text-xs font-bold text-ink bg-sidebar cursor-pointer select-none flex items-center justify-between">
            <span>Registro detalhado das últimas chamadas ({usage?.recent_logs.length})</span>
            <span className="text-[10px] font-mono text-ink-muted">Expandir</span>
          </summary>
          <div className="divide-y divide-line border-t border-line max-h-64 overflow-y-auto">
            {usage!.recent_logs.slice(0, 20).map((log) => (
              <div
                key={log.id}
                className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-[10px] text-ink-muted">
                    {format(parseISO(log.timestamp), "dd/MM HH:mm", { locale: ptBR })}
                  </span>
                  <span className="font-semibold text-ink truncate">
                    {FEATURE_LABELS[log.feature] || log.feature}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-sidebar border border-line text-[9px] font-mono text-ink-muted">
                    {log.model}
                  </span>
                </div>

                {log.status === "error" ? (
                  <span className="font-mono text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                    Erro: {log.error_code || "API"}
                  </span>
                ) : log.cached ? (
                  <span className="font-mono text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                    Cache (R$ 0,00)
                  </span>
                ) : (
                  <span className="font-mono text-[10px] text-ink-muted">
                    <strong className="text-brand">{fmtBrl(log.cost_brl, 4)}</strong> •{" "}
                    {fmtInt(log.total_tokens)} tok ({log.prompt_tokens} in / {log.output_tokens} out)
                  </span>
                )}
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

