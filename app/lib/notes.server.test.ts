import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { getNote, listNotes, saveNote } from "./notes.server";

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

describe("saving a Note", () => {
  it("creates the Note with the body trimmed", () => {
    expect(getNote(db, base.user.id, firstLessonId)).toBeUndefined();

    const result = saveNote(
      db,
      base.user.id,
      firstLessonId,
      "  # Rewatch *this*\n\nfrom 3:20  ",
      NOW
    );

    expect(result.ok).toBe(true);
    expect(getNote(db, base.user.id, firstLessonId)).toMatchObject({
      body: "# Rewatch *this*\n\nfrom 3:20",
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
  });

  it("replaces the body and moves the last edited time on", () => {
    saveNote(db, base.user.id, firstLessonId, "First thoughts", NOW);

    saveNote(
      db,
      base.user.id,
      firstLessonId,
      "Second thoughts",
      minutesLater(5)
    );

    expect(getNote(db, base.user.id, firstLessonId)).toMatchObject({
      body: "Second thoughts",
      createdAt: NOW.toISOString(),
      updatedAt: minutesLater(5).toISOString(),
    });
    expect(listNotes(db, base.user.id)).toHaveLength(1);
  });

  it("never leaves a Student with two Notes on one lesson", () => {
    saveNote(db, base.user.id, firstLessonId, "First thoughts", NOW);

    // The database refuses the second row, whatever the application code does.
    expect(() =>
      db
        .insert(schema.notes)
        .values({
          userId: base.user.id,
          lessonId: firstLessonId,
          body: "A second Note",
        })
        .run()
    ).toThrow(/UNIQUE constraint failed/);
    expect(listNotes(db, base.user.id)).toHaveLength(1);
  });

  it("accepts a Note of exactly 2000 characters", () => {
    const body = "a".repeat(2000);

    expect(saveNote(db, base.user.id, firstLessonId, body, NOW).ok).toBe(true);
    expect(getNote(db, base.user.id, firstLessonId)?.body).toBe(body);
  });

  it("refuses a Note over 2000 characters and keeps the one already there", () => {
    saveNote(db, base.user.id, firstLessonId, "First thoughts", NOW);

    expect(
      saveNote(
        db,
        base.user.id,
        firstLessonId,
        "a".repeat(2001),
        minutesLater(5)
      )
    ).toEqual({ ok: false, error: "Note must be 2000 characters or fewer" });
    expect(getNote(db, base.user.id, firstLessonId)).toMatchObject({
      body: "First thoughts",
      updatedAt: NOW.toISOString(),
    });
  });

  it("deletes the Note when the body is empty", () => {
    const priya = addStudent("Priya");
    saveNote(db, base.user.id, firstLessonId, "First thoughts", NOW);
    saveNote(db, base.user.id, secondLessonId, "Another lesson", NOW);
    saveNote(db, priya.id, firstLessonId, "Priya's thoughts", NOW);

    expect(saveNote(db, base.user.id, firstLessonId, "   ", NOW)).toEqual({
      ok: true,
      note: null,
    });

    expect(getNote(db, base.user.id, firstLessonId)).toBeUndefined();
    expect(getNote(db, base.user.id, secondLessonId)).toBeDefined();
    expect(getNote(db, priya.id, firstLessonId)).toBeDefined();
  });

  it("keeps each Student's Note on the same lesson apart", () => {
    const priya = addStudent("Priya");
    saveNote(db, base.user.id, firstLessonId, "Mine", NOW);

    expect(getNote(db, priya.id, firstLessonId)).toBeUndefined();

    saveNote(db, priya.id, firstLessonId, "Priya's", NOW);
    expect(getNote(db, base.user.id, firstLessonId)?.body).toBe("Mine");
    expect(getNote(db, priya.id, firstLessonId)?.body).toBe("Priya's");
  });
});

describe("listing Notes", () => {
  it("lists them last edited first, each with its lesson and course", () => {
    saveNote(db, base.user.id, firstLessonId, "Older, edited since", NOW);
    saveNote(db, base.user.id, secondLessonId, "Newer", minutesLater(5));
    saveNote(db, base.user.id, firstLessonId, "Edited", minutesLater(10));

    expect(listNotes(db, base.user.id)).toMatchObject([
      {
        body: "Edited",
        updatedAt: minutesLater(10).toISOString(),
        lessonId: firstLessonId,
        lessonTitle: "Lesson 1",
        courseTitle: "Test Course",
        courseSlug: "test-course",
      },
      {
        body: "Newer",
        lessonId: secondLessonId,
        lessonTitle: "Lesson 2",
        courseTitle: "Test Course",
        courseSlug: "test-course",
      },
    ]);
  });

  it("lists only the Student's own", () => {
    const priya = addStudent("Priya");
    saveNote(db, priya.id, firstLessonId, "Priya's", NOW);
    saveNote(db, base.user.id, secondLessonId, "Mine", NOW);

    expect(listNotes(db, base.user.id).map((note) => note.body)).toEqual([
      "Mine",
    ]);
  });
});

it("doesn't stop a lesson with a Note from being deleted", () => {
  saveNote(db, base.user.id, firstLessonId, "First", NOW);
  saveNote(db, base.user.id, secondLessonId, "Second", NOW);

  db.delete(schema.lessons).where(eq(schema.lessons.id, firstLessonId)).run();

  expect(listNotes(db, base.user.id).map((note) => note.body)).toEqual([
    "Second",
  ]);
});
