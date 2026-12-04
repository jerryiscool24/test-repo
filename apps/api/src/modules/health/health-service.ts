import { type Database, pingDb } from "@boilerplate/db/client";
import { ServiceUnavailableError } from "@/errors";

/** Throws ServiceUnavailableError when a dependency the API needs is down. */
export const checkHealth = async (db: Database): Promise<void> => {
  try {
    await pingDb(db);
  } catch (error) {
    throw new ServiceUnavailableError("Database is unreachable", { cause: error });
  }
};
