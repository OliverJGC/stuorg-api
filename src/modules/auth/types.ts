export type AuthSession = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
};

export type SessionUser = {
  id: string;
  firstName: string;
  lastName: string;
};

export type ProviderSession = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
};

export type RestoredSession = {
  user: SessionUser;
  memberships: Membership[];
  refreshedSession: AuthSession | undefined;
};
import type { Membership } from "../memberships/types.js";
