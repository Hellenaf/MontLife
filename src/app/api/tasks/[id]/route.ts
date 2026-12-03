import { NextRequest, NextResponse } from "next/server";
import {
  getTasksFromDb,
  updateTaskStatus,
  extendTaskDeadline,
  transferTaskAccount,
  saveTaskToDb,
  deleteTaskFromDb,
} from "@/services/taskService";
import { syncTaskCalendarForUser } from "@/services/calendarSyncService";
import { getSessionUser } from "@/lib/session";
import { normalizeCategory } from "@/lib/categories";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionUser(req);
    const userId = session?.userId;
    if (!userId) {
      return NextResponse.json({ success: false, error: "Não autorizado" }, { status: 401 });
    }
    const { id } = await context.params;
    const tasks = await getTasksFromDb(userId);
    const task = tasks.find((t) => t.id === id);

    if (!task) {
      return NextResponse.json({ success: false, error: "Tarefa não encontrada" }, { status: 404 });
    }

    return NextResponse.json({ success: true, task });
  } catch (error: unknown) {
    console.error("GET /api/tasks/[id] error:", error);
    return NextResponse.json({ success: false, error: "Erro interno" }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionUser(req);
    const userId = session?.userId;
    if (!userId) {
      return NextResponse.json({ success: false, error: "Não autorizado" }, { status: 401 });
    }
    const { id } = await context.params;
    const body = await req.json();
    const action = body.action;

    let updatedTask = null;

    if (action === "update_status") {
      updatedTask = await updateTaskStatus(
        id,
        body.status,
        body.resolution_notes,
        body.cancel_reason,
        body.resolution_attachments,
        userId
      );
    } else if (action === "extend_deadline") {
      updatedTask = await extendTaskDeadline(
        id,
        body.new_due_date,
        body.reason,
        userId
      );
      if (updatedTask && updatedTask.has_due_date === false) {
        updatedTask.has_due_date = true;
        updatedTask = await saveTaskToDb(updatedTask, userId);
      }
    } else if (action === "transfer_account") {
      updatedTask = await transferTaskAccount(
        id,
        body.target_account || body.account_type,
        body.target_email || body.account_email,
        userId
      );
    } else {
      const tasks = await getTasksFromDb(userId);
      const existing = tasks.find((t) => t.id === id);
      if (existing) {
        const removingDeadline =
          body.has_due_date === false ||
          (body.current_due_date === "" &&
            (body.scheduled_start === null || body.scheduled_start === ""));

        if (removingDeadline) {
          const merged = {
            ...existing,
            ...body,
            has_due_date: false,
            original_due_date: "",
            current_due_date: "",
            scheduled_start: null,
            scheduled_end: null,
            reminder_enabled: false,
            reminder_minutes_before: null,
            ...(body.category ? { category: normalizeCategory(body.category) } : {}),
          };
          updatedTask = await saveTaskToDb(merged, userId);
        } else {
          const nextScheduledStart =
            body.scheduled_start !== undefined ? body.scheduled_start : existing.scheduled_start;
          const nextCurrentDueDate =
            body.current_due_date !== undefined
              ? body.current_due_date
              : typeof nextScheduledStart === "string" && nextScheduledStart
              ? nextScheduledStart
              : existing.current_due_date;
          const hasExplicitDue = Boolean(
            (typeof nextCurrentDueDate === "string" && nextCurrentDueDate.trim()) ||
              (typeof nextScheduledStart === "string" && nextScheduledStart.trim())
          );

          const merged = {
            ...existing,
            ...body,
            has_due_date: hasExplicitDue ? true : existing.has_due_date,
            current_due_date: nextCurrentDueDate,
            original_due_date:
              existing.original_due_date ||
              (hasExplicitDue ? nextCurrentDueDate || "" : ""),
            ...(body.category ? { category: normalizeCategory(body.category) } : {}),
          };
          updatedTask = await saveTaskToDb(merged, userId);
        }
      }
    }

    if (!updatedTask) {
      return NextResponse.json({ success: false, error: "Tarefa não encontrada" }, { status: 404 });
    }

    // Sync Google Calendar:
    // - Only tasks with deadlines exist in Google Calendar
    // - Completed tasks have their event marked inactive & silenced (zero alerts)
    // - Canceled or deadline-removed tasks have their event removed
    updatedTask = await syncTaskCalendarForUser(updatedTask, userId);

    return NextResponse.json({ success: true, task: updatedTask });
  } catch (error: unknown) {
    console.error("PATCH /api/tasks/[id] error:", error);
    return NextResponse.json({ success: false, error: "Erro ao atualizar tarefa" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionUser(req);
    const userId = session?.userId;
    if (!userId) {
      return NextResponse.json({ success: false, error: "Não autorizado" }, { status: 401 });
    }
    const { id } = await context.params;
    const existingTasks = await getTasksFromDb(userId);
    const existing = existingTasks.find((t) => t.id === id);
    if (existing?.google_calendar_event_id) {
      await syncTaskCalendarForUser(existing, userId, { forceDelete: true });
    }
    await deleteTaskFromDb(id, userId);
    return NextResponse.json({ success: true, message: "Tarefa excluída" });
  } catch (error: unknown) {
    console.error("DELETE /api/tasks/[id] error:", error);
    return NextResponse.json({ success: false, error: "Erro ao excluir tarefa" }, { status: 500 });
  }
}

