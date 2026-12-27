import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import { createFakeNotifier } from "~/test/fake-notifier";
import { syncAllUsers, syncUser } from "./user-sync.server";

const DEFAULTS = {
  "refund-request-updates": true,
  "open-refund-requests": true,
  "seat-claims": true,
  enrollments: false,
  "discussion-questions": true,
  "discussion-replies": true,
};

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

describe("syncing a user", () => {
  it("shares their name, email and avatar, and not their role", async () => {
    await syncUser(notifier, base.instructor);

    expect(notifier.profiles.get(base.instructor.id)).toEqual({
      id: base.instructor.id,
      name: "Test Instructor",
      email: "instructor@example.com",
      avatarUrl: null,
    });
  });

  it("turns everything on except Enrollments for someone new", async () => {
    await syncUser(notifier, base.instructor);

    expect(notifier.preferences.get(base.instructor.id)).toEqual(DEFAULTS);
  });

  it("leaves the preferences someone already has alone", async () => {
    const chosen = {
      ...DEFAULTS,
      enrollments: true,
      "discussion-replies": false,
    };
    await notifier.savePreferences(base.instructor.id, chosen);

    await syncUser(notifier, { ...base.instructor, name: "New Name" });

    expect(notifier.preferences.get(base.instructor.id)).toEqual(chosen);
    expect(notifier.profiles.get(base.instructor.id)?.name).toBe("New Name");
  });

  it("logs a failure instead of throwing", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const synced = await syncUser(
      createFakeNotifier(new Error("Vendor is down")),
      base.user
    );

    expect(synced).toBe(false);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("Vendor is down"));
  });
});

describe("syncing everyone", () => {
  it("syncs every user, and changes nothing when run again", async () => {
    expect(await syncAllUsers(db, notifier)).toEqual({ synced: 2, failed: 0 });
    await notifier.savePreferences(base.user.id, {
      "discussion-replies": false,
    });

    expect(await syncAllUsers(db, notifier)).toEqual({ synced: 2, failed: 0 });

    expect([...notifier.profiles.keys()]).toEqual([
      base.user.id,
      base.instructor.id,
    ]);
    expect(notifier.preferences.get(base.user.id)).toEqual({
      ...DEFAULTS,
      "discussion-replies": false,
    });
  });

  it("counts the users that couldn't be synced", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    expect(
      await syncAllUsers(db, createFakeNotifier(new Error("Vendor is down")))
    ).toEqual({ synced: 0, failed: 2 });
  });
});
