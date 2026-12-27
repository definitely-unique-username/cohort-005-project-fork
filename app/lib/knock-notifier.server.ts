import Knock, {
  buildUserTokenGrant,
  Grants,
  signUserToken,
} from "@knocklabs/node";
import type { NotificationKind } from "~/lib/notifications";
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
};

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
          recipients: recipientIds.map(String),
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
