import { z } from "zod";
import {
  feedCredentialsSchema,
  type FeedCredentials,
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
  /** Across the whole feed, not only the Notifications listed here. */
  unreadCount: number;
  /** Whether there are Notifications older than the ones listed here. */
  older: "none" | "more" | "loading" | "failed";
};

export interface NotificationFeed {
  /** The same object until something changes. */
  getState(): FeedState;
  /** Calls back after every change. Returns a function that stops it. */
  subscribe(onChange: () => void): () => void;
  load(): Promise<void>;
  /**
   * Starts again from the newest, which also drops Notifications that have been
   * archived. Does nothing if the list has only just been read.
   */
  refresh(): Promise<void>;
  /** Adds the next page of older Notifications to the end of the list. */
  loadOlder(): Promise<void>;
  /** Rejects if it couldn't be saved. */
  markRead(notificationId: string): Promise<void>;
  /**
   * Covers the whole feed, including Notifications not listed here. Rejects if
   * it couldn't be saved.
   */
  markAllSeen(): Promise<void>;
  /**
   * Covers the whole feed, including Notifications not listed here. Rejects if
   * it couldn't be saved.
   */
  markAllRead(): Promise<void>;
  close(): void;
}

/** A feed that never changes: before connecting, or with no Knock account. */
export function emptyFeed(status: FeedState["status"]): NotificationFeed {
  const state: FeedState = {
    status,
    notifications: [],
    unseenCount: 0,
    unreadCount: 0,
    older: "none",
  };
  return {
    getState: () => state,
    subscribe: () => () => {},
    load: async () => {},
    refresh: async () => {},
    loadOlder: async () => {},
    markRead: async () => {},
    markAllSeen: async () => {},
    markAllRead: async () => {},
    close: () => {},
  };
}

const FIRST_RETRY_MS = 5_000;
const LONGEST_RETRY_MS = 5 * 60_000;

/** Waits longer after each failure. Null once `isStopped` says to give up. */
export async function retryUntilItWorks<T>(
  attempt: () => Promise<T>,
  isStopped: () => boolean,
  onFailure: (error: unknown) => void
): Promise<T | null> {
  let retryIn = FIRST_RETRY_MS;
  while (!isStopped()) {
    try {
      return await attempt();
    } catch (error) {
      onFailure(error);
    }
    await new Promise((resolve) => setTimeout(resolve, retryIn));
    retryIn = Math.min(retryIn * 2, LONGEST_RETRY_MS);
  }
  return null;
}

const credentialsResponseSchema = z.object({
  credentials: feedCredentialsSchema.nullable(),
});

/** Null when there is no Knock account to read a feed from. */
async function fetchCredentials(
  userId: number
): Promise<FeedCredentials | null> {
  const response = await fetch("/api/notification-feed-credentials");
  if (!response.ok) {
    throw new Error(`No feed credentials: ${response.status}`);
  }
  const { credentials } = credentialsResponseSchema.parse(
    await response.json()
  );

  // The session can change hands while the request is on its way, or in
  // another tab.
  if (credentials && credentials.userId !== userId) {
    throw new Error("Feed credentials are for someone else");
  }
  return credentials;
}

/** Opens the signed-in person's feed, provided they are still `userId`. */
export async function connectNotificationFeed(
  userId: number
): Promise<NotificationFeed> {
  const credentials = await fetchCredentials(userId);
  if (!credentials) return emptyFeed("ready");

  // Loaded on demand, so nobody downloads Knock's client without a feed.
  const { knockNotificationFeed } =
    await import("~/lib/knock-notification-feed");
  return knockNotificationFeed(credentials, async () => {
    const renewed = await fetchCredentials(userId);
    if (!renewed) throw new Error("There are no feed credentials any more");
    return renewed.token;
  });
}
