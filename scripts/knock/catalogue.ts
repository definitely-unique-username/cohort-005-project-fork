// One Knock workflow per Notification in the catalogue (issue #75).
// Cadence writes the feed's text itself, so `text` is only what Knock's
// dashboard shows. To add email later, extend the step list in `workflowBody`
// and `planWorkflow`; otherwise the next run removes the email step.

export type CatalogueWorkflow = {
  key: string;
  name: string;
  category: string;
  text: string;
};

export const CATALOGUE: CatalogueWorkflow[] = [
  {
    key: "refund-request-received",
    name: "Refund Request confirmation",
    category: "refund-request-updates",
    text: "Your Refund Request was received",
  },
  {
    key: "refund-request-approved",
    name: "Refund Request approved",
    category: "refund-request-updates",
    text: "Your Refund Request was approved",
  },
  {
    key: "refund-request-declined",
    name: "Refund Request declined",
    category: "refund-request-updates",
    text: "Your Refund Request was declined",
  },
  {
    key: "open-refund-request",
    name: "New Open Refund Request",
    category: "open-refund-requests",
    text: "New Open Refund Request",
  },
  {
    key: "seat-claimed",
    name: "Seat claimed",
    category: "seat-claims",
    text: "A Seat on your Team Licence was claimed",
  },
  {
    key: "new-enrollment",
    name: "New Enrollment",
    category: "enrollments",
    text: "New Enrollment on your course",
  },
  {
    key: "discussion-question",
    name: "New Discussion Question",
    category: "discussion-questions",
    text: "New Discussion Question on your course",
  },
  {
    key: "discussion-reply",
    name: "New Discussion Reply",
    category: "discussion-replies",
    text: "New Discussion Reply to your Discussion Question",
  },
];

export function workflowBody(workflow: CatalogueWorkflow, channelKey: string) {
  return {
    name: workflow.name,
    categories: [workflow.category],
    trigger_frequency: "every_trigger",
    steps: [
      {
        ref: "feed",
        name: "Feed",
        type: "channel",
        channel_key: channelKey,
        // Knock requires an action URL. It renders empty when `url` isn't sent.
        template: {
          markdown_body: workflow.text,
          action_url: "{{ data.url }}",
        },
      },
    ],
  };
}
