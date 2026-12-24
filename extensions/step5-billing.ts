import type { Api, Model } from "@earendil-works/pi-ai";
import { openAICompletionsApi } from "@earendil-works/pi-ai/compat";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;

/** Step Plan peak hours in Beijing: Mon-Fri 09:00-12:00 and 14:00-18:00. */
export function isStepPlanPeakTime(timestamp: number): boolean {
  const beijing = new Date(timestamp + BEIJING_OFFSET_MS);
  const weekday = beijing.getUTCDay();
  const hour = beijing.getUTCHours();
  return weekday >= 1 && weekday <= 5 &&
    ((hour >= 9 && hour < 12) || (hour >= 14 && hour < 18));
}

/** models.json stores off-peak rates; peak requests cost twice as much. */
export function getStepPlanCost(cost: Model<Api>["cost"], timestamp: number): Model<Api>["cost"] {
  const multiplier = isStepPlanPeakTime(timestamp) ? 2 : 1;
  return {
    ...cost,
    input: cost.input * multiplier,
    output: cost.output * multiplier,
    cacheRead: cost.cacheRead * multiplier,
    cacheWrite: cost.cacheWrite * multiplier,
    ...(cost.imageOutput === undefined ? {} : { imageOutput: cost.imageOutput * multiplier }),
  };
}

function isStepPlanModel(model: Model<Api>): boolean {
  return model.provider === "stepfun" &&
    (model.id === "step-5" || model.id === "deepseek-v4.1-flash") &&
    /\/step_plan(?:\/|$)/u.test(model.baseUrl);
}

export default function (pi: ExtensionAPI) {
  const api = openAICompletionsApi();

  pi.registerProvider("stepfun", {
    api: "openai-completions",
    streamSimple(model, context, options) {
      const requestModel = isStepPlanModel(model)
        ? { ...model, cost: getStepPlanCost(model.cost, Date.now()) }
        : model;
      return api.streamSimple(requestModel, context, options);
    },
  });
}
