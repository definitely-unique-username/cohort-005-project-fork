import { createTestDb, seedBaseData, type TestDb } from "~/test/setup";
import * as schema from "~/db/schema";
import { createLessonPage } from "../index.server";

function addOtherCourse(
  db: TestDb,
  { instructorId, categoryId, salesCopy }: typeof schema.courses.$inferSelect
) {
  return db
    .insert(schema.courses)
    .values({
      title: "Other",
      slug: "other-course",
      description: "Another course",
      salesCopy,
      instructorId,
      categoryId,
      status: schema.CourseStatus.Published,
    })
    .returning()
    .get();
}

/**
 * A course with two modules, the second stored first, and one more course.
 * Courses, videos and quizzes are written by other parts of the app, so the
 * lesson page module has no function that creates them.
 */
export function setUpLessonPage() {
  const db = createTestDb();
  const base = seedBaseData(db);

  function addModule(title: string, position: number, courseId: number) {
    return db
      .insert(schema.modules)
      .values({ courseId, title, position })
      .returning()
      .get();
  }

  function addLesson(
    moduleId: number,
    values: { title: string; position: number } & Partial<
      typeof schema.lessons.$inferInsert
    >
  ) {
    return db
      .insert(schema.lessons)
      .values({ moduleId, ...values })
      .returning()
      .get();
  }

  const advanced = addModule("Advanced", 2, base.course.id);
  const basics = addModule("Basics", 1, base.course.id);
  const last = addLesson(advanced.id, { title: "Last", position: 1 });
  const second = addLesson(basics.id, {
    title: "Second",
    position: 2,
    videoUrl: "https://youtu.be/x",
    durationMinutes: 10,
  });
  const first = addLesson(basics.id, { title: "First", position: 1 });

  const otherCourse = addOtherCourse(db, base.course);
  const otherModule = addModule("Elsewhere", 1, otherCourse.id);
  const otherLesson = addLesson(otherModule.id, {
    title: "Other",
    position: 1,
  });

  return {
    ...base,
    db,
    page: createLessonPage(db),
    modules: { basics, advanced },
    lessons: { first, second, last, otherLesson },
  };
}

export type Setup = ReturnType<typeof setUpLessonPage>;

export function addUser(
  { db }: Setup,
  name: string,
  role = schema.UserRole.Student
) {
  return db
    .insert(schema.users)
    .values({ name, email: `${name}@example.com`, role })
    .returning()
    .get();
}
