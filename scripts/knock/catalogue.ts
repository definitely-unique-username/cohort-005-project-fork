import type {
  NotificationCategory,
  NotificationKind,
} from "../../app/lib/notifications";
import type { KnockWorkflow } from "./plan";

// One Knock workflow per Notification in the catalogue (issue #75).
// Cadence writes the feed's text itself, so `text` is only what Knock's
// dashboard shows. This covers the feed step alone: add email in Knock, and
// later runs keep it.

export type CatalogueWorkflow = {
  key: string;
  name: string;
  category: NotificationCategory;
  text: string;
};

const WORKFLOWS: Record<NotificationKind, Omit<CatalogueWorkflow, "key">> = {
  "refund-request-received": {
    name: "Refund Request confirmation",
    category: "refund-request-updates",
    text: "Your Refund Request was received",
  },
  "refund-request-approved": {
    name: "Refund Request approved",
    category: "refund-request-updates",
    text: "Your Refund Request was approved",
  },
  "refund-request-declined": {
    name: "Refund Request declined",
    category: "refund-request-updates",
    text: "Your Refund Request was declined",
  },
  "open-refund-request": {
    name: "New Open Refund Request",
    category: "open-refund-requests",
    text: "New Open Refund Request",
  },
  "seat-claimed": {
    name: "Seat claimed",
    category: "seat-claims",
    text: "A Seat on your Team Licence was claimed",
  },
  "new-enrollment": {
    name: "New Enrollment",
    category: "enrollments",
    text: "New Enrollment on your course",
  },
  "discussion-question": {
    name: "New Discussion Question",
    category: "discussion-questions",
    text: "New Discussion Question on your course",
  },
  "discussion-reply": {
    name: "New Discussion Reply",
    category: "discussion-replies",
    text: "New Discussion Reply to your Discussion Question",
  },
};

export const CATALOGUE: CatalogueWorkflow[] = Object.entries(WORKFLOWS).map(
  ([key, workflow]) => ({ key, ...workflow })
);

/** Pass the workflow as it is in Knock, if it exists, to keep its other steps. */
export function workflowBody(
  workflow: CatalogueWorkflow,
  channelKey: string,
  existing?: KnockWorkflow
) {
  const steps = existing?.steps ?? [];
  const current = steps.find((step) => step.channel_key === channelKey);
  const feedStep = {
    // Another step's conditions can refer to this one by its ref.
    ref: current?.ref ?? "feed",
    name: "Feed",
    type: "channel",
    channel_key: channelKey,
    // Knock requires an action URL. It renders empty when `url` isn't sent.
    template: {
      markdown_body: workflow.text,
      action_url: "{{ data.url }}",
    },
  };

  return {
    name: workflow.name,
    categories: [workflow.category],
    trigger_frequency: "every_trigger",
    steps: current
      ? steps.map((step) => (step === current ? feedStep : step))
      : [feedStep, ...steps],
  };
}
