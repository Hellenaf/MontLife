"use client";

import React, { useMemo, useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  CheckSquare,
  Kanban,
  Calendar,
  StickyNote,
  BookOpen,
  Sparkles,
  BarChart3,
  Settings,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  AlertCircle,
  AlertTriangle,
  Clock,
  Video,
  Check,
  SlidersHorizontal,
  Loader2,
  RefreshCw,
  Plus,
  GripVertical,
  CalendarPlus,
} from "lucide-react";
import {
  useWorkspace,
  isTaskMatchingWorkspace,
  isNoteMatchingWorkspace,
} from "@/context/WorkspaceContext";
import { OverviewShortcut } from "@/hooks/useLayoutPreferences";
import { Task, Priority, GoogleCalendarEventItem } from "@/types";
import { isTaskOverdue } from "@/lib/sla";
import {
  getTaskScheduleDate,
  getTaskScheduleEnd,
  hasTaskDeadline,
  isTaskAllDay,
  isTaskScheduledForDay,
  formatTaskTimeRange,
  findScheduleConflicts,
  ScheduleConflictItem,
} from "@/lib/taskSchedule";
import { format, parseISO, isSameDay } from "date-fns";
import { ptBR } from "date-fns/locale";

const ALL_SHORTCUT_CANDIDATES: OverviewShortcut[] = [
  { id: "sc-demandas", label: "Demandas Ativas", href: "/demandas", description: "Lista + detalhes lado a lado" },
  { id: "sc-kanban", label: "Quadro Kanban", href: "/kanban", description: "Fluxo visual por status" },
  { id: "sc-agenda", label: "Agenda & Meet", href: "/agenda", description: "Calendário e compromissos" },
  { id: "sc-anotacoes", label: "Anotações & IA", href: "/anotacoes", description: "Captura livre com 6 modos IA" },
  { id: "sc-wiki", label: "Wiki Técnica", href: "/wiki", description: "Biblioteca de estudos e pesquisa" },
  { id: "sc-ia", label: "Assistente IA", href: "/assistente-ia", description: "Chat Gemini com seus dados" },
  { id: "sc-relatorios", label: "Relatórios & SLA", href: "/relatorios", description: "SLA, tempo médio e PDF A4" },
  { id: "sc-config", label: "Configurações", href: "/configuracoes", description: "Contas, tema e tokens IA" },
];

