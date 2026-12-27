// PROTOTYPE: throwaway spike for "Does Knock hold up against Cadence?".
import Knock, { signUserToken } from "@knocklabs/node";
import { eq } from "drizzle-orm";
import { db } from "~/db";
import { comments, users } from "~/db/schema";

// Vite does not put un-prefixed .env values on process.env.
process.loadEnvFile();

function env(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing from .env`);
  return value;
}

export async function getKnockSession(userId: number) {
  return {
    userId: String(userId),
    userToken: await signUserToken(String(userId), { expiresInSeconds: 3600 }),
    publicKey: env("KNOCK_PUBLIC_API_KEY"),
    feedId: env("KNOCK_FEED_CHANNEL_ID"),
  };
}

// Inline identify: Knock upserts the user as part of the trigger. No email on
// purpose, so the spike cannot send one.
function recipient(userId: number) {
  const user = db.select().from(users).where(eq(users.id, userId)).get();
  if (!user) throw new Error(`No user ${userId}`);
  return { id: String(user.id), name: user.name };
}

export async function notifyDiscussionReply(reply: {
  id: number;
  parentId: number | null;
  userId: number;
  url: string;
  lessonTitle: string;
}) {
  if (reply.parentId === null) return;
  const question = db
    .select()
    .from(comments)
    .where(eq(comments.id, reply.parentId))
    .get();
  if (!question || question.userId === reply.userId) return;

  const started = performance.now();
  const run = await new Knock({ apiKey: env("KNOCK_API_KEY") }).workflows.trigger(
    "discussion-reply",
    {
      recipients: [recipient(question.userId)],
      actor: recipient(reply.userId),
      data: { url: reply.url, lessonTitle: reply.lessonTitle },
    },
    { idempotencyKey: `discussion-reply-${reply.id}` }
  );
  console.log(
    `[knock] discussion-reply -> user ${question.userId}`,
    run.workflow_run_id,
    `${Math.round(performance.now() - started)}ms`
  );
}

// Stands in for a real Enrollment, so the opt-in preference can be tried.
export async function simulateEnrollment(instructorId: number) {
  const run = await new Knock({ apiKey: env("KNOCK_API_KEY") }).workflows.trigger(
    "new-enrollment",
    {
      recipients: [recipient(instructorId)],
      actor: recipient(5),
      data: { url: "/instructor", courseTitle: "Prototype course" },
    }
  );
  console.log(`[knock] new-enrollment -> user ${instructorId}`, run.workflow_run_id);
  return run.workflow_run_id;
}
