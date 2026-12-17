export type CreateUserInput = {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
};

export type CreatedUser = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
};
