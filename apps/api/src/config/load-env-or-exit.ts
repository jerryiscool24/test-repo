import { EnvValidationError } from "@boilerplate/shared/env";
import { RuntimeEnvError, resolveRuntimeEnv } from "@/config/runtime-env";

/**
 * Process entry points (server, migrate) start here: resolve the env (SSM when
 * configured), validate it with `parse`, and exit 1 with a readable message on failure.
 */
export const loadEnvOrExit = async <TEnv>(
  parse: (source: NodeJS.ProcessEnv) => TEnv,
): Promise<TEnv> => {
  try {
    return parse(await resolveRuntimeEnv(process.env));
  } catch (error) {
    if (error instanceof EnvValidationError || error instanceof RuntimeEnvError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }
};
