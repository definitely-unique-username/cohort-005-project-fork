import { eq } from "drizzle-orm";
import type { Db } from "~/db";
import { comments, courses, lessons, modules } from "~/db/schema";
import { commentSnippet } from "~/lib/comment-snippet";
import { MAX_COMMENT_LENGTH, MIN_COMMENT_LENGTH } from "~/lib/comments";
import { getNotificationSender } from "~/lib/notification-sender.server";
import {
  archiveCommentNotification,
  sendAll,
  type Notification,
  type Notifier,
} from "~/lib/notifier.server";

// ─── Comments ───
// Creating, editing and deleting the comments on a lesson: Discussion Questions,
// Discussion Replies, and an Instructor's own top-level comments.
//
// A rule the author can fix is thrown as an Error whose message is shown to
// them. Checking who may post at all is the route's job (see access.server.ts).
//
// Every function takes the database first, so tests can hand in an in-memory
// one. Uses positional parameters (project convention).

export function getCommentById(db: Db, commentId: number) {
  return db.select().from(comments).where(eq(comments.id, commentId)).get();
}

export function getCourseForLesson(db: Db, lessonId: number) {
  return db
    .select({
      courseId: courses.id,
      courseTitle: courses.title,
      courseSlug: courses.slug,
      instructorId: courses.instructorId,
      lessonTitle: lessons.title,
    })
    .from(lessons)
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .innerJoin(courses, eq(modules.courseId, courses.id))
    .where(eq(lessons.id, lessonId))
    .get();
}

type Comment = typeof comments.$inferSelect;
type LessonCourse = NonNullable<ReturnType<typeof getCourseForLesson>>;

function assertValidBody(body: string) {
  const trimmed = body.trim();
  if (trimmed.length < MIN_COMMENT_LENGTH) {
    throw new Error("Comment cannot be empty");
  }
  if (trimmed.length > MAX_COMMENT_LENGTH) {
    throw new Error(
      `Comment must be ${MAX_COMMENT_LENGTH} characters or fewer`
    );
  }
  return trimmed;
}

function getParent(db: Db, parentId: number, lessonId: number) {
  const parent = getCommentById(db, parentId);
  if (!parent) {
    throw new Error("Parent comment not found");
  }
  if (parent.lessonId !== lessonId) {
    throw new Error("Parent comment belongs to a different lesson");
  }
  if (parent.parentId !== null) {
    throw new Error("Replies can only be one level deep");
  }
  return parent;
}

export async function createComment(
  db: Db,
  userId: number,
  lessonId: number,
  parentId: number | null,
  body: string,
  now: Date,
  notifier: Notifier
) {
  const trimmed = assertValidBody(body);

  const course = getCourseForLesson(db, lessonId);
  if (!course) {
    throw new Error("Lesson not found");
  }

  const parent = parentId === null ? null : getParent(db, parentId, lessonId);

  const comment = db
    .insert(comments)
    .values({
      userId,
      lessonId,
      parentId,
      body: trimmed,
      createdAt: now.toISOString(),
    })
    .returning()
    .get();

  await sendAll(notifier, `comment ${comment.id}`, () =>
    commentNotifications(db, comment, parent, course)
  );

  return comment;
}

/**
 * Tells the Instructor about a Discussion Question, or a Discussion Question's
 * author about a Discussion Reply.
 */
function commentNotifications(
  db: Db,
  comment: Comment,
  parent: Comment | null,
  course: LessonCourse
): Notification[] {
  // A top-level comment by the Instructor isn't a Discussion Question, so an
  // answer to it isn't a Discussion Reply.
  if (parent?.userId === course.instructorId) return [];

  const recipientId = parent ? parent.userId : course.instructorId;
  if (recipientId === comment.userId) return [];

  const sender = getNotificationSender(db, comment.userId);
  if (!sender) return [];

  const kind = parent ? "discussion-reply" : "discussion-question";
  return [
    {
      kind,
      recipientIds: [recipientId],
      sender,
      idempotencyKey: `${kind}:${comment.id}`,
      url: commentPath(course.courseSlug, comment),
      data: {
        commentId: comment.id,
        lessonTitle: course.lessonTitle,
        snippet: commentSnippet(comment.body),
      },
    },
  ];
}

/** Where a comment is shown. The anchor is rendered by CommentThread. */
function commentPath(courseSlug: string, comment: Comment) {
  return `/courses/${courseSlug}/lessons/${comment.lessonId}#comment-${comment.id}`;
}

export function updateComment(
  db: Db,
  commentId: number,
  userId: number,
  body: string,
  now: Date
) {
  const trimmed = assertValidBody(body);

  const existing = getCommentById(db, commentId);
  if (!existing) {
    throw new Error("Comment not found");
  }
  if (existing.deletedAt !== null) {
    throw new Error("Comment has been deleted");
  }
  if (existing.userId !== userId) {
    throw new Error("You can only edit your own comments");
  }

  return db
    .update(comments)
    .set({ body: trimmed, editedAt: now.toISOString() })
    .where(eq(comments.id, commentId))
    .returning()
    .get();
}

export async function deleteComment(
  db: Db,
  commentId: number,
  userId: number,
  isStaff: boolean,
  now: Date,
  notifier: Notifier
) {
  const existing = getCommentById(db, commentId);
  if (!existing) {
    throw new Error("Comment not found");
  }
  if (existing.userId !== userId && !isStaff) {
    throw new Error("You can only delete your own comments");
  }
  if (existing.deletedAt !== null) {
    return existing;
  }

  const deleted = db
    .update(comments)
    .set({ deletedAt: now.toISOString() })
    .where(eq(comments.id, commentId))
    .returning()
    .get();

  await archiveCommentNotification(notifier, commentId);

  return deleted;
}
