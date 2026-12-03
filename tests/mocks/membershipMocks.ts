import type { Membership } from "../../src/modules/memberships/types.js";

export const mockMembership = {
  id: "membership-1",
  userId: "user-1",
  organizationId: "org-1",
  organization: { name: "Chess Club" },
  role: "Member",
  isAdmin: false,
} satisfies Membership;

export const mockProfileMembership = {
  id: "one",
  userId: "user-one",
  organizationId: "org-one",
  organization: { name: "Club" },
  role: "Member",
  isAdmin: false,
} satisfies Membership;
