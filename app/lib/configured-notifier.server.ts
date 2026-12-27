import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { knockNotifier } from "~/lib/knock-notifier.server";
import { loggingNotifier, type Notifier } from "~/lib/notifier.server";

// ─── Choosing the Notifier ───
// Knock when all four of its variables are set, otherwise one that only logs,
// so Cadence runs without a Knock account.

let configured: Notifier | undefined;

/** The Notifier for this process. Chosen on first use, not on import. */
export function getNotifier(): Notifier {
  configured ??= connectToKnock() ?? loggingNotifier();
  return configured;
}

/** Null, with a warning naming what's missing, when Knock isn't configured. */
export function connectToKnock(): Notifier | null {
  const env = { ...readDotEnv(), ...process.env };
  const {
    KNOCK_PUBLIC_API_KEY: publicKey,
    KNOCK_SECRET_API_KEY: secretKey,
    KNOCK_SIGNING_KEY: signingKey,
    KNOCK_FEED_CHANNEL_ID: feedChannelId,
  } = env;

  if (publicKey && secretKey && signingKey && feedChannelId) {
    return knockNotifier({ publicKey, secretKey, signingKey, feedChannelId });
  }

  const missing = [
    "KNOCK_PUBLIC_API_KEY",
    "KNOCK_SECRET_API_KEY",
    "KNOCK_SIGNING_KEY",
    "KNOCK_FEED_CHANNEL_ID",
  ].filter((name) => !env[name]);
  console.warn(
    `[notifications] Not connected to Knock. Missing: ${missing.join(", ")}`
  );
  return null;
}

// Vite doesn't put .env on process.env. Read it here rather than loading it, so
// other variables in the file don't switch on real services such as email.
function readDotEnv(): NodeJS.Dict<string> {
  const isLocal =
    process.env.NODE_ENV !== "production" && process.env.NODE_ENV !== "test";
  if (!isLocal || !existsSync(".env")) return {};
  return parseEnv(readFileSync(".env", "utf8"));
}
