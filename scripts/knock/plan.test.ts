import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { workflowBody, type CatalogueWorkflow } from "./catalogue";
import {
  knockWorkflowSchema,
  planWorkflow,
  readSigningKey,
  type KnockWorkflow,
} from "./plan";

const desired: CatalogueWorkflow = {
  key: "new-enrollment",
  name: "New Enrollment",
  category: "enrollments",
  text: "New Enrollment on your course",
};

// Shapes copied from the Management API's response for Knock Development.
const feedStep = { ref: "feed", type: "channel", channel_key: "in-app" };
const emailStep = { ref: "email", type: "channel", channel_key: "knock-email" };

function workflow(over: Partial<KnockWorkflow> = {}): KnockWorkflow {
  return {
    key: "new-enrollment",
    active: true,
    categories: ["enrollments"],
    steps: [feedStep],
    ...over,
  };
}

function plan(latest?: KnockWorkflow, committed = latest) {
  return planWorkflow({ desired, channelKey: "in-app", latest, committed });
}

describe("planWorkflow", () => {
  it("writes a workflow that doesn't exist", () => {
    expect(plan()).toEqual(["doesn't exist"]);
  });

  it("leaves a committed workflow that matches alone", () => {
    expect(plan(workflow())).toEqual([]);
  });

  it("replaces an old category name", () => {
    expect(plan(workflow({ categories: ["enrollment"] }))).toEqual([
      "categories are [enrollment], should be [enrollments]",
    ]);
  });

  it("leaves a workflow with a later email step alone", () => {
    expect(plan(workflow({ steps: [feedStep, emailStep] }))).toEqual([]);
  });

  it("reports a missing feed step", () => {
    expect(plan(workflow({ steps: [emailStep] }))).toEqual([
      "has no in-app step",
    ]);
  });

  it("commits a matching draft that was never committed", () => {
    expect(
      planWorkflow({
        desired,
        channelKey: "in-app",
        latest: workflow(),
        committed: undefined,
      })
    ).toEqual(["isn't committed"]);
  });

  it("commits when the committed version is older than a matching draft", () => {
    expect(plan(workflow(), workflow({ categories: ["enrollment"] }))).toEqual([
      "has uncommitted changes that need committing",
    ]);
  });
});

describe("workflowBody", () => {
  it("has only the feed step for a new workflow", () => {
    const { steps } = workflowBody(desired, "in-app");

    expect(steps).toEqual([expect.objectContaining(feedStep)]);
  });

  it("keeps the other steps, in order and unchanged", () => {
    const delay = { ref: "wait", type: "delay", settings: { delay_for: 5 } };
    const email = { ...emailStep, template: { subject: "Someone enrolled" } };
    const existing = knockWorkflowSchema.parse(
      workflow({ steps: [feedStep, delay, email] })
    );

    const { steps } = workflowBody(desired, "in-app", existing);

    expect(steps).toEqual([expect.objectContaining(feedStep), delay, email]);
  });

  it("keeps the feed step's ref, which other steps can depend on", () => {
    const existing = workflow({
      steps: [{ ...feedStep, ref: "in_app_feed_1" }, emailStep],
    });

    const { steps } = workflowBody(desired, "in-app", existing);

    expect(steps.map(({ ref }) => ref)).toEqual(["in_app_feed_1", "email"]);
  });

  it("puts a missing feed step before the others", () => {
    const { steps } = workflowBody(
      desired,
      "in-app",
      workflow({ steps: [emailStep] })
    );

    expect(steps.map(({ ref }) => ref)).toEqual(["feed", "email"]);
  });
});

describe("readSigningKey", () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const base64 = Buffer.from(pem).toString("base64");

  it("reads a PEM key and its base64 form", () => {
    expect(readSigningKey(pem).asymmetricKeyType).toBe("rsa");
    expect(readSigningKey(base64).asymmetricKeyType).toBe("rsa");
  });

  it("rejects a key cut short by the terminal, without echoing it", () => {
    const cut = base64.slice(0, 1000);
    expect(() => readSigningKey(cut)).toThrow(/cut off/);
    expect(() => readSigningKey(cut)).not.toThrow(cut.slice(0, 40));
  });
});
