import crypto from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import {
  coupons,
  courses,
  enrollments,
  purchases,
  teamMembers,
  teams,
  users,
  TeamMemberRole,
} from "~/db/schema";
import {
  sendNotification,
  type Notification,
  type Notifier,
} from "~/lib/notifier.server";
import {
  getSeatAvailability,
  type Db,
  type Queryable,
} from "~/lib/refunds.server";

// ─── Enrollments ───
// The ways onto a course: an Individual Purchase, or claiming a Seat on a Team
// Licence. Buying the Team Licence is here too, though it enrolls nobody.
//
// Each one's checks and writes run in a single transaction, and Notifications
// are sent only once it has committed.
//
// Every function takes the database first, so tests can hand in an in-memory
// one. Uses positional parameters (project convention).

type Enrollment = typeof enrollments.$inferSelect;
type Seat = typeof coupons.$inferSelect;

export function isEnrolled(db: Queryable, userId: number, courseId: number) {
  const existing = db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(
      and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId))
    )
    .get();
  return existing !== undefined;
}

function enroll(db: Queryable, userId: number, courseId: number, now: Date) {
  return db
    .insert(enrollments)
    .values({ userId, courseId, enrolledAt: now.toISOString() })
    .returning()
    .get();
}

// ─── Notifications ───
// Built inside the transaction, so they describe what it wrote, and sent after.

function describeEnrollment(db: Queryable, enrollment: Enrollment) {
  const student = db
    .select({ id: users.id, name: users.name, avatarUrl: users.avatarUrl })
    .from(users)
    .where(eq(users.id, enrollment.userId))
    .get();
  const course = db
    .select()
    .from(courses)
    .where(eq(courses.id, enrollment.courseId))
    .get();
  return student && course ? { student, course } : null;
}

function newEnrollmentNotifications(
  db: Queryable,
  enrollment: Enrollment
): Notification[] {
  const found = describeEnrollment(db, enrollment);
  if (!found) return [];
  const { student, course } = found;
  if (course.instructorId === student.id) return [];

  return [
    {
      kind: "new-enrollment",
      recipientIds: [course.instructorId],
      sender: student,
      // Not the Student and course: a Lapsed Student enrolling again is a new
      // event.
      idempotencyKey: `new-enrollment:${enrollment.id}`,
      url: `/instructor/${course.id}/students`,
      data: { courseTitle: course.title },
    },
  ];
}

function seatClaimedNotifications(
  db: Queryable,
  seat: Seat,
  teamAdminId: number,
  enrollment: Enrollment
): Notification[] {
  const found = describeEnrollment(db, enrollment);
  if (!found) return [];
  const { student, course } = found;
  if (teamAdminId === student.id) return [];

  const unclaimed = db
    .select({ id: coupons.id })
    .from(coupons)
    .where(
      and(
        eq(coupons.purchaseId, seat.purchaseId),
        isNull(coupons.redeemedAt),
        isNull(coupons.refundedAt)
      )
    )
    .all();

  return [
    {
      kind: "seat-claimed",
      recipientIds: [teamAdminId],
      sender: student,
      idempotencyKey: `seat-claimed:${seat.id}`,
      url: "/team",
      data: { courseTitle: course.title, unclaimedSeats: unclaimed.length },
    },
  ];
}

// At once, so a slow vendor holds the person up for one timeout, not several.
async function sendAll(notifier: Notifier, notifications: Notification[]) {
  await Promise.all(
    notifications.map((notification) =>
      sendNotification(notifier, notification)
    )
  );
}

// ─── Purchases ───

function createPurchase(
  db: Queryable,
  userId: number,
  courseId: number,
  amountPaid: number,
  country: string | null,
  now: Date
) {
  return db
    .insert(purchases)
    .values({
      userId,
      courseId,
      amountPaid,
      country,
      createdAt: now.toISOString(),
    })
    .returning()
    .get();
}

