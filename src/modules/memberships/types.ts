export type Membership = {
  id: string;
  userId: string;
  organizationId: string;
  organization: { name: string };
  role: string;
  isAdmin: boolean;
};
