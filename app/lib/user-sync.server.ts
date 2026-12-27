import { users } from "~/db/schema";
import type { NotificationPreferences } from "~/lib/notifications";
import {
  logNotifierFailure,
  type NotificationProfile,
  type Notifier,
} from "~/lib/notifier.server";
import type { Db } from "~/lib/refunds.server";

// ─── User sync ───
// Keeps the notification vendor's copy of a person in step with Cadence's, and
// gives everyone a full set of preferences. A category nobody has set counts as
// on, so Enrollments stays off only because it is written here.

export const DEFAULT_PREFERENCES: NotificationPreferences = {
  "refund-request-updates": true,
  "open-refund-requests": true,
  "seat-claims": true,
  enrollments: false,
  "discussion-questions": true,
  "discussion-replies": true,
};

/**
 * Call after a user is created, or their name, email or avatar changes.
 *
 * Best effort: a failure is logged and goes no further. Returns whether it
 * worked, for scripts that report on it.
 */
export async function syncUser(
  notifier: Notifier,
  user: NotificationProfile
): Promise<boolean> {
  try {
    // Picked one by one: callers pass whole rows, which also hold the role.
    await notifier.saveProfile({
      id: user.id,
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
    });
    if ((await notifier.getPreferences(user.id)) === null) {
      await notifier.savePreferences(user.id, DEFAULT_PREFERENCES);
    }
    return true;
  } catch (error) {
    logNotifierFailure(`sync user ${user.id}`, error);
    return false;
  }
}

/** Safe to run again. One user at a time, to stay under the vendor's limits. */
export async function syncAllUsers(db: Db, notifier: Notifier) {
  let synced = 0;
  let failed = 0;
  for (const user of db.select().from(users).orderBy(users.id).all()) {
    if (await syncUser(notifier, user)) synced += 1;
    else failed += 1;
  }
  return { synced, failed };
}
