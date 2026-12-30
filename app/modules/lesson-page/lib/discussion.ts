import { and, asc, eq } from "drizzle-orm";
import {
  UserRole,
  comments,
  courses,
  lessons,
  modules,
  users,
} from "~/db/schema";
import { renderComment } from "~/lib/comment-markdown.server";
import { markdown, type Markdown } from "~/lib/text";
import type { Db } from "./db";

export type DiscussionComment = {
  id: number;
  body: Markdown;
  bodyHtml: string;
  createdAt: string;
  editedAt: string | null;
  deleted: boolean;
  author: {
    id: number;
    name: string;
    avatarUrl: string | null;
    isInstructor: boolean;
    isPlatformAdmin: boolean;
  };
  replies: DiscussionComment[];
};

type CommentRow = ReturnType<typeof getRows>[number];

function getRows(db: Db, lessonId: number) {
  return db
    .select({
      id: comments.id,
      body: comments.body,
      parentId: comments.parentId,
      createdAt: comments.createdAt,
      editedAt: comments.editedAt,
      deletedAt: comments.deletedAt,
      authorId: users.id,
      authorName: users.name,
      authorAvatarUrl: users.avatarUrl,
      authorRole: users.role,
      instructorId: courses.instructorId,
    })
    .from(comments)
    .innerJoin(users, eq(comments.userId, users.id))
    .innerJoin(lessons, eq(comments.lessonId, lessons.id))
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .innerJoin(courses, eq(modules.courseId, courses.id))
    .where(eq(comments.lessonId, lessonId))
    .orderBy(asc(comments.createdAt), asc(comments.id))
    .all();
}

// Comments are untrusted input, so this must be renderComment, never
// renderMarkdown, which lets raw HTML through for trusted lesson content.
async function toComment(row: CommentRow): Promise<DiscussionComment> {
  const deleted = row.deletedAt !== null;
  return {
    id: row.id,
    body: deleted ? markdown("") : row.body,
    bodyHtml: deleted ? "" : await renderComment(row.body),
    createdAt: row.createdAt,
    editedAt: deleted ? null : row.editedAt,
    deleted,
    author: {
      id: row.authorId,
      name: row.authorName,
      avatarUrl: row.authorAvatarUrl,
      isInstructor: row.authorId === row.instructorId,
      isPlatformAdmin: row.authorRole === UserRole.Admin,
    },
    replies: [],
  };
}

export async function getDiscussion(
  db: Db,
  lessonId: number
): Promise<DiscussionComment[]> {
  const rows = getRows(db, lessonId);

  const questions = await Promise.all(
    rows.filter((row) => row.parentId === null).map(toComment)
  );
  const questionsById = new Map(questions.map((q) => [q.id, q]));

  const replyRows = rows.filter(
    (row) => row.parentId !== null && row.deletedAt === null
  );
  const replies = await Promise.all(replyRows.map(toComment));
  for (const [index, reply] of replies.entries()) {
    questionsById.get(Number(replyRows[index].parentId))?.replies.push(reply);
  }

  // A deleted question with no replies left has nothing worth showing.
  return questions.filter((q) => !q.deleted || q.replies.length > 0);
}

export function hasComment(db: Db, lessonId: number, commentId: number) {
  return !!db
    .select({ id: comments.id })
    .from(comments)
    .where(and(eq(comments.id, commentId), eq(comments.lessonId, lessonId)))
    .get();
}
