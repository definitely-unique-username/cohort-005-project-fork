import { eq } from "drizzle-orm";
import type { Db } from "~/db";
import { coupons, courses, purchases, UserRole, users } from "~/db/schema";
import type { NotificationCategory } from "~/lib/notifications";
import { logNotifierFailure, type Notifier } from "~/lib/notifier.server";
import { DEFAULT_PREFERENCES } from "~/lib/user-sync.server";

// ─── Notification preferences ───
// The switches on the Settings page. A person sees only the categories that can
// reach them, and a hidden one keeps its default.

export type PreferenceSwitch = {
  category: NotificationCategory;
  enabled: boolean;
};

/** In the order the Settings page lists them. */
function categoriesShownTo(db: Db, userId: number): NotificationCategory[] {
  const user = db
    .select({ role: users.role })
    .from(users)
    .where(eq(users.id, userId))
    .get();
  if (!user) return [];

  const hasPurchase =
    db
      .select({ id: purchases.id })
      .from(purchases)
      .where(eq(purchases.userId, userId))
      .get() !== undefined;
  // Only a Team Licence has Seats.
  const hasTeamLicence =
    db
      .select({ id: coupons.id })
      .from(coupons)
      .innerJoin(purchases, eq(coupons.purchaseId, purchases.id))
      .where(eq(purchases.userId, userId))
      .get() !== undefined;
  // Owning a course is what makes someone a recipient, and it outlasts a change
  // of role.
  const ownsCourse =
    db
      .select({ id: courses.id })
      .from(courses)
      .where(eq(courses.instructorId, userId))
      .get() !== undefined;

  const shown: NotificationCategory[] = [];
  if (hasPurchase) shown.push("refund-request-updates");
  if (user.role === UserRole.Admin) shown.push("open-refund-requests");
  if (hasTeamLicence) shown.push("seat-claims");
  if (user.role === UserRole.Instructor || ownsCourse) {
    shown.push("enrollments", "discussion-questions");
  }
  shown.push("discussion-replies");
  return shown;
}

/** Null when the person's preferences couldn't be loaded. */
export async function loadPreferenceSwitches(
  db: Db,
  userId: number,
  notifier: Notifier
): Promise<PreferenceSwitch[] | null> {
  const shown = categoriesShownTo(db, userId);

  try {
    const preferences =
      (await notifier.getPreferences(userId)) ?? DEFAULT_PREFERENCES;
    return shown.map((category) => ({
      category,
      enabled: preferences[category],
    }));
  } catch (error) {
    logNotifierFailure(`load preferences for user ${userId}`, error);
    return null;
  }
}

export async function savePreferenceSwitch(
  db: Db,
  userId: number,
  category: NotificationCategory,
  enabled: boolean,
  notifier: Notifier
): Promise<"saved" | "not-shown" | "failed"> {
  if (!categoriesShownTo(db, userId).includes(category)) return "not-shown";

  try {
    const existing = await notifier.getPreferences(userId);
    const change = { [category]: enabled };
    await notifier.savePreferences(
      userId,
      existing ? change : { ...DEFAULT_PREFERENCES, ...change }
    );
    return "saved";
  } catch (error) {
    logNotifierFailure(`save preferences for user ${userId}`, error);
    return "failed";
  }
}
