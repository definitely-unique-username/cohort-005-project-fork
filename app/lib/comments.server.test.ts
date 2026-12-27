import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { createComment, deleteComment, updateComment } from "./comments.server";

type TestDb = ReturnType<typeof createTestDb>;

const NOW = new Date(2026, 9, 6, 12, 0, 0);
const LATER = new Date(2026, 9, 6, 13, 0, 0);

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;
let lessonId: number;
let otherLessonId: number;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);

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
  return createComment(db, userId, lessonId, parentId, body, NOW);
}

describe("creating a comment", () => {
  it("saves the trimmed body at the given time", async () => {
    const comment = await createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "  Why does this narrow?  ",
      NOW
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
    ["a body over the limit", "a".repeat(5001), "Comment must be 5000 characters or fewer"],
  ])("rejects %s", async (_case, body, message) => {
    await expect(post(base.user.id, body)).rejects.toThrow(message);
  });

  it("rejects a lesson that doesn't exist", async () => {
    await expect(
      createComment(db, base.user.id, 9999, null, "Hello", NOW)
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
      NOW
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
    expect(() =>
      updateComment(db, 9999, base.user.id, "How?", LATER)
    ).toThrow("Comment not found");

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
