BEGIN;
-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('active', 'blocked', 'archived');

-- CreateEnum
CREATE TYPE "AuthProvider" AS ENUM ('dev_password', 'telegram');

-- CreateEnum
CREATE TYPE "IdentityStatus" AS ENUM ('active', 'disabled', 'retired');

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('renter', 'operator');

-- CreateEnum
CREATE TYPE "RoleGrantSource" AS ENUM ('registration', 'bootstrap', 'operator_action');

-- CreateEnum
CREATE TYPE "SessionTokenKind" AS ENUM ('access', 'refresh');

-- CreateEnum
CREATE TYPE "AuthAttemptPurpose" AS ENUM ('sign_in', 'link_identity');

-- CreateEnum
CREATE TYPE "AuthAttemptStatus" AS ENUM ('pending', 'contact_verified', 'approved', 'consumed', 'cancelled', 'expired');

-- CreateEnum
CREATE TYPE "AuditActorKind" AS ENUM ('user', 'system', 'bootstrap');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "status" "UserStatus" NOT NULL DEFAULT 'active',
    "display_name" TEXT NOT NULL,
    "email" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "blocked_at" TIMESTAMPTZ(3),
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_identities" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "provider" "AuthProvider" NOT NULL,
    "subject" TEXT NOT NULL,
    "status" "IdentityStatus" NOT NULL DEFAULT 'active',
    "telegram_phone_normalized" TEXT,
    "telegram_contact_accepted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "retired_at" TIMESTAMPTZ(3),

    CONSTRAINT "auth_identities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_credentials" (
    "identity_id" UUID NOT NULL,
    "password_hash" TEXT NOT NULL,
    "hash_version" INTEGER NOT NULL,
    "changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_credentials_pkey" PRIMARY KEY ("identity_id")
);

