import { createPrivateKey, type KeyObject } from "node:crypto";
import { z } from "zod";
import type { CatalogueWorkflow } from "./catalogue";

export const knockWorkflowSchema = z.object({
  key: z.string(),
  active: z.boolean(),
  categories: z.array(z.string()).nullish(),
  steps: z.array(
    z
      .object({
        ref: z.string(),
        type: z.string(),
        channel_key: z.string().nullish(),
      })
      // Everything else about a step, so that it can be written back unchanged.
      .passthrough()
  ),
});

export type KnockWorkflow = z.infer<typeof knockWorkflowSchema>;

function differences(
  workflow: KnockWorkflow,
  desired: CatalogueWorkflow,
  channelKey: string
): string[] {
  const reasons: string[] = [];
  const categories = (workflow.categories ?? []).join(", ");
  if (categories !== desired.category) {
    reasons.push(
      `categories are [${categories}], should be [${desired.category}]`
    );
  }
  // Other steps, such as a later email, are none of this script's business.
  if (!workflow.steps.some((step) => step.channel_key === channelKey)) {
    reasons.push(`has no ${channelKey} step`);
  }
  return reasons;
}

/** Why the workflow must be written and committed. Empty when it's ready. */
export function planWorkflow({
  desired,
  channelKey,
  latest,
  committed,
}: {
  desired: CatalogueWorkflow;
  channelKey: string;
  /** Including uncommitted changes. */
  latest: KnockWorkflow | undefined;
  /** What API triggers use. */
  committed: KnockWorkflow | undefined;
}): string[] {
  if (!latest) return ["doesn't exist"];
  const reasons = differences(latest, desired, channelKey);
  if (reasons.length > 0) return reasons;
  if (!committed) return ["isn't committed"];
  if (differences(committed, desired, channelKey).length > 0) {
    return ["has uncommitted changes that need committing"];
  }
  return [];
}

/** Accepts the two formats Knock's dashboard offers: PEM and base64 PEM. */
export function readSigningKey(value: string): KeyObject {
  const pem = value.includes("-----BEGIN")
    ? value
    : Buffer.from(value, "base64").toString("utf8");
  try {
    return createPrivateKey(pem);
  } catch {
    // The original error is dropped so that no key material can be printed.
    throw new Error(
      `the signing key can't be read (${value.length} characters). ` +
        "It may have been cut off when it was pasted."
    );
  }
}
