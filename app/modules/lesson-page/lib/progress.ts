import { and, desc, eq, max } from "drizzle-orm";
import {
  LessonProgressStatus,
  lessonProgress,
  lessons,
  modules,
  videoWatchEvents,
} from "~/db/schema";
import type { Db } from "./db";

type StudentLesson = { studentId: number; lessonId: number };

function whereProgress({ studentId, lessonId }: StudentLesson) {
  return and(
    eq(lessonProgress.userId, studentId),
    eq(lessonProgress.lessonId, lessonId)
  );
}

function findProgress(db: Db, key: StudentLesson) {
  return db.select().from(lessonProgress).where(whereProgress(key)).get();
}

function startLesson(db: Db, key: StudentLesson) {
  const existing = findProgress(db, key);
  if (existing?.status === LessonProgressStatus.Completed) return;

  const status = LessonProgressStatus.InProgress;
  if (existing) {
    db.update(lessonProgress).set({ status }).where(whereProgress(key)).run();
    return;
  }
  db.insert(lessonProgress)
    .values({ userId: key.studentId, lessonId: key.lessonId, status })
    .run();
}

export function markComplete(db: Db, key: StudentLesson, now: Date) {
  const completed = {
    status: LessonProgressStatus.Completed,
    completedAt: now.toISOString(),
  };
  if (findProgress(db, key)) {
    db.update(lessonProgress).set(completed).where(whereProgress(key)).run();
    return;
  }
  db.insert(lessonProgress)
    .values({ userId: key.studentId, lessonId: key.lessonId, ...completed })
    .run();
}

export function openLesson(db: Db, key: StudentLesson) {
  startLesson(db, key);

  const lesson = db
    .select({
      courseId: modules.courseId,
      videoUrl: lessons.videoUrl,
      durationMinutes: lessons.durationMinutes,
    })
    .from(lessons)
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .where(eq(lessons.id, key.lessonId))
    .get();
  const lessonProgressMap = lesson
    ? getCourseProgress(db, key.studentId, lesson.courseId)
    : {};
  const watching = lesson?.videoUrl
    ? getWatching(db, key, (lesson.durationMinutes ?? 0) * 60)
    : { lastWatchPosition: 0, watchProgress: 0 };

  return {
    lessonStatus: lessonProgressMap[key.lessonId] ?? null,
    lessonProgressMap,
    ...watching,
  };
}

function getCourseProgress(
  db: Db,
  studentId: number,
  courseId: number
): Record<number, LessonProgressStatus> {
  const records = db
    .select({
      lessonId: lessonProgress.lessonId,
      status: lessonProgress.status,
    })
    .from(lessonProgress)
    .innerJoin(lessons, eq(lessonProgress.lessonId, lessons.id))
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .where(
      and(eq(lessonProgress.userId, studentId), eq(modules.courseId, courseId))
    )
    .all();
  return Object.fromEntries(
    records.map((record) => [record.lessonId, record.status])
  );
}

function getWatching(
  db: Db,
  { studentId, lessonId }: StudentLesson,
  durationSeconds: number
) {
  const ownEvents = and(
    eq(videoWatchEvents.userId, studentId),
    eq(videoWatchEvents.lessonId, lessonId)
  );
  const last = db
    .select({ position: videoWatchEvents.positionSeconds })
    .from(videoWatchEvents)
    .where(ownEvents)
    .orderBy(desc(videoWatchEvents.createdAt))
    .limit(1)
    .get();
  const furthest = db
    .select({ position: max(videoWatchEvents.positionSeconds) })
    .from(videoWatchEvents)
    .where(ownEvents)
    .get();

  const watchProgress =
    durationSeconds > 0
      ? Math.round(((furthest?.position ?? 0) / durationSeconds) * 100)
      : 0;
  return {
    lastWatchPosition: last?.position ?? 0,
    watchProgress: Math.min(watchProgress, 100),
  };
}
