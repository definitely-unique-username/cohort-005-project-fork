import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import { createFakeNotifier } from "~/test/fake-notifier";
import * as schema from "~/db/schema";
import {
  loadPreferenceSwitches,
  savePreferenceSwitch,
} from "./notification-preferences.server";

let db: ReturnType<typeof createTestDb>;
let base: ReturnType<typeof seedBaseData>;
let notifier: ReturnType<typeof createFakeNotifier>;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
  notifier = createFakeNotifier();
});

afterEach(() => {
  vi.restoreAllMocks();
});

const DEFAULTS = {
  "refund-request-updates": true,
  "open-refund-requests": true,
  "seat-claims": true,
  enrollments: false,
  "discussion-questions": true,
  "discussion-replies": true,
};

function addPlatformAdmin() {
  return db
    .insert(schema.users)
    .values({
      name: "Test Admin",
      email: "admin@example.com",
      role: schema.UserRole.Admin,
    })
    .returning()
    .get();
}

function addPurchase(userId: number) {
  return db
    .insert(schema.purchases)
    .values({ userId, courseId: base.course.id, amountPaid: 4900 })
    .returning()
    .get();
}

function addTeamLicence(userId: number) {
  const purchase = addPurchase(userId);
  const team = db.insert(schema.teams).values({}).returning().get();
  db.insert(schema.coupons)
    .values({
      teamId: team.id,
      courseId: base.course.id,
      code: "seat-1",
      purchaseId: purchase.id,
    })
    .run();
}

function changeRole(userId: number, role: schema.UserRole) {
  db.update(schema.users)
    .set({ role })
    .where(eq(schema.users.id, userId))
    .run();
}

async function shownTo(userId: number) {
  const switches = await loadPreferenceSwitches(db, userId, notifier);
  return switches?.map(({ category }) => category);
}

describe("which switches a person sees", () => {
  it("shows a Student with no Purchases only Discussion Replies", async () => {
    expect(await shownTo(base.user.id)).toEqual(["discussion-replies"]);
  });

  it("adds Refund Request updates after a first Purchase", async () => {
    addPurchase(base.user.id);

    expect(await shownTo(base.user.id)).toEqual([
      "refund-request-updates",
      "discussion-replies",
    ]);
  });

  it("adds Seat claims for the buyer of a Team Licence", async () => {
    addTeamLicence(base.user.id);

    expect(await shownTo(base.user.id)).toEqual([
      "refund-request-updates",
      "seat-claims",
      "discussion-replies",
    ]);
  });

  it("ignores other people's Purchases and Team Licences", async () => {
    addTeamLicence(base.instructor.id);

    expect(await shownTo(base.user.id)).toEqual(["discussion-replies"]);
  });

  it("shows an Instructor Enrollments and Discussion Questions", async () => {
    expect(await shownTo(base.instructor.id)).toEqual([
      "enrollments",
      "discussion-questions",
      "discussion-replies",
    ]);
  });

  it("keeps an Instructor's switches for a course owner whose role changed", async () => {
    changeRole(base.instructor.id, schema.UserRole.Student);

    expect(await shownTo(base.instructor.id)).toEqual([
      "enrollments",
      "discussion-questions",
      "discussion-replies",
    ]);
  });

  it("shows a Platform Admin Open Refund Requests", async () => {
    expect(await shownTo(addPlatformAdmin().id)).toEqual([
      "open-refund-requests",
      "discussion-replies",
    ]);
  });
});

describe("loading the switches", () => {
  it("shows the defaults to someone with no preferences yet", async () => {
    expect(
      await loadPreferenceSwitches(db, base.instructor.id, notifier)
    ).toEqual([
      { category: "enrollments", enabled: false },
      { category: "discussion-questions", enabled: true },
      { category: "discussion-replies", enabled: true },
    ]);
  });

  it("shows what the person chose", async () => {
    await notifier.savePreferences(base.user.id, {
      ...DEFAULTS,
      "discussion-replies": false,
    });

    expect(await loadPreferenceSwitches(db, base.user.id, notifier)).toEqual([
      { category: "discussion-replies", enabled: false },
    ]);
  });

  it("gives null, not an error, when preferences can't be loaded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = createFakeNotifier(new Error("Vendor is down"));

    expect(await loadPreferenceSwitches(db, base.user.id, failing)).toBeNull();
  });
});

describe("saving a switch", () => {
  it("changes that category and keeps the others", async () => {
    await notifier.savePreferences(base.instructor.id, {
      ...DEFAULTS,
      enrollments: true,
    });

    const result = await savePreferenceSwitch(
      db,
      base.instructor.id,
      "discussion-questions",
      false,
      notifier
    );

    expect(result).toBe("saved");
    expect(notifier.preferences.get(base.instructor.id)).toEqual({
      ...DEFAULTS,
      enrollments: true,
      "discussion-questions": false,
    });
  });

  it("merges the change into the defaults for someone with none", async () => {
    await savePreferenceSwitch(
      db,
      base.instructor.id,
      "discussion-replies",
      false,
      notifier
    );

    expect(notifier.preferences.get(base.instructor.id)).toEqual({
      ...DEFAULTS,
      "discussion-replies": false,
    });
  });

  it("lets a course owner whose role changed mute Discussion Questions", async () => {
    changeRole(base.instructor.id, schema.UserRole.Admin);

    const result = await savePreferenceSwitch(
      db,
      base.instructor.id,
      "discussion-questions",
      false,
      notifier
    );

    expect(result).toBe("saved");
    expect(notifier.preferences.get(base.instructor.id)).toEqual({
      ...DEFAULTS,
      "discussion-questions": false,
    });
  });

  it("rejects a category that isn't shown to the person", async () => {
    const result = await savePreferenceSwitch(
      db,
      base.user.id,
      "enrollments",
      true,
      notifier
    );

    expect(result).toBe("not-shown");
    expect(notifier.preferences.size).toBe(0);
  });

  it("reports a failed save", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await savePreferenceSwitch(
      db,
      base.user.id,
      "discussion-replies",
      false,
      createFakeNotifier(new Error("Vendor is down"))
    );

    expect(result).toBe("failed");
  });
});
