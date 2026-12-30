import { db } from "~/db";
import type { Db } from "./lib/db";
import { getDiscussion, hasComment } from "./lib/discussion";
import { getLesson } from "./lib/lesson";
import { markComplete, openLesson } from "./lib/progress";
import {
  getBestAttempt,
  getQuiz,
  submitQuiz,
  type QuizSubmission,
} from "./lib/quiz";

export type Quiz = NonNullable<ReturnType<typeof getQuiz>>;
export type QuizResult = NonNullable<ReturnType<typeof submitQuiz>>;

/**
 * What the lesson page shows and records, bound to a database. The app uses
 * `lessonPage`; tests build their own against a test database.
 *
 * Nothing here checks permission: ask `coursePermissions` first.
 */
export function createLessonPage(database: Db) {
  return {
    /**
     * The lesson with its module, course, curriculum and neighbours, or null
     * when the lesson isn't in that course.
     */
    getLesson(courseId: number, lessonId: number) {
      return getLesson(database, courseId, lessonId);
    },

    /**
     * Marks the lesson in progress, unless it is already completed, and gives
     * the Student's progress through the lesson, its video and the course.
     */
    openLesson(studentId: number, lessonId: number) {
      return openLesson(database, { studentId, lessonId });
    },

    markComplete(studentId: number, lessonId: number, now: Date) {
      markComplete(database, { studentId, lessonId }, now);
    },

    /** The Discussion Questions, oldest first, with bodies safe to inject. */
    getDiscussion(lessonId: number) {
      return getDiscussion(database, lessonId);
    },

    hasComment(lessonId: number, commentId: number) {
      return hasComment(database, lessonId, commentId);
    },

    /** The lesson's quiz without its answers, or null when it has none. */
    getQuiz(lessonId: number) {
      return getQuiz(database, lessonId);
    },

    getBestAttempt(studentId: number, quizId: number) {
      return getBestAttempt(database, studentId, quizId);
    },

    /** Scores and records an attempt. Null when the quiz isn't on the lesson. */
    submitQuiz(submission: QuizSubmission, now: Date) {
      return submitQuiz(database, submission, now);
    },
  };
}

// Pure so a route importing this only for its loader doesn't pull the
// database into the client bundle (see `~/db`).
export const lessonPage = /* @__PURE__ */ createLessonPage(db);
