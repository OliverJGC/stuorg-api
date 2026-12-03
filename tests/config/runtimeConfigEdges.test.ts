import { mockProductionEnvironment as environment } from "../mocks/configMocks.js";
import { getRuntimeConfig } from "../../src/config/runtimeConfig.js";

test("reports both provider configuration fields when the service key is blank", () => {
  expect(() => getRuntimeConfig({ ...environment, SUPABASE_SERVICE_ROLE_KEY: " " })).toThrow(
    "Invalid configuration: SUPABASE_SERVICE_ROLE_KEY, SUPABASE_URL",
  );
});

test("defaults to the local frontend origin when development omits CORS_ORIGINS", () => {
  expect(
    getRuntimeConfig({ ...environment, NODE_ENV: "development", CORS_ORIGINS: undefined })
      .corsOrigins,
  ).toEqual(["http://localhost:3000"]);
});

test.each(["test", "production"])("requires CORS_ORIGINS in %s", (nodeEnvironment) => {
  expect(() =>
    getRuntimeConfig({ ...environment, NODE_ENV: nodeEnvironment, CORS_ORIGINS: undefined }),
  ).toThrow("Invalid configuration: CORS_ORIGINS");
});
