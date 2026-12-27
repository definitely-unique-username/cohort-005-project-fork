// PROTOTYPE, throwaway. "What does the Notification Feed look like in Cadence?"
// Lives on prototype/notification-feed only.
//
// Every sample goes through the one `discussion-reply` workflow already
// committed in Knock Development, with `data.kind` saying which catalogue
// Notification it stands for. The real build needs one workflow per kind.
import Knock, { signUserToken } from "@knocklabs/node";
import { and, desc, eq, isNotNull, isNull, ne } from "drizzle-orm";
import { db } from "~/db";
import {
  comments,
  courses,
  enrollments,
  lessons,
  modules,
  teamMembers,
  TeamMemberRole,
  users,
  UserRole,
} from "~/db/schema";
import type { SampleData } from "~/components/prototype-notifications/types";

function env(name: string) {
  // Vite doesn't put non-VITE_ vars on process.env, so load .env ourselves.
  if (!process.env[name]) process.loadEnvFile(".env");
  const value = process.env[name];
  if (!value) throw new Error(`PROTOTYPE: ${name} missing from .env`);
  return value;
}

export async function feedCredentials(userId: number) {
  return {
    userId: String(userId),
    userToken: await signUserToken(String(userId), {
      signingKey: env("KNOCK_SIGNING_KEY"),
      expiresInSeconds: 60 * 60,
    }),
    publicApiKey: env("KNOCK_PUBLIC_API_KEY"),
    feedChannelId: env("KNOCK_FEED_CHANNEL_ID"),
  };
}

type Sample = { actor: { id: number; name: string }; data: SampleData };

const hoursAgo = (h: number) =>
  new Date(Date.now() - h * 3_600_000).toISOString();

