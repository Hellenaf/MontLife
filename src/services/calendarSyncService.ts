import { Task, ConnectedAccount } from "@/types";
import { getConnectedAccounts, saveTaskToDb } from "@/services/taskService";
import {
  syncTaskToGoogleCalendar,
  deleteGoogleCalendarEvent,
} from "@/services/googleService";
import { hasTaskDeadline } from "@/lib/taskSchedule";

function pickCalendarAccountForTask(
  task: Task,
  accounts: ConnectedAccount[]
): ConnectedAccount | null {
  const withTokens = accounts.filter(
    (a) => a.is_connected && Boolean(a.refresh_token || a.access_token)
  );
  if (withTokens.length === 0) return null;

  const taskEmail = (task.account_email || "").toLowerCase().trim();
  if (taskEmail) {
    const exact = withTokens.find(
      (a) => (a.email || "").toLowerCase().trim() === taskEmail
    );
    if (exact) return exact;
  }

  const isPersonal =
    task.transferred_to === "personal" ||
    (task.account_type || "").toLowerCase().includes("pess") ||
    taskEmail.includes("gmail");

  const contextMatch = withTokens.find((a) => {
    const lbl = (a.label || "").toLowerCase();
    const em = (a.email || "").toLowerCase();
    const accIsPersonal =
      lbl.includes("pess") || em.includes("hellenalvesferreira") || em.includes("gmail");
    return isPersonal ? accIsPersonal : !accIsPersonal;
  });

  return contextMatch || withTokens[0];
}

/**
 * Synchronizes a task with the user's connected Google Calendar account.
 * - Never pushes tasks without a deadline (and removes any stale linked event).
 * - Deactivates & silences notifications when completed (including early completion).
 * - Deletes the event when canceled or deleted.
 * - Persists the resulting `google_calendar_event_id` in Firestore if changed.
 * - Fails safely without blocking or throwing on task operations.
 */
export async function syncTaskCalendarForUser(
  task: Task,
  userId: string,
  opts?: { forceDelete?: boolean }
): Promise<Task> {
  try {
    // Fast skip: no deadline AND no existing calendar event to clean up
    if (!opts?.forceDelete && !hasTaskDeadline(task) && !task.google_calendar_event_id) {
      return task;
    }

    const accounts = await getConnectedAccounts(userId);
    const targetAcc = pickCalendarAccountForTask(task, accounts);
    if (!targetAcc) return task;

    const tokens = {
      access_token: targetAcc.access_token,
      refresh_token: targetAcc.refresh_token,
    };

    if (opts?.forceDelete) {
      if (task.google_calendar_event_id) {
        await deleteGoogleCalendarEvent(task.google_calendar_event_id, tokens);
      }
      return task;
    }

    const nextEventId = await syncTaskToGoogleCalendar(task, tokens);
    const prevEventId = task.google_calendar_event_id || null;

    if (nextEventId !== prevEventId) {
      const updated: Task = {
        ...task,
        google_calendar_event_id: nextEventId,
      };
      await saveTaskToDb(updated, userId);
      return updated;
    }

    return task;
  } catch (err) {
    console.warn("[CalendarSync] Non-blocking sync warning:", err);
    return task;
  }
}

