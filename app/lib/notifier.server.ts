import type {
  FeedCredentials,
  NotificationContent,
  NotificationPreferences,
} from "~/lib/notifications";

// ─── Sending Notifications ───
// Services take a Notifier as a parameter and send through sendAll.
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

/** What the vendor stores about a person. Never their role. */
export type NotificationProfile = {
  id: number;
  name: string;
  email: string;
  avatarUrl: string | null;
};

export interface Notifier {
  send(notification: Notification): Promise<void>;
  /** Takes the Notification a comment caused out of its recipient's feed. */
  archiveForComment(commentId: number): Promise<void>;
  /** Creates the person, or updates them. Leaves their preferences alone. */
  saveProfile(profile: NotificationProfile): Promise<void>;
  /** Null when Cadence has never written preferences for this person. */
  getPreferences(userId: number): Promise<NotificationPreferences | null>;
  /** Changes only the categories given. */
  savePreferences(
    userId: number,
    changes: Partial<NotificationPreferences>
  ): Promise<void>;
  /** Null when there is no feed to open. */
  issueFeedCredentials(userId: number): Promise<FeedCredentials | null>;
}

/**
 * Builds and sends the Notifications one event causes. Call it after the
 * event's write has committed. `event` names it in the log, e.g. "comment 12".
 *
 * Best effort: a failure is logged and goes no further, so nothing a person
 * does in Cadence fails because a Notification couldn't be built or sent.
 */
export async function sendAll(
  notifier: Notifier,
  event: string,
  build: () => Notification[]
): Promise<void> {
  let notifications: Notification[];
  try {
    notifications = build();
  } catch (error) {
    logNotifierFailure(`build Notifications for ${event}`, error);
    return;
  }
  // At once, so a slow vendor holds the person up for one timeout, not several.
  await Promise.all(
    notifications.map((notification) => send(notifier, notification))
  );
}

async function send(
  notifier: Notifier,
  notification: Notification
): Promise<void> {
  try {
    await notifier.send(notification);
  } catch (error) {
    logNotifierFailure(`send ${notification.idempotencyKey}`, error);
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
    logNotifierFailure(`archive comment ${commentId}`, error);
  }
}

/** Logs only the message: a vendor's error can carry the whole request. */
export function logNotifierFailure(attempted: string, error: unknown) {
  const reason = error instanceof Error ? error.message : String(error);
  console.error(`[notifications] Could not ${attempted}: ${reason}`);
}

/**
 * Used when Knock isn't configured: logs each send, and has no feed. There is
 * nowhere to keep people or preferences, so those fail and the caller says so.
 */
export function loggingNotifier(): Notifier {
  async function notConfigured(): Promise<never> {
    throw new Error("Knock isn't configured");
  }

  return {
    saveProfile: notConfigured,
    getPreferences: notConfigured,
    savePreferences: notConfigured,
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
