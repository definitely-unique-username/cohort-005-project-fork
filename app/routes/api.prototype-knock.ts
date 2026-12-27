// PROTOTYPE: throwaway. Fires a pretend new Enrollment at the current user.
import { data } from "react-router";
import type { Route } from "./+types/api.prototype-knock";
import { getCurrentUserId } from "~/lib/session";
import { simulateEnrollment } from "~/lib/prototype-knock.server";

export async function action({ request }: Route.ActionArgs) {
  const userId = await getCurrentUserId(request);
  if (!userId) throw data("You must be logged in", { status: 401 });
  return { runId: await simulateEnrollment(userId) };
}