function samplesFor(userId: number): Sample[] {
  const me = db.select().from(users).where(eq(users.id, userId)).get()!;
  const others = db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(and(eq(users.role, UserRole.Student), ne(users.id, userId)))
    .limit(12)
    .all();
  const admin = db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(eq(users.role, UserRole.Admin))
    .get()!;
  const out: Sample[] = [];

  if (me.role === UserRole.Admin) {
    const list = db.select().from(courses).limit(5).all();
    const reasons = [
      "Bought the wrong one, I meant the advanced course.",
      "My company has already paid for a seat for me, so I don't need this one.",
      "The first module covers things I already know and the outline didn't make that clear.",
      "Duplicate purchase.",
    ];
    [0.2, 5, 27, 75].forEach((h, i) => {
      const course = list[i % list.length];
      out.push({
        actor: others[i],
        data: {
          kind: "refund-requested",
          occurredAt: hoursAgo(h),
          courseTitle: course.title,
          amount: `$${(course.price / 100).toFixed(2)}`,
          snippet: reasons[i],
          url: "/admin/refunds",
        },
      });
    });
  }

  if (me.role === UserRole.Instructor) {
    const mine = db
      .select()
      .from(courses)
      .where(eq(courses.instructorId, userId))
      .all();
    const questions = db
      .select({
        id: comments.id,
        body: comments.body,
        lessonId: lessons.id,
        lessonTitle: lessons.title,
        courseTitle: courses.title,
        courseSlug: courses.slug,
        authorId: users.id,
        authorName: users.name,
      })
      .from(comments)
      .innerJoin(users, eq(users.id, comments.userId))
      .innerJoin(lessons, eq(lessons.id, comments.lessonId))
      .innerJoin(modules, eq(modules.id, lessons.moduleId))
      .innerJoin(courses, eq(courses.id, modules.courseId))
      .where(
        and(
          eq(courses.instructorId, userId),
          isNull(comments.parentId),
          ne(comments.userId, userId)
        )
      )
      .orderBy(desc(comments.id))
      .limit(5)
      .all();
    questions.forEach((q, i) =>
      out.push({
        actor: { id: q.authorId, name: q.authorName },
        data: {
          kind: "question",
          occurredAt: hoursAgo([0.1, 3, 22, 49, 98][i]),
          courseTitle: q.courseTitle,
          lessonTitle: q.lessonTitle,
          snippet: q.body.slice(0, 140),
          url: `/courses/${q.courseSlug}/lessons/${q.lessonId}#comment-${q.id}`,
        },
      })
    );
    if (mine[0]) {
      [1, 1.2, 1.4, 26].forEach((h, i) =>
        out.push({
          actor: others[i + 4],
          data: {
            kind: "enrollment",
            occurredAt: hoursAgo(h),
            courseTitle: mine[0].title,
            url: `/instructor/${mine[0].id}/students`,
          },
        })
      );
    }
  }

  if (me.role === UserRole.Student) {
    const replies = db
      .select({
        parentId: comments.parentId,
        id: comments.id,
        body: comments.body,
        lessonId: lessons.id,
        lessonTitle: lessons.title,
        courseTitle: courses.title,
        courseSlug: courses.slug,
        authorId: users.id,
        authorName: users.name,
      })
      .from(comments)
      .innerJoin(users, eq(users.id, comments.userId))
      .innerJoin(lessons, eq(lessons.id, comments.lessonId))
      .innerJoin(modules, eq(modules.id, lessons.moduleId))
      .innerJoin(courses, eq(courses.id, modules.courseId))
      .where(and(isNotNull(comments.parentId), ne(comments.userId, userId)))
      .all()
      .filter(
        (r) =>
          db
            .select()
            .from(comments)
            .where(eq(comments.id, r.parentId!))
            .get()?.userId === userId
      )
      .slice(0, 4);
    replies.forEach((r, i) =>
      out.push({
        actor: { id: r.authorId, name: r.authorName },
        data: {
          kind: "reply",
          occurredAt: hoursAgo([0.3, 4, 30, 80][i]),
          courseTitle: r.courseTitle,
          lessonTitle: r.lessonTitle,
          snippet: r.body.slice(0, 140),
          url: `/courses/${r.courseSlug}/lessons/${r.lessonId}#comment-${r.id}`,
        },
      })
    );

    const enrolled = db
      .select({ title: courses.title, slug: courses.slug })
      .from(enrollments)
      .innerJoin(courses, eq(courses.id, enrollments.courseId))
      .where(eq(enrollments.userId, userId))
      .limit(2)
      .all();
    const bought = enrolled[0] ?? db.select().from(courses).get()!;
    const other = enrolled[1] ?? bought;
    out.push(
      {
        actor: admin,
        data: {
          kind: "refund-approved",
          occurredAt: hoursAgo(7),
          courseTitle: bought.title,
          url: `/courses/${bought.slug}`,
        },
      },
      {
        actor: admin,
        data: {
          kind: "refund-declined",
          occurredAt: hoursAgo(52),
          courseTitle: other.title,
          snippet:
            "You've watched more than the refund limit allows. If something in the course is broken, tell us what and ask again.",
          url: `/courses/${other.slug}`,
        },
      }
    );

    const isTeamAdmin = db
      .select()
      .from(teamMembers)
      .where(
        and(
          eq(teamMembers.userId, userId),
          eq(teamMembers.role, TeamMemberRole.Admin)
        )
      )
      .get();
    if (isTeamAdmin) {
      [0.5, 0.6, 2, 28].forEach((h, i) =>
        out.push({
          actor: others[i + 2],
          data: {
            kind: "seat-claimed",
            occurredAt: hoursAgo(h),
            courseTitle: bought.title,
            seatsLeft: 1 + i,
            url: "/team",
          },
        })
      );
    }
  }

  return out;
}

export async function sendSamples(userId: number, mode: "all" | "one") {
  const knock = new Knock({ apiKey: env("KNOCK_API_KEY") });
  const me = db.select().from(users).where(eq(users.id, userId)).get()!;
  let samples = samplesFor(userId);
  if (mode === "one") {
    const pick = samples[Math.floor(Math.random() * samples.length)];
    samples = [
      { ...pick, data: { ...pick.data, occurredAt: new Date().toISOString() } },
    ];
  }
  await Promise.all(
    samples.map((s) =>
      knock.workflows.trigger("discussion-reply", {
        recipients: [{ id: String(me.id), name: me.name }],
        actor: { id: String(s.actor.id), name: s.actor.name },
        data: s.data,
      })
    )
  );
  return samples.length;
}
