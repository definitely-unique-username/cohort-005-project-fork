import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import { createFakeNotifier } from "~/test/fake-notifier";
import * as schema from "~/db/schema";
import {
  buyForSelf,
  buyTeamLicence,
  claimSeat,
  isEnrolled,
} from "./enrollments.server";

type TestDb = ReturnType<typeof createTestDb>;

const NOW = new Date(2026, 9, 6, 12, 0, 0);

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;
let teamAdmin: typeof schema.users.$inferSelect;
let notifier: ReturnType<typeof createFakeNotifier>;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
  teamAdmin = addStudent("Tara");
  notifier = createFakeNotifier();
});

function addStudent(name: string) {
  return db
    .insert(schema.users)
    .values({
      name,
      email: `${name.toLowerCase()}@example.com`,
      role: schema.UserRole.Student,
    })
    .returning()
    .get();
}

function buy(userId: number) {
  return buyForSelf(db, userId, base.course.id, 7900, "GB", NOW, notifier);
}

function buySeats(quantity: number, country: string | null = "GB") {
  return buyTeamLicence(
    db,
    teamAdmin.id,
    base.course.id,
    7900 * quantity,
    country,
    quantity,
    NOW
  ).seats.map((seat) => seat.code);
}

function claim(code: string, userId = base.user.id, country = "GB") {
  return claimSeat(db, code, userId, country, NOW, notifier);
}

function seatWithCode(code: string) {
  return db
    .select()
    .from(schema.coupons)
    .where(eq(schema.coupons.code, code))
    .get();
}

function requestRefund(purchaseId: number) {
  db.insert(schema.refunds)
    .values({ purchaseId, reason: "Changed our minds" })
    .run();
}

function makeEnrollingFail() {
  db.run(
    sql`CREATE TRIGGER fail_enrollment BEFORE INSERT ON enrollments
        BEGIN SELECT RAISE(ABORT, 'disk is full'); END`
  );
}

describe("buying a course for yourself", () => {
  it("records the Purchase and enrolls the buyer", async () => {
    const enrollment = await buy(base.user.id);

    expect(enrollment).toMatchObject({
      userId: base.user.id,
      courseId: base.course.id,
      enrolledAt: NOW.toISOString(),
    });
    expect(db.select().from(schema.purchases).all()).toMatchObject([
      {
        userId: base.user.id,
        courseId: base.course.id,
        amountPaid: 7900,
        country: "GB",
        createdAt: NOW.toISOString(),
      },
    ]);
  });

  it("charges nothing when the buyer is already enrolled", async () => {
    await buy(base.user.id);

    expect(await buy(base.user.id)).toBeNull();
    expect(db.select().from(schema.purchases).all()).toHaveLength(1);
  });

  it("keeps no Purchase and sends nothing when enrolling fails", async () => {
    makeEnrollingFail();

    await expect(buy(base.user.id)).rejects.toThrow("disk is full");

    expect(db.select().from(schema.purchases).all()).toEqual([]);
    expect(notifier.sent).toEqual([]);
  });
});

describe("buying a Team Licence", () => {
  it("grants the Seats without enrolling the Team Admin", () => {
    const codes = buySeats(3);

    expect(new Set(codes).size).toBe(3);
    expect(isEnrolled(db, teamAdmin.id, base.course.id)).toBe(false);
  });

  it("puts a second Team Licence on the same team", () => {
    const [first] = buySeats(1);
    const [second] = buySeats(1);

    expect(seatWithCode(second)?.teamId).toBe(seatWithCode(first)?.teamId);
    expect(seatWithCode(second)?.purchaseId).not.toBe(
      seatWithCode(first)?.purchaseId
    );
  });

  it("keeps nothing when a Seat can't be created", () => {
    db.run(
      sql`CREATE TRIGGER fail_seat BEFORE INSERT ON coupons
          BEGIN SELECT RAISE(ABORT, 'disk is full'); END`
    );

    expect(() => buySeats(2)).toThrow("disk is full");

    expect(db.select().from(schema.purchases).all()).toEqual([]);
    expect(db.select().from(schema.teams).all()).toEqual([]);
  });
});

