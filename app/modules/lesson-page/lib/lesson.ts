import { and, asc, eq } from "drizzle-orm";
import { courses, lessons, modules, users } from "~/db/schema";
import type { Db } from "./db";

export function getLesson(db: Db, courseId: number, lessonId: number) {
  const found = db
    .select({
      lesson: lessons,
      module: { id: modules.id, title: modules.title },
      course: { id: courses.id, title: courses.title, slug: courses.slug },
      instructorName: users.name,
    })
    .from(lessons)
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .innerJoin(courses, eq(modules.courseId, courses.id))
    .innerJoin(users, eq(courses.instructorId, users.id))
    .where(and(eq(lessons.id, lessonId), eq(courses.id, courseId)))
    .get();
  if (!found) return null;

  const curriculum = getCurriculum(db, courseId);
  const inOrder = curriculum.flatMap((module) => module.lessons);
  const index = inOrder.findIndex((lesson) => lesson.id === lessonId);

  return {
    ...found,
    curriculum,
    prevLesson: inOrder[index - 1] ?? null,
    nextLesson: inOrder[index + 1] ?? null,
  };
}

function getCurriculum(db: Db, courseId: number) {
  const courseModules = db
    .select({ id: modules.id, title: modules.title })
    .from(modules)
    .where(eq(modules.courseId, courseId))
    .orderBy(asc(modules.position))
    .all();

  const courseLessons = db
    .select({
      id: lessons.id,
      title: lessons.title,
      moduleId: lessons.moduleId,
    })
    .from(lessons)
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .where(eq(modules.courseId, courseId))
    .orderBy(asc(lessons.position))
    .all();

  return courseModules.map((module) => ({
    ...module,
    lessons: courseLessons
      .filter((lesson) => lesson.moduleId === module.id)
      .map(({ id, title }) => ({ id, title })),
  }));
}
