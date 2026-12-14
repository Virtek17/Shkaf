BEGIN;

ALTER TABLE "users" ADD COLUMN "rental_reminders" BOOLEAN NOT NULL DEFAULT true;

-- Preserve each user's choice before removing the redundant table.
UPDATE "users" AS u
SET "rental_reminders" = p."rental_reminders"
FROM "user_preferences" AS p
WHERE p."user_id" = u."id";

DROP TABLE "user_preferences";

COMMIT;
