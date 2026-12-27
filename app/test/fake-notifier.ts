import {
  notificationPreferencesSchema,
  type NotificationPreferences,
} from "~/lib/notifications";
import type {
  Notification,
  NotificationProfile,
  Notifier,
} from "~/lib/notifier.server";

/** Records what it was asked to do, or fails every call when given an error. */
export function createFakeNotifier(failure?: Error) {
  const sent: Notification[] = [];
  const archivedCommentIds: number[] = [];
  const profiles = new Map<number, NotificationProfile>();
  const preferences = new Map<number, Partial<NotificationPreferences>>();

  const notifier: Notifier = {
    async send(notification) {
      if (failure) throw failure;
      sent.push(notification);
    },
    async archiveForComment(commentId) {
      if (failure) throw failure;
      archivedCommentIds.push(commentId);
    },
    async saveProfile(profile) {
      if (failure) throw failure;
      profiles.set(profile.id, profile);
    },
    async getPreferences(userId) {
      if (failure) throw failure;
      const stored = notificationPreferencesSchema.safeParse(
        preferences.get(userId)
      );
      return stored.success ? stored.data : null;
    },
    async savePreferences(userId, changes) {
      if (failure) throw failure;
      preferences.set(userId, { ...preferences.get(userId), ...changes });
    },
    async issueFeedCredentials() {
      return null;
    },
  };

  return { ...notifier, sent, archivedCommentIds, profiles, preferences };
}
