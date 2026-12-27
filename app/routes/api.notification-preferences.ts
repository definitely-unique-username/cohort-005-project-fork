import { data } from "react-router";
import { z } from "zod";
import type { Route } from "./+types/api.notification-preferences";
import { db } from "~/db";
import { requireUserId } from "~/lib/access.server";
import { getNotifier } from "~/lib/configured-notifier.server";
import { savePreferenceSwitch } from "~/lib/notification-preferences.server";
import { notificationCategorySchema } from "~/lib/notifications";
import { parseFormData } from "~/lib/validation";

const preferenceSchema = z.object({
  category: notificationCategorySchema,
  enabled: z.enum(["true", "false"]).transform((value) => value === "true"),
});

export async function action({ request }: Route.ActionArgs) {
  const userId = await requireUserId(request);

  const parsed = parseFormData(await request.formData(), preferenceSchema);
  if (!parsed.success) {
    throw data("Invalid notification preference.", { status: 400 });
  }

  const { category, enabled } = parsed.data;
  const result = await savePreferenceSwitch(
    db,
    userId,
    category,
    enabled,
    getNotifier()
  );
  if (result === "not-shown") {
    throw data("That notification preference isn't yours to change.", {
      status: 403,
    });
  }

  // Returned, not thrown: the request was fine, and the switch only needs to go
  // back.
  if (result === "failed") return data({ saved: false }, { status: 502 });
  return data({ saved: true });
}