/** An Individual Purchase. Null, with nothing bought, when already enrolled. */
export async function buyForSelf(
  db: Db,
  userId: number,
  courseId: number,
  amountPaid: number,
  country: string | null,
  now: Date,
  notifier: Notifier
): Promise<Enrollment | null> {
  const bought = db.transaction((tx) => {
    if (isEnrolled(tx, userId, courseId)) return null;
    createPurchase(tx, userId, courseId, amountPaid, country, now);
    const enrollment = enroll(tx, userId, courseId, now);
    return {
      enrollment,
      notifications: newEnrollmentNotifications(tx, enrollment),
    };
  });
  if (!bought) return null;

  await sendAll(notifier, bought.notifications);
  return bought.enrollment;
}

function getOrCreateTeam(db: Queryable, userId: number, now: Date) {
  const membership = db
    .select({ teamId: teamMembers.teamId })
    .from(teamMembers)
    .where(
      and(
        eq(teamMembers.userId, userId),
        eq(teamMembers.role, TeamMemberRole.Admin)
      )
    )
    .get();
  if (membership) return membership.teamId;

  const createdAt = now.toISOString();
  const team = db.insert(teams).values({ createdAt }).returning().get();
  db.insert(teamMembers)
    .values({ teamId: team.id, userId, role: TeamMemberRole.Admin, createdAt })
    .run();
  return team.id;
}

/** Grants Seats, not an Enrollment, so there is nobody to notify. */
export function buyTeamLicence(
  db: Db,
  userId: number,
  courseId: number,
  amountPaid: number,
  country: string | null,
  quantity: number,
  now: Date
) {
  return db.transaction((tx) => {
    const purchase = createPurchase(
      tx,
      userId,
      courseId,
      amountPaid,
      country,
      now
    );
    const teamId = getOrCreateTeam(tx, userId, now);
    const seats = Array.from({ length: quantity }, () =>
      tx
        .insert(coupons)
        .values({
          teamId,
          courseId,
          code: crypto.randomBytes(12).toString("base64url"),
          purchaseId: purchase.id,
          createdAt: now.toISOString(),
        })
        .returning()
        .get()
    );
    return { purchase, seats };
  });
}

// ─── Seats ───

export const SEAT_ON_HOLD =
  "This seat can't be claimed right now. Ask the person who shared it with you.";
export const SEAT_REFUNDED =
  "This seat is no longer available. Ask the person who shared it with you.";

export type ClaimResult =
  | { ok: true; enrollment: Enrollment }
  | { ok: false; error: string };

export function getSeatByCode(db: Queryable, code: string) {
  return db.select().from(coupons).where(eq(coupons.code, code)).get();
}

export async function claimSeat(
  db: Db,
  code: string,
  userId: number,
  /** Empty when it isn't known. */
  userCountry: string,
  now: Date,
  notifier: Notifier
): Promise<ClaimResult> {
  const notifications: Notification[] = [];
  const result = db.transaction((tx): ClaimResult => {
    const seat = getSeatByCode(tx, code);
    if (!seat) {
      return { ok: false, error: "Coupon not found" };
    }
    if (seat.redeemedByUserId !== null) {
      return { ok: false, error: "Coupon has already been redeemed" };
    }

    const availability = getSeatAvailability(tx, seat);
    if (availability === "on_hold") {
      return { ok: false, error: SEAT_ON_HOLD };
    }
    if (availability === "refunded") {
      return { ok: false, error: SEAT_REFUNDED };
    }

    if (isEnrolled(tx, userId, seat.courseId)) {
      return { ok: false, error: "You are already enrolled in this course" };
    }

    const purchase = tx
      .select()
      .from(purchases)
      .where(eq(purchases.id, seat.purchaseId))
      .get();
    if (!purchase) throw new Error(`Seat ${seat.id} has no Purchase`);
    if (purchase.country && purchase.country !== userCountry) {
      return {
        ok: false,
        error:
          "This coupon can only be redeemed from the same country as the purchaser",
      };
    }

    tx.update(coupons)
      .set({ redeemedByUserId: userId, redeemedAt: now.toISOString() })
      .where(eq(coupons.id, seat.id))
      .run();
    const enrollment = enroll(tx, userId, seat.courseId, now);
    notifications.push(
      ...seatClaimedNotifications(tx, seat, purchase.userId, enrollment),
      ...newEnrollmentNotifications(tx, enrollment)
    );
    return { ok: true, enrollment };
  });

  await sendAll(notifier, notifications);
  return result;
}
