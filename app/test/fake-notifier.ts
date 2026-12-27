import type { Notification, Notifier } from "~/lib/notifier.server";

/** Records what it was asked to do, or fails every time when given an error. */
export function createFakeNotifier(failure?: Error) {
  const sent: Notification[] = [];
  const archivedCommentIds: number[] = [];

  const notifier: Notifier = {
    async send(notification) {
      if (failure) throw failure;
      sent.push(notification);
    },
    async archiveForComment(commentId) {
      if (failure) throw failure;
      archivedCommentIds.push(commentId);
    },
    async issueFeedCredentials() {
      return null;
    },
  };

  return { ...notifier, sent, archivedCommentIds };
}
