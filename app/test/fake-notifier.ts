import type { Notification, Notifier } from "~/lib/notifier.server";

/** Records what it was asked to do, or fails every send when given an error. */
export function createFakeNotifier(failure?: Error) {
  const sent: Notification[] = [];

  const notifier: Notifier = {
    async send(notification) {
      if (failure) throw failure;
      sent.push(notification);
    },
    async issueFeedCredentials() {
      return null;
    },
  };

  return { ...notifier, sent };
}
