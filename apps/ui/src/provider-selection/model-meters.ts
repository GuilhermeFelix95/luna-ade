/** A meter reads 1 to 4 dots. */
export type MeterLevel = 1 | 2 | 3 | 4;

export interface ModelMeters {
  speed: MeterLevel;
  reasoning: MeterLevel;
}

/**
 * Curated by hand, keyed by the model id the daemon reports. Values are the first pass from the
 * approved models mockup and are not measured; revise them before relying on them. Ids of other
 * providers are added after checking the model lists they report. A model not listed here gets no
 * meter.
 */
const CURATED_METERS: Readonly<Record<string, ModelMeters>> = {
  "claude-opus-5-5": { speed: 2, reasoning: 4 },
  "claude-fable-5-2": { speed: 1, reasoning: 4 },
  "claude-sonnet-5-5": { speed: 3, reasoning: 3 },
  "claude-haiku-5-5": { speed: 4, reasoning: 2 },
};

export function getModelMeters(modelId: string): ModelMeters | null {
  return Object.hasOwn(CURATED_METERS, modelId) ? (CURATED_METERS[modelId] ?? null) : null;
}
