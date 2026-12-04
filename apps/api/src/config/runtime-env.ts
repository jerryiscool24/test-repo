import { GetParametersByPathCommand, SSMClient } from "@aws-sdk/client-ssm";

export class RuntimeEnvError extends Error {
  override name = "RuntimeEnvError";
}

type EnvSource = Record<string, string | undefined>;

const loadParameters = async (path: string, source: EnvSource) => {
  const region = source.AWS_REGION ?? source.AWS_DEFAULT_REGION;
  if (!region) {
    throw new RuntimeEnvError(`SSM_PARAMETER_PATH is set (${path}) but AWS_REGION is missing`);
  }
  const client = new SSMClient({
    region,
    // Normally unset; tests and local emulators point it at a fake endpoint.
    ...(source.AWS_ENDPOINT_URL_SSM ? { endpoint: source.AWS_ENDPOINT_URL_SSM } : {}),
  });

  const values: Record<string, string> = {};
  try {
    let nextToken: string | undefined;
    do {
      const page = await client.send(
        new GetParametersByPathCommand({
          Path: path,
          Recursive: false,
          WithDecryption: true,
          NextToken: nextToken,
        }),
      );
      for (const parameter of page.Parameters ?? []) {
        const name = parameter.Name?.split("/").pop();
        if (name && parameter.Value !== undefined) values[name] = parameter.Value;
      }
      nextToken = page.NextToken;
    } while (nextToken);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new RuntimeEnvError(`Could not load config from SSM path ${path}: ${reason}`, {
      cause: error,
    });
  } finally {
    client.destroy();
  }
  return values;
};

/**
 * The env the API (and the migrate command) run with. When `SSM_PARAMETER_PATH` is set
 * (deployed containers), every parameter directly under that path is loaded, decrypted,
 * and added under its last path segment: `/boilerplate/staging/DATABASE_URL` becomes
 * `DATABASE_URL`. Values already present in the env win, so a container can override a
 * single setting. Without the path (local development) the env is returned as is.
 */
export const resolveRuntimeEnv = async <TSource extends EnvSource>(
  source: TSource,
): Promise<TSource & Record<string, string | undefined>> => {
  const path = source.SSM_PARAMETER_PATH?.replace(/\/+$/, "");
  if (!path) return source;

  const parameters = await loadParameters(path, source);
  const merged: Record<string, string | undefined> = { ...parameters };
  for (const [key, value] of Object.entries(source)) {
    // An empty env value does not hide the SSM value of the same name.
    if (value !== undefined && (value !== "" || !(key in merged))) merged[key] = value;
  }
  return merged as TSource & Record<string, string | undefined>;
};
