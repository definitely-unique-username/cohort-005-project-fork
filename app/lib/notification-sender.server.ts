import { eq } from "drizzle-orm";
import { users } from "~/db/schema";
import type { NotificationSender } from "~/lib/notifier.server";
import type { Queryable } from "~/lib/refunds.server";

/** The person a Notification is shown as coming from. */
export function getNotificationSender(
  db: Queryable,
  userId: number
): NotificationSender | undefined {
  return db
    .select({ id: users.id, name: users.name, avatarUrl: users.avatarUrl })
    .from(users)
    .where(eq(users.id, userId))
    .get();
}
