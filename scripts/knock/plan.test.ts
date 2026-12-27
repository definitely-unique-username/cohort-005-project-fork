import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { planWorkflow, readSigningKey, type KnockWorkflow } from "./plan";

const desired = {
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

  it("drops an email step", () => {
    expect(plan(workflow({ steps: [feedStep, emailStep] }))).toEqual([
      "steps use [in-app, knock-email], should be [in-app]",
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

  it("reports a step that isn't a plain channel step", () => {
    expect(
      plan(workflow({ steps: [{ ref: "wait", type: "delay" }, feedStep] }))
    ).toEqual(["steps use [delay, in-app], should be [in-app]"]);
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
