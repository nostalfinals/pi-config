import type { Api, Model } from "@earendil-works/pi-ai";
import { openAICompletionsApi } from "@earendil-works/pi-ai/compat";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;

/** DeepSeek peak hours in Beijing: Mon-Fri 09:00-12:00 and 14:00-18:00. */
export function isDeepSeekPeakTime(timestamp: number): boolean {
  const beijing = new Date(timestamp + BEIJING_OFFSET_MS);
  const weekday = beijing.getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  const hour = beijing.getUTCHours();
  return (hour >= 9 && hour < 12) || (hour >= 14 && hour < 18);
}

/** The built-in DeepSeek catalog uses peak rates; off-peak requests cost half as much. */
export function getDeepSeekCost(cost: Model<Api>["cost"], timestamp: number): Model<Api>["cost"] {
  const multiplier = isDeepSeekPeakTime(timestamp) ? 1 : 0.5;
  const scaleRates = (rates: { input: number; output: number; cacheRead: number; cacheWrite: number }) => ({
    ...rates,
    input: rates.input * multiplier,
    output: rates.output * multiplier,
    cacheRead: rates.cacheRead * multiplier,
    cacheWrite: rates.cacheWrite * multiplier,
  });
  return {
    ...cost,
    ...scaleRates(cost),
    ...(cost.imageOutput === undefined ? {} : { imageOutput: cost.imageOutput * multiplier }),
    ...(cost.tiers === undefined
      ? {}
      : { tiers: cost.tiers.map((tier) => ({ ...tier, ...scaleRates(tier) })) }),
  };
}

export default function (pi: ExtensionAPI) {
  const api = openAICompletionsApi();

  pi.registerProvider("deepseek", {
    api: "openai-completions",
    streamSimple(model, context, options) {
      const requestModel = { ...model, cost: getDeepSeekCost(model.cost, Date.now()) };
      return api.streamSimple(requestModel, context, options);
    },
  });
}