function isGcalEventLinkedToTask(
  event: GoogleCalendarEventItem,
  tasks: Task[]
): boolean {
  if (tasks.length === 0 && event.linkedTaskId) return true;
  const sanitizedId = `gcal-${event.id.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
  return tasks.some(
    (t) =>
      (event.linkedTaskId && t.id === event.linkedTaskId) ||
      t.google_calendar_event_id === event.id ||
      t.id === `gcal-${event.id}` ||
      t.id === sanitizedId ||
      (Array.isArray(t.tags) && t.tags.includes(`gcal-${event.id}`))
  );
}

function isGcalOnToday(event: GoogleCalendarEventItem, today: Date): boolean {
  if (!event.start) return false;
  try {
    if (!event.start.includes("T")) {
      return event.start.substring(0, 10) === format(today, "yyyy-MM-dd");
    }
    return isSameDay(parseISO(event.start), today);
  } catch {
    return false;
  }
}

export function OverviewView() {
  const {
    tasks,
    notes,
    currentUser,
    accountFilter,
    briefing,
    isLoadingBriefing,
    briefingError,
    refreshBriefing,
    openTaskInModule,
    openNoteInModule,
    openNewTaskModal,
    handleUpdateStatus,
    handleUpdateTaskFields,
    handleQuickCreateTask,
    handleCreateNote,
    handleTaskCreated,
    prefs,
    updatePrefs,
  } = useWorkspace();

  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => format(today, "yyyy-MM-dd"), [today]);

  // Shortcuts customization
  const [isEditingShortcuts, setIsEditingShortcuts] = useState(false);

  // Reorderable priorities persisted per day
  const [priorityOrderIds, setPriorityOrderIds] = useState<string[]>([]);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  // Quick-add planned task (optional deadline toggle!)
  const [quickTaskTitle, setQuickTaskTitle] = useState("");
  const [quickTaskPriority, setQuickTaskPriority] = useState<Priority>("P2");
  const [quickTaskWithDueToday, setQuickTaskWithDueToday] = useState(true);
  const [isAddingTask, setIsAddingTask] = useState(false);

  // Quick blank note capture
  const [quickNoteTitle, setQuickNoteTitle] = useState("");
  const [quickNoteBody, setQuickNoteBody] = useState("");
  const [isSavingNote, setIsSavingNote] = useState(false);

  // Today's Google Calendar events
  const [gcalEvents, setGcalEvents] = useState<GoogleCalendarEventItem[]>([]);
  const [isLoadingGcal, setIsLoadingGcal] = useState(false);
  const [convertingId, setConvertingId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = localStorage.getItem(`montlife_myday_order_${todayKey}`);
      if (saved) setPriorityOrderIds(JSON.parse(saved));
    } catch {}
  }, [todayKey]);

  useEffect(() => {
    if (prefs.autoBriefingOnOverview && !briefing && !isLoadingBriefing) {
      refreshBriefing();
    }
  }, [prefs.autoBriefingOnOverview, briefing, isLoadingBriefing, refreshBriefing]);

  const persistOrder = useCallback(
    (nextIds: string[]) => {
      setPriorityOrderIds(nextIds);
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem(
            `montlife_myday_order_${todayKey}`,
            JSON.stringify(nextIds)
          );
        } catch {}
      }
    },
    [todayKey]
  );

  const loadGcalToday = useCallback(async () => {
    setIsLoadingGcal(true);
    try {
      const res = await fetch("/api/google/calendar");
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.events)) {
          setGcalEvents(data.events);
        }
      }
    } catch {
      // ignore offline
    } finally {
      setIsLoadingGcal(false);
    }
  }, []);

  useEffect(() => {
    loadGcalToday();
  }, [loadGcalToday]);

  const scopedTasks = useMemo(
    () => tasks.filter((t) => isTaskMatchingWorkspace(t, accountFilter)),
    [tasks, accountFilter]
  );

  const scopedNotes = useMemo(
    () => notes.filter((n) => !n.archived && isNoteMatchingWorkspace(n, accountFilter)),
    [notes, accountFilter]
  );

  const openTasks = useMemo(
    () =>
      scopedTasks.filter(
        (t) => t.status !== "COMPLETED" && t.status !== "CANCELED"
      ),
    [scopedTasks]
  );

  // Overdue strictly for tasks that HAVE a deadline
  const overdueTasks = useMemo(
    () =>
      openTasks.filter(
        (t) =>
          hasTaskDeadline(t) &&
          isTaskOverdue(t.current_due_date || t.original_due_date, t.status) &&
          !isTaskScheduledForDay(t, today)
      ),
    [openTasks, today]
  );

  const allOverdueCount = useMemo(
    () =>
      openTasks.filter(
        (t) =>
          hasTaskDeadline(t) &&
          isTaskOverdue(t.current_due_date || t.original_due_date, t.status)
      ).length,
    [openTasks]
  );

  // Planned & prioritized for today: tasks scheduled today, P1 urgent, or IN_PROGRESS
  const plannedTodayTasks = useMemo(() => {
    const base = openTasks.filter(
      (t) =>
        isTaskScheduledForDay(t, today) ||
        t.priority === "P1" ||
        t.status === "IN_PROGRESS"
    );
    const weight: Record<Priority, number> = { P1: 1, P2: 2, P3: 3, P4: 4 };
    return [...base].sort((a, b) => {
      const ia = priorityOrderIds.indexOf(a.id);
      const ib = priorityOrderIds.indexOf(b.id);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      const aToday = isTaskScheduledForDay(a, today) ? 0 : 1;
      const bToday = isTaskScheduledForDay(b, today) ? 0 : 1;
      if (aToday !== bToday) return aToday - bToday;
      return (weight[a.priority] || 4) - (weight[b.priority] || 4);
    });
  }, [openTasks, today, priorityOrderIds]);

  const completedTodayCount = useMemo(
    () =>
      scopedTasks.filter(
        (t) =>
          t.status === "COMPLETED" &&
          (isTaskScheduledForDay(t, today) ||
            (t.completed_at && t.completed_at.startsWith(todayKey)))
      ).length,
    [scopedTasks, today, todayKey]
  );

  const progressPct = useMemo(() => {
    const total = plannedTodayTasks.length + completedTodayCount;
    if (total === 0) return openTasks.length === 0 ? 100 : 0;
    return Math.round((completedTodayCount / total) * 100);
  }, [plannedTodayTasks.length, completedTodayCount, openTasks.length]);

  // Scheduled tasks today (ONLY tasks with explicit deadline/schedule)
  const todayScheduledTasks = useMemo(
    () =>
      openTasks
        .filter((t) => hasTaskDeadline(t) && isTaskScheduledForDay(t, today))
        .sort((a, b) => {
          const da = getTaskScheduleDate(a) || "";
          const db = getTaskScheduleDate(b) || "";
          return da.localeCompare(db);
        }),
    [openTasks, today]
  );

  const todayExternalGcal = useMemo(() => {
    return gcalEvents
      .filter((ev) => isGcalOnToday(ev, today))
      .filter((ev) => !isGcalEventLinkedToTask(ev, tasks))
      .filter((ev) => {
        if (accountFilter === "all") return true;
        const f = accountFilter.toLowerCase();
        if (f.includes("pess") || f === "personal") return ev.isPersonal;
        if (f.includes("trab") || f === "work") return !ev.isPersonal;
        return true;
      });
  }, [gcalEvents, today, tasks, accountFilter]);

  const conflictMap = useMemo(() => {
    const map: Record<string, ScheduleConflictItem[]> = {};
    for (const t of todayScheduledTasks) {
      if (isTaskAllDay(t)) continue;
      const hits = findScheduleConflicts(
        getTaskScheduleDate(t),
        getTaskScheduleEnd(t),
        todayScheduledTasks,
        todayExternalGcal,
        t.id
      );
      if (hits.length > 0) map[t.id] = hits;
    }
    return map;
  }, [todayScheduledTasks, todayExternalGcal]);

  // Next upcoming scheduled commitment
  const nextUpcoming = useMemo(() => {
    const nowMs = Date.now();
    return (
      openTasks
        .filter((t) => {
          if (!hasTaskDeadline(t)) return false;
          const iso = t.scheduled_start || getTaskScheduleDate(t);
          if (!iso || !iso.includes("T")) return false;
          try {
            return parseISO(iso).getTime() >= nowMs - 15 * 60 * 1000;
          } catch {
            return false;
          }
        })
        .sort((a, b) => {
          const aMs = parseISO(a.scheduled_start || getTaskScheduleDate(a) || "").getTime();
          const bMs = parseISO(b.scheduled_start || getTaskScheduleDate(b) || "").getTime();
          return aMs - bMs;
        })[0] || null
    );
  }, [openTasks]);

  const wikiCount = useMemo(
    () =>
      scopedTasks.filter(
        (t) => t.resolution_notes && t.resolution_notes.trim().length > 0
      ).length,
    [scopedTasks]
  );

  const recentNotes = useMemo(() => scopedNotes.slice(0, 3), [scopedNotes]);

  const movePriority = (taskId: string, direction: -1 | 1) => {
    const ids = plannedTodayTasks.map((t) => t.id);
    const idx = ids.indexOf(taskId);
    const target = idx + direction;
    if (idx < 0 || target < 0 || target >= ids.length) return;
    const next = [...ids];
    const [removed] = next.splice(idx, 1);
    next.splice(target, 0, removed);
    persistOrder(next);
  };

  const handleDropPriority = (targetId: string) => {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      return;
    }
    const ids = plannedTodayTasks.map((t) => t.id);
    const fromIdx = ids.indexOf(draggedId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) {
      setDraggedId(null);
      return;
    }
    const next = [...ids];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    persistOrder(next);
    setDraggedId(null);
  };

  const handleBringToToday = async (task: Task) => {
    const endOfToday = new Date();
    endOfToday.setHours(18, 0, 0, 0);
    await handleUpdateTaskFields(task.id, {
      current_due_date: endOfToday.toISOString(),
      scheduled_start: endOfToday.toISOString(),
    });
  };

  const handleQuickAddToday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTaskTitle.trim() || isAddingTask) return;
    setIsAddingTask(true);
    try {
      if (quickTaskWithDueToday) {
        const targetDue = new Date();
        targetDue.setHours(18, 0, 0, 0);
        await handleQuickCreateTask(quickTaskTitle, "TODO", quickTaskPriority, {
          current_due_date: targetDue.toISOString(),
          original_due_date: targetDue.toISOString(),
          scheduled_start: targetDue.toISOString(),
          has_due_date: true,
        });
      } else {
        await handleQuickCreateTask(quickTaskTitle, "TODO", quickTaskPriority, {
          current_due_date: "",
          original_due_date: "",
          scheduled_start: null,
          has_due_date: false,
        });
      }
      setQuickTaskTitle("");
    } finally {
      setIsAddingTask(false);
    }
  };

  const handleConvertGcalEvent = async (ev: GoogleCalendarEventItem) => {
    setConvertingId(ev.id);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: ev.summary || "Compromisso Google Calendar",
          description: ev.description || "",
          account_type: ev.isPersonal ? "personal" : "work",
          item_type: "activity",
          category: "Reuniões & Alinhamentos",
          priority: "P2",
          has_due_date: true,
          due_date: ev.start,
          scheduled_start: ev.start,
          scheduled_end: ev.end || null,
          meet_link: ev.meet_link || null,
          google_calendar_event_id: ev.id,
          tags: [`gcal-${ev.id}`],
        }),
      });
      const data = await res.json();
      if (data.success && data.task) {
        handleTaskCreated(data.task);
      }
    } finally {
      setConvertingId(null);
    }
  };

  const handleSaveQuickNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickNoteTitle.trim() && !quickNoteBody.trim()) return;
    setIsSavingNote(true);
    try {
      const isPersonal =
        accountFilter === "personal" ||
        accountFilter.toLowerCase().includes("pess");
      await handleCreateNote({
        title: quickNoteTitle.trim(),
        content: quickNoteBody.trim(),
        category: "geral",
        account_type: isPersonal ? "personal" : "work",
        checklist: [],
      });
      setQuickNoteTitle("");
      setQuickNoteBody("");
    } finally {
      setIsSavingNote(false);
    }
  };

  const toggleShortcut = (item: OverviewShortcut) => {
    const exists = prefs.overviewShortcuts.some((s) => s.id === item.id);
    const next = exists
      ? prefs.overviewShortcuts.filter((s) => s.id !== item.id)
      : [...prefs.overviewShortcuts, item];
    if (next.length > 0) {
      updatePrefs({ overviewShortcuts: next });
    }
  };

  const greeting = useMemo(() => {
    const hr = today.getHours();
    if (hr < 12) return "Bom dia";
    if (hr < 18) return "Boa tarde";
    return "Boa noite";
  }, [today]);

  const firstName = (currentUser?.name || "").split(" ")[0] || "";
  const formattedDate = format(today, "EEEE, d 'de' MMMM 'de' yyyy", { locale: ptBR });

  const modules = [
    {
      href: "/demandas",
      title: "Demandas",
      desc: "Lista organizada (Abertas, Concluídas, Canceladas) + detalhes",
      metric: `${openTasks.length} abertas`,
      icon: CheckSquare,
    },
    {
      href: "/kanban",
      title: "Kanban",
      desc: "Fluxo visual por status com painel lateral acoplável",
      metric: "Drag & Drop",
      icon: Kanban,
    },
    {
      href: "/agenda",
      title: "Agenda",
      desc: "Calendário mensal, semanal e diário + Google Calendar",
      metric: "Google Meet",
      icon: Calendar,
    },
    {
      href: "/anotacoes",
      title: "Anotações",
      desc: "Editor amplo em Split View com 6 modos de IA",
      metric: `${scopedNotes.length} notas`,
      icon: StickyNote,
    },
    {
      href: "/wiki",
      title: "Wiki técnica",
      desc: "Biblioteca de estudos, artigos e pesquisa local",
      metric: `${wikiCount} tópicos`,
      icon: BookOpen,
    },
    {
      href: "/assistente-ia",
      title: "Assistente IA",
      desc: "Chat Gemini conectado às suas demandas e notas",
      metric: "Gemini AI",
      icon: Sparkles,
    },
    {
      href: "/relatorios",
      title: "Relatórios",
      desc: "SLA, tempo médio de resolução, produtividade e PDF A4",
      metric: "Analítico",
      icon: BarChart3,
    },
    {
      href: "/configuracoes",
      title: "Configurações",
      desc: "Perfil, contas Google, tema, consumo de tokens IA e dados",
      metric: "Sistema",
      icon: Settings,
    },
  ];

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 bg-canvas">
      {/* 1. Unified Greeting, Daily Progress Ring & Quick Actions */}
      <section className="ml-card p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5 min-w-0">
          <p className="text-xs font-mono uppercase tracking-wider text-brand font-semibold capitalize">
            {formattedDate}
          </p>
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-ink">
            {greeting}
            {firstName ? `, ${firstName}` : ""}
          </h1>
          <p className="text-xs sm:text-sm text-ink-muted max-w-2xl">
            Sua central inicial unificada: acompanhe prioridades de hoje, compromissos do Google Calendar, notas rápidas e atalhos para todos os módulos.
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-3.5 shrink-0">
          {/* Daily Progress Ring */}
          <div className="flex items-center gap-3 px-4 py-2.5 rounded-[11px] bg-sidebar border border-line">
            <div className="relative w-11 h-11 flex items-center justify-center shrink-0">
              <svg className="w-11 h-11 -rotate-90" viewBox="0 0 36 36">
                <circle
                  cx="18"
                  cy="18"
                  r="15"
                  fill="none"
                  className="stroke-lavender-soft"
                  strokeWidth="3.5"
                />
                <circle
                  cx="18"
                  cy="18"
                  r="15"
                  fill="none"
                  className="stroke-brand transition-all duration-500"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeDasharray={`${(progressPct / 100) * 94.2} 94.2`}
                />
              </svg>
              <span className="absolute text-[10px] font-mono font-bold text-ink">
                {progressPct}%
              </span>
            </div>
            <div>
              <p className="text-xs font-bold text-ink">Progresso de hoje</p>
              <p className="text-[11px] text-ink-muted font-mono tabular">
                {completedTodayCount} concluída(s) • {plannedTodayTasks.length} em foco
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openNewTaskModal()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-[10px] bg-brand hover:bg-brand-hover text-brand-fg text-xs font-semibold transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nova Demanda</span>
            </button>
            <button
              type="button"
              onClick={refreshBriefing}
              disabled={isLoadingBriefing}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-[10px] bg-sidebar hover:bg-lavender-soft border border-line text-ink text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              {isLoadingBriefing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-brand" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-brand" />
              )}
              <span>Briefing IA</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. Four Essential Summary Indicators */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <Link
          href="/demandas"
          className="ml-card p-4 hover:border-lavender-strong flex flex-col justify-between gap-2 group"
        >
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span className="font-medium">Demandas abertas</span>
            <CheckSquare className="w-4 h-4 text-brand" />
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono tabular text-ink">
              {openTasks.length}
            </span>
            <span className="text-[11px] text-brand font-medium inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
              Gerenciar <ArrowRight className="w-3 h-3" />
            </span>
          </div>
        </Link>

        <a
          href="#prioridades-hoje"
          className="ml-card p-4 hover:border-lavender-strong flex flex-col justify-between gap-2 group"
        >
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span className="font-medium">Prioridades de hoje</span>
            <Sparkles className="w-4 h-4 text-brand" />
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono tabular text-ink">
              {plannedTodayTasks.length}
            </span>
            <span className="text-[11px] text-ink-muted">
              {completedTodayCount} entregues hoje
            </span>
          </div>
        </a>

        <Link
          href="/demandas?filter=overdue"
          className="ml-card p-4 hover:border-rose-400/60 flex flex-col justify-between gap-2 group"
        >
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span className="font-medium">Com prazo vencido</span>
            <AlertCircle
              className={`w-4 h-4 ${
                allOverdueCount > 0
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-emerald-600 dark:text-emerald-400"
              }`}
            />
          </div>
          <div className="flex items-baseline justify-between">
            <span
              className={`text-2xl font-bold font-mono tabular ${
                allOverdueCount > 0 ? "text-rose-600 dark:text-rose-400" : "text-ink"
              }`}
            >
              {allOverdueCount}
            </span>
            <span className="text-[11px] text-ink-muted">
              {allOverdueCount > 0 ? "Requer atenção" : "Prazos em dia"}
            </span>
          </div>
        </Link>

        <div className="ml-card p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span className="font-medium">Próximo compromisso</span>
            <Clock className="w-4 h-4 text-brand" />
          </div>
          {nextUpcoming ? (
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => openTaskInModule(nextUpcoming, "/demandas")}
                className="text-left text-xs font-semibold text-ink hover:text-brand truncate block w-full cursor-pointer"
              >
                {nextUpcoming.title}
              </button>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono text-ink-muted">
                  {formatTaskTimeRange(nextUpcoming) ||
                    (nextUpcoming.scheduled_start
                      ? format(parseISO(nextUpcoming.scheduled_start), "dd/MM HH:mm", {
                          locale: ptBR,
                        })
                      : "Agendado")}
                </span>
                {nextUpcoming.meet_link && (
                  <a
                    href={nextUpcoming.meet_link}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] bg-lavender-soft text-brand text-[10px] font-semibold hover:bg-lavender-mid transition-colors"
                  >
                    <Video className="w-3 h-3" />
                    Meet
                  </a>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-semibold text-ink">Agenda livre</span>
              <Link
                href="/agenda"
                className="text-[11px] text-brand font-medium hover:underline"
              >
                Ver calendário
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* 3. Main 2-Column Daily Cockpit (Unified Meu Dia + Visão Geral) */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Column (7/12): Reorderable Priorities + Quick Add + Overdue Pull-in */}
        <div id="prioridades-hoje" className="xl:col-span-7 space-y-5">
          <div className="ml-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-line bg-sidebar flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-ink">
                  Prioridades & Foco do Dia ({plannedTodayTasks.length})
                </h2>
                <p className="text-[11px] text-ink-muted">
                  Arraste para reordenar, adicione rapidamente com ou sem prazo, ou conclua em 1 clique
                </p>
              </div>
              <Link
                href="/demandas"
                className="text-xs font-semibold text-brand hover:underline inline-flex items-center gap-1"
              >
                Todas as demandas <ArrowRight className="w-3 h-3" />
              </Link>
            </div>

            {/* 1-Line Quick Add */}
            <form
              onSubmit={handleQuickAddToday}
              className="px-4 py-3 border-b border-line bg-surface flex flex-wrap items-center gap-2"
            >
              <Plus className="w-4 h-4 text-brand shrink-0 hidden sm:block" />
              <input
                type="text"
                value={quickTaskTitle}
                onChange={(e) => setQuickTaskTitle(e.target.value)}
                placeholder="Adicionar demanda rápida..."
                className="flex-1 min-w-[170px] h-9 px-3 rounded-[9px] ml-input text-xs"
                disabled={isAddingTask}
              />
              <button
                type="button"
                onClick={() => setQuickTaskWithDueToday((v) => !v)}
                title="Alternar se a demanda terá prazo para hoje (vai para Agenda) ou ficará sem prazo"
                className={`h-9 px-2.5 rounded-[9px] border text-[11px] font-semibold transition-colors cursor-pointer shrink-0 ${
                  quickTaskWithDueToday
                    ? "bg-lavender-soft border-brand text-brand"
                    : "bg-sidebar border-line text-ink-muted hover:text-ink"
                }`}
              >
                {quickTaskWithDueToday ? "Prazo: Hoje" : "Sem prazo"}
              </button>
              <div className="inline-flex items-center gap-0.5 p-0.5 rounded-[9px] bg-canvas border border-line">
                {(["P1", "P2", "P3", "P4"] as Priority[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setQuickTaskPriority(p)}
                    className={`px-2 py-1 rounded-[7px] text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                      quickTaskPriority === p
                        ? "bg-brand text-brand-fg"
                        : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                disabled={!quickTaskTitle.trim() || isAddingTask}
                className="h-9 px-3.5 rounded-[9px] bg-brand hover:bg-brand-hover text-brand-fg text-xs font-semibold disabled:opacity-40 cursor-pointer"
              >
                Adicionar
              </button>
            </form>

            {plannedTodayTasks.length === 0 ? (
              <div className="py-10 px-6 text-center space-y-2">
                <p className="text-sm font-semibold text-ink">
                  Nenhuma prioridade pendente em foco para hoje
                </p>
                <p className="text-xs text-ink-muted">
                  Adicione uma tarefa acima, traga atrasadas abaixo ou abra todas em Demandas.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-line">
                {plannedTodayTasks.slice(0, 10).map((task, idx) => {
                  const hasDue = hasTaskDeadline(task);
                  const timeRange = hasDue ? formatTaskTimeRange(task) : "";
                  const overdue =
                    hasDue &&
                    isTaskOverdue(
                      task.current_due_date || task.original_due_date,
                      task.status
                    );
                  return (
                    <div
                      key={task.id}
                      draggable
                      onDragStart={() => setDraggedId(task.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => handleDropPriority(task.id)}
                      className={`group flex items-center gap-2.5 px-4 py-2.5 transition-colors ${
                        draggedId === task.id
                          ? "bg-lavender-soft opacity-60"
                          : "hover:bg-sidebar"
                      }`}
                    >
                      <span
                        className="text-ink-muted/50 group-hover:text-ink-muted cursor-grab active:cursor-grabbing shrink-0"
                        title="Arrastar para reordenar"
                      >
                        <GripVertical className="w-4 h-4" />
                      </span>

                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(task.id, "COMPLETED")}
                        title="Concluir demanda"
                        className="w-5 h-5 rounded-full border border-line-strong hover:border-brand hover:bg-lavender-soft flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                      >
                        <Check className="w-3 h-3 opacity-0 group-hover:opacity-80 text-brand" />
                      </button>

                      <button
                        type="button"
                        onClick={() => openTaskInModule(task, "/demandas")}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <p className="text-xs sm:text-[13px] font-semibold text-ink truncate">
                          {task.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-ink-muted">
                          <span>{task.category || "Geral"}</span>
                          {hasDue ? (
                            timeRange && (
                              <span className="font-mono text-brand">{timeRange}</span>
                            )
                          ) : (
                            <span className="font-mono text-ink-muted">Sem prazo</span>
                          )}
                          {overdue && (
                            <span className="text-rose-600 dark:text-rose-400 font-semibold">
                              • Atrasada
                            </span>
                          )}
                        </div>
                      </button>

                      <span
                        className={`px-2 py-0.5 rounded-[7px] text-[10px] font-mono font-bold shrink-0 ${
                          task.priority === "P1"
                            ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                            : task.priority === "P2"
                            ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            : "bg-lavender-soft text-brand"
                        }`}
                      >
                        {task.priority}
                      </span>

                      <div className="hidden sm:flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => movePriority(task.id, -1)}
                          title="Subir prioridade"
                          className="p-1 rounded-md text-ink-muted hover:text-brand hover:bg-lavender-soft disabled:opacity-25 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === Math.min(plannedTodayTasks.length, 10) - 1}
                          onClick={() => movePriority(task.id, 1)}
                          title="Descer prioridade"
                          className="p-1 rounded-md text-ink-muted hover:text-brand hover:bg-lavender-soft disabled:opacity-25 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Overdue Backlog — Pull into Today */}
          {overdueTasks.length > 0 && (
            <div className="ml-card overflow-hidden border-rose-500/30">
              <div className="px-5 py-3 border-b border-line bg-rose-500/10 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                  <h2 className="text-xs font-bold text-ink">
                    Atrasadas de dias anteriores ({overdueTasks.length})
                  </h2>
                </div>
                <span className="text-[11px] text-ink-muted">
                  Traga para o foco de hoje
                </span>
              </div>
              <div className="divide-y divide-line">
                {overdueTasks.slice(0, 5).map((task) => (
                  <div
                    key={task.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-sidebar"
                  >
                    <button
                      type="button"
                      onClick={() => openTaskInModule(task, "/demandas")}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <p className="text-xs font-semibold text-ink truncate">
                        {task.title}
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        {task.priority} • {task.category || "Geral"}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBringToToday(task)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[8px] bg-sidebar hover:bg-lavender-soft border border-line text-[11px] font-semibold text-ink shrink-0 cursor-pointer"
                    >
                      <CalendarPlus className="w-3 h-3 text-brand" />
                      <span>Trazer para hoje</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Column (5/12): Appointments Today + Briefing IA + Quick Note */}
        <div className="xl:col-span-5 space-y-5">
          {/* Today's Appointments (MontLife + Google Calendar) */}
          <div className="ml-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-line bg-sidebar flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-brand" />
                <h2 className="text-sm font-bold text-ink">Compromissos de hoje</h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={loadGcalToday}
                  disabled={isLoadingGcal}
                  className="p-1.5 rounded-[8px] text-ink-muted hover:text-brand hover:bg-lavender-soft cursor-pointer"
                  title="Atualizar Google Calendar"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isLoadingGcal ? "animate-spin" : ""}`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => openNewTaskModal({ initialDate: today })}
                  className="text-xs font-semibold text-brand hover:underline cursor-pointer"
                >
                  + Agendar
                </button>
              </div>
            </div>

            <div className="p-4 space-y-2.5">
              {todayScheduledTasks.length === 0 && todayExternalGcal.length === 0 ? (
                <div className="py-6 text-center text-xs text-ink-muted bg-sidebar rounded-[10px] border border-line">
                  Sem compromissos marcados para hoje.{" "}
                  <Link href="/agenda" className="text-brand font-semibold hover:underline">
                    Abrir Agenda
                  </Link>
                </div>
              ) : (
                <>
                  {todayScheduledTasks.map((task) => {
                    const hasConflict = Boolean(conflictMap[task.id]?.length);
                    return (
                      <div
                        key={task.id}
                        className="p-3 rounded-[10px] bg-sidebar border border-line hover:border-lavender-strong transition-colors flex items-start justify-between gap-2.5"
                      >
                        <button
                          type="button"
                          onClick={() => openTaskInModule(task, "/demandas")}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2 text-[11px] font-mono text-brand font-semibold">
                            <Clock className="w-3 h-3" />
                            <span>{formatTaskTimeRange(task) || "Hoje"}</span>
                            {hasConflict && (
                              <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400">
                                <AlertTriangle className="w-3 h-3" /> Conflito
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-semibold text-ink mt-1 truncate">
                            {task.title}
                          </p>
                        </button>
                        {task.meet_link && (
                          <a
                            href={task.meet_link}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[8px] bg-lavender-soft text-brand text-[11px] font-semibold hover:bg-lavender-mid shrink-0"
                          >
                            <Video className="w-3 h-3" />
                            Meet
                          </a>
                        )}
                      </div>
                    );
                  })}

                  {todayExternalGcal.map((ev) => {
                    const startTxt = ev.allDay
                      ? "Dia todo"
                      : ev.start.includes("T")
                      ? format(parseISO(ev.start), "HH:mm")
                      : "Horário";
                    return (
                      <div
                        key={ev.id}
                        className="p-3 rounded-[10px] bg-lavender-soft border border-line flex items-start justify-between gap-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-[11px] font-mono text-ink-muted">
                            <span>{startTxt}</span>
                            <span>• Google Calendar</span>
                          </div>
                          <p className="text-xs font-semibold text-ink mt-0.5 truncate">
                            {ev.summary}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {ev.meet_link && (
                            <a
                              href={ev.meet_link}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-[7px] bg-surface border border-line text-brand text-[10px] font-semibold hover:bg-lavender-soft"
                            >
                              <Video className="w-3 h-3" />
                              Meet
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={convertingId === ev.id}
                            onClick={() => handleConvertGcalEvent(ev)}
                            className="px-2 py-1 rounded-[7px] bg-brand hover:bg-brand-hover text-brand-fg text-[10px] font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {convertingId === ev.id ? "..." : "+ Demanda"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          </div>

          {/* Concise Briefing IA Card */}
          <div className="ml-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-[8px] bg-lavender-soft text-brand flex items-center justify-center">
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h2 className="text-xs font-bold text-ink">Briefing IA resumido</h2>
                  <p className="text-[10px] text-ink-muted">Síntese inteligente das suas prioridades</p>
                </div>
              </div>
              <button
                type="button"
                onClick={refreshBriefing}
                disabled={isLoadingBriefing}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[8px] bg-sidebar hover:bg-lavender-soft border border-line text-[11px] font-semibold text-ink transition-colors cursor-pointer disabled:opacity-50"
              >
                {isLoadingBriefing ? (
                  <Loader2 className="w-3 h-3 animate-spin text-brand" />
                ) : (
                  <RefreshCw className="w-3 h-3 text-brand" />
                )}
                <span>{briefing ? "Atualizar" : "Gerar"}</span>
              </button>
            </div>

            {briefingError && (
              <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-[9px] px-3 py-2">
                {briefingError}
              </p>
            )}

            {briefing ? (
              <div className="space-y-2.5">
                <p className="text-xs text-ink leading-relaxed bg-sidebar p-3 rounded-[10px] border border-line">
                  {briefing.focus_summary}
                </p>
                {briefing.top_priorities?.length > 0 && (
                  <div className="space-y-1.5">
                    {briefing.top_priorities.slice(0, 3).map((item) => (
                      <button
                        key={item.task_id}
                        type="button"
                        onClick={() => {
                          const found = tasks.find((t) => t.id === item.task_id);
                          if (found) openTaskInModule(found, "/demandas");
                        }}
                        className="w-full text-left px-3 py-2 rounded-[9px] bg-sidebar hover:bg-lavender-soft border border-line transition-colors flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-ink truncate">
                            {item.title}
                          </p>
                          <p className="text-[11px] text-ink-muted truncate">
                            {item.reason}
                          </p>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-brand shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-[10px] bg-sidebar border border-line text-xs text-ink-muted">
                <span>Gere sob demanda ou abra o chat inteligente.</span>
                <Link
                  href="/assistente-ia"
                  className="text-brand font-semibold hover:underline shrink-0"
                >
                  Chat IA →
                </Link>
              </div>
            )}
          </div>

          {/* Quick Blank Note Capture */}
          <div className="ml-card overflow-hidden">
            <div className="px-4 py-3 border-b border-line bg-sidebar flex items-center justify-between">
              <div className="flex items-center gap-2">
                <StickyNote className="w-4 h-4 text-brand" />
                <h2 className="text-xs font-bold text-ink">Nota rápida</h2>
              </div>
              <Link
                href="/anotacoes"
                className="text-[11px] font-semibold text-brand hover:underline"
              >
                Ver todas ({scopedNotes.length})
              </Link>
            </div>
            <form onSubmit={handleSaveQuickNote} className="p-3.5 space-y-2">
              <input
                type="text"
                value={quickNoteTitle}
                onChange={(e) => setQuickNoteTitle(e.target.value)}
                placeholder="Título opcional..."
                className="w-full h-8 px-2.5 rounded-[8px] ml-input text-xs font-medium"
              />
              <textarea
                rows={2}
                value={quickNoteBody}
                onChange={(e) => setQuickNoteBody(e.target.value)}
                placeholder="Anote rapidamente uma ideia, ata ou lembrete..."
                className="w-full p-2.5 rounded-[8px] ml-input text-xs resize-none"
              />
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
                  {recentNotes.slice(0, 2).map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => openNoteInModule(n.id)}
                      className="px-2 py-0.5 rounded-[6px] bg-sidebar border border-line text-[10px] text-ink-muted hover:text-brand truncate max-w-[115px] cursor-pointer"
                      title={n.title || "Abrir nota"}
                    >
                      {n.title || "Sem título"}
                    </button>
                  ))}
                </div>
                <button
                  type="submit"
                  disabled={isSavingNote || (!quickNoteTitle.trim() && !quickNoteBody.trim())}
                  className="px-3 py-1.5 rounded-[8px] bg-brand hover:bg-brand-hover text-brand-fg text-[11px] font-semibold disabled:opacity-40 cursor-pointer shrink-0"
                >
                  {isSavingNote ? "Salvando..." : "Salvar nota"}
                </button>
              </div>
            </form>
          </div>
        </div>
      </section>

      {/* 4. Customizable Shortcuts */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-muted">
            Atalhos rápidos
          </h2>
          <button
            type="button"
            onClick={() => setIsEditingShortcuts((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] text-[11px] font-semibold text-ink-muted hover:text-brand hover:bg-lavender-soft transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{isEditingShortcuts ? "Concluir edição" : "Personalizar"}</span>
          </button>
        </div>

        {isEditingShortcuts && (
          <div className="ml-card p-3.5 flex flex-wrap gap-2">
            {ALL_SHORTCUT_CANDIDATES.map((cand) => {
              const selected = prefs.overviewShortcuts.some((s) => s.id === cand.id);
              return (
                <button
                  key={cand.id}
                  type="button"
                  onClick={() => toggleShortcut(cand)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[9px] text-xs font-medium border transition-colors cursor-pointer ${
                    selected
                      ? "bg-lavender-soft border-brand text-ink font-semibold"
                      : "bg-sidebar border-line text-ink-muted hover:text-ink"
                  }`}
                >
                  {selected && <Check className="w-3 h-3 text-brand" />}
                  <span>{cand.label}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {prefs.overviewShortcuts
            .filter((sc) => sc.href !== "/meu-dia")
            .map((sc) => (
              <Link
                key={sc.id}
                href={sc.href}
                className="ml-card px-4 py-3.5 hover:border-brand flex items-center justify-between gap-3 group"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ink truncate">{sc.label}</p>
                  <p className="text-[11px] text-ink-muted truncate mt-0.5">
                    {sc.description}
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-ink-muted group-hover:text-brand group-hover:translate-x-0.5 transition-all shrink-0" />
              </Link>
            ))}
        </div>
      </section>

      {/* 5. Modular Directory */}
      <section className="space-y-3 pb-4">
        <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-muted">
          Módulos do MontLife
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {modules.map((mod) => {
            const Icon = mod.icon;
            return (
              <Link
                key={mod.href}
                href={mod.href}
                className="ml-card p-4 hover:border-brand flex items-start gap-3 group"
              >
                <div className="w-8 h-8 rounded-[9px] bg-lavender-soft text-brand flex items-center justify-center shrink-0 group-hover:bg-lavender-mid transition-colors">
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs sm:text-sm font-semibold text-ink truncate">
                      {mod.title}
                    </h3>
                    <span className="text-[10px] font-mono text-ink-muted shrink-0">
                      {mod.metric}
                    </span>
                  </div>
                  <p className="text-[11px] text-ink-muted mt-1 leading-relaxed line-clamp-2">
                    {mod.desc}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
