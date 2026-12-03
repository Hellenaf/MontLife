"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  User,
  Palette,
  Layers,
  ShieldCheck,
  Plug,
  Bell,
  Layout,
  Sparkles,
  RefreshCw,
  Sun,
  Moon,
  LogOut,
  Plus,
  CheckCircle2,
  RotateCcw,
  Trash2,
  Wifi,
  WifiOff,
  ExternalLink,
  Crown,
  Download,
  Mail,
  Sliders,
  Cpu,
  Database,
} from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import { useWorkspace, isTaskMatchingWorkspace } from "@/context/WorkspaceContext";
import { AiUsageAnalyticsPanel } from "@/components/modules/ai/AiUsageAnalyticsPanel";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import type { AiUsageStats } from "@/services/aiUsageService";

type SettingsSection = "conta" | "preferencias" | "ia-custos" | "dados";

const SECTIONS: {
  id: SettingsSection;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: "conta",
    label: "Perfil, Workspaces & Contas",
    desc: "Conta mestra, espaços e Google",
    icon: User,
  },
  {
    id: "preferencias",
    label: "Aparência, Layout, IA & Alertas",
    desc: "Tema, SplitView, estilo IA e notificações",
    icon: Palette,
  },
  {
    id: "ia-custos",
    label: "Uso, Custos & Previsão IA",
    desc: "Tokens Gemini, R$, saldo e limites",
    icon: Cpu,
  },
  {
    id: "dados",
    label: "Integrações, Sincronização & Dados",
    desc: "Agenda Google, offline e backup JSON",
    icon: Database,
  },
];

function resolveTabParam(raw?: string | null): SettingsSection {
  const key = (raw || "").toLowerCase().trim();
  if (
    key === "ia-custos" ||
    key === "tokens" ||
    key === "custos" ||
    key === "uso-ia"
  ) {
    return "ia-custos";
  }
  if (
    key === "aparencia" ||
    key === "layout" ||
    key === "ia" ||
    key === "notificacoes" ||
    key === "preferencias"
  ) {
    return "preferencias";
  }
  if (key === "integracoes" || key === "sincronizacao" || key === "dados") {
    return "dados";
  }
  return "conta";
}

function formatNumberPt(n: number): string {
  return new Intl.NumberFormat("pt-BR").format(Math.round(n || 0));
}

function formatCompactTokens(n: number): string {
  if (!n) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  return formatNumberPt(n);
}