describe("claiming a Seat", () => {
  it("enrolls the Student and marks the Seat as theirs", async () => {
    const [code] = buySeats(1);

    expect(await claim(code)).toMatchObject({
      ok: true,
      enrollment: {
        userId: base.user.id,
        courseId: base.course.id,
        enrolledAt: NOW.toISOString(),
      },
    });
    expect(seatWithCode(code)).toMatchObject({
      redeemedByUserId: base.user.id,
      redeemedAt: NOW.toISOString(),
    });
  });

  it("rejects a code that doesn't exist", async () => {
    expect(await claim("nope")).toEqual({
      ok: false,
      error: "Coupon not found",
    });
  });

  it("rejects a Claimed Seat", async () => {
    const [code] = buySeats(1);
    await claim(code);

    expect(await claim(code, addStudent("Olive").id)).toEqual({
      ok: false,
      error: "Coupon has already been redeemed",
    });
  });

  it("rejects a Seat on hold for an Open Refund Request", async () => {
    const [code] = buySeats(1);
    requestRefund(seatWithCode(code)?.purchaseId ?? 0);

    expect(await claim(code)).toEqual({
      ok: false,
      error:
        "This seat can't be claimed right now. Ask the person who shared it with you.",
    });
  });

  it("rejects a refunded Seat", async () => {
    const [code] = buySeats(1);
    db.update(schema.coupons).set({ refundedAt: NOW.toISOString() }).run();

    expect(await claim(code)).toEqual({
      ok: false,
      error:
        "This seat is no longer available. Ask the person who shared it with you.",
    });
  });

  it("rejects a Student who is already enrolled, leaving the Seat unclaimed", async () => {
    const [code] = buySeats(1);
    await buy(base.user.id);
    notifier.sent.length = 0;

    expect(await claim(code)).toEqual({
      ok: false,
      error: "You are already enrolled in this course",
    });
    expect(seatWithCode(code)?.redeemedAt).toBeNull();
    expect(notifier.sent).toEqual([]);
  });

  it("rejects a Student in another country than the buyer", async () => {
    const [code] = buySeats(1, "IN");

    expect(await claim(code, base.user.id, "GB")).toEqual({
      ok: false,
      error:
        "This coupon can only be redeemed from the same country as the purchaser",
    });
  });

  it("accepts any country when the buyer's is unknown", async () => {
    const [code] = buySeats(1, null);

    expect(await claim(code, base.user.id, "")).toMatchObject({ ok: true });
  });

  it("leaves the Seat unclaimed and sends nothing when enrolling fails", async () => {
    const [code] = buySeats(1);
    makeEnrollingFail();

    await expect(claim(code)).rejects.toThrow("disk is full");

    expect(seatWithCode(code)).toMatchObject({
      redeemedByUserId: null,
      redeemedAt: null,
    });
    expect(notifier.sent).toEqual([]);
  });
});

function sentOfKind(kind: "new-enrollment" | "seat-claimed") {
  return notifier.sent.filter((sent) => sent.kind === kind);
}

