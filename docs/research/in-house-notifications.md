# What live in-house notifications would take

Research for [issue #3](https://github.com/definitely-unique-username/cohort-005-project-fork/issues/3), December 2026. It covers what building in-house would involve. It does not choose between in-house and a service.

**Short answer:** no custom server is needed for polling or server-sent events (SSE). Only WebSockets need one. The simplest approach that meets the "live" target is polling one small route every 15 seconds or so while the tab is visible. SSE delivers in milliseconds and also works on today's stack, but adds a connection lifecycle to own. Storage, sending, the list, pop-ups and settings are the same either way.

Labels: **[tested]** means run in a throwaway React Router 8.3.0 app, described under [What was tested](#what-was-tested). Everything else was read in the cited source. Paths starting `node_modules/` are the installed packages: `react-router`, `@react-router/serve`, `@react-router/node` and `@react-router/express` 8.3.0, `compression` 1.8.2, `sonner` 2.0.8.

## Ways to deliver

| | Polling | SSE | WebSockets |
| --- | --- | --- | --- |
| Delay | Up to the interval | Milliseconds | Milliseconds |
| Works on `react-router-serve` | Yes | Yes **[tested]** | No **[tested]** |
| Custom server | No | No | Yes, or a second server |
| New dependency | None | None | A WebSocket library, such as `ws` |
| Server memory per open tab | None | One open response and listener | One open socket |
| More than one process, same SQLite file | Works | Needs a way to pass events between processes | Same as SSE |

### Polling

The browser asks a [resource route](https://reactrouter.com/how-to/resource-routes) (a route with a `loader` and no component) for the unread count and anything newer than the last notification it saw. It is an ordinary request.

The load is small: 100 people with one visible tab each, polling every 15 seconds, is about 7 requests a second. `react-router-serve` logs every request through `morgan("tiny")` with no option to turn it off (`node_modules/@react-router/serve/dist/cli.js`), so polling makes the logs noisier.

### Server-sent events

A resource route may return any `Response`, so its `loader` can return a stream with `Content-Type: text/event-stream`. The browser reads it with [`EventSource`](https://developer.mozilla.org/en-US/docs/Web/API/EventSource).

`react-router-serve` handles this without configuration:

- The Express adapter sends the headers at once for `text/event-stream` (`sendRemixResponse` in `node_modules/@react-router/express/dist/index.js`).
- `react-router-serve` compresses responses, and `text/event-stream` counts as compressible, which could hold small messages back. It does not, because the stream writer calls `flush()` after each chunk (`writeReadableStreamToWritable` in `node_modules/@react-router/node/dist/index.js`). Events arrived 4–13 ms after being sent with gzip and Brotli, and 0–6 ms with `Cache-Control: no-transform`, which turns compression off **[tested]**.
- It also works under `react-router dev` **[tested]**.

### WebSockets

Node ignores WebSocket upgrade requests unless the server has an [`upgrade` listener](https://nodejs.org/docs/latest-v22.x/api/http.html#event-upgrade_1). `react-router-serve` adds none, and keeps its `server` in a local variable with no hook to reach it (`cli.js`). An upgrade request got a plain 404 **[tested]**.

Using WebSockets therefore means replacing `react-router-serve` with a custom server; React Router has a [template](https://reactrouter.com/start/framework/deploying) for one. The benefit is messages from browser to server, which notifications do not need: marking as read is an ordinary action.

## Reconnecting, several tabs and cleanup

### Polling

Little to do. A missed poll is made up by the next one. Stop the timer when the tab is hidden and poll once when it becomes visible ([`visibilitychange`](https://developer.mozilla.org/en-US/docs/Web/API/Document/visibilitychange_event)). There is no connection to clean up.

### SSE

**Reconnecting is only partly automatic.** `EventSource` retries after a dropped connection and sends the last event id it saw in a `Last-Event-ID` header, so the server can replay what was missed. But a response that is not a 200, or has the wrong content type, makes it [stop for good](https://html.spec.whatwg.org/multipage/server-sent-events.html#sse-processing-model). One 502 from a proxy during a deploy would silence that tab until reload, unless our code notices `readyState === EventSource.CLOSED` and opens a new one.

**Tabs can run out of connections.** Over HTTP/1.1 a browser allows [six connections per domain across all tabs](https://developer.mozilla.org/en-US/docs/Web/API/EventSource). Six open Cadence tabs would use them all, leaving none for ordinary requests. `react-router-serve` itself serves plain HTTP/1.1 through Express `app.listen` (`cli.js`); an HTTP/2 proxy in front would lift the limit. The easy fix is to close the stream while a tab is hidden. The alternative is sharing one stream between tabs with [Web Locks](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API) and [`BroadcastChannel`](https://developer.mozilla.org/en-US/docs/Web/API/Broadcast_Channel_API).

**Cleanup works but must be written.** When a browser disconnects, both `request.signal` and the stream's `cancel()` fire, and removing the listener in `cancel()` brought the count back to zero **[tested]**. A comment line [every 15 seconds or so](https://html.spec.whatwg.org/multipage/server-sent-events.html#authoring-notes) stops proxies dropping quiet connections.

**An open stream blocks shutdown.** On `SIGTERM`, `react-router-serve` calls `server.close()`, which [waits for active responses](https://nodejs.org/docs/latest-v22.x/api/http.html#serverclosecallback). With one stream open the process was still running 5 seconds later, and exited only when the stream closed **[tested]**. Our code would need its own `SIGTERM` handler to end every stream.

**Two smaller points.** Node warns at [more than 10 listeners](https://nodejs.org/docs/latest-v22.x/api/events.html#emittersetmaxlistenersn) on one emitter event, so key by user id or raise the limit. The stream reads the session once, when it opens, so it must be reopened when the user changes (the DevUI panel switches users).

### Pop-ups in several tabs

With either method, each visible tab shows its own pop-up. Showing them only in visible tabs avoids most repeats; two windows side by side would still both show one.

## Keeping the count and list in step

React Router re-runs loaders [after every action](https://reactrouter.com/start/framework/actions), and in framework mode with server rendering [after navigations too](https://reactrouter.com/start/framework/route-module#shouldrevalidate). It cannot know that someone else caused a notification, so something must prompt it. There are two places to keep the data:

1. **In the `layout.app.tsx` loader, refreshed with [`useRevalidator`](https://reactrouter.com/api/hooks/useRevalidator).** One source of truth, but each refresh re-runs every loader on the page. The layout loader already reads all users and several progress queries per recent course (`app/routes/layout.app.tsx`). Tolerable once per event; wasteful on a timer.
2. **In its own route, read with [`useFetcher`](https://reactrouter.com/api/hooks/useFetcher).** Only the notifications query runs. The fetcher also reloads by itself after any action, so marking as read updates the count with no extra code; it does not reload on navigation **[tested]**. This suits polling.

**A failed background refresh replaces the page with the error screen.** If `fetcher.load` or `revalidate()` hits a network error, React Router puts it in the nearest error boundary (`setFetcherError` in `node_modules/react-router/dist/production/lib/router/router.js`). The app layout has no boundary of its own, so an error there reaches the one in `app/root.tsx`. A laptop briefly offline could lose the page, including anything half-typed. In a test app with no other boundary, both cases put the error on the root route **[tested]**.

The fix is to catch the error before React Router sees it. A loader that caught its own error left the page alone **[tested]**. In the app that would be a [`clientLoader`](https://reactrouter.com/how-to/client-data) on the notifications route that wraps `serverLoader()` in a `try`/`catch` and returns the last good value. That exact form was not tested in a browser.

## Pieces to build and own

| Piece | What it involves |
| --- | --- |
| **Storage** | A notifications table in `app/db/schema.ts`: recipient, type, text, link, created time, read time. An index on recipient and id. An increasing integer id doubles as the "newer than" marker. |
| **Sending** | One function that applies the recipient's settings and inserts rows. `better-sqlite3` is synchronous, so the insert can share a transaction with the action that caused it: both are saved or neither is. With SSE, publish only after the transaction commits. |
| **Reading** | A resource route returning the unread count and recent items for the signed-in user (`getCurrentUserId` in `app/lib/session.ts`). |
| **Marking as read** | An action for one and for all, limited to the user's own rows. |
| **List and badge** | A sidebar badge and a panel or page. Longer lists need paging. |
| **Pop-ups** | Sonner is already mounted in `app/routes/layout.app.tsx`, so home, login and signup have no pop-ups. Pass the notification id as the toast `id`, so a repeat updates the existing toast. [Defaults](https://sonner.emilkowal.ski/toast): 4 seconds each, three visible. Timers pause while the tab is hidden (`node_modules/sonner/dist/index.mjs`). |
| **Settings** | A table of user, type and on/off, where a missing row means the default, plus a section on the settings page. |
| **Clean-up** | A rule for deleting old rows, and for notifications whose cause has gone. |

In-house needs no service key, sends no data outside Cadence, and works the same in local development and tests.

## If Cadence ran more than one process

- **SSE and WebSockets would silently miss people.** The list of open connections lives in one process's memory, so an event raised in one process never reaches a tab connected to another. Fixing it needs a message broker, or each process polling the database.
- **Polling keeps working** while the processes share the database file, because the database is the only shared state.
- **Several machines break the storage first.** Cadence uses SQLite's WAL mode (`app/db/index.ts`), which [needs every process on the same host](https://www.sqlite.org/wal.html). The one-SQLite-file decision record (`docs/adr/0006-one-sqlite-file-through-drizzle.md`, not yet on `main`) already accepts that limit.

## Simplest approach that meets the target

The map accepts delivery "within about a minute" if that is much simpler, and polling is. It needs no connection list, heartbeat, replay, reconnect code or shutdown handler, and has no tab limit. At 15 seconds it is well inside the minute. A 5-second interval would match "within a few seconds" for about 20 requests a second at 100 visible tabs.

SSE is the upgrade if a delay of seconds proves too slow. Only delivery changes; the table, sending function, list, pop-ups and settings stay.

Rough parts list:

1. Two tables (notifications, settings) and a migration.
2. A server module: send, list, count unread, mark read, read and save settings.
3. One route: a `loader` for the count and items, an `action` for marking as read, and a `clientLoader` that absorbs network errors.
4. One hook in the app layout: poll while visible, remember the newest id seen, show a pop-up for anything newer. The first load sets the marker without showing pop-ups.
5. A badge and list in the sidebar.
6. A section on the settings page.
7. A call to the send function at each triggering action.
8. Tests for the server module.

SSE would add: a per-user list of open streams, a streaming route with heartbeat and cleanup, a `SIGTERM` handler, and browser code to replace a stopped `EventSource` and close it in hidden tabs.

## What was tested

A minimal app, not Cadence itself, built with `react-router build` and run with `react-router-serve` on macOS and Node 26.15.1. The client was a Node script on the same machine.

- SSE through `react-router-serve` with Brotli, gzip and no compression, and through `react-router dev`.
- Listener cleanup after a disconnect.
- A WebSocket upgrade request.
- `SIGTERM` with a stream open.
- Fetcher reloads and failed background loads, using React Router's `createMemoryRouter` in Node.

Not tested: a real browser (so `EventSource` reconnecting and the six-connection limit come from the specification and MDN), a proxy or host in front of the app, and load. The repo has no hosting configuration, so whether production has HTTP/2 or proxy timeouts is unknown.
