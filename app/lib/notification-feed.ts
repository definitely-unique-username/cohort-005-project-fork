import { z } from "zod";
import {
  feedCredentialsSchema,
  type NotificationContent,
} from "~/lib/notifications";

// ─── Reading the Notification Feed ───
// The browser's side of Notifications. Components use this interface and
// nothing else; only knock-notification-feed.ts knows where the feed lives.

export type FeedNotification = NotificationContent & {
  id: string;
  /** Null when it comes from Cadence itself. */
  sender: { name: string; avatarUrl: string | null } | null;
  createdAt: string;
  read: boolean;
};

export type FeedState = {
  status: "loading" | "ready" | "failed";
  /** Newest first. */
  notifications: FeedNotification[];
  /** Across the whole feed, not only the Notifications listed here. */
  unseenCount: number;
};

export interface NotificationFeed {
  /** The same object until something changes. */
  getState(): FeedState;
  /** Calls back after every change. Returns a function that stops it. */
  subscribe(onChange: () => void): () => void;
  load(): Promise<void>;
  markRead(notificationId: string): Promise<void>;
  /** Covers the whole feed, including Notifications not listed here. */
  markAllSeen(): Promise<void>;
  close(): void;
}

/** A feed that never changes: before connecting, or with no Knock account. */
export function emptyFeed(status: FeedState["status"]): NotificationFeed {
  const state: FeedState = { status, notifications: [], unseenCount: 0 };
  return {
    getState: () => state,
    subscribe: () => () => {},
    load: async () => {},
    markRead: async () => {},
    markAllSeen: async () => {},
    close: () => {},
  };
}

const credentialsResponseSchema = z.object({
  credentials: feedCredentialsSchema.nullable(),
});

/** Opens the signed-in person's feed, provided they are still `userId`. */
export async function connectNotificationFeed(
  userId: number
): Promise<NotificationFeed> {
  const response = await fetch("/api/notification-feed-credentials");
  if (!response.ok) {
    throw new Error(`No feed credentials: ${response.status}`);
  }
  const { credentials } = credentialsResponseSchema.parse(
    await response.json()
  );

  if (!credentials) return emptyFeed("ready");
  // The session can change hands while the request is on its way.
  if (credentials.userId !== userId) {
    throw new Error("Feed credentials are for someone else");
  }

  // Loaded on demand, so nobody downloads Knock's client without a feed.
  const { knockNotificationFeed } =
    await import("~/lib/knock-notification-feed");
  return knockNotificationFeed(credentials);
}
