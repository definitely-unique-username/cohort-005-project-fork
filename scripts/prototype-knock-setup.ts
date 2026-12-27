// PROTOTYPE: throwaway. Creates the two Knock workflows and the default
// preferences the spike needs, in the Development environment only.
// Run: npx tsx scripts/prototype-knock-setup.ts [--categories]
// --categories also adds "discussions" and "enrollments" to the account-wide
// preference category catalogue. Without it, preferences are keyed by workflow.
process.loadEnvFile();
const useCategories = process.argv.includes("--categories");

async function mapi(method: string, path: string, body: unknown) {
  const res = await fetch(`https://control.knock.app/v1${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.KNOCK_SERVICE_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${path}: ${JSON.stringify(json, null, 2)}`);
  return json;
}

const feedStep = (markdown_body: string) => ({
  type: "channel",
  ref: "feed",
  name: "Feed",
  channel_key: "in-app",
  template: { markdown_body, action_url: "{{ data.url }}" },
});

const workflows = {
  "discussion-reply": {
    name: "Discussion Reply",
    categories: ["discussions"],
    steps: [
      feedStep(
        "**{{ actor.name }}** replied to your question in **{{ data.lessonTitle }}**"
      ),
    ],
  },
  "new-enrollment": {
    name: "New Enrollment",
    categories: ["enrollments"],
    steps: [
      feedStep("**{{ actor.name }}** enrolled in **{{ data.courseTitle }}**"),
      // Only here to prove category x channel. Recipients are synced without an
      // email address, so this can never send a real email.
      {
        type: "channel",
        ref: "email",
        name: "Email",
        channel_key: "knock-email",
        template: {
          settings: { layout_key: "default" },
          subject: "New enrollment",
          html_body: "<p>{{ actor.name }} enrolled</p>",
        },
      },
    ],
  },
};

if (useCategories) {
  for (const name of ["discussions", "enrollments"]) {
    await mapi("PUT", `/preference_categories/${name}`, {});
  }
}

for (const [key, workflow] of Object.entries(workflows)) {
  await mapi(
    "PUT",
    `/workflows/${key}?environment=development&commit=true&commit_message=prototype`,
    { workflow: { ...workflow, categories: useCategories ? workflow.categories : [] } }
  );
  await mapi("PUT", `/workflows/${key}/activate?environment=development`, {
    status: true,
  });
  console.log("workflow ready:", key);
}

const defaults = await mapi("PUT", "/environments/development/defaults", {
  preference_set: {
    [useCategories ? "categories" : "workflows"]: {
      [useCategories ? "discussions" : "discussion-reply"]: {
        channel_types: { in_app_feed: true, email: true },
      },
      [useCategories ? "enrollments" : "new-enrollment"]: {
        channel_types: { in_app_feed: false, email: false },
      },
    },
  },
});
console.log("defaults:", JSON.stringify(defaults.preference_set));
export {};
