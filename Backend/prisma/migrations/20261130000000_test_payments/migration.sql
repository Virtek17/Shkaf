BEGIN;
-- CreateEnum
CREATE TYPE "PaymentAdapter" AS ENUM ('test');

-- CreateEnum
CREATE TYPE "PaymentAttemptStatus" AS ENUM ('pending', 'unresolved', 'succeeded', 'rejected');

-- CreateEnum
CREATE TYPE "PaymentApplicationState" AS ENUM ('none', 'applied', 'late', 'conflict');

-- CreateEnum
CREATE TYPE "PaymentOutcome" AS ENUM ('success', 'rejected', 'unknown');

-- CreateEnum
CREATE TYPE "PaymentDisposition" AS ENUM ('applied', 'observed', 'late', 'conflict');

-- CreateEnum
CREATE TYPE "PaymentDispatchStatus" AS ENUM ('pending', 'running', 'succeeded', 'failed');

-- CreateTable
CREATE TABLE "payment_attempts" (
    "id" UUID NOT NULL,
    "rental_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "adapter" "PaymentAdapter" NOT NULL DEFAULT 'test',
    "idempotency_key" UUID NOT NULL,
    "request_hash" TEXT NOT NULL,
    "amount_minor" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "status" "PaymentAttemptStatus" NOT NULL DEFAULT 'pending',
    "version" INTEGER NOT NULL DEFAULT 1,
    "application_state" "PaymentApplicationState" NOT NULL DEFAULT 'none',
    "needs_review" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "accepted_at" TIMESTAMPTZ(3),

    CONSTRAINT "payment_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_results" (
    "id" UUID NOT NULL,
    "attempt_id" UUID NOT NULL,
    "adapter" "PaymentAdapter" NOT NULL,
    "event_id" TEXT NOT NULL,
    "payload_hash" TEXT NOT NULL,
    "outcome" "PaymentOutcome" NOT NULL,
    "amount_minor" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "is_canonical" BOOLEAN NOT NULL,
    "disposition" "PaymentDisposition" NOT NULL,
    "reason_code" TEXT,
    "received_at" TIMESTAMPTZ(3) NOT NULL,
    "adapter_occurred_at" TIMESTAMPTZ(3),
    "applied_at" TIMESTAMPTZ(3),
    "applied_rental_version" INTEGER,

    CONSTRAINT "payment_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_dispatch_jobs" (
    "id" UUID NOT NULL,
    "attempt_id" UUID NOT NULL,
    "status" "PaymentDispatchStatus" NOT NULL DEFAULT 'pending',
    "scenario" "PaymentOutcome" NOT NULL,
    "run_at" TIMESTAMPTZ(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL,
    "lease_owner" UUID,
    "lease_token" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(3),
    "last_error_code" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "payment_dispatch_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payment_attempts_rental_id_created_at_id_idx" ON "payment_attempts"("rental_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "payment_attempts_user_id_created_at_id_idx" ON "payment_attempts"("user_id", "created_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_attempts_user_id_idempotency_key_key" ON "payment_attempts"("user_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "payment_results_attempt_id_received_at_id_idx" ON "payment_results"("attempt_id", "received_at", "id");

-- CreateIndex
CREATE INDEX "payment_results_disposition_received_at_id_idx" ON "payment_results"("disposition", "received_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_results_adapter_event_id_payload_hash_key" ON "payment_results"("adapter", "event_id", "payload_hash");

-- CreateIndex
CREATE UNIQUE INDEX "payment_dispatch_jobs_attempt_id_key" ON "payment_dispatch_jobs"("attempt_id");

-- CreateIndex
CREATE INDEX "payment_dispatch_jobs_status_run_at_id_idx" ON "payment_dispatch_jobs"("status", "run_at", "id");

-- CreateIndex
CREATE INDEX "payment_dispatch_jobs_status_locked_until_idx" ON "payment_dispatch_jobs"("status", "locked_until");

-- AddForeignKey
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_rental_id_user_id_fkey" FOREIGN KEY ("rental_id", "user_id") REFERENCES "rentals"("id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_results" ADD CONSTRAINT "payment_results_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "payment_attempts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_dispatch_jobs" ADD CONSTRAINT "payment_dispatch_jobs_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "payment_attempts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX payment_one_open_attempt ON payment_attempts(rental_id) WHERE status IN ('pending','unresolved');
CREATE UNIQUE INDEX payment_one_canonical_event ON payment_results(adapter,event_id) WHERE is_canonical;
ALTER TABLE payment_attempts ADD CONSTRAINT payment_attempt_shape CHECK (
 version>0 AND amount_minor>=0 AND currency='RUB' AND request_hash ~ '^[a-f0-9]{64}$' AND updated_at>=created_at AND
 ((status IN ('pending','unresolved') AND accepted_at IS NULL AND application_state='none') OR
  (status IN ('succeeded','rejected') AND accepted_at IS NOT NULL AND accepted_at>=created_at AND application_state IN ('applied','late','conflict'))) AND
 (application_state NOT IN ('late','conflict') OR needs_review));
ALTER TABLE payment_results ADD CONSTRAINT payment_result_shape CHECK (
 amount_minor>=0 AND currency ~ '^[A-Z]{3}$' AND payload_hash ~ '^[a-f0-9]{64}$' AND length(event_id) BETWEEN 1 AND 128 AND event_id ~ '^[A-Za-z0-9._:-]+$' AND
 (reason_code IS NULL OR reason_code ~ '^[A-Z0-9_]{1,64}$') AND
 ((disposition='applied' AND outcome<>'unknown' AND applied_at IS NOT NULL AND applied_at=received_at AND applied_rental_version>0) OR
  (disposition<>'applied' AND applied_at IS NULL AND applied_rental_version IS NULL)) AND
 (is_canonical OR disposition='conflict'));
ALTER TABLE payment_dispatch_jobs ADD CONSTRAINT payment_dispatch_shape CHECK (
 attempts>=0 AND max_attempts>0 AND attempts<=max_attempts AND lease_token>=0 AND updated_at>=created_at AND run_at>=created_at AND
 ((status='pending' AND lease_owner IS NULL AND locked_until IS NULL AND finished_at IS NULL) OR
  (status='running' AND lease_owner IS NOT NULL AND locked_until IS NOT NULL AND finished_at IS NULL) OR
  (status IN ('succeeded','failed') AND lease_owner IS NULL AND locked_until IS NULL AND finished_at IS NOT NULL AND finished_at>=created_at)) AND
 (last_error_code IS NULL OR last_error_code ~ '^[A-Z0-9_]{1,64}$'));
CREATE FUNCTION payment_attempt_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r rentals;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Payment history cannot be deleted' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' THEN
  SELECT * INTO r FROM rentals WHERE id=NEW.rental_id FOR UPDATE;
  IF NOT FOUND OR ROW(r.user_id,r.amount_minor,r.currency) IS DISTINCT FROM ROW(NEW.user_id,NEW.amount_minor,NEW.currency) OR
   r.status<>'reserved' OR r.payment_state<>'unresolved' OR NEW.created_at<r.reserved_at OR NEW.created_at>=r.reservation_expires_at OR
   NEW.status<>'pending' OR NEW.version<>1 OR NEW.application_state<>'none' OR NEW.needs_review OR
   EXISTS(SELECT 1 FROM payment_attempts WHERE rental_id=NEW.rental_id AND (status='succeeded' OR needs_review)) THEN
    RAISE EXCEPTION 'Payment attempt must match an eligible rental and its price' USING ERRCODE='23514'; END IF;
 ELSE
  IF (to_jsonb(NEW)-ARRAY['status','version','application_state','needs_review','updated_at','accepted_at']) IS DISTINCT FROM
     (to_jsonb(OLD)-ARRAY['status','version','application_state','needs_review','updated_at','accepted_at']) THEN
   RAISE EXCEPTION 'Payment identity is immutable' USING ERRCODE='23514'; END IF;
  IF OLD.status IN ('succeeded','rejected') AND ROW(NEW.status,NEW.accepted_at,NEW.application_state) IS DISTINCT FROM ROW(OLD.status,OLD.accepted_at,OLD.application_state) THEN
   RAISE EXCEPTION 'Final payment outcome is immutable' USING ERRCODE='23514'; END IF;
  IF OLD.status='unresolved' AND NEW.status='pending' OR OLD.needs_review AND NOT NEW.needs_review THEN RAISE EXCEPTION 'Unsafe payment reversal' USING ERRCODE='23514'; END IF;
  IF (to_jsonb(NEW)-ARRAY['version','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['version','updated_at']) THEN
   IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Payment version must advance once' USING ERRCODE='23514'; END IF;
  ELSIF NEW.version<>OLD.version THEN RAISE EXCEPTION 'Payment version without change' USING ERRCODE='23514'; END IF;
 END IF; RETURN NEW;
END $$;
CREATE TRIGGER payment_attempt_guard BEFORE INSERT OR UPDATE OR DELETE ON payment_attempts FOR EACH ROW EXECUTE FUNCTION payment_attempt_guard();
CREATE FUNCTION payment_result_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a payment_attempts;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Payment results are immutable' USING ERRCODE='23514'; END IF;
 SELECT * INTO a FROM payment_attempts WHERE id=NEW.attempt_id;
 IF NOT FOUND OR NEW.adapter<>a.adapter OR NEW.received_at<a.created_at OR
   (ROW(NEW.amount_minor,NEW.currency) IS DISTINCT FROM ROW(a.amount_minor,a.currency) AND NEW.disposition<>'conflict') THEN
  RAISE EXCEPTION 'Payment result target or price mismatch' USING ERRCODE='23514'; END IF;
 IF NOT NEW.is_canonical AND NOT EXISTS(SELECT 1 FROM payment_results WHERE adapter=NEW.adapter AND event_id=NEW.event_id AND is_canonical AND payload_hash<>NEW.payload_hash) THEN
  RAISE EXCEPTION 'Conflicting payment result needs canonical receipt' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER payment_result_guard BEFORE INSERT OR UPDATE OR DELETE ON payment_results FOR EACH ROW EXECUTE FUNCTION payment_result_guard();
CREATE FUNCTION payment_dispatch_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a payment_attempts;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Payment intent cannot be deleted' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' THEN
  SELECT * INTO a FROM payment_attempts WHERE id=NEW.attempt_id;
  IF NOT FOUND OR a.status<>'pending' OR NEW.status<>'pending' OR NEW.attempts<>0 OR NEW.lease_token<>0 OR NEW.created_at<a.created_at THEN
   RAISE EXCEPTION 'Payment dispatch must start pending' USING ERRCODE='23514'; END IF;
 ELSE
  IF ROW(NEW.id,NEW.attempt_id,NEW.scenario,NEW.max_attempts,NEW.created_at) IS DISTINCT FROM ROW(OLD.id,OLD.attempt_id,OLD.scenario,OLD.max_attempts,OLD.created_at) OR
    OLD.status IN ('succeeded','failed') AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Payment dispatch identity or result is immutable' USING ERRCODE='23514'; END IF;
  IF NEW.status='running' AND (OLD.status<>'running' OR NEW.lease_token<>OLD.lease_token) THEN
   IF OLD.run_at>clock_timestamp() OR NEW.lease_token<>OLD.lease_token+1 OR NEW.attempts<>OLD.attempts+1 OR NEW.locked_until<=clock_timestamp() OR
    OLD.status='running' AND OLD.locked_until>clock_timestamp() THEN RAISE EXCEPTION 'Invalid payment lease' USING ERRCODE='23514'; END IF;
  ELSIF ROW(NEW.lease_token,NEW.attempts) IS DISTINCT FROM ROW(OLD.lease_token,OLD.attempts) OR
   OLD.status='running' AND NEW.status='running' AND NEW.lease_owner IS DISTINCT FROM OLD.lease_owner THEN RAISE EXCEPTION 'Stale payment lease' USING ERRCODE='23514'; END IF;
 END IF; RETURN NEW;
END $$;
CREATE TRIGGER payment_dispatch_guard BEFORE INSERT OR UPDATE OR DELETE ON payment_dispatch_jobs FOR EACH ROW EXECUTE FUNCTION payment_dispatch_guard();
CREATE FUNCTION payment_commit_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a payment_attempts; target uuid;
BEGIN
 IF TG_TABLE_NAME='payment_attempts' THEN target:=NEW.id; ELSE target:=NEW.attempt_id; END IF;
 SELECT * INTO a FROM payment_attempts WHERE id=target;
 IF NOT EXISTS(SELECT 1 FROM payment_dispatch_jobs WHERE attempt_id=a.id) THEN RAISE EXCEPTION 'Payment attempt needs durable dispatch' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT 1 FROM rental_events WHERE rental_id=a.rental_id AND request_id=a.id AND type='payment_started' AND to_status='reserved') THEN
  RAISE EXCEPTION 'Payment attempt needs rental start event' USING ERRCODE='23514'; END IF;
 IF a.status IN ('succeeded','rejected') AND NOT EXISTS(SELECT 1 FROM payment_results WHERE attempt_id=a.id AND is_canonical AND disposition IN ('applied','late') AND
  received_at=a.accepted_at AND outcome=CASE WHEN a.status='succeeded' THEN 'success'::"PaymentOutcome" ELSE 'rejected'::"PaymentOutcome" END) THEN
   RAISE EXCEPTION 'Final payment needs its result' USING ERRCODE='23514'; END IF;
 IF a.status IN ('pending','unresolved') AND NOT EXISTS(SELECT 1 FROM rentals WHERE id=a.rental_id AND payment_state='unresolved') THEN
  RAISE EXCEPTION 'Open payment needs unresolved rental projection' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='payment_dispatch_jobs' THEN
  IF NEW.status='succeeded' AND NOT EXISTS(SELECT 1 FROM payment_results WHERE attempt_id=a.id AND is_canonical) THEN
   RAISE EXCEPTION 'Completed dispatch needs saved result' USING ERRCODE='23514'; END IF;
 END IF;
 IF TG_TABLE_NAME='payment_results' THEN
  IF NEW.disposition='applied' AND (a.accepted_at IS DISTINCT FROM NEW.applied_at OR (NEW.outcome='success' AND NOT EXISTS(SELECT 1 FROM rentals WHERE id=a.rental_id AND payment_confirmed_at=NEW.applied_at)) OR a.application_state<>'applied' OR a.status<>CASE WHEN NEW.outcome='success' THEN 'succeeded'::"PaymentAttemptStatus" ELSE 'rejected'::"PaymentAttemptStatus" END) THEN
   RAISE EXCEPTION 'Applied payment needs matching attempt outcome' USING ERRCODE='23514'; END IF;
  IF NEW.disposition IN ('late','conflict') AND NOT a.needs_review THEN RAISE EXCEPTION 'Payment discrepancy needs review' USING ERRCODE='23514'; END IF;
  IF NEW.disposition='applied' AND NOT EXISTS(SELECT 1 FROM rental_events WHERE rental_id=a.rental_id AND sequence=NEW.applied_rental_version AND request_id=NEW.id AND
    type='payment_result_applied' AND effective_at=NEW.applied_at AND NEW.applied_at<(SELECT reservation_expires_at FROM rentals WHERE id=a.rental_id) AND to_status=CASE WHEN NEW.outcome='success' THEN 'waiting_pickup'::"RentalStatus" ELSE 'reserved'::"RentalStatus" END) THEN
   RAISE EXCEPTION 'Applied payment needs matching rental event' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER payment_attempt_commit AFTER INSERT OR UPDATE ON payment_attempts DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION payment_commit_check();
CREATE CONSTRAINT TRIGGER payment_result_commit AFTER INSERT ON payment_results DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION payment_commit_check();
CREATE CONSTRAINT TRIGGER payment_dispatch_commit AFTER INSERT OR UPDATE ON payment_dispatch_jobs DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION payment_commit_check();
COMMIT;
