import { NextRequest, NextResponse } from "next/server";
import { getTasksFromDb, saveTaskToDb } from "@/services/taskService";
import { categorizeTaskWithAI, synthesizeValidationSteps } from "@/services/geminiService";
import { fetchYouTubeResources } from "@/services/googleService";
import { getSessionUser } from "@/lib/session";
import { runWithAiUsageContext } from "@/lib/aiUsageContext";
import { normalizeCategory } from "@/lib/categories";

export async function POST(req: NextRequest) {
  try {
    const session = await getSessionUser(req);
    const userId = session?.userId;

    if (!userId) {
      return NextResponse.json({ success: false, error: "Não autorizado" }, { status: 401 });
    }

    const tasks = await getTasksFromDb(userId);
    let updatedCount = 0;

    // Filter to ONLY process tasks that genuinely need categorization, tags, or validation steps
    // Limit to max 10 tasks per batch for conscious, controlled API consumption
    const tasksToProcess = tasks
      .filter((t) => {
        if (t.status === "CANCELED") return false;
        const isGeneric =
          !t.category ||
          t.category === "Geral" ||
          t.category === "Operações & Geral" ||
          t.category === "Suporte & Demandas" ||
          !t.tags ||
          t.tags.length === 0 ||
          (t.tags.length === 1 && t.tags[0].includes("google-task")) ||
          !t.validation_steps ||
          t.validation_steps.length === 0;
        return isGeneric;
      })
      .slice(0, 10);

    for (const task of tasksToProcess) {
      const aiData = await runWithAiUsageContext(
        { userId, feature: "categorize" },
        () =>
          categorizeTaskWithAI(
            task.title,
            task.description,
            task.account_type
          )
      );

      let hasChanges = false;

      const normalizedCategory = normalizeCategory(aiData.category);
      if (task.category !== normalizedCategory) {
        task.category = normalizedCategory;
        hasChanges = true;
      }

      // Merge or update tags
      const currentTags = new Set(task.tags || []);
      for (const t of aiData.tags) {
        currentTags.add(t);
      }
      currentTags.delete("google-tasks");
      currentTags.delete("google-tasks-sync");

      const newTagsArray = Array.from(currentTags);
      if (newTagsArray.join(",") !== (task.tags || []).join(",")) {
        task.tags = newTagsArray;
        hasChanges = true;
      }

      // Populate practical validation steps if missing
      if (!task.validation_steps || task.validation_steps.length === 0) {
        const steps = synthesizeValidationSteps(
          `${task.title}\n${task.description || ""}`,
          task.title
        );
        if (steps.length > 0) {
          task.validation_steps = steps.map((text, idx) => ({
            id: `step-${Date.now()}-${idx}`,
            text,
            completed: false,
          }));
          hasChanges = true;
        }
      }

      // Ensure YouTube learning resources are populated
      if (!task.learning_resources?.youtube_videos?.length) {
        task.learning_resources = await fetchYouTubeResources(aiData.learning_queries);
        hasChanges = true;
      }

      if (hasChanges) {
        await saveTaskToDb(task, userId);
        updatedCount++;
      }
    }

    return NextResponse.json({
      success: true,
      updated_count: updatedCount,
      evaluated_count: tasksToProcess.length,
      tokens_saved_estimate: 0,
      message: `${updatedCount} demandas refinadas com sucesso.`,
    });
  } catch (error: unknown) {
    console.error("POST /api/tasks/ai-categorize error:", error);
    return NextResponse.json(
      { success: false, error: "Falha ao categorizar tarefas com IA" },
      { status: 500 }
    );
  }
}
