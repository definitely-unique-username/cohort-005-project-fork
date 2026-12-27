import Knock, {
  buildUserTokenGrant,
  Grants,
  NotFoundError,
  signUserToken,
} from "@knocklabs/node";
import {
  notificationCategorySchema,
  notificationPreferencesSchema,
  type NotificationCategory,
  type NotificationKind,
  type NotificationPreferences,
} from "~/lib/notifications";
import type { Notifier } from "~/lib/notifier.server";

// ─── Knock ───
// The only server file that knows Knock: its SDK, its workflow keys and how a
// Notification is laid out in its trigger data. The browser's half is
// knock-notification-feed.ts, which reads that same layout back.

export type KnockConfig = {
  publicKey: string;
  secretKey: string;
  signingKey: string;
  feedChannelId: string;
};

const WORKFLOWS: Record<NotificationKind, string> = {
  "discussion-question": "discussion-question",
  "discussion-reply": "discussion-reply",
  "refund-request-received": "refund-request-received",
  "refund-request-approved": "refund-request-approved",
  "refund-request-declined": "refund-request-declined",
  "open-refund-request": "open-refund-request",
  "new-enrollment": "new-enrollment",
  "seat-claimed": "seat-claimed",
};

const CATEGORIES: Record<NotificationCategory, string> = {
  "refund-request-updates": "refund-request-updates",
  "open-refund-requests": "open-refund-requests",
  "seat-claims": "seat-claims",
  enrollments: "enrollments",
  "discussion-questions": "discussion-questions",
  "discussion-replies": "discussion-replies",
};

const PREFERENCE_SET = "default";

type PreferenceSet = Awaited<ReturnType<Knock["users"]["getPreferences"]>>;

/**
 * Null unless all six categories are set. Knock mixes the environment's default
 * preferences into everyone's, so finding one category doesn't show that the
 * person has preferences of their own. Cadence always writes all six at once.
 *
 * So adding a category, or setting all six in Knock's environment defaults,
 * needs another way to tell.
 */
function readPreferences(set: PreferenceSet): NotificationPreferences | null {
  const inFeed = notificationCategorySchema.options.map((category) => {
    const setting = set.categories?.[CATEGORIES[category]];
    return [
      category,
      typeof setting === "object"
        ? setting.channel_types?.in_app_feed
        : setting,
    ];
  });
  const parsed = notificationPreferencesSchema.safeParse(
    Object.fromEntries(inFeed)
  );
  return parsed.success ? parsed.data : null;
}

// Sending happens while someone waits for their page, so give up quickly.
const TIMEOUT_MS = 3_000;
const TOKEN_LIFETIME_SECONDS = 60 * 60;

export function knockNotifier(config: KnockConfig): Notifier {
  const knock = new Knock({
    apiKey: config.secretKey,
    timeout: TIMEOUT_MS,
    maxRetries: 0,
  });

  return {
    async send({ kind, url, data, recipientIds, sender, idempotencyKey }) {
      await knock.workflows.trigger(
        WORKFLOWS[kind],
        {
          // As objects, because Knock drops a send to a bare id it doesn't know.
          // This creates the person, and leaves what it knows of others alone.
          recipients: recipientIds.map((id) => ({ id: String(id) })),
          actor: sender && {
            id: String(sender.id),
            name: sender.name,
            avatar: sender.avatarUrl,
          },
          // Flat, because Knock's feed drops nested values.
          data: { ...data, kind, url },
        },
        { idempotencyKey }
      );
    },

    async archiveForComment(commentId) {
      // The bulk update rather than looking messages up first: Knock's message
      // list forgets them after 30 days, but the feed keeps them for ever.
      // Never send it without trigger_data, or it archives the whole channel.
      await knock.channels.bulk.updateMessageStatus(
        config.feedChannelId,
        "archive",
        { trigger_data: JSON.stringify({ commentId }) }
      );
    },

    async saveProfile({ id, name, email, avatarUrl }) {
      await knock.users.update(String(id), { name, email, avatar: avatarUrl });
    },

    async getPreferences(userId) {
      try {
        return readPreferences(
          await knock.users.getPreferences(String(userId), PREFERENCE_SET)
        );
      } catch (error) {
        // Knock hasn't heard of this person yet.
        if (error instanceof NotFoundError) return null;
        throw error;
      }
    },

    async savePreferences(userId, changes) {
      const categories: Record<
        string,
        { channel_types: { in_app_feed: boolean } }
      > = {};
      for (const category of notificationCategorySchema.options) {
        const enabled = changes[category];
        if (enabled === undefined) continue;
        categories[CATEGORIES[category]] = {
          channel_types: { in_app_feed: enabled },
        };
      }
      await knock.users.setPreferences(String(userId), PREFERENCE_SET, {
        // Knock replaces the whole set unless told to merge.
        __persistence_strategy__: "merge",
        categories,
      });
    },

    async issueFeedCredentials(userId) {
      // Limited to the person's own feed. Without explicit grants the token
      // could also rewrite their Knock profile and preferences.
      const token = await signUserToken(String(userId), {
        signingKey: config.signingKey,
        expiresInSeconds: TOKEN_LIFETIME_SECONDS,
        explicitGrants: true,
        grants: [
          buildUserTokenGrant({ type: "user", id: String(userId) }, [
            Grants.FeedRead,
            Grants.FeedUpdate,
          ]),
        ],
      });

      return {
        userId,
        publicKey: config.publicKey,
        feedId: config.feedChannelId,
        token,
      };
    },
  };
}
