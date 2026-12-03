import { AsyncLocalStorage } from "async_hooks";

export type AiUsageFeature =
  | "chat"
  | "triage"
  | "briefing"
  | "notes"
  | "task_assist"
  | "categorize"
  | "report_summary"
  | "wiki_guide"
  | "other";

export interface AiUsageContext {
  userId: string;
  feature: AiUsageFeature;
}

const aiUsageStorage = new AsyncLocalStorage<AiUsageContext>();

export function runWithAiUsageContext<T>(
  ctx: AiUsageContext,
  fn: () => Promise<T> | T
): Promise<T> | T {
  return aiUsageStorage.run(ctx, fn);
}

export function getAiUsageContext(): AiUsageContext | undefined {
  return aiUsageStorage.getStore();
}

