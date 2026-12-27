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
  const missing: string[] = [];
  function read(name: string) {
    const value = env[name];
    if (!value) missing.push(name);
    return value ?? "";
  }

  const config = {
    publicKey: read("KNOCK_PUBLIC_API_KEY"),
    secretKey: read("KNOCK_SECRET_API_KEY"),
    signingKey: read("KNOCK_SIGNING_KEY"),
    feedChannelId: read("KNOCK_FEED_CHANNEL_ID"),
  };
  if (missing.length === 0) return knockNotifier(config);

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