-- CreateTable
CREATE TABLE "user_role_grants" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "UserRole" NOT NULL,
    "granted_by_user_id" UUID,
    "source" "RoleGrantSource" NOT NULL,
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),
    "revoked_by_user_id" UUID,
    "reason" TEXT,

    CONSTRAINT "user_role_grants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "identity_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_refreshed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "absolute_expires_at" TIMESTAMPTZ(3) NOT NULL,
    "idle_expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "revoke_reason" TEXT,
    "device_label" TEXT,

    CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session_tokens" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "kind" "SessionTokenKind" NOT NULL,
    "token_hash" TEXT NOT NULL,
    "issued_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "consumed_at" TIMESTAMPTZ(3),
    "replaced_by_token_id" UUID,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "session_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_attempts" (
    "id" UUID NOT NULL,
    "provider" "AuthProvider" NOT NULL DEFAULT 'telegram',
    "purpose" "AuthAttemptPurpose" NOT NULL,
    "status" "AuthAttemptStatus" NOT NULL DEFAULT 'pending',
    "target_user_id" UUID,
    "initiating_session_id" UUID,
    "initiator_challenge" TEXT NOT NULL,
    "start_payload_hash" TEXT NOT NULL,
    "telegram_subject" TEXT,
    "contact_phone_normalized" TEXT,
    "contact_accepted_at" TIMESTAMPTZ(3),
    "approved_at" TIMESTAMPTZ(3),
    "handoff_code_hash" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "failed_exchange_count" INTEGER NOT NULL DEFAULT 0,
    "consumed_session_id" UUID,
    "consumed_identity_id" UUID,

    CONSTRAINT "auth_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "external_auth_event_receipts" (
    "id" UUID NOT NULL,
    "provider" "AuthProvider" NOT NULL DEFAULT 'telegram',
    "external_event_id" TEXT NOT NULL,
    "attempt_id" UUID,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ(3),
    "outcome" TEXT,

    CONSTRAINT "external_auth_event_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "identity_audit_events" (
    "id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "action" TEXT NOT NULL,
    "actor_kind" "AuditActorKind" NOT NULL,
    "actor_user_id" UUID,
    "target_user_id" UUID,
    "identity_id" UUID,
    "session_id" UUID,
    "attempt_id" UUID,
    "outcome" TEXT NOT NULL,
    "reason_code" TEXT,

    CONSTRAINT "identity_audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_rate_limit_buckets" (
    "id" UUID NOT NULL,
    "scope" TEXT NOT NULL,
    "key_hash" TEXT NOT NULL,
    "window_started_at" TIMESTAMPTZ(3) NOT NULL,
    "request_count" INTEGER NOT NULL DEFAULT 0,
    "blocked_until" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "auth_rate_limit_buckets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "auth_identities_user_id_idx" ON "auth_identities"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "auth_identities_provider_subject_key" ON "auth_identities"("provider", "subject");

-- CreateIndex
CREATE UNIQUE INDEX "auth_identities_id_user_id_key" ON "auth_identities"("id", "user_id");

-- CreateIndex
CREATE INDEX "user_role_grants_user_id_idx" ON "user_role_grants"("user_id");

-- CreateIndex
CREATE INDEX "auth_sessions_user_id_idx" ON "auth_sessions"("user_id");

-- CreateIndex
CREATE INDEX "auth_sessions_identity_id_user_id_idx" ON "auth_sessions"("identity_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "auth_sessions_id_user_id_key" ON "auth_sessions"("id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "session_tokens_token_hash_key" ON "session_tokens"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "session_tokens_replaced_by_token_id_key" ON "session_tokens"("replaced_by_token_id");

-- CreateIndex
CREATE INDEX "session_tokens_session_id_idx" ON "session_tokens"("session_id");

-- CreateIndex
CREATE UNIQUE INDEX "auth_attempts_start_payload_hash_key" ON "auth_attempts"("start_payload_hash");

-- CreateIndex
CREATE UNIQUE INDEX "auth_attempts_handoff_code_hash_key" ON "auth_attempts"("handoff_code_hash");

-- CreateIndex
CREATE UNIQUE INDEX "auth_attempts_consumed_session_id_key" ON "auth_attempts"("consumed_session_id");

-- CreateIndex
CREATE INDEX "auth_attempts_status_expires_at_idx" ON "auth_attempts"("status", "expires_at");

-- CreateIndex
CREATE INDEX "external_auth_event_receipts_attempt_id_idx" ON "external_auth_event_receipts"("attempt_id");

-- CreateIndex
CREATE UNIQUE INDEX "external_auth_event_receipts_provider_external_event_id_key" ON "external_auth_event_receipts"("provider", "external_event_id");

-- CreateIndex
CREATE INDEX "identity_audit_events_target_user_id_occurred_at_idx" ON "identity_audit_events"("target_user_id", "occurred_at");

-- CreateIndex
CREATE INDEX "auth_rate_limit_buckets_expires_at_idx" ON "auth_rate_limit_buckets"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "auth_rate_limit_buckets_scope_key_hash_window_started_at_key" ON "auth_rate_limit_buckets"("scope", "key_hash", "window_started_at");

-- AddForeignKey
ALTER TABLE "auth_identities" ADD CONSTRAINT "auth_identities_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_credentials" ADD CONSTRAINT "password_credentials_identity_id_fkey" FOREIGN KEY ("identity_id") REFERENCES "auth_identities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_role_grants" ADD CONSTRAINT "user_role_grants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_role_grants" ADD CONSTRAINT "user_role_grants_granted_by_user_id_fkey" FOREIGN KEY ("granted_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_role_grants" ADD CONSTRAINT "user_role_grants_revoked_by_user_id_fkey" FOREIGN KEY ("revoked_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_identity_id_user_id_fkey" FOREIGN KEY ("identity_id", "user_id") REFERENCES "auth_identities"("id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_tokens" ADD CONSTRAINT "session_tokens_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "auth_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_tokens" ADD CONSTRAINT "session_tokens_replaced_by_token_id_fkey" FOREIGN KEY ("replaced_by_token_id") REFERENCES "session_tokens"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_attempts" ADD CONSTRAINT "auth_attempts_target_user_id_fkey" FOREIGN KEY ("target_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_attempts" ADD CONSTRAINT "auth_attempts_initiating_session_id_target_user_id_fkey" FOREIGN KEY ("initiating_session_id", "target_user_id") REFERENCES "auth_sessions"("id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_attempts" ADD CONSTRAINT "auth_attempts_consumed_session_id_fkey" FOREIGN KEY ("consumed_session_id") REFERENCES "auth_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_attempts" ADD CONSTRAINT "auth_attempts_consumed_identity_id_target_user_id_fkey" FOREIGN KEY ("consumed_identity_id", "target_user_id") REFERENCES "auth_identities"("id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_auth_event_receipts" ADD CONSTRAINT "external_auth_event_receipts_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "auth_attempts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "identity_audit_events" ADD CONSTRAINT "identity_audit_events_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "identity_audit_events" ADD CONSTRAINT "identity_audit_events_target_user_id_fkey" FOREIGN KEY ("target_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "identity_audit_events" ADD CONSTRAINT "identity_audit_events_identity_id_fkey" FOREIGN KEY ("identity_id") REFERENCES "auth_identities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "identity_audit_events" ADD CONSTRAINT "identity_audit_events_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "auth_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "identity_audit_events" ADD CONSTRAINT "identity_audit_events_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "auth_attempts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A02 invariants not expressible in Prisma schema syntax.
CREATE UNIQUE INDEX auth_identity_one_current_provider ON auth_identities(user_id, provider) WHERE status <> 'retired';
CREATE UNIQUE INDEX auth_identity_current_phone ON auth_identities(telegram_phone_normalized) WHERE status <> 'retired' AND telegram_phone_normalized IS NOT NULL;
CREATE UNIQUE INDEX user_role_one_active ON user_role_grants(user_id, role) WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX session_one_live_refresh ON session_tokens(session_id) WHERE kind = 'refresh' AND consumed_at IS NULL AND revoked_at IS NULL;
ALTER TABLE users ADD CONSTRAINT user_status_dates CHECK (
 (status = 'active' AND blocked_at IS NULL AND archived_at IS NULL) OR
 (status = 'blocked' AND blocked_at IS NOT NULL AND archived_at IS NULL) OR
 (status = 'archived' AND archived_at IS NOT NULL));
ALTER TABLE auth_identities ADD CONSTRAINT identity_shape CHECK (
 (status = 'retired') = (retired_at IS NOT NULL) AND
 ((provider = 'dev_password' AND subject ~ '^[a-z0-9_.-]{3,32}$' AND telegram_phone_normalized IS NULL AND telegram_contact_accepted_at IS NULL) OR
  (provider = 'telegram' AND subject ~ '^[1-9][0-9]{0,15}$' AND telegram_phone_normalized ~ '^\+[1-9][0-9]{6,14}$' AND telegram_phone_normalized IS NOT NULL AND telegram_contact_accepted_at IS NOT NULL)));
ALTER TABLE password_credentials ADD CONSTRAINT password_hash_shape CHECK (length(password_hash) >= 32 AND hash_version > 0);
ALTER TABLE user_role_grants ADD CONSTRAINT role_grant_shape CHECK (
 (source <> 'registration' OR (role = 'renter' AND granted_by_user_id IS NULL)) AND
 (source <> 'operator_action' OR granted_by_user_id IS NOT NULL) AND
 (revoked_at IS NULL OR revoked_at >= granted_at) AND (revoked_at IS NOT NULL OR revoked_by_user_id IS NULL));
ALTER TABLE auth_sessions ADD CONSTRAINT session_dates CHECK (
 last_refreshed_at >= created_at AND absolute_expires_at > created_at AND absolute_expires_at <= created_at + interval '90 days' AND
 idle_expires_at > last_refreshed_at AND idle_expires_at <= last_refreshed_at + interval '30 days' AND idle_expires_at <= absolute_expires_at AND
 ((revoked_at IS NULL AND revoke_reason IS NULL) OR (revoked_at IS NOT NULL AND revoked_at >= created_at AND revoke_reason IS NOT NULL)));
ALTER TABLE session_tokens ADD CONSTRAINT token_shape CHECK (
 token_hash ~ '^[0-9a-f]{64}$' AND expires_at > issued_at AND
 (kind <> 'access' OR (consumed_at IS NULL AND replaced_by_token_id IS NULL AND expires_at <= issued_at + interval '10 minutes')) AND
 (consumed_at IS NULL OR consumed_at >= issued_at) AND
 (replaced_by_token_id IS NULL OR (kind = 'refresh' AND consumed_at IS NOT NULL AND replaced_by_token_id <> id)));
ALTER TABLE auth_attempts ADD CONSTRAINT attempt_shape CHECK (
 provider = 'telegram' AND expires_at = created_at + interval '5 minutes' AND failed_exchange_count BETWEEN 0 AND 5 AND
 initiator_challenge ~ '^[0-9a-f]{64}$' AND start_payload_hash ~ '^[0-9a-f]{64}$' AND
 (handoff_code_hash IS NULL OR handoff_code_hash ~ '^[0-9a-f]{64}$') AND
 ((purpose = 'sign_in' AND target_user_id IS NULL AND initiating_session_id IS NULL) OR
  (purpose = 'link_identity' AND target_user_id IS NOT NULL AND initiating_session_id IS NOT NULL)) AND
 (status NOT IN ('contact_verified', 'approved', 'consumed') OR
  (telegram_subject IS NOT NULL AND contact_phone_normalized IS NOT NULL AND contact_accepted_at IS NOT NULL)) AND
 (status NOT IN ('approved', 'consumed') OR (approved_at IS NOT NULL AND handoff_code_hash IS NOT NULL)) AND
 ((status = 'consumed' AND ((purpose = 'sign_in' AND consumed_session_id IS NOT NULL AND consumed_identity_id IS NULL) OR
                           (purpose = 'link_identity' AND consumed_session_id IS NULL AND consumed_identity_id IS NOT NULL))) OR
  (status <> 'consumed' AND consumed_session_id IS NULL AND consumed_identity_id IS NULL)) AND
 (contact_accepted_at IS NULL OR (contact_accepted_at >= created_at AND contact_accepted_at < expires_at)) AND
 (approved_at IS NULL OR (contact_accepted_at IS NOT NULL AND approved_at >= contact_accepted_at AND approved_at < expires_at)));
ALTER TABLE external_auth_event_receipts ADD CONSTRAINT receipt_shape CHECK (provider = 'telegram' AND length(external_event_id) > 0 AND
 ((processed_at IS NULL AND outcome IS NULL) OR (processed_at IS NOT NULL AND processed_at >= received_at AND outcome IS NOT NULL)));
ALTER TABLE identity_audit_events ADD CONSTRAINT audit_actor CHECK ((actor_kind = 'user') = (actor_user_id IS NOT NULL));
ALTER TABLE auth_rate_limit_buckets ADD CONSTRAINT rate_bucket_shape CHECK (request_count >= 0 AND expires_at > window_started_at AND length(scope) > 0 AND key_hash ~ '^[0-9a-f]{64}$');

CREATE FUNCTION guard_identity_owner() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.id <> OLD.id OR NEW.user_id <> OLD.user_id OR NEW.provider <> OLD.provider OR NEW.subject <> OLD.subject THEN
  RAISE EXCEPTION 'Identity ownership and subject are immutable' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER identity_owner_immutable BEFORE UPDATE ON auth_identities FOR EACH ROW EXECUTE FUNCTION guard_identity_owner();

CREATE FUNCTION guard_password_provider() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP = 'UPDATE' AND NEW.identity_id <> OLD.identity_id THEN
  RAISE EXCEPTION 'Password credential ownership is immutable' USING ERRCODE = '23514';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM auth_identities WHERE id = NEW.identity_id AND provider = 'dev_password') THEN
  RAISE EXCEPTION 'Password requires dev_password identity' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER password_provider BEFORE INSERT OR UPDATE ON password_credentials FOR EACH ROW EXECUTE FUNCTION guard_password_provider();

CREATE FUNCTION ensure_password_exists() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE identity_uuid uuid;
BEGIN
 IF TG_TABLE_NAME = 'auth_identities' THEN identity_uuid := COALESCE(NEW.id, OLD.id);
 ELSE identity_uuid := COALESCE(NEW.identity_id, OLD.identity_id); END IF;
 IF EXISTS (SELECT 1 FROM auth_identities i WHERE i.id = identity_uuid AND i.provider = 'dev_password'
            AND NOT EXISTS (SELECT 1 FROM password_credentials p WHERE p.identity_id = i.id)) THEN
  RAISE EXCEPTION 'Dev identity requires a password credential at commit' USING ERRCODE = '23514';
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER dev_identity_password AFTER INSERT OR UPDATE ON auth_identities DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ensure_password_exists();
CREATE CONSTRAINT TRIGGER password_still_exists AFTER DELETE OR UPDATE ON password_credentials DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ensure_password_exists();

CREATE FUNCTION guard_session_ownership() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.id <> OLD.id OR NEW.user_id <> OLD.user_id OR NEW.identity_id <> OLD.identity_id OR NEW.created_at <> OLD.created_at OR NEW.absolute_expires_at <> OLD.absolute_expires_at THEN
  RAISE EXCEPTION 'Session ownership and absolute deadline are immutable' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER session_ownership BEFORE UPDATE ON auth_sessions FOR EACH ROW EXECUTE FUNCTION guard_session_ownership();

CREATE FUNCTION guard_session_token() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE deadline timestamptz; replacement session_tokens;
BEGIN
 SELECT LEAST(absolute_expires_at, idle_expires_at) INTO deadline FROM auth_sessions WHERE id = NEW.session_id;
 IF NEW.expires_at > deadline THEN RAISE EXCEPTION 'Token outlives session' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'UPDATE' AND (NEW.id <> OLD.id OR NEW.session_id <> OLD.session_id OR NEW.kind <> OLD.kind OR NEW.token_hash <> OLD.token_hash OR NEW.issued_at <> OLD.issued_at OR NEW.expires_at <> OLD.expires_at OR
   (OLD.consumed_at IS NOT NULL AND NEW.consumed_at IS DISTINCT FROM OLD.consumed_at) OR
   (OLD.replaced_by_token_id IS NOT NULL AND NEW.replaced_by_token_id IS DISTINCT FROM OLD.replaced_by_token_id) OR
   (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at)) THEN
  RAISE EXCEPTION 'Token identity, dates and completed lifecycle are immutable' USING ERRCODE = '23514';
 END IF;
 IF NEW.replaced_by_token_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.replaced_by_token_id IS DISTINCT FROM OLD.replaced_by_token_id) THEN
  SELECT * INTO replacement FROM session_tokens WHERE id = NEW.replaced_by_token_id;
  IF NOT FOUND OR replacement.session_id <> NEW.session_id OR replacement.kind <> 'refresh' OR replacement.consumed_at IS NOT NULL OR replacement.issued_at < NEW.consumed_at THEN
   RAISE EXCEPTION 'Replacement must be a new refresh of the same session' USING ERRCODE = '23514';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER session_token_lifecycle BEFORE INSERT OR UPDATE ON session_tokens FOR EACH ROW EXECUTE FUNCTION guard_session_token();

COMMIT;