describe("New Enrollment Notifications", () => {
  it("tells the Instructor who enrolled and on which course", async () => {
    const enrollment = await buy(base.user.id);

    expect(notifier.sent).toEqual([
      {
        kind: "new-enrollment",
        recipientIds: [base.instructor.id],
        sender: { id: base.user.id, name: "Test User", avatarUrl: null },
        idempotencyKey: `new-enrollment:${enrollment?.id}`,
        url: `/instructor/${base.course.id}/students`,
        data: { courseTitle: "Test Course" },
      },
    ]);
  });

  it("covers a Claimed Seat", async () => {
    const [code] = buySeats(1);
    await claim(code);

    expect(sentOfKind("new-enrollment")).toMatchObject([
      {
        recipientIds: [base.instructor.id],
        sender: { id: base.user.id },
        url: `/instructor/${base.course.id}/students`,
      },
    ]);
  });

  it("covers a Lapsed Student enrolling again, as a separate event", async () => {
    await buy(base.user.id);
    db.delete(schema.enrollments).run();
    await buy(base.user.id);

    const keys = sentOfKind("new-enrollment").map((n) => n.idempotencyKey);
    expect(new Set(keys).size).toBe(2);
  });

  it("sends nothing when an Instructor enrolls on their own course", async () => {
    await buy(base.instructor.id);

    expect(notifier.sent).toEqual([]);
  });

  it("sends nothing when the buyer is already enrolled", async () => {
    await buy(base.user.id);
    await buy(base.user.id);

    expect(notifier.sent).toHaveLength(1);
  });

  it("keeps the Purchase and logs when sending fails", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    notifier = createFakeNotifier(new Error("vendor is down"));

    expect(await buy(base.user.id)).not.toBeNull();

    expect(isEnrolled(db, base.user.id, base.course.id)).toBe(true);
    expect(db.select().from(schema.purchases).all()).toHaveLength(1);
    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining("vendor is down")
    );
    logged.mockRestore();
  });
});

describe("Seat claimed Notifications", () => {
  it("tells the Team Admin who claimed it, the course and the Unclaimed Seats left", async () => {
    const [code] = buySeats(3);
    await claim(code);

    expect(sentOfKind("seat-claimed")).toEqual([
      {
        kind: "seat-claimed",
        recipientIds: [teamAdmin.id],
        sender: { id: base.user.id, name: "Test User", avatarUrl: null },
        idempotencyKey: `seat-claimed:${seatWithCode(code)?.id}`,
        url: "/team",
        data: { courseTitle: "Test Course", unclaimedSeats: 2 },
      },
    ]);
  });

  it("counts only the Team Licence the Seat is on, down to none", async () => {
    buySeats(5);
    const [first, second] = buySeats(2);
    await claim(first);
    await claim(second, addStudent("Olive").id);

    expect(sentOfKind("seat-claimed")).toMatchObject([
      { data: { unclaimedSeats: 1 } },
      { data: { unclaimedSeats: 0 } },
    ]);
  });

  it("goes to the buyer of that Team Licence, not another admin of the team", async () => {
    const [code] = buySeats(1);
    db.insert(schema.teamMembers)
      .values({
        teamId: seatWithCode(code)?.teamId ?? 0,
        userId: addStudent("Otto").id,
        role: schema.TeamMemberRole.Admin,
      })
      .run();
    await claim(code);

    expect(sentOfKind("seat-claimed")).toMatchObject([
      { recipientIds: [teamAdmin.id] },
    ]);
  });

  it("tells only the Instructor when a Team Admin claims their own Seat", async () => {
    const [code] = buySeats(1);
    await claim(code, teamAdmin.id);

    expect(notifier.sent).toMatchObject([
      { kind: "new-enrollment", recipientIds: [base.instructor.id] },
    ]);
  });

  it("tells only the Team Admin when the Instructor claims a Seat on their own course", async () => {
    const [code] = buySeats(1);
    await claim(code, base.instructor.id);

    expect(notifier.sent).toMatchObject([
      { kind: "seat-claimed", recipientIds: [teamAdmin.id] },
    ]);
  });

  it("keeps the claim and logs when sending fails", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    notifier = createFakeNotifier(new Error("vendor is down"));
    const [code] = buySeats(1);

    expect(await claim(code)).toMatchObject({ ok: true });

    expect(seatWithCode(code)?.redeemedByUserId).toBe(base.user.id);
    expect(isEnrolled(db, base.user.id, base.course.id)).toBe(true);
    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining("vendor is down")
    );
    logged.mockRestore();
  });
});
