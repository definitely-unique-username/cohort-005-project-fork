import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import {
  isBookmarked,
  listBookmarks,
  toggleBookmark,
} from "./bookmarks.server";

type TestDb = ReturnType<typeof createTestDb>;

const NOW = new Date(2026, 9, 6, 12, 0, 0);

function minutesLater(minutes: number) {
  return new Date(NOW.getTime() + minutes * 60_000);
}

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;
let firstLessonId: number;
let secondLessonId: number;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);

  const module = db
    .insert(schema.modules)
    .values({ courseId: base.course.id, title: "Basics", position: 1 })
    .returning()
    .get();

  [firstLessonId, secondLessonId] = [1, 2].map(
    (position) =>
      db
        .insert(schema.lessons)
        .values({ moduleId: module.id, title: `Lesson ${position}`, position })
        .returning()
        .get().id
  );
});

function addStudent(name: string) {
  return db
    .insert(schema.users)
    .values({
      name,
      email: `${name.toLowerCase()}@example.com`,
      role: schema.UserRole.Student,
    })
    .returning()
    .get();
}

describe("toggling a Bookmark", () => {
  it("bookmarks a lesson that has no Bookmark", () => {
    expect(isBookmarked(db, base.user.id, firstLessonId)).toBe(false);

    expect(toggleBookmark(db, base.user.id, firstLessonId, NOW)).toBe(true);

    expect(isBookmarked(db, base.user.id, firstLessonId)).toBe(true);
    expect(isBookmarked(db, base.user.id, secondLessonId)).toBe(false);
  });

  it("removes the Bookmark from a bookmarked lesson", () => {
    toggleBookmark(db, base.user.id, firstLessonId, NOW);

    expect(toggleBookmark(db, base.user.id, firstLessonId, NOW)).toBe(false);

    expect(isBookmarked(db, base.user.id, firstLessonId)).toBe(false);
    expect(listBookmarks(db, base.user.id)).toEqual([]);
  });

  it("leaves another Student's Bookmark on the lesson alone", () => {
    const priya = addStudent("Priya");
    toggleBookmark(db, base.user.id, firstLessonId, NOW);
    toggleBookmark(db, priya.id, firstLessonId, NOW);

    toggleBookmark(db, priya.id, firstLessonId, NOW);

    expect(isBookmarked(db, base.user.id, firstLessonId)).toBe(true);
    expect(isBookmarked(db, priya.id, firstLessonId)).toBe(false);
  });

  it("never leaves a Student with two Bookmarks on one lesson", () => {
    toggleBookmark(db, base.user.id, firstLessonId, NOW);

    // The database refuses the second row, whatever the application code does.
    expect(() =>
      db
        .insert(schema.bookmarks)
        .values({ userId: base.user.id, lessonId: firstLessonId })
        .run()
    ).toThrow(/UNIQUE constraint failed/);
    expect(listBookmarks(db, base.user.id)).toHaveLength(1);
  });
});

describe("listing Bookmarks", () => {
  it("lists them newest first, each with its lesson and course", () => {
    toggleBookmark(db, base.user.id, secondLessonId, NOW);
    toggleBookmark(db, base.user.id, firstLessonId, minutesLater(5));

    expect(listBookmarks(db, base.user.id)).toMatchObject([
      {
        lessonId: firstLessonId,
        lessonTitle: "Lesson 1",
        courseTitle: "Test Course",
        courseSlug: "test-course",
      },
      {
        lessonId: secondLessonId,
        lessonTitle: "Lesson 2",
        courseTitle: "Test Course",
        courseSlug: "test-course",
      },
    ]);
  });

  it("lists only the Student's own", () => {
    const priya = addStudent("Priya");
    toggleBookmark(db, priya.id, firstLessonId, NOW);
    toggleBookmark(db, base.user.id, secondLessonId, NOW);

    expect(
      listBookmarks(db, base.user.id).map((bookmark) => bookmark.lessonId)
    ).toEqual([secondLessonId]);
  });
});

it("doesn't stop a bookmarked lesson from being deleted", () => {
  toggleBookmark(db, base.user.id, firstLessonId, NOW);
  toggleBookmark(db, base.user.id, secondLessonId, NOW);

  db.delete(schema.lessons).where(eq(schema.lessons.id, firstLessonId)).run();

  expect(
    listBookmarks(db, base.user.id).map((bookmark) => bookmark.lessonId)
  ).toEqual([secondLessonId]);
});