export function SettingsWorkspaceView() {
  const searchParams = useSearchParams();
  const { theme, setTheme } = useTheme();
  const {
    tasks,
    notes,
    accounts,
    currentUser,
    accountFilter,
    setAccountFilter,
    isOnline,
    isSyncingGoogle,
    offlinePendingCount,
    lastSyncedAt,
    triggerGoogleSync,
    handleLogout,
    setIsAccountsModalOpen,
    setUndoToast,
    prefs,
    updatePrefs,
    setSplitRatio,
    setTaskDensity,
    resetPreferences,
  } = useWorkspace();

  const tabParam = searchParams?.get("tab");
  const [activeTab, setActiveTab] = useState<SettingsSection>(() =>
    resolveTabParam(tabParam)
  );
  const [pushStatus, setPushStatus] = useState<string>("default");
  const [chatStyle, setChatStyle] = useState<"objetivo" | "detalhado" | "executivo">(
    "objetivo"
  );

  // Live Gemini AI summary for sidebar quick card
  const [aiUsage, setAiUsage] = useState<AiUsageStats | null>(null);

  useEffect(() => {
    if (tabParam) {
      setActiveTab(resolveTabParam(tabParam));
    }
  }, [tabParam]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if ("Notification" in window) {
      setPushStatus(Notification.permission);
    }
    try {
      const savedStyle = localStorage.getItem("montlife_ai_chat_style");
      if (
        savedStyle === "objetivo" ||
        savedStyle === "detalhado" ||
        savedStyle === "executivo"
      ) {
        setChatStyle(savedStyle);
      }
    } catch {}
  }, []);

  const loadAiUsageSummary = useCallback(async () => {
    try {
      const res = await fetch("/api/ai/usage", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.usage) {
          setAiUsage(data.usage);
        }
      }
    } catch {
      // ignore offline
    }
  }, []);

  useEffect(() => {
    loadAiUsageSummary();
  }, [loadAiUsageSummary]);

  const masterEmail = useMemo(
    () => (currentUser?.email || "").toLowerCase().trim(),
    [currentUser?.email]
  );

  const isAccountMaster = (email?: string, index?: number) => {
    const clean = (email || "").toLowerCase().trim();
    if (masterEmail && clean) return clean === masterEmail;
    return index === 0;
  };

  const requestNotificationPermission = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    const perm = await Notification.requestPermission();
    setPushStatus(perm);
    setUndoToast({
      id: `notif-${Date.now()}`,
      message:
        perm === "granted"
          ? "Notificações Web Push ativadas!"
          : "Permissão de notificação não concedida.",
      variant: perm === "granted" ? "success" : "warning",
    });
  };

  const testBrowserNotification = () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted") {
      requestNotificationPermission();
      return;
    }
    new Notification("MontLife — Teste de Notificação", {
      body: "Seus alertas de lembrete e vencimento estão funcionando perfeitamente!",
      icon: "/icon-192x192.png",
    });
  };

  const clearLocalCache = () => {
    if (typeof window === "undefined" || !currentUser?.userId) return;
    try {
      localStorage.removeItem(`montlife_cached_tasks_${currentUser.userId}`);
      localStorage.removeItem(`montlife_cached_notes_${currentUser.userId}`);
      setUndoToast({
        id: `cache-${Date.now()}`,
        message: "Cache local limpo",
        detail: "Os dados no Cloud Firestore permanecem intactos.",
        variant: "success",
      });
    } catch {}
  };

  const handleExportLocalBackup = () => {
    if (typeof window === "undefined") return;
    let wikiCustom: unknown[] = [];
    try {
      const raw = localStorage.getItem(
        `montlife_offline_wiki_${currentUser?.userId || "local"}`
      );
      if (raw) wikiCustom = JSON.parse(raw);
    } catch {}

    const payload = {
      exported_at: new Date().toISOString(),
      master_email: currentUser?.email || "",
      tasks,
      notes,
      wiki_articles: wikiCustom,
      ai_usage: aiUsage,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `montlife-backup-${format(new Date(), "yyyy-MM-dd")}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setUndoToast({
      id: `backup-${Date.now()}`,
      message: "Backup JSON exportado com sucesso",
      variant: "success",
    });
  };

  const workTasks = tasks.filter((t) => isTaskMatchingWorkspace(t, "work"));
  const personalTasks = tasks.filter((t) => isTaskMatchingWorkspace(t, "personal"));
  const completedTotal = tasks.filter((t) => t.status === "COMPLETED").length;

  return (
    <div className="flex-1 min-h-0 w-full h-full flex flex-col lg:flex-row overflow-hidden bg-canvas">
      {/* Left Consolidated 3-Section Navigation */}
      <aside className="w-full lg:w-[292px] shrink-0 bg-sidebar border-b lg:border-b-0 lg:border-r border-line p-3.5 overflow-x-auto lg:overflow-y-auto flex flex-col justify-between gap-4">
        <div className="space-y-2">
          <p className="hidden lg:block px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
            Configurações do sistema
          </p>
          <div className="flex lg:flex-col gap-1.5">
            {SECTIONS.map((sec) => {
              const Icon = sec.icon;
              const active = activeTab === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveTab(sec.id)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-left transition-colors whitespace-nowrap lg:whitespace-normal shrink-0 cursor-pointer ${
                    active
                      ? "bg-lavender-soft text-ink font-semibold border border-lavender-mid"
                      : "text-ink-muted hover:text-ink hover:bg-lavender-soft border border-transparent font-medium"
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? "text-brand" : "text-ink-muted"
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-xs leading-tight">{sec.label}</p>
                    <p className="hidden lg:block text-[10px] text-ink-muted truncate mt-0.5">
                      {sec.desc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Compact AI Cost & Forecast Quick Summary Card in Sidebar */}
        <button
          type="button"
          onClick={() => setActiveTab("ia-custos")}
          className={`hidden lg:block w-full p-3.5 rounded-[12px] border text-left space-y-2 transition-colors cursor-pointer ${
            activeTab === "ia-custos"
              ? "bg-lavender-soft border-brand"
              : "bg-surface border-line hover:border-brand"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-ink">
              <Cpu className="w-3.5 h-3.5 text-brand" />
              Gasto IA no mês
            </span>
            <span className="text-[10px] font-mono text-brand font-semibold">
              Detalhes
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-lg font-bold font-mono text-ink tabular">
              R$ {(aiUsage?.current_month.cost_brl || 0).toFixed(2).replace(".", ",")}
            </span>
            <span className="text-[10px] font-mono text-ink-muted">
              / R$ {(aiUsage?.billing.monthly_budget_brl || 25).toFixed(0)}
            </span>
          </div>
          <p className="text-[10px] text-ink-muted font-mono">
            Proj.: R${" "}
            {(aiUsage?.current_month.projected_month_cost_brl || 0)
              .toFixed(2)
              .replace(".", ",")}{" "}
            • {formatCompactTokens(aiUsage?.current_month.total_tokens || 0)} tok
          </p>
        </button>
      </aside>

      {/* Right Expansive Settings Content Panel */}
      <main className="flex-1 min-w-0 h-full overflow-y-auto p-5 sm:p-8 lg:px-10">
        <div className="w-full max-w-6xl space-y-8 pb-8">
          {/* ================================================================ */}
          {/* ABA 1: PERFIL, WORKSPACES & CONTAS GOOGLE                        */}
          {/* ================================================================ */}
          {activeTab === "conta" && (
            <div className="space-y-8">
              {/* 1A. Perfil Mestre */}
              <section className="space-y-4">
                <div>
                  <h1 className="text-xl font-bold text-ink">
                    Perfil, Workspaces & Contas Google
                  </h1>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Gerencie sua Conta Mestra, alterne seus espaços operacionais e controle contas Google conectadas.
                  </p>
                </div>

                <div className="ml-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
                  <div className="flex items-center gap-4">
                    {currentUser?.picture ? (
                      <img
                        src={currentUser.picture}
                        alt={currentUser.name}
                        className="w-16 h-16 rounded-[14px] border border-line object-cover"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-[14px] bg-brand text-brand-fg font-bold text-xl flex items-center justify-center">
                        {(currentUser?.name || "ML").slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-bold text-ink">
                          {currentUser?.name || "Usuário MontLife"}
                        </h2>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] bg-lavender-soft border border-lavender-mid text-brand text-[10px] font-bold">
                          <Crown className="w-3 h-3" /> Conta Mestra
                        </span>
                      </div>
                      <p className="text-xs text-ink-muted flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-brand" />
                        {currentUser?.email || "Sem e-mail identificado"}
                      </p>
                      <p className="text-[11px] font-mono text-ink-muted">
                        Master UID: {currentUser?.userId || "—"}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleLogout}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[10px] border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/15 text-xs font-semibold cursor-pointer shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Encerrar sessão</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className="ml-card p-4 space-y-1">
                    <p className="text-[11px] text-ink-muted">Total de demandas</p>
                    <p className="text-2xl font-bold font-mono text-ink">{tasks.length}</p>
                  </div>
                  <div className="ml-card p-4 space-y-1">
                    <p className="text-[11px] text-ink-muted">Demandas concluídas</p>
                    <p className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
                      {completedTotal}
                    </p>
                  </div>
                  <div className="ml-card p-4 space-y-1">
                    <p className="text-[11px] text-ink-muted">Anotações ativas</p>
                    <p className="text-2xl font-bold font-mono text-brand">
                      {notes.filter((n) => !n.archived).length}
                    </p>
                  </div>
                  <div className="ml-card p-4 space-y-1">
                    <p className="text-[11px] text-ink-muted">Contas vinculadas</p>
                    <p className="text-2xl font-bold font-mono text-ink">{accounts.length}</p>
                  </div>
                </div>
              </section>

              {/* 1B. Workspaces */}
              <section className="space-y-3 pt-4 border-t border-line">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-brand" />
                  <div>
                    <h2 className="text-sm font-bold text-ink">Workspaces</h2>
                    <p className="text-xs text-ink-muted">
                      Alterne o contexto ativo entre visão consolidada, Trabalho e Pessoal.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {[
                    {
                      id: "all",
                      label: "Todos os espaços",
                      total: tasks.length,
                      open: tasks.filter(
                        (t) => t.status !== "COMPLETED" && t.status !== "CANCELED"
                      ).length,
                      desc: "Visão consolidada de Trabalho e Pessoal",
                    },
                    {
                      id: "work",
                      label: "Trabalho",
                      total: workTasks.length,
                      open: workTasks.filter(
                        (t) => t.status !== "COMPLETED" && t.status !== "CANCELED"
                      ).length,
                      desc: "Demandas corporativas, TI, BI e reuniões",
                    },
                    {
                      id: "personal",
                      label: "Pessoal",
                      total: personalTasks.length,
                      open: personalTasks.filter(
                        (t) => t.status !== "COMPLETED" && t.status !== "CANCELED"
                      ).length,
                      desc: "Rotina pessoal, saúde, estudos e lembretes",
                    },
                  ].map((ws) => {
                    const active = accountFilter === ws.id;
                    return (
                      <button
                        key={ws.id}
                        type="button"
                        onClick={() => setAccountFilter(ws.id)}
                        className={`p-5 rounded-[12px] border text-left transition-all cursor-pointer space-y-2 ${
                          active
                            ? "bg-lavender-soft border-brand ring-1 ring-brand/25"
                            : "bg-surface border-line hover:border-lavender-strong"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-bold text-ink">{ws.label}</p>
                          {active && (
                            <span className="px-2 py-0.5 rounded-[6px] bg-brand text-brand-fg text-[10px] font-bold">
                              Ativo
                            </span>
                          )}
                        </div>
                        <p className="text-2xl font-bold font-mono text-brand">{ws.total}</p>
                        <p className="text-[11px] font-mono text-ink">
                          {ws.open} em aberto
                        </p>
                        <p className="text-xs text-ink-muted">{ws.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 1C. Contas Google (com indicação explícita de Conta Mestra) */}
              <section className="space-y-4 pt-4 border-t border-line">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-brand" />
                    <div>
                      <h2 className="text-sm font-bold text-ink">Contas Google</h2>
                      <p className="text-xs text-ink-muted">
                        A <strong>Conta Mestra</strong> identifica seu perfil principal; contas adicionais sincronizam agenda no mesmo workspace.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsAccountsModalOpen(true)}
                      className="px-3.5 py-2 rounded-[10px] bg-sidebar border border-line text-xs font-semibold text-ink hover:bg-lavender-soft cursor-pointer"
                    >
                      Renomear / Revogar
                    </button>
                    <a
                      href="/api/google/auth?action=link"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-brand hover:bg-brand-hover text-brand-fg text-xs font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5" /> Vincular nova conta Google
                    </a>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {accounts.length === 0 ? (
                    <div className="md:col-span-2 ml-card p-8 text-center text-xs text-ink-muted">
                      Nenhuma conta Google vinculada ainda.
                    </div>
                  ) : (
                    accounts.map((acc, idx) => {
                      const master = isAccountMaster(acc.email, idx);
                      const connected = Boolean(acc.is_connected || acc.refresh_token);
                      return (
                        <div
                          key={acc.id}
                          className={`ml-card p-5 flex flex-col justify-between gap-4 ${
                            master ? "border-brand ring-1 ring-brand/25" : ""
                          }`}
                        >
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-bold text-ink">
                                  {acc.label || "Conta Google"}
                                </span>
                                {master ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] bg-brand text-brand-fg text-[10px] font-bold">
                                    <Crown className="w-3 h-3" /> Conta Mestra
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-[7px] bg-sidebar border border-line text-ink-muted text-[10px] font-semibold">
                                    Conta Vinculada
                                  </span>
                                )}
                              </div>

                              <span
                                className={`px-2 py-0.5 rounded-[6px] text-[10px] font-semibold ${
                                  connected
                                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                    : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                }`}
                              >
                                {connected ? "Conectada" : "Requer reconexão"}
                              </span>
                            </div>

                            <p className="text-xs font-mono text-ink-muted break-all">
                              {acc.email}
                            </p>

                            <p className="text-[11px] text-ink-muted">
                              {master
                                ? "Perfil principal responsável pela identidade e isolamento seguro dos dados."
                                : "Sincronizada ao Perfil Mestre para consolidar demandas e Google Agenda."}
                            </p>
                          </div>

                          <div className="pt-3 border-t border-line flex items-center justify-between gap-2">
                            <span className="text-[10px] font-mono text-ink-muted">
                              {acc.last_sync_at
                                ? `Sync: ${format(parseISO(acc.last_sync_at), "dd/MM HH:mm", {
                                    locale: ptBR,
                                  })}`
                                : "Aguardando sincronização"}
                            </span>

                            <button
                              type="button"
                              onClick={triggerGoogleSync}
                              disabled={isSyncingGoogle}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] bg-sidebar hover:bg-lavender-soft border border-line text-xs font-semibold text-ink cursor-pointer"
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${
                                  isSyncingGoogle ? "animate-spin text-brand" : ""
                                }`}
                              />
                              <span>Sincronizar</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>
            </div>
          )}

          {/* ================================================================ */}
          {/* ABA 2: APARÊNCIA, LAYOUT, IA & NOTIFICAÇÕES                      */}
          {/* ================================================================ */}
          {activeTab === "preferencias" && (
            <div className="space-y-8">
              <div>
                <h1 className="text-xl font-bold text-ink">
                  Aparência, Layout, Inteligência Artificial & Notificações
                </h1>
                <p className="text-xs text-ink-muted mt-0.5">
                  Personalize o tema visual, proporções dos painéis, comportamento do Chat Gemini e alertas de lembrete.
                </p>
              </div>

              {/* 2A. Aparência & Conforto Visual */}
              <section className="space-y-4">
                <div className="flex items-center gap-2">
                  <Palette className="w-4 h-4 text-brand" />
                  <div>
                    <h2 className="text-sm font-bold text-ink">Aparência & Densidade</h2>
                    <p className="text-xs text-ink-muted">
                      Paleta Creme, Roxo e Lavanda otimizada para leitura prolongada.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <button
                    type="button"
                    onClick={() => setTheme("light")}
                    className={`p-5 rounded-[12px] border text-left transition-all cursor-pointer space-y-3 ${
                      theme === "light"
                        ? "border-brand bg-lavender-soft ring-1 ring-brand/30"
                        : "border-line bg-surface hover:border-lavender-strong"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-sm font-bold text-ink">
                        <Sun className="w-4 h-4 text-brand" /> Modo Claro — Creme & Roxo
                      </span>
                      {theme === "light" && <CheckCircle2 className="w-4 h-4 text-brand" />}
                    </div>
                    <p className="text-xs text-ink-muted">
                      Superfícies creme suaves (`#F5F1E8` / `#FFFCF6`) com destaque roxo (`#7455AD`).
                    </p>
                    <div className="flex gap-2">
                      {["#F5F1E8", "#FAF6EF", "#FFFCF6", "#E7DFF5", "#D8C9EE", "#7455AD", "#392D4B"].map(
                        (hex) => (
                          <span
                            key={hex}
                            className="w-6 h-6 rounded-[6px] border border-black/10"
                            style={{ backgroundColor: hex }}
                            title={hex}
                          />
                        )
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTheme("dark")}
                    className={`p-5 rounded-[12px] border text-left transition-all cursor-pointer space-y-3 ${
                      theme === "dark"
                        ? "border-brand bg-lavender-soft ring-1 ring-brand/30"
                        : "border-line bg-surface hover:border-lavender-strong"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-sm font-bold text-ink">
                        <Moon className="w-4 h-4 text-brand" /> Modo Escuro — Roxo & Lavanda
                      </span>
                      {theme === "dark" && <CheckCircle2 className="w-4 h-4 text-brand" />}
                    </div>
                    <p className="text-xs text-ink-muted">
                      Roxo profundo confortável (`#1D1925` / `#2C2637`) com acentos em lavanda (`#B6A2DB`).
                    </p>
                    <div className="flex gap-2">
                      {["#1D1925", "#241F2D", "#2C2637", "#352D42", "#B6A2DB", "#D8C9EE", "#F5F1E8"].map(
                        (hex) => (
                          <span
                            key={hex}
                            className="w-6 h-6 rounded-[6px] border border-white/15"
                            style={{ backgroundColor: hex }}
                            title={hex}
                          />
                        )
                      )}
                    </div>
                  </button>
                </div>

                <div className="ml-card p-4 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-xs sm:text-sm font-bold text-ink">
                      Densidade da lista de demandas
                    </p>
                    <p className="text-xs text-ink-muted mt-0.5">
                      Confortável exibe metadados completos; Compacto maximiza o número de linhas visíveis.
                    </p>
                  </div>
                  <div className="inline-flex p-1 rounded-[10px] bg-canvas border border-line">
                    <button
                      type="button"
                      onClick={() => setTaskDensity("comfortable")}
                      className={`px-3.5 py-1.5 rounded-[8px] text-xs font-semibold cursor-pointer ${
                        prefs.taskDensity === "comfortable"
                          ? "bg-surface text-ink shadow-xs-subtle"
                          : "text-ink-muted"
                      }`}
                    >
                      Confortável
                    </button>
                    <button
                      type="button"
                      onClick={() => setTaskDensity("compact")}
                      className={`px-3.5 py-1.5 rounded-[8px] text-xs font-semibold cursor-pointer ${
                        prefs.taskDensity === "compact"
                          ? "bg-surface text-ink shadow-xs-subtle"
                          : "text-ink-muted"
                      }`}
                    >
                      Compacto
                    </button>
                  </div>
                </div>
              </section>

              {/* 2C. Preferências de Layout & IA */}
              <section className="space-y-4 pt-2 border-t border-line">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Layout className="w-4 h-4 text-brand" />
                    <div>
                      <h2 className="text-sm font-bold text-ink">
                        Layout & Preferências de IA
                      </h2>
                      <p className="text-xs text-ink-muted">
                        Proporções salvas dos painéis SplitView, sidebar recolhível e estilo do Chat Gemini.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      resetPreferences();
                      setUndoToast({
                        id: `reset-layout-${Date.now()}`,
                        message: "Preferências de layout restauradas",
                        variant: "success",
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[9px] bg-sidebar border border-line hover:bg-lavender-soft text-xs font-semibold text-ink cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Restaurar padrão
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Layout SplitView + Sidebar */}
                  <div className="ml-card p-5 space-y-4">
                    <div className="flex items-center gap-2 text-xs font-bold text-brand">
                      <Sliders className="w-4 h-4" />
                      <span>Sidebar & Proporções SplitView</span>
                    </div>

                    <label className="flex items-center justify-between gap-3 cursor-pointer pb-3 border-b border-line">
                      <div>
                        <p className="text-xs font-bold text-ink">
                          Sidebar recolhida por padrão
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          Alterne rapidamente com a tecla `[`
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={prefs.sidebarCollapsed}
                        onChange={(e) =>
                          updatePrefs({ sidebarCollapsed: e.target.checked })
                        }
                        className="w-4 h-4 accent-[#7455AD] cursor-pointer"
                      />
                    </label>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-ink">Demandas (Lista / Detalhes)</span>
                        <span className="font-mono text-brand font-semibold">
                          {Math.round(prefs.splitRatios.demandas)}% /{" "}
                          {Math.round(100 - prefs.splitRatios.demandas)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={32}
                        max={70}
                        value={prefs.splitRatios.demandas}
                        onChange={(e) => setSplitRatio("demandas", Number(e.target.value))}
                        className="w-full accent-[#7455AD]"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-ink">Agenda (Calendário / Painel)</span>
                        <span className="font-mono text-brand font-semibold">
                          {Math.round(prefs.splitRatios.agenda)}% /{" "}
                          {Math.round(100 - prefs.splitRatios.agenda)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={45}
                        max={78}
                        value={prefs.splitRatios.agenda}
                        onChange={(e) => setSplitRatio("agenda", Number(e.target.value))}
                        className="w-full accent-[#7455AD]"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-ink">Anotações (Biblioteca / Editor)</span>
                        <span className="font-mono text-brand font-semibold">
                          {Math.round(prefs.splitRatios.anotacoes)}% /{" "}
                          {Math.round(100 - prefs.splitRatios.anotacoes)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={20}
                        max={48}
                        value={prefs.splitRatios.anotacoes}
                        onChange={(e) => setSplitRatio("anotacoes", Number(e.target.value))}
                        className="w-full accent-[#7455AD]"
                      />
                    </div>
                  </div>

                  {/* Inteligência Artificial Preferences */}
                  <div className="ml-card p-5 space-y-4 flex flex-col justify-between">
                    <div className="space-y-4">
                      <div className="flex items-center gap-2 text-xs font-bold text-brand">
                        <Sparkles className="w-4 h-4" />
                        <span>Comportamento da IA (Gemini)</span>
                      </div>

                      <label className="flex items-center justify-between gap-3 cursor-pointer pb-3 border-b border-line">
                        <div>
                          <p className="text-xs font-bold text-ink">
                            Gerar Briefing IA automaticamente na Visão geral
                          </p>
                          <p className="text-[11px] text-ink-muted">
                            Desative para economizar tokens e gerar apenas ao clicar.
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={prefs.autoBriefingOnOverview}
                          onChange={(e) =>
                            updatePrefs({ autoBriefingOnOverview: e.target.checked })
                          }
                          className="w-4 h-4 accent-[#7455AD] cursor-pointer"
                        />
                      </label>

                      <div className="space-y-2">
                        <p className="text-xs font-bold text-ink">
                          Estilo padrão das respostas no Chat IA
                        </p>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              { id: "objetivo", label: "Objetivo" },
                              { id: "detalhado", label: "Detalhado" },
                              { id: "executivo", label: "Executivo" },
                            ] as const
                          ).map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => {
                                setChatStyle(st.id);
                                if (typeof window !== "undefined") {
                                  localStorage.setItem("montlife_ai_chat_style", st.id);
                                }
                              }}
                              className={`py-2 px-2 rounded-[9px] border text-xs font-semibold transition-colors cursor-pointer ${
                                chatStyle === st.id
                                  ? "bg-brand text-brand-fg border-brand"
                                  : "bg-sidebar border-line text-ink hover:bg-lavender-soft"
                              }`}
                            >
                              {st.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
                      <Link
                        href="/assistente-ia"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline"
                      >
                        Abrir Chat Assistente IA <ExternalLink className="w-3 h-3" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => setActiveTab("ia-custos")}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink hover:text-brand cursor-pointer"
                      >
                        <Cpu className="w-3.5 h-3.5 text-brand" />
                        <span>Ver Uso & Custos da IA →</span>
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              {/* 2D. Notificações & Lembretes */}
              <section className="space-y-4 pt-2 border-t border-line">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-brand" />
                  <div>
                    <h2 className="text-sm font-bold text-ink">Notificações & Lembretes</h2>
                    <p className="text-xs text-ink-muted">
                      Configure alertas nativos do navegador (Web Push PWA) e o tempo padrão de aviso.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="ml-card p-5 space-y-3">
                    <p className="text-xs sm:text-sm font-bold text-ink">
                      Notificações Web Push
                    </p>
                    <p className="text-xs text-ink-muted">
                      Permissão atual:{" "}
                      <strong className="text-ink font-mono">{pushStatus}</strong>
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={requestNotificationPermission}
                        className="px-3.5 py-2 rounded-[9px] bg-brand hover:bg-brand-hover text-brand-fg text-xs font-semibold cursor-pointer"
                      >
                        {pushStatus === "granted" ? "Permissão ativa" : "Ativar notificações"}
                      </button>
                      <button
                        type="button"
                        onClick={testBrowserNotification}
                        className="px-3.5 py-2 rounded-[9px] bg-sidebar hover:bg-lavender-soft border border-line text-ink text-xs font-semibold cursor-pointer"
                      >
                        Testar alerta agora
                      </button>
                    </div>
                  </div>

                  <div className="ml-card p-5 space-y-3">
                    <p className="text-xs sm:text-sm font-bold text-ink">
                      Antecedência padrão de lembretes
                    </p>
                    <p className="text-xs text-ink-muted">
                      Aplicada quando você ativa um lembrete em demandas com prazo ou reuniões.
                    </p>
                    <select
                      value={prefs.defaultReminderMinutes}
                      onChange={(e) =>
                        updatePrefs({ defaultReminderMinutes: Number(e.target.value) })
                      }
                      className="w-full h-9 px-3 rounded-[9px] ml-input text-xs font-mono font-semibold"
                    >
                      <option value={5}>5 minutos antes</option>
                      <option value={10}>10 minutos antes</option>
                      <option value={15}>15 minutos antes</option>
                      <option value={30}>30 minutos antes (padrão)</option>
                      <option value={60}>1 hora antes</option>
                    </select>
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* ================================================================ */}
          {/* ABA 3 (PÁGINA DEDICADA): USO, CUSTOS & PREVISÃO MENSAL DA IA     */}
          {/* ================================================================ */}
          {activeTab === "ia-custos" && (
            <div className="space-y-6">
              <div>
                <h1 className="text-xl font-bold text-ink">
                  Uso, Custos & Previsão Mensal da IA (API Gemini)
                </h1>
                <p className="text-xs text-ink-muted mt-0.5">
                  Acompanhe consumo de tokens, gastos em R$, projeção até o fim do mês, saldo pré-pago, histórico de recargas e limites por modelo.
                </p>
              </div>

              <AiUsageAnalyticsPanel
                onUsageLoaded={(u) => setAiUsage(u)}
                onNotify={(message, variant = "success") =>
                  setUndoToast({
                    id: `ai-cfg-${Date.now()}`,
                    message,
                    variant,
                  })
                }
              />
            </div>
          )}

          {/* ================================================================ */}
          {/* ABA 3: INTEGRAÇÕES, SINCRONIZAÇÃO & DADOS                        */}
          {/* ================================================================ */}
          {activeTab === "dados" && (
            <div className="space-y-8">
              <div>
                <h1 className="text-xl font-bold text-ink">
                  Integrações, Sincronização & Dados
                </h1>
                <p className="text-xs text-ink-muted mt-0.5">
                  Serviços conectados, regras inteligentes do Google Agenda, modo offline e backup local em JSON.
                </p>
              </div>

              {/* 3A. Integrações */}
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <Plug className="w-4 h-4 text-brand" />
                  <h2 className="text-sm font-bold text-ink">Serviços integrados</h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[
                    {
                      name: "Google Calendar (Prazos Inteligentes)",
                      status: accounts.length > 0 ? "Ativo" : "Aguardando conta",
                      desc: "Sincroniza exclusivamente demandas com prazo definido. Ao concluir uma demanda antes do prazo, o evento fica automaticamente inativo e sem notificações.",
                      href: "/agenda",
                      cta: "Abrir Agenda",
                    },
                    {
                      name: "Google Meet",
                      status: "Ativo",
                      desc: "Geração e abertura de salas Meet em 1 clique diretamente na Visão geral, Demandas e Agenda.",
                      href: "/",
                      cta: "Ver Visão geral",
                    },
                    {
                      name: "YouTube Data API v3",
                      status: "Ativo",
                      desc: "Curadoria de vídeos de estudo salvos na sua biblioteca da Wiki Técnica.",
                      href: "/wiki",
                      cta: "Abrir Wiki",
                    },
                    {
                      name: "Cloud Firestore & Gemini AI",
                      status: "Nativo",
                      desc: "Persistência segura multi-tenant na nuvem com IA generativa e medidor real de tokens.",
                      href: "/assistente-ia",
                      cta: "Abrir Assistente IA",
                    },
                  ].map((intg) => (
                    <div
                      key={intg.name}
                      className="ml-card p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-bold text-ink">{intg.name}</p>
                          <span className="px-2.5 py-0.5 rounded-[7px] bg-lavender-soft text-brand text-[11px] font-semibold shrink-0">
                            {intg.status}
                          </span>
                        </div>
                        <p className="text-xs text-ink-muted leading-relaxed">{intg.desc}</p>
                      </div>
                      <Link
                        href={intg.href}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
                      >
                        {intg.cta} <ExternalLink className="w-3 h-3" />
                      </Link>
                    </div>
                  ))}
                </div>
              </section>

              {/* 3B. Sincronização & Offline */}
              <section className="space-y-3 pt-4 border-t border-line">
                <div className="flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 text-brand" />
                  <h2 className="text-sm font-bold text-ink">
                    Sincronização & Conectividade Offline
                  </h2>
                </div>

                <div className="ml-card p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      {isOnline ? (
                        <Wifi className="w-4 h-4 text-emerald-500" />
                      ) : (
                        <WifiOff className="w-4 h-4 text-amber-500" />
                      )}
                      <p className="text-sm font-bold text-ink">
                        {isOnline ? "Conectado ao Cloud Firestore" : "Modo Offline ativo"}
                      </p>
                    </div>
                    <p className="text-xs text-ink-muted">
                      Pendências na fila offline:{" "}
                      <strong className="font-mono text-ink">{offlinePendingCount}</strong>
                      {lastSyncedAt
                        ? ` • Última sincronização: ${format(lastSyncedAt, "dd/MM HH:mm", {
                            locale: ptBR,
                          })}`
                        : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={triggerGoogleSync}
                    disabled={!isOnline || isSyncingGoogle}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[9px] bg-brand hover:bg-brand-hover text-brand-fg text-xs font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isSyncingGoogle ? "animate-spin" : ""}`}
                    />
                    <span>{isSyncingGoogle ? "Sincronizando..." : "Sincronizar agora"}</span>
                  </button>
                </div>
              </section>

              {/* 3C. Backup & Cache Local */}
              <section className="space-y-3 pt-4 border-t border-line">
                <div className="flex items-center gap-2">
                  <Database className="w-4 h-4 text-brand" />
                  <h2 className="text-sm font-bold text-ink">Backup & Cache Local</h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="ml-card p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-ink">
                        Exportar backup local (JSON)
                      </p>
                      <p className="text-xs text-ink-muted">
                        Baixa uma cópia completa de suas Demandas, Anotações, Wiki local e estatísticas de tokens em arquivo JSON.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleExportLocalBackup}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[9px] bg-sidebar hover:bg-lavender-soft border border-line text-ink text-xs font-semibold cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-brand" />
                      <span>Baixar backup JSON</span>
                    </button>
                  </div>

                  <div className="ml-card p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-ink">Limpar cache local</p>
                      <p className="text-xs text-ink-muted">
                        Remove cópias temporárias salvas neste navegador sem alterar os dados oficiais no Cloud Firestore.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={clearLocalCache}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[9px] border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/15 text-xs font-semibold cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Limpar cache do navegador</span>
                    </button>
                  </div>
                </div>
              </section>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
