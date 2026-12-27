# Notification services whose free tier fits Cadence

Research for [#2](https://github.com/definitely-unique-username/cohort-005-project-fork/issues/2), checked on 2026-12-27. It ends in a shortlist, not a decision.

**Short answer:** Knock, Courier and Novu qualify, in that order of fit. SuprSend qualifies on volume, but its free tier has no per-person settings. The others fail a requirement.

## How this was checked

- Sources are vendor pricing pages, vendor docs, the npm registry and GitHub. Third-party sources are labelled.
- Nobody signed up for anything. Nothing here was tested against a live account.
- One local test was run: each React SDK was server-rendered with `renderToString` (React 19.3.1, Node 26.15.1, dummy keys). It shows that the SDK imports and renders on a server. It does not show clean hydration or a working connection.
- "Comfortably covers 100 users" is judged by arithmetic: 10,000 a month is 100 notifications per person, and 1,000 a month is 10. Cadence's real volume has not been measured.

## Who qualifies

| Service                                                         | Free allowance                              | No card                                 | List and unread count       | Live        | Per-person settings                  | Verdict                           |
| --------------------------------------------------------------- | ------------------------------------------- | --------------------------------------- | --------------------------- | ----------- | ------------------------------------ | --------------------------------- |
| [Knock](https://knock.app/pricing.md)                           | 10,000 messages/month                       | Yes                                     | Yes                         | Yes         | Yes                                  | **Qualifies**                     |
| [Courier](https://www.courier.com/pricing.md)                   | 10,000 sends/month                          | Yes (a card moves you to the paid plan) | Yes                         | Yes         | Yes                                  | **Qualifies**                     |
| [Novu](https://novu.co/pricing.md)                              | 10,000 workflow runs/month, **5 workflows** | Yes                                     | Yes                         | Yes         | Yes                                  | **Qualifies, with a tight limit** |
| [SuprSend](https://www.suprsend.com/pricing.md)                 | 10,000 notifications/month                  | Yes                                     | Yes                         | Yes         | **No**, from $250/month              | Only if Cadence owns settings     |
| [MagicBell](https://www.magicbell.com/pricing)                  | 1,000 deliveries/month                      | Not stated                              | Yes                         | Yes         | In the product; free tier not stated | Too small                         |
| [Liveblocks](https://liveblocks.io/pricing.md)                  | 200 custom notifications/month, hard cap    | Yes                                     | Not checked                 | Not checked | Not checked                          | Too small                         |
| [OneSignal](https://onesignal.com/pricing)                      | 1,000 monthly active users                  | Not checked                             | No drop-in inbox            | Not on web  | Not checked                          | Wrong product                     |
| [Pingram](https://www.pingram.io/pricing) (was NotificationAPI) | Email, SMS and voice only                   | Yes                                     | Not in the listed free tier | –           | –                                    | Changed direction                 |
| Engagespot                                                      | Could not be read                           | –                                       | –                           | –           | –                                    | Looks dormant                     |

## The three that qualify

### Free-tier limits

|                         | Knock                                                                                                                                               | Courier                                                                                                               | Novu                                                                                                                                                                      |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What is counted         | One message to one user on one channel. Messages blocked by settings are [not billed](https://knock.app/pricing.md)                                 | One template to one recipient. Blocked messages and test environments [do count](https://www.courier.com/pricing.md)  | One workflow for one subscriber, [across all environments](https://novu.co/pricing.md)                                                                                    |
| Notification types      | [Unlimited workflows](https://knock.app/pricing.md)                                                                                                 | No limit stated                                                                                                       | [5 workflows](https://novu.co/pricing.md)                                                                                                                                 |
| How long the list lasts | [Unlimited](https://knock.app/pricing.md); feed items stay available [after logs expire](https://docs.knock.app/manage-your-account/data-retention) | [1 year](https://www.courier.com/docs/in-app/how-the-inbox-behaves), archived included                                | [30 days](https://novu.co/pricing.md)                                                                                                                                     |
| Debug logs              | [30 days](https://knock.app/pricing.md)                                                                                                             | Not confirmed                                                                                                         | [24 hours](https://novu.co/pricing.md)                                                                                                                                    |
| Vendor branding         | [Stays on free](https://knock.app/pricing.md)                                                                                                       | None mentioned                                                                                                        | [Stays on free](https://novu.co/pricing.md)                                                                                                                               |
| Team members            | [Unlimited](https://knock.app/pricing.md)                                                                                                           | [Unlimited](https://www.courier.com/pricing.md)                                                                       | [3](https://novu.co/pricing.md)                                                                                                                                           |
| Going over              | [No hard cap](https://knock.app/pricing.md); they contact you about billing for next month                                                          | [Needs the paid plan](https://www.courier.com/docs/workspaces/billing). What happens to the extra sends is not stated | ["Never stop or throttle"](https://novu.co/pricing.md), but no free overage rate, and the API has a [402 "plan limit reached"](https://docs.novu.co/api-reference/errors) |
| Next price up           | [$250/month](https://knock.app/pricing.md)                                                                                                          | [$0.005 per send, from the first one](https://www.courier.com/pricing.md) (10,001 sends is about $50)                 | [$30/month](https://novu.co/pricing.md)                                                                                                                                   |

Novu's limit of 5 matters because its settings are [per workflow](https://docs.novu.co/platform/concepts/preferences): with one workflow per notification type, Cadence gets at most five types to switch on and off. Several types could share a generic workflow, but people would then switch them together.

### List, unread count, pop-ups and settings

All three include these in the free tier.

|              | Knock                                                                                                                                                                | Courier                                                                                                   | Novu                                                                                           |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Unread count | [`metadata.unread_count`](https://docs.knock.app/in-app-ui/react/headless/feed)                                                                                      | [Built in](https://www.courier.com/docs/in-app/build-a-custom-inbox)                                      | [`useCounts`](https://docs.novu.co/platform/inbox/headless-mode)                               |
| Live updates | [WebSocket](https://docs.knock.app/in-app-ui/feeds/socket-behavior), closed after a tab is hidden for 30 seconds and reopened on return                              | [Realtime connection](https://www.courier.com/docs/in-app/how-the-inbox-behaves)                          | [WebSocket event](https://docs.novu.co/platform/inbox/headless-mode)                           |
| Pop-ups      | [No ready-made component](https://docs.knock.app/in-app-ui/react/toasts); wire events to your own                                                                    | [Ready-made `CourierToast`](https://www.courier.com/docs/in-app/add-toasts)                               | [Listen for the event](https://docs.novu.co/platform/inbox/headless-mode) and call your own    |
| Settings     | By [category, workflow or channel](https://docs.knock.app/preferences/overview), with a [headless hook](https://docs.knock.app/in-app-ui/react/headless/preferences) | By [topic](https://www.courier.com/docs/in-app/customize-preferences), with a component or client methods | By [workflow, or global](https://docs.novu.co/platform/concepts/preferences), with a component |

Cadence already uses `sonner` for toasts, so Knock and Novu lacking a ready-made pop-up costs little.

### React 19, server rendering and custom UI

|                          | Knock                                                                  | Courier                                                                                                                    | Novu                                                                                                                |
| ------------------------ | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| React 19 in peer range   | [Yes](https://www.npmjs.com/package/@knocklabs/react)                  | [Yes (`>=18`)](https://www.npmjs.com/package/@trycourier/courier-react)                                                    | [Yes](https://www.npmjs.com/package/@novu/react)                                                                    |
| Local server-render test | Provider and feed store rendered with "unread 0"                       | Hook rendered with "unread 0"; `CourierInbox` rendered an empty string                                                     | Provider and `useCounts` rendered with "unread 0"                                                                   |
| Fully custom UI          | [Headless hooks](https://docs.knock.app/in-app-ui/react/headless/feed) | [`useCourier` hook](https://www.courier.com/docs/in-app/build-a-custom-inbox), or replace parts                            | [Headless hooks](https://docs.novu.co/platform/inbox/headless-mode)                                                 |
| Tailwind                 | Yes, in your own headless markup                                       | Yes in your own markup; the ready-made inbox uses [theme objects](https://www.courier.com/docs/in-app/customize-the-inbox) | Yes, and the ready-made inbox [accepts Tailwind classes](https://docs.novu.co/platform/inbox/configuration/styling) |

In all three, the list and count load in the browser, so the server-rendered page shows an empty or zero state first. Courier says its components [render client-side only](https://www.courier.com/docs/sdk-libraries/courier-react-web), but that they are [safe to import on a server](https://www.courier.com/docs/guides/add-an-inbox-to-nextjs).

### Identity

An opaque id with no email address is enough for all three.

- **Knock:** `id` is the [only required property](https://docs.knock.app/managing-recipients/identifying-recipients). Cadence's server signs a JWT locally, [with no network call](https://docs.knock.app/in-app-ui/security-and-authentication). This "enhanced security mode" is **off by default**. Until it is on, anyone with the public key can act as any user.
- **Courier:** the id is [your own, and nothing has to exist first](https://www.courier.com/docs/in-app/authenticate-users). The server asks Courier for a scoped JWT. The SDK does not refresh it, and a token issued without an expiry never expires.
- **Novu:** [`subscriberId`](https://docs.novu.co/platform/concepts/subscribers) is your own id. The server asks Novu for a [token lasting up to an hour](https://docs.novu.co/platform/sdks/authenticate-subscribers), which the SDK renews. These tokens are still rolling out, and some accounts must ask support. The older HMAC method is deprecated.

Courier and Novu therefore need their API to be up before a person can sign in to their list. Knock's token step does not.

### Sending from Node, and failure

|                              | Knock                                                                                                     | Courier                                                                                                       | Novu                                                                                                                 |
| ---------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Call                         | [`workflows.trigger`](https://docs.knock.app/send-notifications/triggering-workflows/api)                 | [`send.message`](https://www.courier.com/docs/in-app/send-to-the-inbox)                                       | [Trigger event](https://docs.novu.co/platform/workflow/trigger-workflow)                                             |
| SDK retries                  | [2 by default](https://github.com/knocklabs/knock-node#retries)                                           | [2 by default](https://www.courier.com/docs/sdk-libraries/node)                                               | [Configurable](https://github.com/novuhq/novu-ts#retries); default not confirmed                                     |
| Timeout                      | [1 minute by default](https://github.com/knocklabs/knock-node#timeouts), configurable                     | [Configurable](https://www.courier.com/docs/sdk-libraries/node)                                               | Not confirmed                                                                                                        |
| Safe to repeat               | [Idempotency key, 24 hours](https://docs.knock.app/api-reference/overview/idempotent-requests)            | [Idempotency key](https://www.courier.com/docs/api-reference/send/send-a-message)                             | [Idempotency key](https://docs.novu.co/api-reference/idempotency), but not enabled for every account                 |
| Withdraw a sent notification | [Archive it](https://docs.knock.app/api-reference/messages/archive), which hides it from the default list | No server call found; [expiry](https://www.courier.com/docs/in-app/send-to-the-inbox) can be set when sending | [Delete it](https://docs.novu.co/api-reference/messages/delete-messages-by-transactionid), by message or transaction |

After the retries, the Knock and Courier SDKs throw. A long outage loses the notification unless Cadence stores and resends it. None of the SDKs queues to disk. With a one-minute timeout and two retries, awaiting Knock inside a request could stall it for minutes, so set a short timeout or send after responding.

### Health

|                       | Knock                                                                                                                                    | Courier                                                                       | Novu                                                                                                                                                  |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Latest React SDK      | [0.15.1](https://www.npmjs.com/package/@knocklabs/react), 2026-11-06 (still pre-1.0)                                                     | [9.3.13](https://www.npmjs.com/package/@trycourier/courier-react), 2026-12-24 | [3.22.0](https://www.npmjs.com/package/@novu/react), 2026-12-15                                                                                       |
| Latest Node SDK       | [1.46.0](https://www.npmjs.com/package/@knocklabs/node), 2026-12-24                                                                      | [10.6.3](https://www.npmjs.com/package/@trycourier/courier), 2026-12-21       | [3.22.0](https://www.npmjs.com/package/@novu/api), 2026-12-14                                                                                         |
| Self-hosting          | Not found                                                                                                                                | [None](https://www.courier.com/pricing.md)                                    | [Community Edition](https://docs.novu.co/community/project-differences), open core under [MIT](https://github.com/novuhq/novu)                        |
| Recent pricing change | Free plan renamed from "Developer" in October 2026, no price rise ([third party](https://pricingsaas.com/companies/knock/diffs/2026W44)) | Not confirmed                                                                 | Free workflows cut **from 20 to 5** in November 2026 ([third party](https://pricingsaas.com/companies/novu/diffs/2026W47); the current 5 is official) |

Web searches found no change of ownership for the three. That is weak evidence, not confirmation.

## Why the others fall short

- **SuprSend:** [no preferences on Free or Essentials](https://www.suprsend.com/pricing.md); they start on Business at $250/month. The headless inbox, unread list and toasts are free. It is viable only if Cadence stores settings and checks them before sending.
- **MagicBell:** 1,000 deliveries is 10 per person per month, and extra deliveries are [charged per use](https://www.magicbell.com/pricing). It does accept an [external id without an email](https://www.magicbell.com/docs/api/authentication/user).
- **Liveblocks:** 200 custom notifications a month, and the feature [pauses at the cap](https://liveblocks.io/pricing.md).
- **OneSignal:** its in-app messages are [mobile only, not web](https://documentation.onesignal.com/docs/en/in-app-messages-setup). An inbox is something you [build yourself](https://documentation.onesignal.com/docs/en/example-full-integration-inbox).
- **NotificationAPI:** its site now redirects to [Pingram](https://www.pingram.io/pricing), which sells email, SMS and voice. In-app messages still appear in its [changelog](https://www.pingram.io/changelog), but not in the free tier it lists.
- **Engagespot:** `engagespot.co` and its pricing page returned 404. Its [React package](https://www.npmjs.com/package/@engagespot/react-component) was last published in May 2025. No shutdown notice was found.

## Shortlist and trade-offs

1. **Knock: fewest limits.** Unlimited types and list history, settings by category, local token signing, and a way to hide a notification whose cause has gone. Against it: the next plan is $250/month, the React SDK is pre-1.0, pop-ups need wiring, and security mode must be switched on.
2. **Courier: most ready-made, and cheapest to outgrow slowly.** Pop-ups, list and settings are all components, history lasts a year, and paid use is per send. Against it: no way found to withdraw a sent notification, blocked and test sends use the allowance, Cadence must refresh tokens, and behaviour past 10,000 is unclear.
3. **Novu: the only open-source exit.** It can be self-hosted, accepts Tailwind in its ready-made inbox, deletes notifications properly, and its next plan is $30/month. Against it: five workflows, 30-day history, 24-hour logs, and a free tier that was recently cut.

**What would change the order:**

- Cadence needs five or fewer switchable types, and 30 days of history is enough: Novu's main drawbacks go away.
- Cadence stores settings itself: SuprSend comes back in, and Novu's limit of 5 matters less.
- Notifications must vanish when their cause does: Courier drops, unless a server call is found.

## Not confirmed

- What Courier does with sends past 10,000 on the free plan, and whether it can delete an inbox message from a server.
- Whether Knock's or Novu's branding must appear in a fully custom UI. Knock's "Powered by Knock" text ships in its ready-made component package, and no rule for headless use was found.
- Whether Novu's subscriber tokens and idempotency keys are on for a new free account.
- Whether MagicBell's free plan needs a card or includes settings.
- Clean hydration and live delivery under React Router 8. Both need an account.
