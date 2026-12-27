// The parts of Knock setup that have an API, runnable without prompts:
//
//   npm run knock -- workflows --env development --env-file .env [--dry-run]
//   npm run knock -- check     --env development --env-file .env
//
// `scripts/setup-knock.sh` walks a person through the rest and calls this.
// Without --env-file, the KNOCK_* values come from the environment.
// Never print a key: messages name variables, not their values.

import { randomUUID, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseArgs, parseEnv } from "node:util";
import { z } from "zod";
import { CATALOGUE, workflowBody } from "./catalogue";
import {
  knockWorkflowSchema,
  planWorkflow,
  readSigningKey,
  type KnockWorkflow,
} from "./plan";

const MANAGEMENT_API = "https://control.knock.app/v1";
const API = "https://api.knock.app/v1";
const DEVELOPMENT = "development";

const USAGE = `Usage: npm run knock -- <command> --env <slug> [--env-file <path>]

  categories      Add missing preference categories. They belong to the whole
                  Knock account, not to one environment.
                    --dry-run  only print what's missing
                    --yes      required to add them
  workflows       Create or update the eight workflows and commit them.
                  Outside Development it promotes them instead.
                    --dry-run  only print what would change
                    --yes      required outside Development
  check           Check the keys, security mode and workflows, then trigger
                  each workflow for a throwaway user, which is deleted.
                    --yes      required outside Development
  verify <what>   Check one thing: service-token, public-key, secret-key,
                  feed-channel, signing-key or enhanced-security
  feed-channel    Print the id of the in-app feed channel
  api-key <type>  Write the environment's public or secret key to a pipe`;

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    env: { type: "string" },
    "env-file": { type: "string" },
    "dry-run": { type: "boolean", default: false },
    yes: { type: "boolean", default: false },
  },
});

class SetupError extends Error {}

const ENV = flags.env ?? "";
const settings: Record<string, string | undefined> = flags["env-file"]
  ? parseEnv(readFileSync(flags["env-file"], "utf8"))
  : process.env;

function setting(name: string): string {
  const value = settings[name];
  if (!value) throw new SetupError(`${name} is missing`);
  return value;
}

function ok(message: string) {
  console.log(`  ✓ ${message}`);
}

function requireYes(action: string) {
  if (ENV !== DEVELOPMENT && !flags.yes) {
    throw new SetupError(`${action} in ${ENV} needs --yes`);
  }
}

// ── HTTP ────────────────────────────────────────────────────────────────

type RequestOptions = {
  method?: string;
  token: string;
  body?: unknown;
  headers?: Record<string, string>;
};

const errorSchema = z.object({
  code: z.string().optional(),
  message: z.string().optional(),
  errors: z
    .array(z.object({ field: z.string().nullish(), message: z.string() }))
    .optional(),
});

async function request(
  url: string,
  { method = "GET", token, body, headers }: RequestOptions
): Promise<{ status: number; body: unknown }> {
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    // Not JSON. The status is enough to report.
  }
  return { status: response.status, body: parsed };
}

function describeFailure(result: { status: number; body: unknown }): string {
  const error = errorSchema.safeParse(result.body);
  const { code, message, errors } = error.success ? error.data : {};
  const details = errors?.map((e) => `${e.field ?? "?"}: ${e.message}`) ?? [];
  return [`HTTP ${result.status}`, code, message, ...details]
    .filter(Boolean)
    .join(" · ");
}

async function requestOk(url: string, options: RequestOptions) {
  const result = await request(url, options);
  if (result.status < 200 || result.status > 299) {
    const { pathname } = new URL(url);
    throw new SetupError(
      `${options.method ?? "GET"} ${pathname}: ${describeFailure(result)}`
    );
  }
  return result.body;
}

function manage(
  path: string,
  query: Record<string, string> = {},
  options: Omit<RequestOptions, "token"> = {}
) {
  const search = new URLSearchParams(query).toString();
  return requestOk(`${MANAGEMENT_API}${path}${search && `?${search}`}`, {
    ...options,
    token: setting("KNOCK_SERVICE_TOKEN"),
  });
}

async function listAll<T extends z.ZodTypeAny>(
  path: string,
  query: Record<string, string>,
  entry: T
): Promise<z.output<T>[]> {
  const page = z.object({
    entries: z.array(entry),
    // The category list isn't paged.
    page_info: z.object({ after: z.string().nullish() }).optional(),
  });
  const entries: z.output<T>[] = [];
  let after: string | null | undefined;
  do {
    const body = await manage(path, after ? { ...query, after } : query);
    const parsed = page.parse(body);
    entries.push(...parsed.entries);
    after = parsed.page_info?.after;
  } while (after);
  return entries;
}

// ── Account state ───────────────────────────────────────────────────────

