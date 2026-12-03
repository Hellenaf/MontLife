"use client";

import React, { useState, useMemo } from "react";
import {
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  TrendingUp,
  PieChart,
  Briefcase,
  User,
  Printer,
  Copy,
  Sparkles,
  ShieldCheck,
  FileSpreadsheet,
  Check,
  Loader2,
  Layers,
  XCircle,
  ListTodo,
  Activity,
  Bell,
  Eye,
  EyeOff,
  FileText,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Timer,
  Zap,
  Target,
  Gauge,
  BarChart3,
} from "lucide-react";
import { Task, AccountType, ItemType } from "@/types";
import { parseISO, getYear, getMonth, format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { FormattedText } from "@/components/FormattedText";
import { MontLifeLogo } from "@/components/MontLifeLogo";
import { normalizeCategory } from "@/lib/categories";
import { hasTaskDeadline } from "@/lib/taskSchedule";

interface ReportsViewProps {
  tasks: Task[];
  accountFilter?: "all" | string;
  onBackToTasks?: () => void;
}

export function ReportsView({ tasks, accountFilter = "all", onBackToTasks }: ReportsViewProps) {
  // Period filter states: "ALL" represents "Todos os anos" (Compilado Geral)
  const [selectedYear, setSelectedYear] = useState<number | "ALL">("ALL");
  const [selectedMonth, setSelectedMonth] = useState<number | "ALL">("ALL");
  
  // Scope filter is derived from the active workspace in the sidebar
  const scopeFilter: "all" | "work" | "personal" = useMemo(() => {
    const f = (accountFilter || "all").toLowerCase().trim();
    if (f === "work" || f.includes("trab") || f.includes("notre") || f.includes("haferreira")) return "work";
    if (f === "personal" || f.includes("pess") || f.includes("hellen")) return "personal";
    return "all";
  }, [accountFilter]);

  // Executive AI summary state
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [copiedFeedback, setCopiedFeedback] = useState(false);
  const [activeTab, setActiveTab] = useState<"dashboard" | "activities" | "ai_summary">("dashboard");
  const [isPreviewMode, setIsPreviewMode] = useState(false);

  // Accordion state for activities list
  const [expandedTaskIds, setExpandedTaskIds] = useState<Record<string, boolean>>({});

  const toggleTaskExpand = (id: string) => {
    setExpandedTaskIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  // Editable Manager / Gestor Responsável state (persisted in localStorage)
  const [managerName, setManagerName] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("montlife_report_manager") || "Hellen Ferreira";
    }
    return "Hellen Ferreira";
  });

  const handleManagerNameChange = (name: string) => {
    setManagerName(name);
    if (typeof window !== "undefined") {
      localStorage.setItem("montlife_report_manager", name);
    }
  };

  // Dynamically extract available years from all tasks
  const availableYears = useMemo(() => {
    const currentYr = new Date().getFullYear();
    const yearSet = new Set<number>([currentYr, currentYr - 1]);
    tasks.forEach((t) => {
      const dateStr = t.created_at || t.original_due_date || t.current_due_date;
      if (dateStr) {
        try {
          const y = getYear(parseISO(dateStr));
          if (!isNaN(y) && y > 2000 && y < 2100) {
            yearSet.add(y);
          }
        } catch {
          // ignore invalid
        }
      }
    });
    return Array.from(yearSet).sort((a, b) => b - a);
  }, [tasks]);

  // Month names
  const months = [
    { value: "ALL", label: "Ano Todo" },
    { value: 0, label: "Jan" },
    { value: 1, label: "Fev" },
    { value: 2, label: "Mar" },
    { value: 3, label: "Abr" },
    { value: 4, label: "Mai" },
    { value: 5, label: "Jun" },
    { value: 6, label: "Jul" },
    { value: 7, label: "Ago" },
    { value: 8, label: "Set" },
    { value: 9, label: "Out" },
    { value: 10, label: "Nov" },
    { value: 11, label: "Dez" },
  ];

  const selectedMonthLabel = useMemo(() => {
    if (selectedYear === "ALL") {
      return selectedMonth === "ALL"
        ? "Todos os Anos (Compilado Geral)"
        : `${months.find((m) => m.value === selectedMonth)?.label} (Todos os Anos)`;
    }
    return selectedMonth === "ALL"
      ? `Ano Completo de ${selectedYear}`
      : `${months.find((m) => m.value === selectedMonth)?.label}/${selectedYear}`;
  }, [selectedYear, selectedMonth]);

  // Unified Work vs Personal task classifier matching LeftTasksQuadrant
  const isWorkTask = (t: Task) => {
    if (t.transferred_to === "personal") return false;
    if (t.transferred_to === "work") return true;
    if (t.manually_assigned && (t.account_type === "personal" || t.account_type === "Pessoal")) return false;
    const acc = (t.account_type || "").toLowerCase().trim();
    const email = (t.account_email || "").toLowerCase().trim();
    if (acc === "personal" || acc === "pessoal" || email.includes("hellen")) return false;
    return true; // Default is corporate/work
  };

  // Filter tasks strictly according to scope (work vs personal vs all) and period
  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      // 1. Strict Scope isolation
      if (scopeFilter === "work" && !isWorkTask(t)) {
        return false;
      }
      if (scopeFilter === "personal" && isWorkTask(t)) {
        return false;
      }

      // 2. Year & Month period
      if (selectedYear !== "ALL" || selectedMonth !== "ALL") {
        try {
          const dateStr = t.created_at || t.original_due_date || t.current_due_date;
          if (dateStr) {
            const d = parseISO(dateStr);
            if (!isNaN(d.getTime())) {
              if (selectedYear !== "ALL" && getYear(d) !== selectedYear) return false;
              if (selectedMonth !== "ALL" && getMonth(d) !== selectedMonth) return false;
            } else if (selectedYear !== "ALL") {
              return false;
            }
          } else if (selectedYear !== "ALL") {
            return false;
          }
        } catch {
          if (selectedYear !== "ALL") return false;
        }
      }

      return true;
    });
  }, [tasks, selectedYear, selectedMonth, scopeFilter]);

  // Core KPI metrics computation
  const total = filteredTasks.length;
  const completed = filteredTasks.filter((t) => t.status === "COMPLETED");
  const completedCount = completed.length;

  const canceledList = filteredTasks.filter((t) => t.status === "CANCELED");
  const canceledCount = canceledList.length;

  // In-progress accounts for all active open tasks (TRIAGE, TODO, IN_PROGRESS, WAITING)
  const inProgressList = filteredTasks.filter(
    (t) => t.status !== "COMPLETED" && t.status !== "CANCELED"
  );
  const inProgressCount = inProgressList.length;
  const activeRunningCount = filteredTasks.filter((t) => t.status === "IN_PROGRESS").length;

  const tasksCount = filteredTasks.filter((t) => (t.item_type || "task") === "task").length;
  const activitiesCount = filteredTasks.filter((t) => t.item_type === "activity").length;
  const remindersCount = filteredTasks.filter((t) => t.item_type === "reminder").length;

  const completedPct = total > 0 ? Math.round((completedCount / total) * 100) : 0;
  const inProgressPct = total > 0 ? Math.round((inProgressCount / total) * 100) : 0;
  const canceledPct = total > 0 ? Math.round((canceledCount / total) * 100) : 0;

  // SLA is audited strictly over completed tasks that had an explicit deadline
  const completedWithDeadline = completed.filter((t) => hasTaskDeadline(t));
  const completedWithDeadlineCount = completedWithDeadline.length;
  const completedWithoutDeadlineCount = completedCount - completedWithDeadlineCount;

  const onTimeCount = completedWithDeadline.filter(
    (t) => t.met_original_sla === true && (t.extension_count || 0) === 0
  ).length;

  const extendedAndCompletedCount = completedWithDeadline.filter(
    (t) => (t.extension_count || 0) > 0
  ).length;

  const breachedCount = completedWithDeadline.filter(
    (t) => t.met_original_sla === false && (t.extension_count || 0) === 0
  ).length;

  const onTimePct =
    completedWithDeadlineCount > 0
      ? Math.round((onTimeCount / completedWithDeadlineCount) * 100)
      : 0;
  const extendedPct =
    completedWithDeadlineCount > 0
      ? Math.round((extendedAndCompletedCount / completedWithDeadlineCount) * 100)
      : 0;
  const breachedPct =
    completedWithDeadlineCount > 0
      ? Math.round((breachedCount / completedWithDeadlineCount) * 100)
      : 0;

  // 1. Categoria Counts unificadas e normalizadas
  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const t of filteredTasks) {
      const cat = normalizeCategory(t.category);
      map[cat] = (map[cat] || 0) + 1;
    }
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [filteredTasks]);

  // 2. Análise Detalhada por Categoria Padronizada (Total, Concluídas, Em Andamento e Taxa de Sucesso)
  const categoryStats = useMemo(() => {
    const map: Record<string, { total: number; completed: number; inProgress: number }> = {};
    for (const t of filteredTasks) {
      const cat = normalizeCategory(t.category);
      if (!map[cat]) {
        map[cat] = { total: 0, completed: 0, inProgress: 0 };
      }
      map[cat].total += 1;
      if (t.status === "COMPLETED") {
        map[cat].completed += 1;
      } else if (t.status !== "CANCELED") {
        map[cat].inProgress += 1;
      }
    }
    return Object.entries(map)
      .map(([cat, data]) => ({
        category: cat,
        total: data.total,
        completed: data.completed,
        inProgress: data.inProgress,
        pct: total > 0 ? Math.round((data.total / total) * 100) : 0,
        successRate: data.total > 0 ? Math.round((data.completed / data.total) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);
  }, [filteredTasks, total]);

  // 3. Tempo Médio de Resolução de Demandas (Ciclo Total, Execução Ativa, Mediana, Por Prioridade & Categoria)
  const resolutionMetrics = useMemo(() => {
    const completedTasksWithDates = completed.filter((t) =>
      Boolean(t.created_at && (t.completed_at || t.current_due_date))
    );

    const formatDuration = (hours: number): string => {
      if (!Number.isFinite(hours) || hours < 0) return "N/D";
      if (hours < 1) {
        const mins = Math.max(1, Math.round(hours * 60));
        return `${mins} min`;
      }
      if (hours < 24) {
        const wholeH = Math.floor(hours);
        const remM = Math.round((hours - wholeH) * 60);
        return remM > 0 ? `${wholeH}h ${remM}m` : `${wholeH}h`;
      }
      const days = hours / 24;
      if (days < 7) {
        const wholeD = Math.floor(days);
        const remH = Math.round((days - wholeD) * 24);
        return remH > 0 ? `${wholeD}d ${remH}h` : `${wholeD}d`;
      }
      return `${days.toFixed(1)} dias`;
    };

    if (completedTasksWithDates.length === 0) {
      return {
        avgHours: 0,
        avgDays: 0,
        avgLabel: "N/D",
        medianLabel: "N/D",
        activeAvgLabel: "N/D",
        activeValidCount: 0,
        avgWithDeadlineLabel: "—",
        withDeadlineCount: 0,
        avgWithoutDeadlineLabel: "—",
        withoutDeadlineCount: 0,
        fastestLabel: "N/D",
        longestLabel: "N/D",
        avgLabelP1: "—",
        avgLabelP2: "—",
        avgLabelP3: "—",
        avgLabelP4: "—",
        priorityBreakdown: [
          { priority: "P1", label: "Crítica / Urgente", avgLabel: "—", count: 0, pctBar: 0 },
          { priority: "P2", label: "Alta Prioridade", avgLabel: "—", count: 0, pctBar: 0 },
          { priority: "P3", label: "Média / Operacional", avgLabel: "—", count: 0, pctBar: 0 },
          { priority: "P4", label: "Baixa / Planejada", avgLabel: "—", count: 0, pctBar: 0 },
        ],
        categoryResolution: [] as { category: string; avgLabel: string; count: number; pctBar: number }[],
        validCount: 0,
      };
    }

    const allDurationsMs: number[] = [];
    let totalDurationMs = 0;
    let minMs = Infinity;
    let maxMs = 0;

    let activeTotalMs = 0;
    let activeCount = 0;

    let withDueTotalMs = 0;
    let withDueCount = 0;
    let withoutDueTotalMs = 0;
    let withoutDueCount = 0;

    const byPriority: Record<string, { totalMs: number; count: number }> = {
      P1: { totalMs: 0, count: 0 },
      P2: { totalMs: 0, count: 0 },
      P3: { totalMs: 0, count: 0 },
      P4: { totalMs: 0, count: 0 },
    };

    const byCategory: Record<string, { totalMs: number; count: number }> = {};

    for (const t of completedTasksWithDates) {
      try {
        const created = parseISO(t.created_at).getTime();
        const finishStr = t.completed_at || t.current_due_date;
        const finished = parseISO(finishStr!).getTime();
        if (isNaN(created) || isNaN(finished)) continue;

        let diff = finished - created;
        if (diff < 0) diff = 1800000; // fallback 30m para datas invertidas

        allDurationsMs.push(diff);
        totalDurationMs += diff;
        if (diff < minMs) minMs = diff;
        if (diff > maxMs) maxMs = diff;

        // Execução ativa (started_at -> completed_at)
        if (t.started_at && t.completed_at) {
          const started = parseISO(t.started_at).getTime();
          const comp = parseISO(t.completed_at).getTime();
          if (!isNaN(started) && !isNaN(comp) && comp >= started) {
            activeTotalMs += Math.max(60000, comp - started);
            activeCount += 1;
          }
        }

        // Com prazo vs Sem prazo
        if (hasTaskDeadline(t)) {
          withDueTotalMs += diff;
          withDueCount += 1;
        } else {
          withoutDueTotalMs += diff;
          withoutDueCount += 1;
        }

        const pri = t.priority || "P3";
        if (byPriority[pri]) {
          byPriority[pri].totalMs += diff;
          byPriority[pri].count += 1;
        }

        const cat = normalizeCategory(t.category);
        if (!byCategory[cat]) {
          byCategory[cat] = { totalMs: 0, count: 0 };
        }
        byCategory[cat].totalMs += diff;
        byCategory[cat].count += 1;
      } catch {
        // ignore
      }
    }

    const count = allDurationsMs.length;
    const avgMs = count > 0 ? totalDurationMs / count : 0;
    const avgHours = avgMs / (1000 * 3600);
    const avgDays = avgHours / 24;

    // Mediana
    const sortedMs = [...allDurationsMs].sort((a, b) => a - b);
    const mid = Math.floor(sortedMs.length / 2);
    const medianMs =
      sortedMs.length === 0
        ? 0
        : sortedMs.length % 2 !== 0
        ? sortedMs[mid]
        : (sortedMs[mid - 1] + sortedMs[mid]) / 2;

    const priAvgs = (["P1", "P2", "P3", "P4"] as const).map((pri) => {
      const p = byPriority[pri];
      const h = p && p.count > 0 ? p.totalMs / p.count / (1000 * 3600) : 0;
      return { pri, count: p?.count || 0, hours: h };
    });
    const maxPriHours = Math.max(0.1, ...priAvgs.map((x) => x.hours));

    const priNames: Record<string, string> = {
      P1: "Crítica / Urgente",
      P2: "Alta Prioridade",
      P3: "Média / Operacional",
      P4: "Baixa / Planejada",
    };

    const priorityBreakdown = priAvgs.map((x) => ({
      priority: x.pri,
      label: priNames[x.pri],
      avgLabel: x.count > 0 ? formatDuration(x.hours) : "—",
      count: x.count,
      pctBar: x.count > 0 ? Math.max(12, Math.round((x.hours / maxPriHours) * 100)) : 0,
    }));

    const catList = Object.entries(byCategory)
      .map(([cat, info]) => ({
        category: cat,
        count: info.count,
        hours: info.totalMs / info.count / (1000 * 3600),
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
    const maxCatHours = Math.max(0.1, ...catList.map((c) => c.hours));

    const categoryResolution = catList.map((c) => ({
      category: c.category,
      count: c.count,
      avgLabel: formatDuration(c.hours),
      pctBar: Math.max(12, Math.round((c.hours / maxCatHours) * 100)),
    }));

    return {
      avgHours,
      avgDays,
      avgLabel: count > 0 ? formatDuration(avgHours) : "N/D",
      medianLabel: count > 0 ? formatDuration(medianMs / (1000 * 3600)) : "N/D",
      activeAvgLabel:
        activeCount > 0 ? formatDuration(activeTotalMs / activeCount / (1000 * 3600)) : "N/D",
      activeValidCount: activeCount,
      avgWithDeadlineLabel:
        withDueCount > 0 ? formatDuration(withDueTotalMs / withDueCount / (1000 * 3600)) : "—",
      withDeadlineCount: withDueCount,
      avgWithoutDeadlineLabel:
        withoutDueCount > 0
          ? formatDuration(withoutDueTotalMs / withoutDueCount / (1000 * 3600))
          : "—",
      withoutDeadlineCount: withoutDueCount,
      fastestLabel: minMs === Infinity ? "N/D" : formatDuration(minMs / (1000 * 3600)),
      longestLabel: maxMs === 0 ? "N/D" : formatDuration(maxMs / (1000 * 3600)),
      avgLabelP1: priorityBreakdown[0].avgLabel,
      avgLabelP2: priorityBreakdown[1].avgLabel,
      avgLabelP3: priorityBreakdown[2].avgLabel,
      avgLabelP4: priorityBreakdown[3].avgLabel,
      priorityBreakdown,
      categoryResolution,
      validCount: count,
    };
  }, [completed]);

  // 4. Matriz de Prioridade & Complexidade (P1 a P4)
  const priorityStats = useMemo(() => {
    const priorities = ["P1", "P2", "P3", "P4"] as const;
    return priorities.map((p) => {
      const inPri = filteredTasks.filter((t) => t.priority === p);
      const compInPri = inPri.filter((t) => t.status === "COMPLETED");
      const inProgInPri = inPri.filter((t) => t.status !== "COMPLETED" && t.status !== "CANCELED");
      const pct = total > 0 ? Math.round((inPri.length / total) * 100) : 0;
      const resRate = inPri.length > 0 ? Math.round((compInPri.length / inPri.length) * 100) : 0;

      const label =
        p === "P1"
          ? "P1 - Crítica / Urgente"
          : p === "P2"
          ? "P2 - Alta Prioridade"
          : p === "P3"
          ? "P3 - Média / Operacional"
          : "P4 - Planejada / Baixa";

      return {
        priority: p,
        label,
        total: inPri.length,
        completed: compInPri.length,
        inProgress: inProgInPri.length,
        pctOfTotal: pct,
        resolutionRate: resRate,
      };
    });
  }, [filteredTasks, total]);

  // Métricas agregadas de governança e prazo
  const criticalTasks = filteredTasks.filter((t) => t.priority === "P1" || t.priority === "P2");
  const criticalCompleted = criticalTasks.filter((t) => t.status === "COMPLETED").length;
  const criticalResolutionRate =
    criticalTasks.length > 0 ? Math.round((criticalCompleted / criticalTasks.length) * 100) : 0;

  const totalExtensions = filteredTasks.reduce((acc, t) => acc + (t.extension_count || 0), 0);
  const tasksWithExtensions = filteredTasks.filter((t) => (t.extension_count || 0) > 0).length;

  // AI Executive Summary Generator
  const handleGenerateAiSummary = async () => {
    if (filteredTasks.length === 0) return;
    setIsGeneratingAi(true);
    try {
      const res = await fetch("/api/report/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tasks: filteredTasks,
          period_label: selectedMonthLabel,
          account_type: scopeFilter,
        }),
      });
      const data = await res.json();
      if (data.success && data.summary) {
        setAiSummary(data.summary);
        setActiveTab("ai_summary");
      }
    } catch (err) {
      console.error("Failed to generate AI summary:", err);
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const handleCopyEmailReport = () => {
    const lines = [
      `MONTLIFE — RELATÓRIO EXECUTIVO DE ATIVIDADES & OPERAÇÕES`,
      `Período: ${selectedMonthLabel} | Contexto: ${scopeFilter === "work" ? "Corporativo (Trabalho)" : scopeFilter === "personal" ? "Pessoal" : "Consolidado"}`,
      `Gestor / Responsável: ${managerName}`,
      `Data de Emissão: ${format(new Date(), "dd/MM/yyyy HH:mm")}`,
      `--------------------------------------------------`,
      `1. INDICADORES DE VOLUME & RESOLUÇÃO:`,
      `• Total de Demandas Registradas: ${total}`,
      `• Entregues / Concluídas: ${completedCount} (${completedPct}%)`,
      `• Em Andamento / Abertas: ${inProgressCount} (${inProgressPct}%)`,
      `• Canceladas / Descartadas: ${canceledCount} (${canceledPct}%)`,
      ``,
      `2. EFICIÊNCIA & TEMPO DE RESOLUÇÃO (LEAD TIME):`,
      `• Tempo Médio de Resolução: ${resolutionMetrics.avgLabel}`,
      `• Resolução Mais Ágil: ${resolutionMetrics.fastestLabel}`,
      `• Ciclo de Maior Complexidade: ${resolutionMetrics.longestLabel}`,
      `• Assertividade em Demandas Críticas (P1/P2): ${criticalResolutionRate}% (${criticalCompleted}/${criticalTasks.length})`,
      `• Demandas Prorrogadas com Governança: ${tasksWithExtensions} (${totalExtensions} extensões)`,
      ``,
      `3. AUDITORIA DE SLA & PRAZOS:`,
      `• Entregas no Prazo Original: ${onTimeCount} (${onTimePct}%)`,
      `• Prazos Prorrogados (Gerenciados): ${extendedAndCompletedCount} (${extendedPct}%)`,
      `• Entregas com Atraso: ${breachedCount} (${breachedPct}%)`,
      `• Índice Global de Confiabilidade: ${onTimePct + extendedPct}%`,
      ``,
      `4. MATRIZ DE PRIORIDADE (VOLUME & TEMPO MÉDIO):`,
      `• P1 (Crítica): ${priorityStats[0].completed}/${priorityStats[0].total} entregues (${priorityStats[0].resolutionRate}%) — Ciclo médio: ${resolutionMetrics.avgLabelP1}`,
      `• P2 (Alta): ${priorityStats[1].completed}/${priorityStats[1].total} entregues (${priorityStats[1].resolutionRate}%) — Ciclo médio: ${resolutionMetrics.avgLabelP2}`,
      `• P3 (Média): ${priorityStats[2].completed}/${priorityStats[2].total} entregues (${priorityStats[2].resolutionRate}%) — Ciclo médio: ${resolutionMetrics.avgLabelP3}`,
      `• P4 (Baixa): ${priorityStats[3].completed}/${priorityStats[3].total} entregues (${priorityStats[3].resolutionRate}%) — Ciclo médio: ${resolutionMetrics.avgLabelP4}`,
      `--------------------------------------------------`,
    ];

    if (aiSummary) {
      lines.push(
        `5. PARECER EXECUTIVO (INTELIGÊNCIA ARTIFICIAL):`,
        aiSummary,
        `--------------------------------------------------`
      );
    }

    lines.push(`6. PRINCIPAIS ENTREGAS DO PERÍODO:`);
    filteredTasks.slice(0, 25).forEach((t, i) => {
      lines.push(
        `${i + 1}. [${t.status === "COMPLETED" ? "CONCLUÍDO" : t.status === "CANCELED" ? "CANCELADO" : "ABERTO"}] ${t.title} (${normalizeCategory(t.category)} - ${t.priority})`
      );
      if (t.resolution_notes) {
        lines.push(`   Resolução: ${t.resolution_notes}`);
      }
    });

    navigator.clipboard.writeText(lines.join("\n"));
    setCopiedFeedback(true);
    setTimeout(() => setCopiedFeedback(false), 2500);
  };

  const handleExportCsv = () => {
    const headers = [
      "ID",
      "Tipo",
      "Título",
      "Descrição",
      "Contexto",
      "Categoria",
      "Prioridade",
      "Status",
      "Data Criação",
      "Data Conclusão",
      "Prazo Original",
      "Prazo Atual",
      "Extensões",
      "Cumpriu SLA",
      "Resolução Técnica",
      "Motivo Cancelamento",
    ];

    const rows = filteredTasks.map((t) => [
      `"${t.id}"`,
      `"${t.item_type || "task"}"`,
      `"${(t.title || "").replace(/"/g, '""')}"`,
      `"${(t.description || "").replace(/"/g, '""')}"`,
      `"${t.account_type}"`,
      `"${t.category}"`,
      `"${t.priority}"`,
      `"${t.status}"`,
      `"${t.created_at}"`,
      `"${t.completed_at || ""}"`,
      `"${t.original_due_date}"`,
      `"${t.current_due_date}"`,
      `"${t.extension_count || 0}"`,
      `"${t.met_original_sla === true ? "Sim" : t.met_original_sla === false ? "Não" : "N/A"}"`,
      `"${(t.resolution_notes || "").replace(/"/g, '""')}"`,
      `"${(t.cancel_reason || "").replace(/"/g, '""')}"`,
    ]);

    const csvContent = "\uFEFF" + [headers.join(";"), ...rows.map((r) => r.join(";"))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `montlife-relatorio-${scopeFilter}-${selectedYear}-${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  const getItemTypeBadge = (itemType?: ItemType) => {
    switch (itemType) {
      case "reminder":
        return (
          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 flex items-center gap-1">
            <Bell className="w-2.5 h-2.5" /> Lembrete
          </span>
        );
      case "activity":
        return (
          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30 flex items-center gap-1">
            <Activity className="w-2.5 h-2.5" /> Atividade
          </span>
        );
      case "task":
      default:
        return (
          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-indigo-500/15 text-[#654696] dark:text-[#D8C9EE] border border-[#7455AD]/30 flex items-center gap-1">
            <ListTodo className="w-2.5 h-2.5" /> Tarefa
          </span>
        );
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-4 pb-8 lg:pb-12 animate-in fade-in duration-200">
      {/* 1. Header Toolbar (Hidden when printing) */}
      <div className="no-print p-4 sm:p-5 rounded-xl bg-[#FFFCF6] dark:bg-[#2C2637] border border-[#E4DCE4]/80 dark:border-[#44394F] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#E7DFF5] dark:bg-[#332A45] text-[#7455AD] dark:text-[#B6A2DB] border border-[#D8C9EE]/70 dark:border-[#7455AD]/25 flex items-center justify-center shrink-0">
            <Award className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold tracking-tight text-[#392D4B] dark:text-[#F5F1E8]">
                Relatórios & Prestação de Contas
              </h2>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#F2ECE2] dark:bg-white/[0.06] text-slate-600 dark:text-zinc-300">
                {scopeFilter === "work"
                  ? "Atividades Profissionais"
                  : scopeFilter === "personal"
                  ? "Atividades Pessoais"
                  : "Consolidado Geral"}
              </span>
            </div>
            <p className="text-xs text-[#756B80] dark:text-[#B6A9C3]">
              Painel analítico de produtividade, auditoria de SLA e volume de entregas.
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setIsPreviewMode(!isPreviewMode)}
            className={`flex items-center gap-1.5 px-3 h-8 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
              isPreviewMode
                ? "bg-slate-900 dark:bg-white text-white dark:text-zinc-950 border-slate-900 dark:border-white font-semibold"
                : "border-[#E4DCE4]/90 dark:border-[#44394F] bg-[#FFFCF6] dark:bg-[#352D42] text-slate-700 dark:text-zinc-200 hover:bg-[#E7DFF5] dark:hover:bg-[#3D344C]"
            }`}
            title="Alternar entre painel interativo e visualização executiva do relatório"
          >
            {isPreviewMode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{isPreviewMode ? "Voltar ao Painel" : "Modo Apresentação"}</span>
          </button>

          <button
            type="button"
            onClick={handleGenerateAiSummary}
            disabled={isGeneratingAi}
            className="flex items-center gap-1.5 px-3 h-8 rounded-lg bg-[#E7DFF5] hover:bg-[#D8C9EE] dark:bg-[#332A45] dark:hover:bg-[#654696]/25 border border-[#D8C9EE]/80 dark:border-[#7455AD]/30 text-xs font-semibold text-[#654696] dark:text-[#D8C9EE] transition-colors disabled:opacity-50 cursor-pointer"
            title="Gerar parecer textual formal com Google Gemini"
          >
            {isGeneratingAi ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>{isGeneratingAi ? "Sintetizando..." : "Síntese IA"}</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-3.5 h-8 rounded-lg bg-[#7455AD] hover:bg-[#654696] text-xs font-semibold text-white transition-colors active:scale-[0.98] cursor-pointer"
            title="Gerar e Imprimir Relatório Executivo (PDF Nativo)"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Gerar PDF</span>
          </button>

          <button
            type="button"
            onClick={handleCopyEmailReport}
            className="flex items-center gap-1.5 px-3 h-8 rounded-lg border border-[#E4DCE4]/90 dark:border-[#44394F] bg-[#FFFCF6] dark:bg-[#352D42] text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-[#E7DFF5] dark:hover:bg-[#3D344C] transition-colors cursor-pointer"
            title="Copiar texto formatado para enviar por e-mail"
          >
            {copiedFeedback ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-500" />
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Copiado</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Copiar</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 px-3 h-8 rounded-lg border border-[#E4DCE4]/90 dark:border-[#44394F] bg-[#FFFCF6] dark:bg-[#352D42] text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-[#E7DFF5] dark:hover:bg-[#3D344C] transition-colors cursor-pointer"
            title="Exportar planilha CSV"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* 2. Filter Bar: Year + Month + Sub-tabs */}
      <div className="no-print p-3 rounded-xl bg-[#FFFCF6] dark:bg-[#2C2637] border border-[#E4DCE4]/80 dark:border-[#44394F] flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 w-full lg:w-auto overflow-x-auto no-scrollbar pb-0.5 lg:pb-0">
          <div className="relative shrink-0">
            <select
              value={selectedYear}
              onChange={(e) =>
                setSelectedYear(e.target.value === "ALL" ? "ALL" : Number(e.target.value))
              }
              className="h-8 pl-2.5 pr-7 rounded-lg bg-[#F2ECE2]/80 dark:bg-[#352D42] border border-[#E4DCE4]/80 dark:border-[#44394F] text-xs font-semibold text-slate-800 dark:text-[#F5F1E8] focus:outline-none focus:border-[#7455AD] cursor-pointer appearance-none transition-colors"
              title="Filtrar por ano ou compilado geral"
            >
              <option value="ALL">Todos os Anos</option>
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3 h-3 text-slate-400 dark:text-zinc-500 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          <div className="flex items-center gap-0.5 p-0.5 bg-[#F2ECE2]/80 dark:bg-[#352D42] rounded-lg border border-[#E4DCE4]/80 dark:border-[#44394F] shrink-0">
            {months.map((m) => (
              <button
                key={String(m.value)}
                type="button"
                onClick={() => setSelectedMonth(m.value as any)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-medium shrink-0 transition-all cursor-pointer ${
                  selectedMonth === m.value
                    ? "bg-[#FFFCF6] dark:bg-[#352D42] text-[#392D4B] dark:text-white font-semibold shadow-xs-subtle"
                    : "text-[#756B80] dark:text-[#B6A9C3] hover:text-slate-800 dark:hover:text-zinc-200"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {!isPreviewMode && (
          <div className="flex items-center gap-0.5 bg-[#F2ECE2]/80 dark:bg-[#352D42] p-0.5 rounded-lg border border-[#E4DCE4]/80 dark:border-[#44394F] w-full lg:w-auto overflow-x-auto no-scrollbar shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab("dashboard")}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                activeTab === "dashboard"
                  ? "bg-[#FFFCF6] dark:bg-[#352D42] text-[#392D4B] dark:text-white shadow-xs-subtle font-semibold"
                  : "text-[#756B80] dark:text-[#B6A9C3] hover:text-slate-800 dark:hover:text-white"
              }`}
            >
              Métricas & SLA
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("activities")}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                activeTab === "activities"
                  ? "bg-[#FFFCF6] dark:bg-[#352D42] text-[#392D4B] dark:text-white shadow-xs-subtle font-semibold"
                  : "text-[#756B80] dark:text-[#B6A9C3] hover:text-slate-800 dark:hover:text-white"
              }`}
            >
              Atividades ({filteredTasks.length})
            </button>
            {aiSummary && (
              <button
                type="button"
                onClick={() => setActiveTab("ai_summary")}
                className={`flex items-center gap-1 px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                  activeTab === "ai_summary"
                    ? "bg-[#FFFCF6] dark:bg-[#352D42] text-[#7455AD] dark:text-[#B6A2DB] shadow-xs-subtle font-semibold"
                    : "text-[#756B80] dark:text-[#B6A9C3] hover:text-slate-800 dark:hover:text-white"
                }`}
              >
                <Sparkles className="w-3 h-3 text-[#7455AD]" />
                <span>Parecer IA</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* =========================================================================
          EXECUTIVE PRESENTATION REPORT (RENDERED ON PRINT OR IN PREVIEW MODE)
         ========================================================================= */}
      {(isPreviewMode || typeof window !== "undefined") && (
        <div
          id="printable-report"
          className={`${
            isPreviewMode
              ? "block bg-[#FFFCF6] dark:bg-[#2C2637] text-[#392D4B] dark:text-[#F5F1E8] p-4 sm:p-10 rounded-2xl sm:rounded-3xl border border-[#E4DCE4] dark:border-[#44394F] shadow-2xl space-y-6 sm:space-y-8 print:p-0 print:border-0 print:shadow-none print:bg-white print:text-black"
              : "hidden print:block text-black bg-white space-y-6"
          }`}
        >
          {/* Executive Header Banner */}
          <div className="border-b-2 border-slate-800 dark:border-[#44394F] print:border-black pb-6 space-y-4">
            <div className="flex flex-col sm:flex-row items-start justify-between gap-3 sm:gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <MontLifeLogo size="sm" />
                  <span className="text-xs font-bold uppercase tracking-widest text-[#756B80] dark:text-[#B6A9C3] print:text-slate-600">
                    MontLife Platform &bull; Governança Operacional
                  </span>
                </div>
                <h1 className="text-xl sm:text-3xl font-black text-[#392D4B] dark:text-white print:text-black uppercase tracking-tight leading-tight">
                  Relatório Executivo de Operações & Entregas
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-[#B6A9C3] print:text-slate-700 font-medium">
                  Auditoria de Produtividade, Cumprimento de Metas de SLA & Síntese Técnica de Demandas
                </p>
              </div>

              {/* Verified Seal */}
              <div className="text-left sm:text-right shrink-0">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#F2ECE2] dark:bg-[#352D42] border border-slate-300 dark:border-[#44394F] text-slate-800 dark:text-zinc-200 print:bg-slate-100 print:text-black print:border-slate-300 text-[11px] font-bold">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Documento Oficial Auditado</span>
                </div>
              </div>
            </div>

            {/* Metadata 4-Box Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 text-xs">
              <div className="p-2.5 rounded-xl bg-[#FAF6EF] dark:bg-[#352D42] border border-[#E4DCE4] dark:border-[#44394F] print:bg-slate-50 print:border-slate-200">
                <span className="text-[10px] uppercase font-bold text-[#756B80] dark:text-[#B6A9C3] print:text-slate-600 block">
                  Período Auditado
                </span>
                <span className="font-bold text-[#392D4B] dark:text-white print:text-black block mt-0.5 truncate">
                  {selectedMonthLabel}
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-[#FAF6EF] dark:bg-[#352D42] border border-[#E4DCE4] dark:border-[#44394F] print:bg-slate-50 print:border-slate-200">
                <span className="text-[10px] uppercase font-bold text-[#756B80] dark:text-[#B6A9C3] print:text-slate-600 block">
                  Escopo Operacional
                </span>
                <span className="font-bold text-[#392D4B] dark:text-white print:text-black block mt-0.5 truncate">
                  {scopeFilter === "work"
                    ? "Corporativo (TOTVS RM & TI)"
                    : scopeFilter === "personal"
                    ? "Pessoal & Estudos"
                    : "Consolidado Geral"}
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-[#FAF6EF] dark:bg-[#352D42] border border-[#E4DCE4] dark:border-[#44394F] print:bg-slate-50 print:border-slate-200">
                <span className="text-[10px] uppercase font-bold text-[#756B80] dark:text-[#B6A9C3] print:text-slate-600 block">
                  Gestor Responsável
                </span>
                <input
                  type="text"
                  value={managerName}
                  onChange={(e) => handleManagerNameChange(e.target.value)}
                  className="font-bold text-[#392D4B] dark:text-white print:text-black bg-transparent border-b border-dashed border-slate-300 dark:border-[#44394F] focus:border-[#7455AD] outline-none w-full mt-0.5 text-xs transition-colors"
                  placeholder="Nome do Gestor"
                  title="Clique para editar o Gestor Responsável"
                />
              </div>

              <div className="p-2.5 rounded-xl bg-[#FAF6EF] dark:bg-[#352D42] border border-[#E4DCE4] dark:border-[#44394F] print:bg-slate-50 print:border-slate-200">
                <span className="text-[10px] uppercase font-bold text-[#756B80] dark:text-[#B6A9C3] print:text-slate-600 block">
                  Data de Emissão
                </span>
                <span className="font-bold text-[#392D4B] dark:text-white print:text-black block mt-0.5 truncate">
                  {format(new Date(), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
                </span>
              </div>
            </div>
          </div>

          {/* Section 1: Executive KPI Scorecard */}
          <div className="space-y-3 page-break-avoid">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-[#B6A9C3] print:text-slate-600 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#7455AD]" />
              1. Indicadores de Volume & Taxa de Conclusão
            </h2>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
              <div className="p-3 sm:p-4 rounded-xl bg-[#FAF6EF] dark:bg-[#352D42] border border-[#E4DCE4] dark:border-[#44394F] print:bg-slate-50 print:border-slate-200 space-y-1">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-[#B6A9C3] print:text-slate-600 block">
                  Total de Demandas
                </span>
                <span className="text-2xl font-black font-mono text-[#392D4B] dark:text-white print:text-black block">
                  {total}
                </span>
                <span className="text-[10px] text-[#756B80] dark:text-[#B6A9C3] print:text-slate-600 block">
                  {tasksCount} tarefas &bull; {activitiesCount} atividades &bull; {remindersCount} lembretes
                </span>
              </div>

              <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-900/40 print:bg-emerald-50 print:border-emerald-200 space-y-1">
                <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 print:text-emerald-800 block">
                  Entregas Concluídas
                </span>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl font-black font-mono text-emerald-800 dark:text-emerald-300 print:text-emerald-800">
                    {completedCount}
                  </span>
                  <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 print:text-emerald-700 font-mono">
                    ({completedPct}%)
                  </span>
                </div>
                <span className="text-[10px] text-emerald-700 dark:text-emerald-400 print:text-emerald-700 block">
                  Taxa global de resolução
                </span>
              </div>

              <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-900/40 print:bg-amber-50 print:border-amber-200 space-y-1">
                <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 print:text-amber-800 block">
                  Demandas em Andamento
                </span>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl font-black font-mono text-amber-800 dark:text-amber-300 print:text-amber-800">
                    {inProgressCount}
                  </span>
                  <span className="text-xs font-bold text-amber-700 dark:text-amber-400 print:text-amber-700 font-mono">
                    ({inProgressPct}%)
                  </span>
                </div>
                <span className="text-[10px] text-amber-700 dark:text-amber-400 print:text-amber-700 block">
                  {activeRunningCount} em execução ativa
                </span>
              </div>

              <div className="p-4 rounded-xl bg-purple-50/70 dark:bg-purple-950/25 border border-purple-200 dark:border-purple-900/40 print:bg-purple-50 print:border-purple-200 space-y-1">
                <span className="text-[11px] font-semibold text-purple-800 dark:text-purple-300 print:text-purple-800 block">
                  Assertividade de SLA
                </span>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl font-black font-mono text-purple-800 dark:text-purple-300 print:text-purple-800">
                    {onTimePct}%
                  </span>
                </div>
                <span className="text-[10px] text-purple-700 dark:text-purple-400 print:text-purple-700 block">
                  Cumpridas no prazo original
                </span>
              </div>
            </div>
          </div>

          {/* Section 2: Eficiência & Tempo de Resolução (Lead Time) */}
          <div className="space-y-3 page-break-avoid">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-[#B6A9C3] print:text-slate-600 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#7455AD]" />
              2. Indicadores de Eficiência, Ritmo & Ciclo de Resolução (Lead Time)
            </h2>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-xl bg-[#FAF6EF] dark:bg-[#352D42] border border-[#E4DCE4] dark:border-[#44394F] print:bg-slate-50 print:border-slate-200 space-y-1">
                <span className="text-[10px] uppercase font-bold text-[#756B80] dark:text-[#B6A9C3] print:text-slate-600 block">
                  Tempo Médio de Resolução
                </span>
                <span className="text-xl font-black font-mono text-[#654696] dark:text-[#B6A2DB] print:text-indigo-900 block">
                  {resolutionMetrics.avgLabel}
                </span>
                <span className="text-[10px] text-[#756B80] dark:text-[#B6A9C3] print:text-slate-600 block">
                  Ciclo médio entre criação e entrega final
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-[#FAF6EF] dark:bg-[#352D42] border border-[#E4DCE4] dark:border-[#44394F] print:bg-slate-50 print:border-slate-200 space-y-1">
                <span className="text-[10px] uppercase font-bold text-[#756B80] dark:text-[#B6A9C3] print:text-slate-600 block">
                  Entrega Mais Ágil
                </span>
                <span className="text-xl font-black font-mono text-emerald-700 dark:text-emerald-400 print:text-emerald-900 block">
                  {resolutionMetrics.fastestLabel}
                </span>
                <span className="text-[10px] text-[#756B80] dark:text-[#B6A9C3] print:text-slate-600 block">
                  Menor ciclo de resolução registrado
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-[#FAF6EF] dark:bg-[#352D42] border border-[#E4DCE4] dark:border-[#44394F] print:bg-slate-50 print:border-slate-200 space-y-1">
                <span className="text-[10px] uppercase font-bold text-[#756B80] dark:text-[#B6A9C3] print:text-slate-600 block">
                  Maior Complexidade
                </span>
                <span className="text-xl font-black font-mono text-amber-700 dark:text-amber-400 print:text-amber-900 block">
                  {resolutionMetrics.longestLabel}
                </span>
                <span className="text-[10px] text-[#756B80] dark:text-[#B6A9C3] print:text-slate-600 block">
                  Demanda de ciclo estendido
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-[#FAF6EF] dark:bg-[#352D42] border border-[#E4DCE4] dark:border-[#44394F] print:bg-slate-50 print:border-slate-200 space-y-1">
                <span className="text-[10px] uppercase font-bold text-[#756B80] dark:text-[#B6A9C3] print:text-slate-600 block">
                  Assertividade Crítica (P1/P2)
                </span>
                <span className="text-xl font-black font-mono text-purple-700 dark:text-purple-400 print:text-purple-900 block">
                  {criticalResolutionRate}%
                </span>
                <span className="text-[10px] text-[#756B80] dark:text-[#B6A9C3] print:text-slate-600 block">
                  {criticalCompleted} de {criticalTasks.length} concluídas com êxito
                </span>
              </div>
            </div>
          </div>

          {/* Section 3: Matriz de Prioridade & Impacto Operacional */}
          <div className="space-y-3 page-break-avoid">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-[#B6A9C3] print:text-slate-600 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#7455AD]" />
              3. Matriz de Prioridade & Volume de Demandas
            </h2>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border border-[#E4DCE4] dark:border-[#44394F] print:border-slate-300 rounded-xl overflow-hidden">
                <thead className="bg-[#F2ECE2] dark:bg-[#352D42] print:bg-slate-100 border-b border-slate-300 dark:border-[#44394F] print:border-slate-300">
                  <tr>
                    <th className="p-2 font-bold text-slate-800 dark:text-zinc-200 print:text-slate-800 w-16 text-center">Nível</th>
                    <th className="p-2 font-bold text-slate-800 dark:text-zinc-200 print:text-slate-800">Classificação / Descrição</th>
                    <th className="p-2 font-bold text-slate-800 dark:text-zinc-200 print:text-slate-800 w-24 text-center">Total</th>
                    <th className="p-2 font-bold text-slate-800 dark:text-zinc-200 print:text-slate-800 w-24 text-center">Concluídas</th>
                    <th className="p-2 font-bold text-slate-800 dark:text-zinc-200 print:text-slate-800 w-24 text-center">Em Aberto</th>
                    <th className="p-2 font-bold text-slate-800 dark:text-zinc-200 print:text-slate-800 w-28 text-center">Taxa Resolução</th>
                    <th className="p-2 font-bold text-slate-800 dark:text-zinc-200 print:text-slate-800 w-28 text-center">Tempo Médio</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-zinc-800 print:divide-slate-200">
                  {priorityStats.map((p) => {
                    const avgTime =
                      p.priority === "P1"
                        ? resolutionMetrics.avgLabelP1
                        : p.priority === "P2"
                        ? resolutionMetrics.avgLabelP2
                        : p.priority === "P3"
                        ? resolutionMetrics.avgLabelP3
                        : resolutionMetrics.avgLabelP4;

                    return (
                      <tr key={p.priority} className="hover:bg-[#E7DFF5]/50 print:hover:bg-transparent">
                        <td className="p-2 text-center font-mono font-bold text-[#392D4B] dark:text-white print:text-black">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                              p.priority === "P1"
                                ? "bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-800"
                                : p.priority === "P2"
                                ? "bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800"
                                : p.priority === "P3"
                                ? "bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-[#D8C9EE] border border-[#B6A2DB] dark:border-indigo-800"
                                : "bg-[#F2ECE2] dark:bg-[#352D42] text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-[#44394F]"
                            }`}
                          >
                            {p.priority}
                          </span>
                        </td>
                        <td className="p-2 font-semibold text-slate-800 dark:text-zinc-200 print:text-slate-800">
                          {p.label}
                        </td>
                        <td className="p-2 text-center font-mono font-bold text-[#392D4B] dark:text-white print:text-black">
                          {p.total}
                        </td>
                        <td className="p-2 text-center font-mono font-bold text-emerald-700 dark:text-emerald-400 print:text-emerald-800">
                          {p.completed}
                        </td>
                        <td className="p-2 text-center font-mono font-bold text-amber-700 dark:text-amber-400 print:text-amber-800">
                          {p.inProgress}
                        </td>
                        <td className="p-2 text-center font-mono font-bold">
                          <span className="text-[#392D4B] dark:text-white print:text-black">
                            {p.resolutionRate}%
                          </span>
                        </td>
                        <td className="p-2 text-center font-mono text-slate-700 dark:text-zinc-300 print:text-slate-700 font-semibold">
                          {avgTime}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 4: SLA Audit & Categories Matrix */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 page-break-avoid">
            {/* SLA Breakdown Card */}
            <div className="p-3.5 sm:p-4 rounded-xl bg-[#FAF6EF] dark:bg-[#352D42] border border-[#E4DCE4] dark:border-[#44394F] print:bg-slate-50 print:border-slate-200 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-zinc-200 print:text-slate-800 flex flex-wrap items-center justify-between gap-1.5">
                <span>4. Auditoria de Cumprimento de Prazos (SLA)</span>
                <span className="text-emerald-700 dark:text-emerald-400 font-mono font-bold">{onTimePct + extendedPct}% Confiabilidade</span>
              </h3>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2 py-1 border-b border-[#E4DCE4] dark:border-[#44394F]/80 print:border-slate-200">
                  <span className="text-slate-700 dark:text-zinc-300 print:text-slate-700 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                    No Prazo Original (Sem prorrogação)
                  </span>
                  <strong className="text-[#392D4B] dark:text-white print:text-black font-mono shrink-0">{onTimeCount} ({onTimePct}%)</strong>
                </div>

                <div className="flex items-center justify-between gap-2 py-1 border-b border-[#E4DCE4] dark:border-[#44394F]/80 print:border-slate-200">
                  <span className="text-slate-700 dark:text-zinc-300 print:text-slate-700 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-amber-600 shrink-0" />
                    Com Prazo Prorrogado (Gerenciado)
                  </span>
                  <strong className="text-[#392D4B] dark:text-white print:text-black font-mono shrink-0">{extendedAndCompletedCount} ({extendedPct}%)</strong>
                </div>

                <div className="flex items-center justify-between gap-2 py-1 border-b border-[#E4DCE4] dark:border-[#44394F]/80 print:border-slate-200">
                  <span className="text-slate-700 dark:text-zinc-300 print:text-slate-700 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-rose-600 shrink-0" />
                    Entregues com Atraso
                  </span>
                  <strong className="text-[#392D4B] dark:text-white print:text-black font-mono shrink-0">{breachedCount} ({breachedPct}%)</strong>
                </div>

                <div className="flex items-center justify-between gap-2 py-1">
                  <span className="text-slate-700 dark:text-zinc-300 print:text-slate-700 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-slate-400 shrink-0" />
                    Demandas Canceladas / Descartadas
                  </span>
                  <strong className="text-[#392D4B] dark:text-white print:text-black font-mono shrink-0">{canceledCount} ({canceledPct}%)</strong>
                </div>
              </div>
            </div>

            {/* Top Workload Categories */}
            <div className="p-3.5 sm:p-4 rounded-xl bg-[#FAF6EF] dark:bg-[#352D42] border border-[#E4DCE4] dark:border-[#44394F] print:bg-slate-50 print:border-slate-200 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-zinc-200 print:text-slate-800 flex flex-wrap items-center justify-between gap-1.5">
                <span>5. Distribuição por Linha de Atuação (Categorias)</span>
                <span className="text-[#756B80] dark:text-[#B6A9C3] font-mono">{categoryStats.length} categorias</span>
              </h3>

              <div className="space-y-1.5 text-xs max-h-52 overflow-hidden">
                {categoryStats.slice(0, 6).map((c) => {
                  return (
                    <div key={c.category} className="flex items-center justify-between gap-2 py-1 border-b border-[#E4DCE4]/80 dark:border-[#44394F]/80 print:border-slate-200">
                      <span className="text-slate-800 dark:text-zinc-200 print:text-slate-800 font-medium truncate min-w-0 flex-1">{c.category}</span>
                      <span className="font-mono text-slate-600 dark:text-[#B6A9C3] print:text-slate-600 font-semibold shrink-0">{c.completed}/{c.total} ({c.successRate}%)</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Section 3: AI Executive Summary (If Available) */}
          {aiSummary ? (
            <div className="p-4 sm:p-5 rounded-2xl bg-purple-50/60 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800/60 print:bg-purple-50 print:border-purple-200 space-y-3 page-break-avoid">
              <div className="flex items-center gap-2 border-b border-purple-200 dark:border-purple-800/60 print:border-purple-200 pb-2">
                <Sparkles className="w-4 h-4 text-purple-700 dark:text-purple-400 print:text-purple-700 shrink-0" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-purple-900 dark:text-purple-300 print:text-purple-900">
                  Parecer Executivo & Diagnóstico com Inteligência Artificial
                </h3>
              </div>
              <div className="text-xs leading-relaxed text-slate-800 dark:text-zinc-200 print:text-slate-800 space-y-2">
                <FormattedText text={aiSummary} />
              </div>
            </div>
          ) : (
            <div className="no-print p-4 rounded-2xl bg-[#FAF6EF] dark:bg-[#352D42]/50 border border-dashed border-slate-300 dark:border-[#44394F] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4">
              <div className="space-y-0.5">
                <span className="text-xs font-bold text-slate-800 dark:text-zinc-200 block">
                  Deseja incluir parecer executivo automático no Relatório?
                </span>
                <span className="text-[11px] text-[#756B80] dark:text-[#B6A9C3] block">
                  Gere a síntese com a IA antes de exportar para que ela apareça na apresentação impressa.
                </span>
              </div>
              <button
                type="button"
                onClick={handleGenerateAiSummary}
                disabled={isGeneratingAi}
                className="w-full sm:w-auto justify-center px-3.5 py-2 sm:py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs transition-colors shrink-0 flex items-center gap-1.5 cursor-pointer"
              >
                {isGeneratingAi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>Gerar Síntese</span>
              </button>
            </div>
          )}

          {/* Section 4: Comprehensive Analytical Delivery Table */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-300 dark:border-[#44394F] print:border-slate-300 pb-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-zinc-200 print:text-slate-800 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-slate-900 dark:bg-white print:bg-black" />
                4. Quadro Analítico de Demandas & Entregas do Período ({filteredTasks.length})
              </h2>
              <span className="text-[11px] font-mono text-[#756B80] dark:text-[#B6A9C3] print:text-[#756B80]">
                Auditoria Completa
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border border-[#E4DCE4] dark:border-[#44394F] print:border-slate-300 rounded-xl overflow-hidden">
                <thead className="bg-[#F2ECE2] dark:bg-[#352D42] print:bg-slate-100 border-b border-slate-300 dark:border-[#44394F] print:border-slate-300">
                  <tr>
                    <th className="p-2.5 font-bold text-slate-800 dark:text-zinc-200 print:text-slate-800 w-12 text-center">#</th>
                    <th className="p-2.5 font-bold text-slate-800 dark:text-zinc-200 print:text-slate-800 w-24">Tipo</th>
                    <th className="p-2.5 font-bold text-slate-800 dark:text-zinc-200 print:text-slate-800">Demanda / Escopo</th>
                    <th className="p-2.5 font-bold text-slate-800 dark:text-zinc-200 print:text-slate-800 w-32">Categoria</th>
                    <th className="p-2.5 font-bold text-slate-800 dark:text-zinc-200 print:text-slate-800 w-16 text-center">Pri.</th>
                    <th className="p-2.5 font-bold text-slate-800 dark:text-zinc-200 print:text-slate-800 w-28 text-center">Status / SLA</th>
                    <th className="p-2.5 font-bold text-slate-800 dark:text-zinc-200 print:text-slate-800">Resolução / Solução Técnica</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-zinc-800 print:divide-slate-200">
                  {filteredTasks.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-[#756B80] dark:text-[#B6A9C3]">
                        Nenhuma demanda registrada para os parâmetros selecionados.
                      </td>
                    </tr>
                  ) : (
                    filteredTasks.map((task, idx) => (
                      <tr key={task.id} className="page-break-avoid hover:bg-[#E7DFF5]/80 dark:hover:bg-[#3D344C]/40 print:hover:bg-transparent">
                        <td className="p-2.5 font-mono text-[#756B80] dark:text-[#B6A9C3] print:text-[#756B80] text-center font-semibold">
                          {idx + 1}
                        </td>
                        <td className="p-2.5">
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#F2ECE2] dark:bg-[#352D42] text-slate-800 dark:text-zinc-200 border border-slate-300 dark:border-[#44394F] print:bg-slate-100 print:border-slate-300 print:text-black">
                            {task.item_type === "activity"
                              ? "Atividade"
                              : task.item_type === "reminder"
                              ? "Lembrete"
                              : "Tarefa"}
                          </span>
                        </td>
                        <td className="p-2.5 space-y-0.5">
                          <span className="font-bold text-[#392D4B] dark:text-white print:text-black block leading-snug">
                            {task.title}
                          </span>
                          {task.description && (
                            <span className="text-[11px] text-slate-600 dark:text-[#B6A9C3] print:text-slate-600 line-clamp-2 leading-tight block">
                              {task.description.replace(/\*\*/g, "")}
                            </span>
                          )}
                        </td>
                        <td className="p-2.5 font-medium text-slate-700 dark:text-zinc-300 print:text-slate-700 text-[11px]">
                          {task.category}
                        </td>
                        <td className="p-2.5 text-center font-mono font-bold text-[11px] text-slate-800 dark:text-zinc-200 print:text-slate-800">
                          {task.priority}
                        </td>
                        <td className="p-2.5 text-center">
                          {task.status === "COMPLETED" ? (
                            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 print:bg-emerald-100 print:text-emerald-800 print:border-emerald-300">
                              Concluída
                            </span>
                          ) : task.status === "CANCELED" ? (
                            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-800 print:bg-rose-100 print:text-rose-800 print:border-rose-300">
                              Cancelada
                            </span>
                          ) : (
                            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 print:bg-amber-100 print:text-amber-800 print:border-amber-300">
                              Em Aberto
                            </span>
                          )}
                          {task.completed_at && (
                            <span className="block text-[10px] font-mono text-[#756B80] dark:text-[#B6A9C3] print:text-[#756B80] mt-0.5">
                              {format(parseISO(task.completed_at), "dd/MM/yyyy")}
                            </span>
                          )}
                        </td>
                        <td className="p-2.5 text-[11px] text-slate-700 dark:text-zinc-300 print:text-slate-700 leading-snug">
                          {task.resolution_notes ? (
                            <span className="text-slate-800 dark:text-zinc-200 print:text-slate-800">
                              {task.resolution_notes.replace(/\*\*/g, "")}
                            </span>
                          ) : task.cancel_reason ? (
                            <span className="text-rose-700 dark:text-rose-400 print:text-rose-700 font-medium italic">
                              Cancelada: {task.cancel_reason}
                            </span>
                          ) : (
                            <span className="text-slate-400 dark:text-zinc-500 italic">Em execução</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 8: Termo de Homologação Executiva & Assinatura */}
          <div className="pt-6 border-t border-slate-300 dark:border-[#44394F] print:border-slate-400 page-break-avoid">
            <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between gap-6 sm:gap-8 pt-2">
              <div className="space-y-1 text-xs">
                <span className="font-bold text-[#392D4B] dark:text-white print:text-black block">
                  Termo de Homologação Executiva
                </span>
                <p className="text-[11px] text-[#756B80] dark:text-[#B6A9C3] print:text-slate-600 max-w-md">
                  Atesto a exatidão dos dados operacionais e o cumprimento das diretrizes de entrega, governança e SLA registrados nesta auditoria.
                </p>
              </div>

              <div className="text-center w-full sm:w-auto sm:min-w-[240px] shrink-0 space-y-1">
                <div className="border-b border-slate-900 dark:border-white print:border-black h-8 w-full" />
                <span className="font-bold text-xs text-[#392D4B] dark:text-white print:text-black block">
                  {managerName || "Gestor Responsável"}
                </span>
                <span className="text-[10px] text-[#756B80] dark:text-[#B6A9C3] print:text-slate-600 block">
                  Gestão de Operações & Produtividade
                </span>
              </div>
            </div>
          </div>

          {/* Document Footer */}
          <div className="pt-6 border-t-2 border-slate-300 dark:border-[#44394F] print:border-slate-300 flex flex-col sm:flex-row items-center justify-between gap-1.5 text-center sm:text-left text-[10px] text-[#756B80] dark:text-[#B6A9C3] print:text-[#756B80] font-medium">
            <span>MontLife Platform &bull; Sistema Integrado de Produtividade & Operações</span>
            <span>Documento Oficial de Prestação de Contas &bull; Confidencial</span>
          </div>
        </div>
      )}

      {/* =========================================================================
          SCREEN-ONLY INTERACTIVE DASHBOARD VIEW (HIDDEN ON PRINT OR IN PREVIEW)
         ========================================================================= */}
      {!isPreviewMode && (
        <div className="no-print space-y-5 sm:space-y-6">
          {/* TAB 1: DASHBOARD METRICS */}
          {activeTab === "dashboard" && (
            <div className="space-y-5 sm:space-y-6">
              {/* Primary 4-KPI Status Grid */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3.5">
                {/* 1. QUANTIDADE TOTAL */}
                <div className="p-3 sm:p-4 rounded-2xl bg-[#FFFCF6] dark:bg-[#2C2637] border border-[#E4DCE4] dark:border-[#44394F] space-y-1.5 sm:space-y-2 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-[11px] sm:text-xs font-semibold text-[#756B80] dark:text-[#B6A9C3] flex items-center gap-1 sm:gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-[#7455AD] shrink-0" />
                      <span>Total</span>
                    </span>
                    <span className="text-[10px] px-1.5 sm:px-2 py-0.5 rounded-full bg-[#F2ECE2] dark:bg-[#352D42] text-slate-600 dark:text-[#B6A9C3] font-mono">
                      {selectedYear}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1.5 sm:gap-2">
                    <span className="text-2xl sm:text-3xl font-black text-[#392D4B] dark:text-white font-mono">{total}</span>
                    <span className="text-[11px] sm:text-xs text-slate-400">demandas</span>
                  </div>
                  <div className="pt-2 border-t border-[#E5E0D6] dark:border-[#44394F]/80 flex flex-wrap items-center justify-between gap-x-1.5 gap-y-0.5 text-[10px] text-[#756B80] dark:text-[#B6A9C3]">
                    <span title="Tarefas">{tasksCount} tar.</span>
                    <span className="hidden sm:inline">•</span>
                    <span title="Atividades">{activitiesCount} ativ.</span>
                    <span className="hidden sm:inline">•</span>
                    <span title="Lembretes">{remindersCount} lemb.</span>
                  </div>
                </div>

                {/* 2. CONCLUÍDAS */}
                <div className="p-3 sm:p-4 rounded-2xl bg-[#FFFCF6] dark:bg-[#2C2637] border border-[#E4DCE4] dark:border-[#44394F] space-y-1.5 sm:space-y-2 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-[11px] sm:text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 sm:gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Concluídas</span>
                    </span>
                    <span className="text-[11px] sm:text-xs font-bold font-mono text-emerald-600 dark:text-emerald-400">{completedPct}%</span>
                  </div>
                  <div className="flex items-baseline gap-1.5 sm:gap-2">
                    <span className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400 font-mono">{completedCount}</span>
                    <span className="text-[11px] sm:text-xs text-slate-400">entregas</span>
                  </div>
                  <div className="w-full bg-[#F2ECE2] dark:bg-[#352D42] h-1.5 rounded-full overflow-hidden">
                    <div
                      className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                      style={{ width: `${completedPct}%` }}
                    />
                  </div>
                </div>

                {/* 3. EM ANDAMENTO / PENDENTES */}
                <div className="p-3 sm:p-4 rounded-2xl bg-[#FFFCF6] dark:bg-[#2C2637] border border-[#E4DCE4] dark:border-[#44394F] space-y-1.5 sm:space-y-2 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-[11px] sm:text-xs font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-1 sm:gap-1.5">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>Em Aberto</span>
                    </span>
                    <span className="text-[11px] sm:text-xs font-bold font-mono text-amber-600 dark:text-amber-400">{inProgressPct}%</span>
                  </div>
                  <div className="flex items-baseline gap-1.5 sm:gap-2 flex-wrap">
                    <span className="text-2xl sm:text-3xl font-black text-amber-600 dark:text-amber-400 font-mono">{inProgressCount}</span>
                    <span className="text-[10px] sm:text-xs text-slate-400 leading-tight">({activeRunningCount} ativas)</span>
                  </div>
                  <div className="w-full bg-[#F2ECE2] dark:bg-[#352D42] h-1.5 rounded-full overflow-hidden">
                    <div
                      className="bg-amber-500 h-full rounded-full transition-all duration-500"
                      style={{ width: `${inProgressPct}%` }}
                    />
                  </div>
                </div>

                {/* 4. CANCELADAS */}
                <div className="p-3 sm:p-4 rounded-2xl bg-[#FFFCF6] dark:bg-[#2C2637] border border-[#E4DCE4] dark:border-[#44394F] space-y-1.5 sm:space-y-2 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-[11px] sm:text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-1 sm:gap-1.5">
                      <XCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>Canceladas</span>
                    </span>
                    <span className="text-[11px] sm:text-xs font-bold font-mono text-rose-600 dark:text-rose-400">{canceledPct}%</span>
                  </div>
                  <div className="flex items-baseline gap-1.5 sm:gap-2">
                    <span className="text-2xl sm:text-3xl font-black text-rose-600 dark:text-rose-400 font-mono">{canceledCount}</span>
                    <span className="text-[11px] sm:text-xs text-slate-400">descartadas</span>
                  </div>
                  <div className="w-full bg-[#F2ECE2] dark:bg-[#352D42] h-1.5 rounded-full overflow-hidden">
                    <div
                      className="bg-rose-500 h-full rounded-full transition-all duration-500"
                      style={{ width: `${canceledPct}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Secondary 4-KPI Efficiency & Lead Time Grid */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3.5">
                {/* 1. TEMPO MÉDIO DE RESOLUÇÃO */}
                <div className="p-3 sm:p-4 rounded-2xl bg-[#FFFCF6] dark:bg-[#2C2637] border border-[#E4DCE4] dark:border-[#44394F] space-y-1.5 sm:space-y-2 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-[11px] sm:text-xs font-semibold text-[#7455AD] dark:text-[#B6A2DB] flex items-center gap-1 sm:gap-1.5">
                      <Timer className="w-3.5 h-3.5 shrink-0" />
                      <span>Tempo Médio Geral</span>
                    </span>
                    <span className="text-[10px] px-1.5 sm:px-2 py-0.5 rounded-full bg-[#E7DFF5] dark:bg-indigo-950/60 text-[#7455AD] dark:text-[#B6A2DB] font-mono font-bold">
                      {resolutionMetrics.validCount} concl.
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-xl sm:text-2xl font-black text-[#392D4B] dark:text-white font-mono">
                      {resolutionMetrics.avgLabel}
                    </span>
                  </div>
                  <p className="text-[10px] sm:text-[11px] text-[#756B80] dark:text-[#B6A9C3] leading-snug">
                    Mediana: <strong className="text-[#392D4B] dark:text-[#F5F1E8] font-mono">{resolutionMetrics.medianLabel}</strong>
                    {resolutionMetrics.activeValidCount > 0 && (
                      <> • Ativo: <strong className="text-[#7455AD] dark:text-[#B6A2DB] font-mono">{resolutionMetrics.activeAvgLabel}</strong></>
                    )}
                  </p>
                </div>

                {/* 2. RESOLUÇÃO COM PRAZO VS SEM PRAZO */}
                <div className="p-3 sm:p-4 rounded-2xl bg-[#FFFCF6] dark:bg-[#2C2637] border border-[#E4DCE4] dark:border-[#44394F] space-y-1.5 sm:space-y-2 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-[11px] sm:text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 sm:gap-1.5">
                      <Zap className="w-3.5 h-3.5 shrink-0" />
                      <span>Com vs. Sem Prazo</span>
                    </span>
                    <span className="text-[10px] px-1.5 sm:px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 font-mono font-bold">
                      Agilidade
                    </span>
                  </div>
                  <div className="flex items-baseline gap-3">
                    <div>
                      <span className="text-[10px] text-[#756B80] dark:text-[#B6A9C3] block">Com prazo ({resolutionMetrics.withDeadlineCount})</span>
                      <span className="text-sm sm:text-base font-black text-[#392D4B] dark:text-white font-mono">
                        {resolutionMetrics.avgWithDeadlineLabel}
                      </span>
                    </div>
                    <div className="border-l border-[#E4DCE4] dark:border-[#44394F] pl-3">
                      <span className="text-[10px] text-[#756B80] dark:text-[#B6A9C3] block">Sem prazo ({resolutionMetrics.withoutDeadlineCount})</span>
                      <span className="text-sm sm:text-base font-black text-emerald-600 dark:text-emerald-400 font-mono">
                        {resolutionMetrics.avgWithoutDeadlineLabel}
                      </span>
                    </div>
                  </div>
                  <p className="text-[10px] sm:text-[11px] text-[#756B80] dark:text-[#B6A9C3] leading-snug">
                    Mais rápida: <strong className="font-mono text-emerald-600 dark:text-emerald-400">{resolutionMetrics.fastestLabel}</strong> • Maior: <strong className="font-mono">{resolutionMetrics.longestLabel}</strong>
                  </p>
                </div>

                {/* 3. ASSERTIVIDADE CRÍTICA (P1 / P2) */}
                <div className="p-3 sm:p-4 rounded-2xl bg-[#FFFCF6] dark:bg-[#2C2637] border border-[#E4DCE4] dark:border-[#44394F] space-y-1.5 sm:space-y-2 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-[11px] sm:text-xs font-semibold text-purple-600 dark:text-purple-400 flex items-center gap-1 sm:gap-1.5">
                      <Target className="w-3.5 h-3.5 shrink-0" />
                      <span>Críticas (P1/P2)</span>
                    </span>
                    <span className="text-[11px] sm:text-xs font-bold font-mono text-purple-600 dark:text-purple-400">
                      {criticalResolutionRate}%
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1.5 sm:gap-2">
                    <span className="text-xl sm:text-2xl font-black text-purple-600 dark:text-purple-400 font-mono">
                      {criticalCompleted}/{criticalTasks.length}
                    </span>
                    <span className="text-[10px] sm:text-xs text-slate-400">concl.</span>
                  </div>
                  <div className="w-full bg-[#F2ECE2] dark:bg-[#352D42] h-1.5 rounded-full overflow-hidden">
                    <div
                      className="bg-purple-600 h-full rounded-full transition-all duration-500"
                      style={{ width: `${criticalResolutionRate}%` }}
                    />
                  </div>
                </div>

                {/* 4. GOVERNANÇA DE PRAZOS & PRORROGAÇÕES */}
                <div className="p-3 sm:p-4 rounded-2xl bg-[#FFFCF6] dark:bg-[#2C2637] border border-[#E4DCE4] dark:border-[#44394F] space-y-1.5 sm:space-y-2 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-[11px] sm:text-xs font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-1 sm:gap-1.5">
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span>Prorrogações</span>
                    </span>
                    <span className="text-[11px] sm:text-xs font-bold font-mono text-amber-600 dark:text-amber-400">
                      {totalExtensions} ext.
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1.5 sm:gap-2">
                    <span className="text-xl sm:text-2xl font-black text-amber-600 dark:text-amber-400 font-mono">
                      {tasksWithExtensions}
                    </span>
                    <span className="text-[10px] sm:text-xs text-slate-400">prorrogadas</span>
                  </div>
                  <p className="text-[10px] sm:text-[11px] text-[#756B80] dark:text-[#B6A9C3] leading-snug">
                    Justificativas registradas
                  </p>
                </div>
              </div>

              {/* Priority & Complexidade Performance Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Card 1: Tempo Médio de Resolução por Prioridade + Categoria */}
                <div className="p-4 sm:p-5 rounded-2xl bg-[#FFFCF6] dark:bg-[#2C2637] border border-[#E4DCE4] dark:border-[#44394F] space-y-4 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#E5E0D6] dark:border-[#44394F]/80 pb-3">
                    <div className="flex items-center gap-2">
                      <Gauge className="w-4 h-4 text-[#7455AD] shrink-0" />
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#392D4B] dark:text-white">
                        Tempo Médio de Resolução por Prioridade
                      </h3>
                    </div>
                    <span className="text-[11px] font-mono text-[#756B80] dark:text-[#B6A9C3]">
                      Média geral: {resolutionMetrics.avgLabel}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {resolutionMetrics.priorityBreakdown.map((item) => {
                      const badgeCls =
                        item.priority === "P1"
                          ? "bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                          : item.priority === "P2"
                          ? "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                          : item.priority === "P3"
                          ? "bg-[#E7DFF5] dark:bg-[#332A45] text-[#654696] dark:text-[#D8C9EE]"
                          : "bg-[#F2ECE2] dark:bg-[#352D42] text-slate-700 dark:text-slate-300";
                      const barCls =
                        item.priority === "P1"
                          ? "bg-rose-500"
                          : item.priority === "P2"
                          ? "bg-amber-500"
                          : item.priority === "P3"
                          ? "bg-[#7455AD]"
                          : "bg-slate-400";
                      const valueCls =
                        item.priority === "P1"
                          ? "text-rose-600 dark:text-rose-400"
                          : item.priority === "P2"
                          ? "text-amber-600 dark:text-amber-400"
                          : item.priority === "P3"
                          ? "text-[#7455AD] dark:text-[#B6A2DB]"
                          : "text-slate-600 dark:text-[#B6A9C3]";

                      return (
                        <div key={item.priority} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-700 dark:text-slate-300 flex items-center gap-1.5 font-medium">
                              <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${badgeCls}`}>
                                {item.priority}
                              </span>
                              {item.label}
                              <span className="text-[10px] font-mono text-[#756B80] dark:text-[#B6A9C3]">
                                ({item.count})
                              </span>
                            </span>
                            <strong className={`font-mono ${valueCls}`}>
                              {item.avgLabel}
                            </strong>
                          </div>
                          <div className="w-full bg-[#F2ECE2] dark:bg-[#352D42] h-1.5 rounded-full overflow-hidden">
                            <div
                              className={`${barCls} h-full rounded-full transition-all duration-300`}
                              style={{ width: `${item.pctBar}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {resolutionMetrics.categoryResolution.length > 0 && (
                    <div className="pt-3 border-t border-[#E5E0D6] dark:border-[#44394F]/80 space-y-2">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#756B80] dark:text-[#B6A9C3]">
                        Média por categoria (top concluídas)
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {resolutionMetrics.categoryResolution.map((c) => (
                          <div
                            key={c.category}
                            className="px-2.5 py-1.5 rounded-lg bg-[#FAF6EF] dark:bg-[#241F2D] border border-[#E4DCE4] dark:border-[#44394F] flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="truncate text-[#392D4B] dark:text-[#F5F1E8] font-medium">
                              {c.category}
                            </span>
                            <span className="font-mono font-bold text-[#7455AD] dark:text-[#B6A2DB] shrink-0">
                              {c.avgLabel}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Card 2: Matriz de Prioridade & Volume de Demandas */}
                <div className="p-4 sm:p-5 rounded-2xl bg-[#FFFCF6] dark:bg-[#2C2637] border border-[#E4DCE4] dark:border-[#44394F] space-y-4 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#E5E0D6] dark:border-[#44394F]/80 pb-3">
                    <div className="flex items-center gap-2">
                      <BarChart3 className="w-4 h-4 text-purple-500 shrink-0" />
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#392D4B] dark:text-white">
                        Matriz de Resolução por Prioridade
                      </h3>
                    </div>
                    <span className="text-xs text-slate-400">Concluídas vs Volume</span>
                  </div>

                  <div className="space-y-3">
                    {priorityStats.map((p) => (
                      <div key={p.priority} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-slate-700 dark:text-slate-300 font-medium truncate min-w-0">
                            {p.label}
                          </span>
                          <span className="text-[#756B80] dark:text-[#B6A9C3] font-mono text-[11px] shrink-0">
                            {p.completed}/{p.total} ({p.resolutionRate}%)
                          </span>
                        </div>
                        <div className="w-full bg-[#F2ECE2] dark:bg-[#352D42] h-1.5 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              p.priority === "P1"
                                ? "bg-rose-500"
                                : p.priority === "P2"
                                ? "bg-amber-500"
                                : p.priority === "P3"
                                ? "bg-indigo-500"
                                : "bg-slate-400"
                            }`}
                            style={{ width: `${p.resolutionRate}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* SLA Performance & Categories Breakdown Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* SLA Performance Card */}
                <div className="p-4 sm:p-5 rounded-2xl bg-[#FFFCF6] dark:bg-[#2C2637] border border-[#E4DCE4] dark:border-[#44394F] space-y-4 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#E5E0D6] dark:border-[#44394F]/80 pb-3">
                    <div className="flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-emerald-500 shrink-0" />
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#392D4B] dark:text-white">
                        Auditoria de Cumprimento de SLA
                      </h3>
                    </div>
                    <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      {onTimePct}% Assertividade
                    </span>
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                          No Prazo Original (Sem extensão)
                        </span>
                        <strong className="text-[#392D4B] dark:text-white font-mono shrink-0">
                          {onTimeCount} ({onTimePct}%)
                        </strong>
                      </div>
                      <div className="w-full bg-[#F2ECE2] dark:bg-[#352D42] h-2 rounded-full overflow-hidden">
                        <div className="bg-emerald-500 h-full rounded-full" style={{ width: `${onTimePct}%` }} />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
                          Com Prazo Prorrogado (Gerenciado)
                        </span>
                        <strong className="text-[#392D4B] dark:text-white font-mono shrink-0">
                          {extendedAndCompletedCount} ({extendedPct}%)
                        </strong>
                      </div>
                      <div className="w-full bg-[#F2ECE2] dark:bg-[#352D42] h-2 rounded-full overflow-hidden">
                        <div className="bg-amber-500 h-full rounded-full" style={{ width: `${extendedPct}%` }} />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
                          Entregues com Atraso
                        </span>
                        <strong className="text-[#392D4B] dark:text-white font-mono shrink-0">
                          {breachedCount} ({breachedPct}%)
                        </strong>
                      </div>
                      <div className="w-full bg-[#F2ECE2] dark:bg-[#352D42] h-2 rounded-full overflow-hidden">
                        <div className="bg-rose-500 h-full rounded-full" style={{ width: `${breachedPct}%` }} />
                      </div>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-[#FAF6EF] dark:bg-[#1D1925] border border-[#E4DCE4] dark:border-[#44394F] text-[11px] text-[#756B80] dark:text-[#B6A9C3] space-y-1">
                    <p>
                      💡 <strong>Índice de Confiabilidade:</strong> {onTimePct + extendedPct}% das {completedWithDeadlineCount} demanda(s) com prazo definido foram gerenciadas e cumpridas.
                    </p>
                    {completedWithoutDeadlineCount > 0 && (
                      <p className="text-[10px]">
                        • {completedWithoutDeadlineCount} demanda(s) concluída(s) sem prazo obrigatório (não penalizam o SLA; entram na média de resolução).
                      </p>
                    )}
                  </div>
                </div>

                {/* Category Volume Breakdown */}
                <div className="p-4 sm:p-5 rounded-2xl bg-[#FFFCF6] dark:bg-[#2C2637] border border-[#E4DCE4] dark:border-[#44394F] space-y-4 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#E5E0D6] dark:border-[#44394F]/80 pb-3">
                    <div className="flex items-center gap-2">
                      <PieChart className="w-4 h-4 text-purple-500 shrink-0" />
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#392D4B] dark:text-white">
                        Distribuição por Categoria
                      </h3>
                    </div>
                    <span className="text-xs text-slate-400">{categoryCounts.length} categorias</span>
                  </div>

                  <div className="space-y-2.5 max-h-56 overflow-y-auto custom-scrollbar pr-1">
                    {categoryCounts.map(([cat, count]) => {
                      const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                      return (
                        <div key={cat} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-slate-700 dark:text-slate-300 font-medium truncate min-w-0 flex-1">
                              {cat}
                            </span>
                            <span className="text-[#756B80] dark:text-[#B6A9C3] font-mono text-[11px] shrink-0">
                              {count} ({pct}%)
                            </span>
                          </div>
                          <div className="w-full bg-[#F2ECE2] dark:bg-[#352D42] h-1.5 rounded-full overflow-hidden">
                            <div className="bg-purple-600 h-full rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ACTIVITIES / DELIVERIES LIST */}
          {activeTab === "activities" && (
            <div className="space-y-4">
              <div className="p-3.5 sm:p-4 rounded-2xl bg-[#FFFCF6] dark:bg-[#2C2637] border border-[#E4DCE4] dark:border-[#44394F] shadow-sm flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#392D4B] dark:text-white">
                    Quadro Completo de Entregas & Atividades ({filteredTasks.length})
                  </h3>
                  <p className="text-xs text-[#756B80] dark:text-[#B6A9C3]">
                    Listagem auditável de todas as demandas do período selecionado ({selectedMonthLabel}).
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                {filteredTasks.length === 0 ? (
                  <div className="py-12 text-center text-slate-400 bg-[#FFFCF6] dark:bg-[#2C2637] rounded-2xl border border-[#E4DCE4] dark:border-[#44394F] space-y-2">
                    <Layers className="w-8 h-8 mx-auto opacity-30 text-indigo-400" />
                    <p className="text-xs">Nenhuma atividade registrada para o período e escopo selecionados.</p>
                  </div>
                ) : (
                  filteredTasks.map((t) => {
                    const isExpanded = Boolean(expandedTaskIds[t.id]);

                    return (
                      <div
                        key={t.id}
                        onClick={() => toggleTaskExpand(t.id)}
                        className={`p-3.5 sm:p-4 rounded-2xl bg-[#FFFCF6] dark:bg-[#2C2637] border transition-all space-y-2.5 shadow-xs cursor-pointer select-none ${
                          isExpanded
                            ? "border-[#B6A2DB] dark:border-[#7455AD]/70 ring-1 ring-[#7455AD]/20"
                            : "border-[#E4DCE4] dark:border-[#44394F] hover:border-slate-300 dark:hover:border-zinc-700"
                        }`}
                        title="Clique para expandir/recolher a descrição da demanda"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                            {getItemTypeBadge(t.item_type)}
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#F2ECE2] dark:bg-[#352D42] text-slate-600 dark:text-slate-300">
                              {t.category}
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800/60">
                              {t.priority}
                            </span>
                            {t.status === "COMPLETED" ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                                Concluída
                              </span>
                            ) : t.status === "CANCELED" ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800">
                                Cancelada
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800">
                                Em Aberto
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 sm:gap-3 text-xs text-[#756B80] dark:text-[#B6A9C3] font-mono text-[11px]">
                            <span>Criada: {format(parseISO(t.created_at), "dd/MM/yyyy")}</span>
                            {t.completed_at && (
                              <span>• Concluída: {format(parseISO(t.completed_at), "dd/MM/yyyy")}</span>
                            )}
                            <div className="p-1 rounded-md bg-[#F2ECE2] dark:bg-[#352D42]/80 text-slate-600 dark:text-zinc-300 hover:text-[#7455AD] dark:hover:text-indigo-400 transition-colors ml-1">
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </div>
                          </div>
                        </div>

                        <h4 className="text-sm font-bold text-[#392D4B] dark:text-white leading-snug">
                          {t.title}
                        </h4>

                        {/* Accordion: Displays ONLY the description when expanded */}
                        {isExpanded && (
                          <div className="mt-3 p-3.5 rounded-xl bg-[#FAF6EF] dark:bg-[#1D1925] border border-[#E4DCE4]/90 dark:border-[#44394F]/90 text-xs text-slate-700 dark:text-slate-300 animate-in fade-in slide-in-from-top-1 duration-150 space-y-1.5">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#7455AD] dark:text-[#B6A2DB] block">
                              Descrição da Demanda
                            </span>
                            {t.description ? (
                              <FormattedText text={t.description} />
                            ) : (
                              <p className="italic text-slate-400 dark:text-zinc-500">
                                Nenhuma descrição detalhada registrada para esta demanda.
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* TAB 3: AI EXECUTIVE SUMMARY */}
          {activeTab === "ai_summary" && aiSummary && (
            <div className="p-4 sm:p-6 rounded-2xl bg-[#FFFCF6] dark:bg-[#2C2637] border border-[#E4DCE4] dark:border-[#44394F] shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-[#E5E0D6] dark:border-[#44394F]/80 pb-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-purple-500 shrink-0" />
                  <h3 className="text-sm font-bold text-[#392D4B] dark:text-white">
                    Parecer Executivo da Inteligência Artificial (Google Gemini)
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={handleCopyEmailReport}
                  className="self-start sm:self-auto flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar Parecer</span>
                </button>
              </div>

              <div className="p-3.5 sm:p-5 rounded-2xl bg-[#FAF6EF] dark:bg-[#1D1925] border border-[#E4DCE4] dark:border-[#44394F] leading-relaxed text-xs sm:text-sm text-slate-800 dark:text-slate-200">
                <FormattedText text={aiSummary} />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
