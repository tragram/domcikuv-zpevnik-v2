import { expect, it } from "vitest";
import { readD1Config } from "./shared/d1-config";

it("parses JSONC without stripping URL content or confusing staging with production", () => {
  const config = `{
    // The URL contains characters a comment regex must not strip.
    "url": "https://example.test",
    "d1_databases": [{"binding":"DB","database_id":"prod-id","database_name":"prod",}],
    "env": {"staging":{"d1_databases":[{"binding":"DB","database_id":"stage-id","database_name":"stage"}]}},
  }`;
  expect(readD1Config(config, "prod").databaseId).toBe("prod-id");
  expect(readD1Config(config, "staging").databaseId).toBe("stage-id");
  expect(() => readD1Config('{"d1_databases":[]}', "staging")).toThrow(/staging/);
});