/** Fails when the environment doesn't exist. Returns the one before it. */
async function previousEnvironment(): Promise<string | undefined> {
  const environments = await listAll(
    "/environments",
    {},
    z.object({ slug: z.string(), order: z.number() })
  );
  const slugs = environments
    .sort((a, b) => a.order - b.order)
    .map((environment) => environment.slug);
  const index = slugs.indexOf(ENV);
  if (index === -1) {
    throw new SetupError(
      `Knock has no environment "${ENV}". It has: ${slugs.join(", ")}`
    );
  }
  return slugs[index - 1];
}

async function feedChannels() {
  const channels = await listAll(
    "/channels",
    {},
    z.object({
      id: z.string(),
      key: z.string(),
      name: z.string(),
      type: z.string(),
    })
  );
  return channels.filter((channel) => channel.type === "in_app_feed");
}

async function configuredChannel() {
  const id = setting("KNOCK_FEED_CHANNEL_ID");
  const channel = (await feedChannels()).find((c) => c.id === id);
  if (!channel) {
    throw new SetupError(
      "KNOCK_FEED_CHANNEL_ID isn't an in-app feed channel in this account"
    );
  }
  return channel;
}

async function workflowsIn(environment: string, committedOnly: boolean) {
  const workflows = await listAll(
    "/workflows",
    { environment, hide_uncommitted_changes: String(committedOnly) },
    knockWorkflowSchema
  );
  return new Map(workflows.map((workflow) => [workflow.key, workflow]));
}

async function plansFor(environment: string) {
  const { key: channelKey } = await configuredChannel();
  const latest = await workflowsIn(environment, false);
  const committed = await workflowsIn(environment, true);
  const plans = CATALOGUE.map((desired) => ({
    desired,
    existing: latest.get(desired.key),
    reasons: planWorkflow({
      desired,
      channelKey,
      latest: latest.get(desired.key),
      committed: committed.get(desired.key),
    }),
  }));
  return { plans, channelKey, committed };
}

// ── categories ──────────────────────────────────────────────────────────

async function missingCategories(): Promise<string[]> {
  const existing = await listAll(
    "/preference_categories",
    {},
    z.object({ name: z.string() })
  );
  const names = new Set(existing.map(({ name }) => name));
  const needed = new Set(CATALOGUE.map(({ category }) => category));
  return [...needed].filter((name) => !names.has(name));
}

async function setUpCategories() {
  const missing = await missingCategories();
  if (missing.length === 0) return ok("all six preference categories exist");
  console.log(`  • missing preference categories: ${missing.join(", ")}`);
  if (flags["dry-run"]) return;
  if (!flags.yes) {
    throw new SetupError("adding categories to the Knock account needs --yes");
  }
  for (const name of missing) {
    await manage(`/preference_categories/${name}`, {}, { method: "PUT" });
    ok(`category ${name} added`);
  }
}

// ── workflows ───────────────────────────────────────────────────────────

async function setUpWorkflows() {
  const source = await previousEnvironment();
  const { plans, channelKey } = await plansFor(ENV);
  const pending = plans.filter((plan) => plan.reasons.length > 0);
  for (const { desired, reasons } of plans) {
    if (reasons.length === 0) ok(`${desired.key} is ready`);
    else console.log(`  • ${desired.key}: ${reasons.join("; ")}`);
  }
  if (flags["dry-run"] || pending.length === 0) return;
  requireYes("changing workflows");

  if (ENV === DEVELOPMENT) {
    // Knock refuses a workflow whose category isn't in the account's list.
    const missing = await missingCategories();
    for (const { desired, existing } of pending) {
      if (missing.includes(desired.category)) {
        console.log(
          `  • ${desired.key} skipped: no ${desired.category} category`
        );
        continue;
      }
      // Commits this workflow only, never the account's other changes.
      await manage(
        `/workflows/${desired.key}`,
        {
          environment: ENV,
          commit: "true",
          commit_message: "Set up Cadence Notifications",
        },
        {
          method: "PUT",
          body: { workflow: workflowBody(desired, channelKey, existing) },
        }
      );
      ok(`${desired.key} written and committed`);
    }
  } else {
    if (!source) throw new SetupError(`nothing comes before ${ENV} in Knock`);
    const notReady = (await plansFor(source)).plans.filter(
      (plan) => plan.reasons.length > 0
    );
    if (notReady.length > 0) {
      const keys = notReady.map((plan) => plan.desired.key).join(", ");
      throw new SetupError(`set these up in ${source} first: ${keys}`);
    }
    for (const { desired } of pending) {
      await manage(
        "/commits/promote",
        {
          to_environment: ENV,
          resource_type: "workflow",
          resource_id: desired.key,
        },
        { method: "PUT" }
      );
      ok(`${desired.key} promoted from ${source}`);
    }
  }

  const missing = await missingCategories();
  if (missing.length > 0) {
    throw new SetupError(
      `run the categories command first, these are missing: ${missing.join(", ")}`
    );
  }
  const left = (await plansFor(ENV)).plans.filter((p) => p.reasons.length > 0);
  if (left.length > 0) {
    throw new SetupError(
      `still not ready: ${left
        .map((p) => `${p.desired.key} (${p.reasons.join("; ")})`)
        .join(", ")}`
    );
  }
}

