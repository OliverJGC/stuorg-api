import type { AuthService } from "../modules/auth/authService.js";
import type { UserService } from "../modules/users/userService.js";
import type { MembershipService } from "../modules/memberships/membershipService.js";
import type { OrganizationService } from "../modules/organizations/organizationService.js";

export type RuntimeConfig = {
  corsOrigins: string[];
  databaseUrl: string;
  environment: "development" | "production" | "test";
  logLevel: "trace" | "debug" | "info" | "warn" | "error" | "fatal" | "silent";
  port: number;
  supabaseServiceRoleKey: string;
  supabaseUrl: string;
};

export type ApiMessage = {
  message: string;
};

export type ApplicationDependencies = {
  authService: AuthService;
  userService: UserService;
  membershipService: MembershipService;
  organizationService: OrganizationService;
};
