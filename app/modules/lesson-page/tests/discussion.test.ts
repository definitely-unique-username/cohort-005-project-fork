import { beforeEach, describe, expect, it } from "vitest";
import { UserRole } from "~/db/schema";
import { createComment, deleteComment } from "~/lib/comments.server";
import { fakeNotifications } from "~/lib/notifications.fake.server";
import { addUser, setUpLessonPage, type Setup } from "./fixtures";

const NOW = new Date("2026-10-06T12:00:00.000Z");

let setup: Setup;

beforeEach(() => {
  setup = setUpLessonPage();
});

async function post(values: {
  authorId?: number;
  lessonId?: number;
  parentId?: number;
  body: string;
  minute: number;
}) {
  const created = await createComment(
    setup.db,
    values.authorId ?? setup.user.id,
    values.lessonId ?? setup.lessons.first.id,
    values.parentId ?? null,
    values.body,
    new Date(NOW.getTime() + values.minute * 60_000),
    fakeNotifications()
  );
  if (!created.ok) throw new Error(created.error);
  return created.comment.id;
}

async function remove(commentId: number) {
  await deleteComment(
    setup.db,
    commentId,
    setup.user.id,
    true,
    NOW,
    fakeNotifications()
  );
}

describe("getting the discussion", () => {
  it("nests replies under their question, oldest first", async () => {
    const { page, lessons } = setup;
    const later = await post({ body: "Later", minute: 5 });
    const earlier = await post({ body: "Earlier", minute: 1 });
    const reply = await post({ body: "Reply", minute: 6, parentId: earlier });
    await post({
      body: "Elsewhere",
      minute: 1,
      lessonId: lessons.second.id,
    });

    const discussion = await page.getDiscussion(lessons.first.id);

    expect(discussion.map((q) => [q.id, q.replies.map((r) => r.id)])).toEqual([
      [earlier, [reply]],
      [later, []],
    ]);
  });

  it("escapes HTML in a body and keeps the source for editing", async () => {
    await post({ body: "<script>x</script>", minute: 1 });

    const [question] = await setup.page.getDiscussion(setup.lessons.first.id);

    expect(question.body).toBe("<script>x</script>");
    expect(question.bodyHtml).toContain("&lt;script&gt;");
    expect(question.bodyHtml).not.toContain("<script>");
  });

  it("badges the course's Instructor and Platform Admins", async () => {
    const admin = addUser(setup, "admin", UserRole.Admin);
    await post({ body: "Student", minute: 1 });
    await post({
      body: "Instructor",
      minute: 2,
      authorId: setup.instructor.id,
    });
    await post({ body: "Admin", minute: 3, authorId: admin.id });

    const discussion = await setup.page.getDiscussion(setup.lessons.first.id);

    expect(discussion.map((q) => q.author)).toMatchObject([
      { name: "Test User", isInstructor: false, isPlatformAdmin: false },
      { name: "Test Instructor", isInstructor: true, isPlatformAdmin: false },
      { name: "admin", isInstructor: false, isPlatformAdmin: true },
    ]);
  });

  it("blanks a deleted question that still has replies", async () => {
    const question = await post({ body: "Secret", minute: 1 });
    await post({ body: "Reply", minute: 2, parentId: question });
    await remove(question);

    expect(
      await setup.page.getDiscussion(setup.lessons.first.id)
    ).toMatchObject([
      {
        id: question,
        deleted: true,
        body: "",
        bodyHtml: "",
        replies: [{ body: "Reply", deleted: false }],
      },
    ]);
  });

  it("hides deleted replies, and a deleted question once none are left", async () => {
    const question = await post({ body: "Question", minute: 1 });
    const reply = await post({ body: "Reply", minute: 2, parentId: question });
    await remove(reply);

    expect(
      await setup.page.getDiscussion(setup.lessons.first.id)
    ).toMatchObject([{ id: question, replies: [] }]);

    await remove(question);

    expect(await setup.page.getDiscussion(setup.lessons.first.id)).toEqual([]);
  });
});

describe("finding a comment on a lesson", () => {
  it("only finds it on its own lesson", async () => {
    const { page, lessons } = setup;
    const comment = await post({ body: "Hi", minute: 1 });

    expect(page.hasComment(lessons.first.id, comment)).toBe(true);
    expect(page.hasComment(lessons.second.id, comment)).toBe(false);
    expect(page.hasComment(lessons.first.id, comment + 1)).toBe(false);
  });
});
