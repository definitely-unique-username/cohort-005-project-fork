import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import { createFakeNotifier } from "~/test/fake-notifier";
import * as schema from "~/db/schema";
import {
  createComment,
  deleteComment,
  getCommentById,
  updateComment,
} from "./comments.server";

type TestDb = ReturnType<typeof createTestDb>;

const NOW = new Date(2026, 9, 6, 12, 0, 0);
const LATER = new Date(2026, 9, 6, 13, 0, 0);

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;
let lessonId: number;
let otherLessonId: number;
let notifier: ReturnType<typeof createFakeNotifier>;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
  notifier = createFakeNotifier();

  const module = db
    .insert(schema.modules)
    .values({ courseId: base.course.id, title: "Basics", position: 1 })
    .returning()
    .get();

  const addLesson = (title: string, position: number) =>
    db
      .insert(schema.lessons)
      .values({ moduleId: module.id, title, position })
      .returning()
      .get().id;

  lessonId = addLesson("Narrowing types", 1);
  otherLessonId = addLesson("Generics", 2);
});

function post(userId: number, body: string, parentId: number | null = null) {
  return createComment(db, userId, lessonId, parentId, body, NOW, notifier);
}

describe("creating a comment", () => {
  it("saves the trimmed body at the given time", async () => {
    const comment = await createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "  Why does this narrow?  ",
      NOW,
      notifier
    );

    expect(comment).toMatchObject({
      userId: base.user.id,
      lessonId,
      parentId: null,
      body: "Why does this narrow?",
      createdAt: NOW.toISOString(),
    });
  });

  it.each([
    ["an empty body", "   ", "Comment cannot be empty"],
    [
      "a body over the limit",
      "a".repeat(5001),
      "Comment must be 5000 characters or fewer",
    ],
  ])("rejects %s", async (_case, body, message) => {
    await expect(post(base.user.id, body)).rejects.toThrow(message);
  });

  it("rejects a lesson that doesn't exist", async () => {
    await expect(
      createComment(db, base.user.id, 9999, null, "Hello", NOW, notifier)
    ).rejects.toThrow("Lesson not found");
  });

  it("rejects a reply to a comment that doesn't exist", async () => {
    await expect(post(base.user.id, "Hello", 9999)).rejects.toThrow(
      "Parent comment not found"
    );
  });

  it("rejects a reply to a comment on another lesson", async () => {
    const elsewhere = await createComment(
      db,
      base.user.id,
      otherLessonId,
      null,
      "Over here",
      NOW,
      notifier
    );

    await expect(
      post(base.instructor.id, "Hello", elsewhere.id)
    ).rejects.toThrow("Parent comment belongs to a different lesson");
  });

  it("rejects a reply to a reply", async () => {
    const question = await post(base.user.id, "Why?");
    const reply = await post(base.instructor.id, "Because.", question.id);

    await expect(post(base.user.id, "Thanks", reply.id)).rejects.toThrow(
      "Replies can only be one level deep"
    );
  });
});

describe("editing a comment", () => {
  it("saves the new body and when it was edited", async () => {
    const comment = await post(base.user.id, "Why?");

    const edited = updateComment(db, comment.id, base.user.id, " How? ", LATER);

    expect(edited).toMatchObject({
      body: "How?",
      createdAt: NOW.toISOString(),
      editedAt: LATER.toISOString(),
    });
  });

  it("rejects anyone but the author", async () => {
    const comment = await post(base.user.id, "Why?");

    expect(() =>
      updateComment(db, comment.id, base.instructor.id, "How?", LATER)
    ).toThrow("You can only edit your own comments");
  });

  it("rejects a deleted comment, a missing one and an empty body", async () => {
    const comment = await post(base.user.id, "Why?");

    expect(() =>
      updateComment(db, comment.id, base.user.id, " ", LATER)
    ).toThrow("Comment cannot be empty");
    expect(() => updateComment(db, 9999, base.user.id, "How?", LATER)).toThrow(
      "Comment not found"
    );

    deleteComment(db, comment.id, base.user.id, false, LATER);
    expect(() =>
      updateComment(db, comment.id, base.user.id, "How?", LATER)
    ).toThrow("Comment has been deleted");
  });
});

