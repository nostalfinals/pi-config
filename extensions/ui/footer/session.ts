import type { Usage } from "@earendil-works/pi-ai";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { isStep5PeakTime } from "../../step5-billing";

const STEP5_CREDIT_RATES = {
  input: 7,
  output: 20,
  cacheRead: 0.35,
  cacheWrite: 7,
} as const;

export function isStepPlanSubscription(ctx: ExtensionContext) {
  const model = ctx.model;
  return model?.provider === "stepfun" && /\/step_plan(?:\/|$)/u.test(model.baseUrl);
}

function isStep5(provider: string, model: string): boolean {
  return provider === "stepfun" && model === "step-5";
}

/** Step Plan credits for all session usage explicitly attributed to Step 5. */
export function getStep5Credits(ctx: ExtensionContext): number {
  let credits = 0;

  const addUsage = (usage: Usage, timestamp: number) => {
    if (!Number.isFinite(timestamp)) return;
    const peakMultiplier = isStep5PeakTime(timestamp) ? 2 : 1;
    // 1 CNY = 1M credits, so each CNY-per-million-token rate is also
    // numerically millions of credits per million tokens.
    credits += (
      usage.input * STEP5_CREDIT_RATES.input +
      usage.output * STEP5_CREDIT_RATES.output +
      usage.cacheRead * STEP5_CREDIT_RATES.cacheRead +
      usage.cacheWrite * STEP5_CREDIT_RATES.cacheWrite
    ) * peakMultiplier;
  };

  for (const entry of ctx.sessionManager.getEntries()) {
    if (entry.type === "message" && entry.message.role === "assistant") {
      const message = entry.message;
      if (isStep5(message.provider, message.responseModel ?? message.model)) {
        addUsage(message.usage, message.timestamp);
      }
    } else if (entry.type === "usage" && isStep5(entry.provider, entry.model)) {
      addUsage(entry.usage, Date.parse(entry.timestamp));
    }
  }

  return credits;
}

export function formatCredits(credits: number): string {
  const format = (value: number) => {
    const rounded = Math.round(value * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  };

  const millions = credits / 1_000_000;
  if (Math.round(millions * 10) / 10 >= 1) return `${format(millions)}M`;

  const thousands = credits / 1_000;
  if (Math.round(thousands * 10) / 10 >= 1) return `${format(thousands)}k`;

  return format(credits);
}

export function getSessionCost(ctx: ExtensionContext) {
  let cost = 0;
  for (const entry of ctx.sessionManager.getEntries()) {
    if (entry.type === "usage") {
      cost += entry.usage.cost.total;
    } else if (entry.type === "compaction" || entry.type === "branch_summary") {
      cost += entry.usage?.cost.total ?? 0;
    } else if (entry.type === "message") {
      if (entry.message.role === "assistant") {
        cost += entry.message.usage.cost.total;
      } else if (entry.message.role === "toolResult" && entry.message.usage) {
        cost += entry.message.usage.cost.total;
      }
    }
  }
  return cost;
}

// Pi's default FooterComponent computes this inline rather than exporting a
// reusable helper. Mirror that logic against all session entries so this custom
// footer reports the same latest-request cache hit rate.
export function getLatestCacheHitRate(ctx: ExtensionContext) {
  let rate: number | undefined;
  for (const entry of ctx.sessionManager.getEntries()) {
    if (entry.type !== "message" || entry.message.role !== "assistant") continue;

    const { input, cacheRead, cacheWrite } = entry.message.usage;
    const promptTokens = input + cacheRead + cacheWrite;
    rate = promptTokens > 0 ? (cacheRead / promptTokens) * 100 : undefined;
  }
  return rate;
}
