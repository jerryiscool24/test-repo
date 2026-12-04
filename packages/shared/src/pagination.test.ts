import { describe, expect, it } from "vitest";
import { z } from "zod";
import { pageSchema, paginationQuerySchema, toPage } from "./pagination.ts";

describe("paginationQuerySchema", () => {
  it("defaults to the first page of 20", () => {
    expect(paginationQuerySchema.parse({})).toEqual({ limit: 20 });
  });

  it("reads limit and cursor from query strings", () => {
    expect(paginationQuerySchema.parse({ limit: "5", cursor: "abc" })).toEqual({
      limit: 5,
      cursor: "abc",
    });
  });

  it.each(["0", "101", "2.5", "many"])("rejects limit=%s", (limit) => {
    expect(paginationQuerySchema.safeParse({ limit }).success).toBe(false);
  });
});

describe("toPage", () => {
  const ids = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `n${i + 1}` }));

  it("returns a next cursor when the repo found more rows than the limit", () => {
    // Repos fetch limit + 1 rows to learn whether another page exists.
    expect(toPage(ids(3), 2, (row) => row.id)).toEqual({
      items: [{ id: "n1" }, { id: "n2" }],
      nextCursor: "n2",
    });
  });

  it("returns a null cursor on the last page", () => {
    expect(toPage(ids(2), 2, (row) => row.id)).toEqual({
      items: [{ id: "n1" }, { id: "n2" }],
      nextCursor: null,
    });
  });
});

describe("pageSchema", () => {
  it("describes a page of the given items", () => {
    const schema = pageSchema(z.object({ id: z.string() }));

    expect(schema.parse({ items: [{ id: "n1" }], nextCursor: null })).toEqual({
      items: [{ id: "n1" }],
      nextCursor: null,
    });
    expect(schema.safeParse({ items: [{ id: 1 }], nextCursor: null }).success).toBe(false);
  });
});
