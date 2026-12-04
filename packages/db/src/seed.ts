import { hashPassword } from "better-auth/crypto";
import type { Database, DbOrTx } from "./client.ts";
import { account, user } from "./schema/auth.ts";
// example:start
import { notes } from "./schema/notes.ts";
// example:end

/**
 * Local-development login, created verified by `pnpm db:seed`. Never seed it into a
 * deployed environment: the password is public.
 */
export const demoUser = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Demo User",
  email: "demo@example.com",
  password: "demo-password-123",
} as const;

const seedDemoUser = async (db: DbOrTx) => {
  await db
    .insert(user)
    .values({ id: demoUser.id, name: demoUser.name, email: demoUser.email, emailVerified: true })
    .onConflictDoNothing();
  // Same shape Better Auth writes for an email + password sign-up.
  await db
    .insert(account)
    .values({
      id: demoUser.id,
      userId: demoUser.id,
      accountId: demoUser.id,
      providerId: "credential",
      password: await hashPassword(demoUser.password),
    })
    .onConflictDoNothing();
};

// example:start
// Fixed, UUIDv7-shaped ids keep the step idempotent. Notes list newest (highest id)
// first, so the welcome note comes first and notes the user creates appear above all three.
const demoNotes = [
  {
    id: "00000000-0000-7000-8000-000000000101",
    title: "Ideas for the weekend",
    body: "Farmers market in the morning.\nFinish the book.\nCall grandma.",
  },
  {
    id: "00000000-0000-7000-8000-000000000102",
    title: "How notes are built",
    body: "Shared zod schemas -> notes table -> API module (routes, service, repo) -> query hooks -> pages. Copy this slice for new features.",
  },
  {
    id: "00000000-0000-7000-8000-000000000103",
    title: "Welcome to your notes",
    body: "Only you can see these. Create, edit and delete notes from the Notes page.",
  },
];

const seedDemoNotes = async (db: DbOrTx) => {
  await db
    .insert(notes)
    .values(demoNotes.map((note) => ({ ...note, ownerId: demoUser.id })))
    .onConflictDoNothing();
};
// example:end

/**
 * Demo data for local development. Steps run in order inside one transaction. Keep
 * them idempotent (fixed ids + `onConflictDoNothing()`) because `pnpm db:seed` can be
 * re-run by hand.
 *
 * Feature tickets add their steps here.
 */
const steps: Array<{ name: string; run: (db: DbOrTx) => Promise<void> }> = [
  { name: "demo user", run: seedDemoUser },
  // example:start
  { name: "demo notes", run: seedDemoNotes },
  // example:end
];

export const seed = async (db: Database, log: (message: string) => void = () => {}) => {
  await db.transaction(async (tx) => {
    for (const step of steps) {
      log(`seeding ${step.name}`);
      await step.run(tx);
    }
  });
};
