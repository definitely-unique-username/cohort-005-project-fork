import { beforeEach, describe, expect, it } from "vitest";
import { setUpLessonPage, type Setup } from "./fixtures";

let setup: Setup;

beforeEach(() => {
  setup = setUpLessonPage();
});

describe("getting a lesson", () => {
  it("gives the lesson with its module, course and instructor", () => {
    const { page, course, lessons, modules } = setup;

    expect(page.getLesson(course.id, lessons.second.id)).toMatchObject({
      lesson: lessons.second,
      module: { id: modules.basics.id, title: "Basics" },
      course: { id: course.id, title: "Test Course", slug: "test-course" },
      instructorName: "Test Instructor",
    });
  });

  it("orders the curriculum by position and leaves other courses out", () => {
    const { page, course, lessons, modules } = setup;

    expect(page.getLesson(course.id, lessons.first.id)?.curriculum).toEqual([
      {
        id: modules.basics.id,
        title: "Basics",
        lessons: [
          { id: lessons.first.id, title: "First" },
          { id: lessons.second.id, title: "Second" },
        ],
      },
      {
        id: modules.advanced.id,
        title: "Advanced",
        lessons: [{ id: lessons.last.id, title: "Last" }],
      },
    ]);
  });

  it("finds the neighbours, across modules", () => {
    const { page, course, lessons } = setup;

    expect(page.getLesson(course.id, lessons.second.id)).toMatchObject({
      prevLesson: { id: lessons.first.id, title: "First" },
      nextLesson: { id: lessons.last.id, title: "Last" },
    });
  });

  it("has no neighbour past either end of the course", () => {
    const { page, course, lessons } = setup;

    expect(page.getLesson(course.id, lessons.first.id)?.prevLesson).toBeNull();
    expect(page.getLesson(course.id, lessons.last.id)?.nextLesson).toBeNull();
  });

  it("gives null for a lesson in another course", () => {
    const { page, course, lessons } = setup;

    expect(page.getLesson(course.id, lessons.otherLesson.id)).toBeNull();
  });
});
