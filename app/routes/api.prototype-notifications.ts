// PROTOTYPE, throwaway. Feed credentials for the signed-in user, plus a sender
// that puts sample Notifications in that user's own Knock feed.
import type { Route } from "./+types/api.prototype-notifications";
import { requireUserId } from "~/lib/access.server";
import {
  feedCredentials,
  sendSamples,
} from "~/lib/prototype-notifications.server";

function devOnly() {
  if (!import.meta.env.DEV) throw new Response("Not found", { status: 404 });
}

export async function loader({ request }: Route.LoaderArgs) {
  devOnly();
  return feedCredentials(await requireUserId(request));
}

export async function action({ request }: Route.ActionArgs) {
  devOnly();
  const userId = await requireUserId(request);
  const mode = (await request.formData()).get("mode") === "one" ? "one" : "all";
  return { sent: await sendSamples(userId, mode) };
}
