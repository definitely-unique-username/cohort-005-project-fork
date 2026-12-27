// Syncs every existing user to Knock, for people who signed up before
// Notifications did, or whose sync failed. Safe to run again: it never changes
// preferences someone already has.
//
//   npm run sync-users

import { db } from "../app/db";
import { connectToKnock } from "../app/lib/configured-notifier.server";
import { syncAllUsers } from "../app/lib/user-sync.server";

async function main() {
  const notifier = connectToKnock();
  if (!notifier) {
    process.exitCode = 1;
    return;
  }

  const { synced, failed } = await syncAllUsers(db, notifier);
  console.log(`Synced ${synced} users, ${failed} failed.`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
