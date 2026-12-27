import type { FeedCredentials, NotificationContent } from "~/lib/notifications";

// ─── Sending Notifications ───
// Services take a Notifier as a parameter and send through sendNotification.
// Adapters: Knock (knock-notifier.server.ts), one that only logs, and an
// in-memory fake for tests (~/test/fake-notifier).

export type NotificationSender = {
  id: number;
  name: string;
  avatarUrl: string | null;
};

export type Notification = NotificationContent & {
  recipientIds: number[];
  /** Who caused it. Null when it comes from Cadence itself. */
  sender: NotificationSender | null;
  /** The event and its record, e.g. "discussion-reply:12". */
  idempotencyKey: string;
};

export interface Notifier {
  send(notification: Notification): Promise<void>;
  /** Takes the Notification a comment caused out of its recipient's feed. */
  archiveForComment(commentId: number): Promise<void>;
  /** Null when there is no feed to open. */
  issueFeedCredentials(userId: number): Promise<FeedCredentials | null>;
}

/**
 * Sends a Notification after the caller's write has committed.
 *
 * Best effort: a failure is logged and goes no further, so nothing a person
 * does in Cadence fails because a Notification couldn't be sent.
 */
export async function sendNotification(
  notifier: Notifier,
  notification: Notification
): Promise<void> {
  try {
    await notifier.send(notification);
  } catch (error) {
    logFailure(`send ${notification.idempotencyKey}`, error);
  }
}

/** Archives after the comment's deletion has committed. Best effort, too. */
export async function archiveCommentNotification(
  notifier: Notifier,
  commentId: number
): Promise<void> {
  try {
    await notifier.archiveForComment(commentId);
  } catch (error) {
    logFailure(`archive comment ${commentId}`, error);
  }
}

function logFailure(attempt: string, error: unknown) {
  // Only the message: a vendor's error can carry the whole request.
  const reason = error instanceof Error ? error.message : String(error);
  console.error(`[notifications] Could not ${attempt}: ${reason}`);
}

/** Used when Knock isn't configured: logs each send, and has no feed. */
export function loggingNotifier(): Notifier {
  return {
    async send(notification) {
      console.info(
        `[notifications] Not sent, Knock isn't configured: ${notification.idempotencyKey} to ${notification.recipientIds.join(", ")}`
      );
    },
    async archiveForComment(commentId) {
      console.info(
        `[notifications] Not archived, Knock isn't configured: comment ${commentId}`
      );
    },
    async issueFeedCredentials() {
      return null;
    },
  };
}
