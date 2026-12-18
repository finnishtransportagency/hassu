// Contains code generated or recommended by Amazon Q
import { describe } from "mocha";
import { expect } from "chai";
import * as fs from "fs";
import * as path from "path";

const srcPath = path.resolve(process.cwd(), "deployment/lib/lambda/frontendRequest.js");
const authorizedFakeHeader = "Basic " + Buffer.from("testuser:testpass").toString("base64");

function loadHandler(prefix: string) {
  const src = fs
    .readFileSync(srcPath, "utf-8")
    .split("${BASIC_USERNAME}").join("testuser")
    .split("${BASIC_PASSWORD}").join("testpass")
    .split("${PREFIX}").join(prefix);
  const exports: Record<string, unknown> = {};
  const mod = { exports };
  new Function("module", "exports", src)(mod, mod.exports);
  return mod.exports.handler as (event: unknown) => Promise<Record<string, unknown>>;
}

const wrongAuthHeader = "Basic " + Buffer.from("testuser:wrongpass").toString("base64");

function makeEvent(uri: string, authenticated: boolean, authHeader?: string) {
  const authValue = authHeader ?? (authenticated ? authorizedFakeHeader : undefined);
  return {
    Records: [
      { cf: { request: { headers: authValue ? { authorization: [{ value: authValue }] } : {}, method: "GET", uri } } },
    ],
  };
}

async function run(
  handler: (event: unknown) => Promise<Record<string, unknown>>,
  uri: string,
  authenticated: boolean,
  expectedStatus: number | undefined,
  expectedUri?: string,
  authHeader?: string
) {
  const response = await handler(makeEvent(uri, authenticated, authHeader));
  const testData = `(uri:${uri}, ${authenticated ? "authenticated" : "unauthenticated"})`;
  expect(response.status).to.eq(expectedStatus, "testData:" + testData + " response:" + JSON.stringify(response));
  if (expectedUri !== undefined) {
    expect(response.uri).to.eq(expectedUri, "expected uri to be " + expectedUri + " testData:" + testData);
  }
}

describe("frontendRequest lambda@edge", () => {
  describe("without prefix (behaviours: /tiedostot/*, /yllapito/tiedostot/* etc.)", () => {
    const handler = loadHandler("");

    it("should require basic auth", async () => {
      await run(handler, "/something", false, 401);
      await run(handler, "/yllapito/kirjaudu", false, 401);
    });

    it("should reject wrong password", async () => {
      await run(handler, "/something", false, 401, undefined, wrongAuthHeader);
    });

    it("should pass authenticated requests", async () => {
      await run(handler, "/something", true, undefined);
      await run(handler, "/yllapito/kirjaudu", true, undefined);
    });

    it("should require auth for all paths", async () => {
      await run(handler, "/etusivu/index.html", false, 401);
      await run(handler, "/oauth2/callback", false, 401);
      await run(handler, "/favicon.ico", false, 401);
    });
  });

  describe("with prefix (default /* behaviour)", () => {
    const handler = loadHandler("/frontend");

    it("should require basic auth", async () => {
      await run(handler, "/something", false, 401);
    });

    it("should reject wrong password", async () => {
      await run(handler, "/something", false, 401, undefined, wrongAuthHeader);
    });

    it("should rewrite uri and pass authenticated requests", async () => {
      await run(handler, "/something", true, undefined, "/frontend/something");
      await run(handler, "/", true, undefined, "/frontend");
    });

    it("should not double-prefix already prefixed uris", async () => {
      await run(handler, "/frontend/something", true, undefined, "/frontend/something");
      await run(handler, "/frontend", true, undefined, "/frontend");
    });

    it("should strip trailing slash", async () => {
      await run(handler, "/something/", true, undefined, "/frontend/something");
      await run(handler, "/frontend/", true, undefined, "/frontend");
    });
  });
});