// ── verify ──────────────────────────────────────────────────────────────

function verifyKeyShape(name: string, prefix: "pk_" | "sk_") {
  const value = setting(name);
  if (!value.startsWith(prefix)) {
    throw new SetupError(`${name} should start with ${prefix}`);
  }
  const isTestKey = value.startsWith(`${prefix}test_`);
  if (ENV === DEVELOPMENT && !isTestKey) {
    throw new SetupError(`${name} isn't a Development key`);
  }
  if (ENV === "production" && isTestKey) {
    throw new SetupError(`${name} is a test key, not a Production one`);
  }
  return value;
}

function feedUrl(userId: string) {
  const channelId = setting("KNOCK_FEED_CHANNEL_ID");
  return `${API}/users/${userId}/feeds/${channelId}`;
}

function userToken(userId: string): string {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = [
    encode({ alg: "RS256", typ: "JWT" }),
    encode({ sub: userId, iat: now, exp: now + 300 }),
  ].join(".");
  const key = readSigningKey(setting("KNOCK_SIGNING_KEY"));
  const signature = sign("RSA-SHA256", Buffer.from(unsigned), key);
  return `${unsigned}.${signature.toString("base64url")}`;
}

// Reads only, so this id never becomes a Knock user.
const NOBODY = "cadence-setup-nobody";

const VERIFICATIONS: Record<string, () => Promise<string>> = {
  "service-token": async () => {
    await previousEnvironment();
    await workflowsIn(ENV, true);
    return `KNOCK_SERVICE_TOKEN can read ${ENV}`;
  },
  "public-key": async () => {
    const token = verifyKeyShape("KNOCK_PUBLIC_API_KEY", "pk_");
    const result = await request(feedUrl(NOBODY), { token });
    // Knock checks the key first, so a user token error means it's valid.
    const error = errorSchema.safeParse(result.body);
    const code = error.success ? error.data.code : undefined;
    if (result.status !== 200 && code !== "missing_user_token") {
      throw new SetupError(`KNOCK_PUBLIC_API_KEY: ${describeFailure(result)}`);
    }
    return "KNOCK_PUBLIC_API_KEY works";
  },
  "secret-key": async () => {
    const token = verifyKeyShape("KNOCK_SECRET_API_KEY", "sk_");
    const result = await request(`${API}/users?page_size=1`, { token });
    if (result.status !== 200) {
      throw new SetupError(`KNOCK_SECRET_API_KEY: ${describeFailure(result)}`);
    }
    return "KNOCK_SECRET_API_KEY works";
  },
  "feed-channel": async () => {
    const channel = await configuredChannel();
    return `KNOCK_FEED_CHANNEL_ID is the "${channel.name}" feed channel`;
  },
  "signing-key": async () => {
    const result = await request(feedUrl(NOBODY), {
      token: setting("KNOCK_PUBLIC_API_KEY"),
      headers: { "X-Knock-User-Token": userToken(NOBODY) },
    });
    if (result.status !== 200) {
      throw new SetupError(
        `Knock refused a token signed with KNOCK_SIGNING_KEY: ` +
          describeFailure(result)
      );
    }
    return "KNOCK_SIGNING_KEY signs tokens that Knock accepts";
  },
  "enhanced-security": async () => {
    const result = await request(feedUrl(NOBODY), {
      token: setting("KNOCK_PUBLIC_API_KEY"),
    });
    if (result.status === 200) {
      throw new SetupError(
        "enhanced security mode is OFF: a feed can be read with the public key alone"
      );
    }
    const error = errorSchema.safeParse(result.body);
    if (!error.success || error.data.code !== "missing_user_token") {
      throw new SetupError(
        `can't tell whether enhanced security mode is on: ${describeFailure(result)}`
      );
    }
    return "enhanced security mode is on: a feed read without a user token is refused";
  },
};

// ── check ───────────────────────────────────────────────────────────────

const feedSchema = z.object({
  entries: z.array(z.object({ source: z.object({ key: z.string() }) })),
});

