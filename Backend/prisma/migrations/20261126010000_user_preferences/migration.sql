BEGIN;

CREATE TABLE "user_preferences" (
    "user_id" UUID NOT NULL,
    "rental_reminders" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_preferences_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "user_preferences_user_id_fkey" FOREIGN KEY ("user_id")
        REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- Existing accounts, including blocked/archived users, retain their IDs and data.
INSERT INTO "user_preferences" ("user_id") SELECT "id" FROM "users";

COMMIT;
