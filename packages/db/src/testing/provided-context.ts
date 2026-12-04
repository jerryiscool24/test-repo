/** What the integration global setup hands to test workers through `inject`. */
export type TestDatabaseContext = {
  /** Connection string used to create and drop the per-test databases. */
  adminUrl: string;
  /** Migrated database each test database is copied from. */
  templateName: string;
};

declare module "vitest" {
  interface ProvidedContext {
    testDatabase: TestDatabaseContext;
  }
}
