import { data } from "react-router";
import { eq } from "drizzle-orm";
import type { Route } from "./+types/api.notification-feed-credentials";
import { db } from "~/db";
import { users } from "~/db/schema";
import { requireUserId } from "~/lib/access.server";
import { getNotifier } from "~/lib/configured-notifier.server";

// Always for the session's user. Never take a user id from the request here: it
// would let anyone read anyone's Notification Feed.
export async function loader({ request }: Route.LoaderArgs) {
  const userId = await requireUserId(request);
  const user = db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, userId))
    .get();
  if (!user) {
    throw data("Select a user from the DevUI panel.", { status: 401 });
  }

  const credentials = await getNotifier().issueFeedCredentials(user.id);

  return data({ credentials }, { headers: { "Cache-Control": "no-store" } });
}
