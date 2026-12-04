import { eq, sql } from "drizzle-orm";
import { pgTable, text } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it } from "vitest";
import { id, timestamps } from "./columns.ts";
import { useTestDatabase } from "./testing/use-test-database.ts";

const widgets = pgTable("widgets", {
  id: id(),
  displayName: text().notNull(),
  ...timestamps(),
});

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("table conventions", () => {
  const t = useTestDatabase();

  beforeEach(async () => {
    // Written by hand in snake_case, as a generated migration would be.
    await t.db.execute(sql`
      create table widgets (
        id uuid primary key,
        display_name text not null,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      )
    `);
  });

  it("maps camelCase fields to snake_case columns", async () => {
    await t.db.insert(widgets).values({ displayName: "Sprocket" });

    const rows = await t.db.execute(sql`select display_name from widgets`);

    expect(rows.rows).toEqual([{ display_name: "Sprocket" }]);
  });

  it("generates time-ordered UUIDv7 primary keys", async () => {
    const [first] = await t.db.insert(widgets).values({ displayName: "a" }).returning();
    const [second] = await t.db.insert(widgets).values({ displayName: "b" }).returning();

    expect(first?.id).toMatch(UUID_V7);
    expect(second?.id).toMatch(UUID_V7);
    expect([second?.id, first?.id].sort()).toEqual([first?.id, second?.id]);
  });

  it("sets createdAt and updatedAt on insert and bumps updatedAt on update", async () => {
    const [created] = await t.db.insert(widgets).values({ displayName: "a" }).returning();
    if (!created) throw new Error("insert returned nothing");
    expect(created.createdAt).toBeInstanceOf(Date);
    expect(created.updatedAt).toBeInstanceOf(Date);

    const [updated] = await t.db
      .update(widgets)
      .set({ displayName: "b" })
      .where(eq(widgets.id, created.id))
      .returning();

    expect(updated?.createdAt).toEqual(created.createdAt);
    // Compared in SQL: Postgres keeps microseconds, a JS Date only milliseconds.
    const bumped = await t.db.execute<{ bumped: boolean }>(
      sql`select updated_at > created_at as bumped from widgets where id = ${created.id}`,
    );
    expect(bumped.rows).toEqual([{ bumped: true }]);
  });
});
