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
    // Only the message: a vendor's error can carry the whole request.
    const reason = error instanceof Error ? error.message : String(error);
    console.error(
      `[notifications] Could not send ${notification.idempotencyKey}: ${reason}`
    );
  }
}

/** Used when Knock isn't configured: logs each send, and has no feed. */
export function loggingNotifier(): Notifier {
  return {
    async send(notification) {
      console.info(
        `[notifications] Not sent, Knock isn't configured: ${notification.idempotencyKey} to ${notification.recipientIds.join(", ")}`
      );
    },
    async issueFeedCredentials() {
      return null;
    },
  };
}