async function triggerAll(
  committed: Map<string, KnockWorkflow>
): Promise<string[]> {
  const token = setting("KNOCK_SECRET_API_KEY");
  const userId = `cadence-setup-check-${randomUUID()}`;
  const userUrl = `${API}/users/${userId}`;
  const problems: string[] = [];
  const waiting = new Set<string>();

  const deleteUser = () => requestOk(userUrl, { method: "DELETE", token });
  const onInterrupt = () => {
    deleteUser()
      .catch(() => console.error(`  ✗ delete Knock user ${userId} yourself`))
      .finally(() => process.exit(130));
  };
  process.once("SIGINT", onInterrupt);

  try {
    // Every category on, so an environment default that turns one off
    // (Enrollments) can't hide a working workflow.
    const categories = Object.fromEntries(
      CATALOGUE.map(({ category }) => [
        category,
        { channel_types: { in_app_feed: true } },
      ])
    );
    await requestOk(userUrl, {
      method: "PUT",
      token,
      body: {
        name: "Cadence setup check",
        preferences: { default: { categories } },
      },
    });

    for (const { key } of CATALOGUE) {
      if (!committed.has(key)) continue; // Already reported by the caller.
      const result = await request(`${API}/workflows/${key}/trigger`, {
        method: "POST",
        token,
        body: { recipients: [userId], data: { setupCheck: true } },
      });
      if (result.status === 200) waiting.add(key);
      else problems.push(`${key}: trigger failed, ${describeFailure(result)}`);
    }

    // The feed endpoint allows about 5 reads a second, so go slowly.
    for (let attempt = 0; attempt < 15 && waiting.size > 0; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      const feed = feedSchema.parse(
        await requestOk(`${feedUrl(userId)}?page_size=50`, { token })
      );
      for (const { source } of feed.entries) {
        if (waiting.delete(source.key)) {
          ok(`${source.key} is committed, triggers and reaches the feed`);
        }
      }
    }
    for (const key of waiting) {
      const inactive = committed.get(key)?.active === false;
      problems.push(
        `${key}: triggered, but nothing reached the feed in 30 seconds` +
          (inactive ? " (the workflow is switched off in Knock)" : "")
      );
    }
  } finally {
    process.removeListener("SIGINT", onInterrupt);
    try {
      await deleteUser();
      ok("throwaway user deleted");
    } catch (error) {
      problems.push(`delete Knock user ${userId} yourself: ${message(error)}`);
    }
  }
  return problems;
}

async function check() {
  requireYes("triggering workflows for a throwaway user");
  const problems: string[] = [];
  for (const verify of Object.values(VERIFICATIONS)) {
    try {
      ok(await verify());
    } catch (error) {
      problems.push(message(error));
    }
  }
  try {
    const { plans, committed } = await plansFor(ENV);
    for (const { desired, reasons } of plans) {
      if (reasons.length > 0) {
        problems.push(`${desired.key}: ${reasons.join("; ")}`);
      }
    }
    problems.push(...(await triggerAll(committed)));
  } catch (error) {
    problems.push(message(error));
  }
  if (problems.length > 0) {
    throw new SetupError(
      `${problems.length} problem(s):\n${problems.map((p) => `    - ${p}`).join("\n")}`
    );
  }
  ok(`every check passed for ${ENV}`);
}

// ── Commands ────────────────────────────────────────────────────────────

async function printFeedChannel() {
  const channels = await feedChannels();
  const [channel] = channels;
  if (!channel) throw new SetupError("there is no in-app feed channel yet");
  if (channels.length > 1) {
    const names = channels.map((c) => `${c.name} (${c.id})`).join(", ");
    throw new SetupError(`there are several in-app feed channels: ${names}`);
  }
  process.stdout.write(channel.id);
}

async function printApiKey(type: string | undefined) {
  if (type !== "public" && type !== "secret") throw new SetupError(USAGE);
  if (process.stdout.isTTY) {
    throw new SetupError("api-key only writes to a pipe, never to a terminal");
  }
  const body = await manage(
    "/api_keys/exchange",
    { environment: ENV, type },
    { method: "POST" }
  );
  process.stdout.write(z.object({ api_key: z.string() }).parse(body).api_key);
}

function message(error: unknown): string {
  if (error instanceof SetupError) return error.message;
  if (error instanceof z.ZodError) {
    return `Knock's answer had an unexpected shape: ${error.issues
      .map((issue) => `${issue.path.join(".")} ${issue.message}`)
      .join(", ")}`;
  }
  return error instanceof Error ? error.message : String(error);
}

async function main() {
  const [command, argument] = positionals;
  if (!ENV) throw new SetupError(USAGE);
  switch (command) {
    case "categories":
      return setUpCategories();
    case "workflows":
      return setUpWorkflows();
    case "check":
      return check();
    case "verify": {
      const verify = VERIFICATIONS[argument ?? ""];
      if (!verify) throw new SetupError(USAGE);
      return ok(await verify());
    }
    case "feed-channel":
      return printFeedChannel();
    case "api-key":
      return printApiKey(argument);
    default:
      throw new SetupError(USAGE);
  }
}

main().catch((error: unknown) => {
  console.error(`  ✗ ${message(error)}`);
  process.exitCode = 1;
});
