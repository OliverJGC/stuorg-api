ALTER TABLE "users" ADD COLUMN "email" TEXT;

UPDATE "users" AS application_user
SET "email" = auth_user.email
FROM auth.users AS auth_user
WHERE application_user.id = auth_user.id;
