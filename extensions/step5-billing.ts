import type { Api, Model } from "@earendil-works/pi-ai";
import { openAICompletionsApi } from "@earendil-works/pi-ai/compat";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;

/** Step Plan peak hours in Beijing: Mon-Fri 09:00-12:00 and 14:00-18:00. */
export function isStep5PeakTime(timestamp: number): boolean {
  const beijing = new Date(timestamp + BEIJING_OFFSET_MS);
  const weekday = beijing.getUTCDay();
  const hour = beijing.getUTCHours();
  return weekday >= 1 && weekday <= 5 &&
    ((hour >= 9 && hour < 12) || (hour >= 14 && hour < 18));
}

/** models.json stores the Plan peak rates; off-peak requests cost half as much. */
export function getStep5Cost(cost: Model<Api>["cost"], timestamp: number): Model<Api>["cost"] {
  const multiplier = isStep5PeakTime(timestamp) ? 1 : 0.5;
  return {
    ...cost,
    input: cost.input * multiplier,
    output: cost.output * multiplier,
    cacheRead: cost.cacheRead * multiplier,
    cacheWrite: cost.cacheWrite * multiplier,
    ...(cost.imageOutput === undefined ? {} : { imageOutput: cost.imageOutput * multiplier }),
  };
}

function isStep5PlanModel(model: Model<Api>): boolean {
  return model.provider === "stepfun" &&
    model.id === "step-5" &&
    /\/step_plan(?:\/|$)/u.test(model.baseUrl);
}

export default function (pi: ExtensionAPI) {
  const api = openAICompletionsApi();

  pi.registerProvider("stepfun", {
    api: "openai-completions",
    streamSimple(model, context, options) {
      const requestModel = isStep5PlanModel(model)
        ? { ...model, cost: getStep5Cost(model.cost, Date.now()) }
        : model;
      return api.streamSimple(requestModel, context, options);
    },
  });
}
