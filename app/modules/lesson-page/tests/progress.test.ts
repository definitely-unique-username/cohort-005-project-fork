import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import {
  LessonProgressStatus,
  lessons as lessonsTable,
  lessonProgress,
  videoWatchEvents,
} from "~/db/schema";
import { addUser, setUpLessonPage, type Setup } from "./fixtures";

const NOW = new Date("2026-10-06T12:00:00.000Z");

let setup: Setup;

beforeEach(() => {
  setup = setUpLessonPage();
});

function watch(values: {
  userId: number;
  lessonId: number;
  positionSeconds: number;
  minute: number;
}) {
  const { minute, ...event } = values;
  setup.db
    .insert(videoWatchEvents)
    .values({
      ...event,
      eventType: "progress",
      createdAt: new Date(NOW.getTime() + minute * 60_000).toISOString(),
    })
    .run();
}

function openedStatus(studentId: number, lessonId: number) {
  return setup.page.openLesson(studentId, lessonId).lessonProgressMap[lessonId];
}

describe("opening a lesson", () => {
  it("marks it in progress, once", () => {
    const { page, user, lessons, db } = setup;

    page.openLesson(user.id, lessons.first.id);

    expect(openedStatus(user.id, lessons.first.id)).toBe(
      LessonProgressStatus.InProgress
    );
    expect(db.select().from(lessonProgress).all()).toHaveLength(1);
  });

  it("starts a lesson recorded as not started", () => {
    const { page, user, lessons, db } = setup;
    page.openLesson(user.id, lessons.first.id);
    db.update(lessonProgress)
      .set({ status: LessonProgressStatus.NotStarted })
      .run();

    expect(openedStatus(user.id, lessons.first.id)).toBe(
      LessonProgressStatus.InProgress
    );
  });

  it("leaves a completed lesson completed", () => {
    const { page, user, lessons } = setup;
    page.markComplete(user.id, lessons.first.id, NOW);

    expect(openedStatus(user.id, lessons.first.id)).toBe(
      LessonProgressStatus.Completed
    );
  });

  it("gives the Student's own progress through this course only", () => {
    const { page, user, lessons } = setup;
    const other = addUser(setup, "other");
    page.markComplete(user.id, lessons.first.id, NOW);
    page.markComplete(user.id, lessons.otherLesson.id, NOW);
    page.markComplete(other.id, lessons.last.id, NOW);

    expect(
      page.openLesson(user.id, lessons.second.id).lessonProgressMap
    ).toEqual({
      [lessons.first.id]: LessonProgressStatus.Completed,
      [lessons.second.id]: LessonProgressStatus.InProgress,
    });
  });

  it("resumes at the latest position and measures the furthest", () => {
    const { page, user, lessons } = setup;
    const other = addUser(setup, "other");
    const own = { userId: user.id, lessonId: lessons.second.id };
    watch({ ...own, positionSeconds: 300, minute: 1 });
    watch({ ...own, positionSeconds: 60, minute: 2 });
    watch({ ...own, userId: other.id, positionSeconds: 500, minute: 3 });
    watch({
      ...own,
      lessonId: lessons.first.id,
      positionSeconds: 400,
      minute: 3,
    });

    expect(page.openLesson(user.id, lessons.second.id)).toMatchObject({
      lastWatchPosition: 60,
      watchProgress: 50,
    });
  });

  it("never reports more than 100% watched", () => {
    const { page, user, lessons } = setup;
    const own = { userId: user.id, lessonId: lessons.second.id };
    watch({ ...own, positionSeconds: 900, minute: 1 });

    expect(page.openLesson(user.id, lessons.second.id).watchProgress).toBe(100);
  });

  it("starts at zero for a video nobody has played", () => {
    const { page, user, lessons } = setup;

    expect(page.openLesson(user.id, lessons.second.id)).toMatchObject({
      lastWatchPosition: 0,
      watchProgress: 0,
    });
  });

  it("resumes a video of unknown length without guessing how much is left", () => {
    const { page, user, lessons, db } = setup;
    db.update(lessonsTable).set({ durationMinutes: null }).run();
    const own = { userId: user.id, lessonId: lessons.second.id };
    watch({ ...own, positionSeconds: 30, minute: 1 });

    expect(page.openLesson(user.id, lessons.second.id)).toMatchObject({
      lastWatchPosition: 30,
      watchProgress: 0,
    });
  });

  it("ignores watch events on a lesson that has no video", () => {
    const { page, user, lessons } = setup;
    const own = { userId: user.id, lessonId: lessons.first.id };
    watch({ ...own, positionSeconds: 30, minute: 1 });

    expect(page.openLesson(user.id, lessons.first.id)).toMatchObject({
      lastWatchPosition: 0,
      watchProgress: 0,
    });
  });
});

describe("completing a lesson", () => {
  it.each([
    ["never opened", false],
    ["already open", true],
  ])("records when a lesson %s was completed", (_name, open) => {
    const { page, user, lessons, db } = setup;
    if (open) page.openLesson(user.id, lessons.first.id);

    page.markComplete(user.id, lessons.first.id, NOW);

    expect(
      db
        .select()
        .from(lessonProgress)
        .where(eq(lessonProgress.userId, user.id))
        .all()
    ).toMatchObject([
      {
        lessonId: lessons.first.id,
        status: LessonProgressStatus.Completed,
        completedAt: NOW.toISOString(),
      },
    ]);
  });

  it("leaves the other lessons and Students alone", () => {
    const { page, user, lessons } = setup;
    const other = addUser(setup, "other");
    page.openLesson(user.id, lessons.last.id);
    page.openLesson(other.id, lessons.first.id);
    page.openLesson(user.id, lessons.first.id);

    page.markComplete(user.id, lessons.first.id, NOW);

    expect(openedStatus(user.id, lessons.last.id)).toBe(
      LessonProgressStatus.InProgress
    );
    expect(openedStatus(other.id, lessons.first.id)).toBe(
      LessonProgressStatus.InProgress
    );
  });
});