describe("deleting a comment", () => {
  it("lets its author delete it, keeping the first deletion time", async () => {
    const comment = await post(base.user.id, "Why?");

    deleteComment(db, comment.id, base.user.id, false, NOW);
    const again = deleteComment(db, comment.id, base.user.id, false, LATER);

    expect(again?.deletedAt).toBe(NOW.toISOString());
  });

  it("lets staff delete someone else's, and nobody else", async () => {
    const comment = await post(base.user.id, "Why?");

    expect(() =>
      deleteComment(db, comment.id, base.instructor.id, false, NOW)
    ).toThrow("You can only delete your own comments");
    expect(
      deleteComment(db, comment.id, base.instructor.id, true, NOW)?.deletedAt
    ).toBe(NOW.toISOString());
  });

  it("rejects a comment that doesn't exist", () => {
    expect(() => deleteComment(db, 9999, base.user.id, true, NOW)).toThrow(
      "Comment not found"
    );
  });
});

describe("Discussion Reply Notifications", () => {
  it("tells the Discussion Question's author who replied, where and what", async () => {
    const question = await post(base.user.id, "Why?");
    const reply = await post(base.instructor.id, "Because.", question.id);

    expect(notifier.sent).toEqual([
      {
        kind: "discussion-reply",
        recipientIds: [base.user.id],
        sender: {
          id: base.instructor.id,
          name: "Test Instructor",
          avatarUrl: null,
        },
        idempotencyKey: `discussion-reply:${reply.id}`,
        url: `/courses/test-course/lessons/${lessonId}#comment-${reply.id}`,
        data: {
          commentId: reply.id,
          lessonTitle: "Narrowing types",
          snippet: "Because.",
        },
      },
    ]);
  });

  it("sends nothing for a Discussion Question", async () => {
    await post(base.user.id, "Why?");

    expect(notifier.sent).toEqual([]);
  });

  it("sends nothing when you reply to your own Discussion Question", async () => {
    const question = await post(base.user.id, "Why?");
    await post(base.user.id, "Worked it out.", question.id);

    expect(notifier.sent).toEqual([]);
  });

  it("doesn't tell others who replied to the same Discussion Question", async () => {
    const question = await post(base.user.id, "Why?");
    await post(base.instructor.id, "Because.", question.id);
    const other = db
      .insert(schema.users)
      .values({
        name: "Olive Other",
        email: "olive@example.com",
        role: schema.UserRole.Student,
      })
      .returning()
      .get();
    await post(other.id, "Also this.", question.id);

    expect(notifier.sent.map((sent) => sent.recipientIds)).toEqual([
      [base.user.id],
      [base.user.id],
    ]);
  });

  it("sends nothing for a reply to the Instructor's own comment, which isn't a Discussion Question", async () => {
    const note = await post(base.instructor.id, "Start here.");
    await post(base.user.id, "Thanks!", note.id);

    expect(notifier.sent).toEqual([]);
  });

  it("sends nothing when the reply is rejected", async () => {
    const question = await post(base.user.id, "Why?");
    await expect(post(base.instructor.id, " ", question.id)).rejects.toThrow();

    expect(notifier.sent).toEqual([]);
  });

  it("keeps the reply and logs when sending fails", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const question = await post(base.user.id, "Why?");
    notifier = createFakeNotifier(new Error("vendor is down"));

    const reply = await post(base.instructor.id, "Because.", question.id);

    expect(getCommentById(db, reply.id)?.body).toBe("Because.");
    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining("vendor is down")
    );
    logged.mockRestore();
  });

  it("shortens the snippet to plain text", async () => {
    const question = await post(base.user.id, "Why?");
    const snippetOf = async (body: string) => {
      await post(base.instructor.id, body, question.id);
      const last = notifier.sent.at(-1);
      return last?.kind === "discussion-reply" ? last.data.snippet : undefined;
    };

    expect(
      await snippetOf(
        "## Try **this**\n\n- use `in`\n- see [the docs](https://example.com)\n\n```ts\nconst a = 1 < 2;\n```"
      )
    ).toBe("Try this use in see the docs const a = 1 < 2;");

    const long = await snippetOf("word ".repeat(200));
    expect(long).toMatch(/^word word .*word…$/);
    expect(long?.length).toBeLessThanOrEqual(141);
  });
});
