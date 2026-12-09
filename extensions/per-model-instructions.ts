import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type ExtensionAPI, getAgentDir } from "@earendil-works/pi-coding-agent";

const SECTION = "per_model_instruction";
const CONFIG_FILE = "per-model-instructions.json";

type ModelInstructions = Record<string, string[]>;

function loadConfig(): ModelInstructions {
  const configPath = join(getAgentDir(), CONFIG_FILE);
  let parsed: unknown;

  try {
    parsed = JSON.parse(readFileSync(configPath, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw new Error(
      `Failed to load ${configPath}: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Invalid ${configPath}: expected an object keyed by model slug`);
  }

  for (const [slug, instructions] of Object.entries(parsed)) {
    if (!Array.isArray(instructions) || instructions.some((instruction) => typeof instruction !== "string")) {
      throw new Error(`Invalid ${configPath}: "${slug}" must be an array of strings`);
    }
  }

  return parsed as ModelInstructions;
}

export default function perModelInstructions(pi: ExtensionAPI): void {
  const config = loadConfig();

  pi.on("before_agent_start", (event, ctx) => {
    const model = ctx.model;
    const instructions = model ? config[`${model.provider}/${model.id}`] : undefined;
    const content = instructions?.join("\n") ?? "";

    if (content.trim()) {
      event.systemPromptOptions.sections[SECTION] = content;
    } else {
      delete event.systemPromptOptions.sections[SECTION];
    }
  });
}
