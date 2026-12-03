import type { RuntimeConfig } from "../../src/types/config.js";

export const createAppConfig: RuntimeConfig = {
  corsOrigins: ["http://localhost:3000"],
  environment: "test",
  logLevel: "silent",
  port: 5001,
  databaseUrl: "postgresql://test:test@localhost:5432/test",
  supabaseUrl: "https://project.supabase.co",
  supabaseServiceRoleKey: "test-service-role-key",
};

export const mockValidEnvironment = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://localhost/stuorg",
  SUPABASE_SERVICE_ROLE_KEY: "key",
  SUPABASE_URL: "https://example.supabase.co",
  CORS_ORIGINS: "https://example.com, https://example.com",
};

export const mockProductionEnvironment = {
  NODE_ENV: "production",
  DATABASE_URL: createAppConfig.databaseUrl,
  CORS_ORIGINS: createAppConfig.corsOrigins.join(","),
  SUPABASE_URL: createAppConfig.supabaseUrl,
  SUPABASE_SERVICE_ROLE_KEY: createAppConfig.supabaseServiceRoleKey,
};
