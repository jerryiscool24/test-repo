import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";

export type FakeParameter = { name: string; value: string; type?: "String" | "SecureString" };

export type FakeSsmRequest = { target: string; body: Record<string, unknown> };

const readBody = async (request: IncomingMessage) => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
};

/**
 * A local stand-in for the SSM Parameter Store API (AWS JSON 1.1 protocol), so the
 * config loader is tested against real HTTP without an AWS account. Supports
 * GetParametersByPath with paging (`pageSize` parameters per page).
 */
export const startFakeSsm = async ({
  parameters = [] as FakeParameter[],
  pageSize = 10,
  failWith,
}: {
  parameters?: FakeParameter[];
  pageSize?: number;
  failWith?: { status: number; type: string; message: string };
} = {}) => {
  const requests: FakeSsmRequest[] = [];

  const server = createServer(async (request, response) => {
    const target = String(request.headers["x-amz-target"] ?? "");
    const body = JSON.parse((await readBody(request)) || "{}") as Record<string, unknown>;
    requests.push({ target, body });
    response.setHeader("content-type", "application/x-amz-json-1.1");

    if (failWith) {
      response.statusCode = failWith.status;
      response.end(JSON.stringify({ __type: failWith.type, message: failWith.message }));
      return;
    }
    if (target !== "AmazonSSM.GetParametersByPath") {
      response.statusCode = 400;
      response.end(JSON.stringify({ __type: "UnknownOperationException", message: target }));
      return;
    }

    const path = String(body.Path).replace(/\/$/, "");
    const matching = parameters.filter((parameter) => {
      const parent = parameter.name.slice(0, parameter.name.lastIndexOf("/"));
      return body.Recursive ? parameter.name.startsWith(`${path}/`) : parent === path;
    });
    const start = body.NextToken ? Number(body.NextToken) : 0;
    const page = matching.slice(start, start + pageSize);
    const next = start + pageSize < matching.length ? String(start + pageSize) : undefined;

    response.end(
      JSON.stringify({
        Parameters: page.map((parameter) => ({
          Name: parameter.name,
          Type: parameter.type ?? "String",
          // SecureStrings come back decrypted only when WithDecryption is set.
          Value:
            parameter.type === "SecureString" && !body.WithDecryption
              ? "encrypted-blob"
              : parameter.value,
          Version: 1,
        })),
        ...(next ? { NextToken: next } : {}),
      }),
    );
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
};
