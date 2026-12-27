import { z } from "zod";

// ─── Notifications ───
// What a Notification says, in Cadence's own terms. The server sends this shape
// and the browser gets it back, so both sides share it and neither knows which
// vendor carried it. See GLOSSARY.md for the language.

// The page a click opens. Only a path inside Cadence is allowed. Null means the
// Notification has nowhere to go.
const urlSchema = z
  .string()
  .regex(/^\/(?![/\\])/, "Must be a path inside Cadence")
  .nullable();

/** One entry per kind of Notification. Keep `data` flat: no nested objects. */
export const notificationContentSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("discussion-reply"),
    url: urlSchema,
    data: z.object({
      commentId: z.number().int(),
      lessonTitle: z.string(),
      snippet: z.string(),
    }),
  }),
  z.object({
    kind: z.literal("new-enrollment"),
    url: urlSchema,
    data: z.object({ courseTitle: z.string() }),
  }),
  z.object({
    kind: z.literal("seat-claimed"),
    url: urlSchema,
    data: z.object({
      courseTitle: z.string(),
      /** Left on that Team Licence, not the whole team. */
      unclaimedSeats: z.number().int(),
    }),
  }),
]);

export type NotificationContent = z.infer<typeof notificationContentSchema>;
export type NotificationKind = NotificationContent["kind"];

/** What each person can turn on or off. Every Notification is in one category. */
export const notificationPreferencesSchema = z.object({
  "refund-request-updates": z.boolean(),
  "open-refund-requests": z.boolean(),
  "seat-claims": z.boolean(),
  enrollments: z.boolean(),
  "discussion-questions": z.boolean(),
  "discussion-replies": z.boolean(),
});

export const notificationCategorySchema = notificationPreferencesSchema.keyof();

export type NotificationPreferences = z.infer<
  typeof notificationPreferencesSchema
>;
export type NotificationCategory = z.infer<typeof notificationCategorySchema>;

/** What the browser needs to open one person's Notification Feed. */
export const feedCredentialsSchema = z.object({
  userId: z.number().int(),
  publicKey: z.string(),
  feedId: z.string(),
  token: z.string(),
});

export type FeedCredentials = z.infer<typeof feedCredentialsSchema>;
