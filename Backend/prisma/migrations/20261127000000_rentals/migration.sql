BEGIN;

-- CreateEnum
CREATE TYPE "RentalStatus" AS ENUM ('reserved', 'waiting_pickup', 'opening_pickup', 'inspecting', 'active', 'opening_return', 'return_open', 'checking_return', 'review', 'expired', 'cancelled', 'completed');

-- CreateEnum
CREATE TYPE "RentalPaymentState" AS ENUM ('none', 'unresolved', 'confirmed', 'rejected');

-- CreateEnum
CREATE TYPE "RentalStartReason" AS ENUM ('confirmed', 'inspection_timeout');

-- CreateEnum
CREATE TYPE "RentalOperation" AS ENUM ('create_rental', 'cancel_rental');

-- CreateEnum
CREATE TYPE "RentalRequestOutcome" AS ENUM ('processing', 'succeeded', 'rejected');

-- CreateEnum
CREATE TYPE "RentalJobKind" AS ENUM ('reservation_expire', 'pickup_expire', 'inspection_expire');

-- CreateEnum
CREATE TYPE "RentalJobStatus" AS ENUM ('pending', 'running', 'succeeded', 'obsolete', 'failed');

-- CreateEnum
CREATE TYPE "RentalActorKind" AS ENUM ('user', 'system', 'worker');

-- AlterTable
ALTER TABLE "tariffs" ADD COLUMN     "revision" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "rental_quotes" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "inventory_item_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "cell_id" UUID NOT NULL,
    "pickup_point_id" UUID NOT NULL,
    "tariff_id" UUID NOT NULL,
    "tariff_revision" INTEGER NOT NULL,
    "period_code" "TariffPeriod" NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "amount_minor" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "catalog_fingerprint" TEXT NOT NULL,
    "terms_version" TEXT NOT NULL,
    "terms_hash" TEXT NOT NULL,
    "snapshot_version" INTEGER NOT NULL DEFAULT 1,
    "snapshot" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "rental_quotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rentals" (
    "id" UUID NOT NULL,
    "quote_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "inventory_item_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "cell_id" UUID NOT NULL,
    "pickup_point_id" UUID NOT NULL,
    "period_code" "TariffPeriod" NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "amount_minor" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "terms_version" TEXT NOT NULL,
    "terms_hash" TEXT NOT NULL,
    "terms_accepted_at" TIMESTAMPTZ(3) NOT NULL,
    "snapshot_version" INTEGER NOT NULL DEFAULT 1,
    "snapshot" JSONB NOT NULL,
    "status" "RentalStatus" NOT NULL DEFAULT 'reserved',
    "version" INTEGER NOT NULL DEFAULT 1,
    "payment_state" "RentalPaymentState" NOT NULL DEFAULT 'none',
    "reserved_at" TIMESTAMPTZ(3) NOT NULL,
    "reservation_expires_at" TIMESTAMPTZ(3) NOT NULL,
    "payment_confirmed_at" TIMESTAMPTZ(3),
    "pickup_expires_at" TIMESTAMPTZ(3),
    "opened_at" TIMESTAMPTZ(3),
    "inspection_deadline_at" TIMESTAMPTZ(3),
    "started_at" TIMESTAMPTZ(3),
    "start_reason" "RentalStartReason",
    "due_at" TIMESTAMPTZ(3),
    "review_from_status" "RentalStatus",
    "review_reason" TEXT,
    "closed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rentals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_claims" (
    "id" UUID NOT NULL,
    "rental_id" UUID NOT NULL,
    "inventory_item_id" UUID NOT NULL,
    "cell_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "released_at" TIMESTAMPTZ(3),
    "release_reason" TEXT,

    CONSTRAINT "inventory_claims_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rental_requests" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "operation" "RentalOperation" NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "request_hash" TEXT NOT NULL,
    "rental_id" UUID,
    "outcome" "RentalRequestOutcome" NOT NULL DEFAULT 'processing',
    "http_status" INTEGER,
    "response_body" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(3),

    CONSTRAINT "rental_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rental_jobs" (
    "id" UUID NOT NULL,
    "rental_id" UUID NOT NULL,
    "kind" "RentalJobKind" NOT NULL,
    "expected_version" INTEGER NOT NULL,
    "expected_deadline" TIMESTAMPTZ(3) NOT NULL,
    "run_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "RentalJobStatus" NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL,
    "lease_owner" UUID,
    "lease_token" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(3),
    "last_error_code" TEXT,
    "finished_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rental_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rental_events" (
    "id" UUID NOT NULL,
    "rental_id" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "from_status" "RentalStatus",
    "to_status" "RentalStatus" NOT NULL,
    "actor_kind" "RentalActorKind" NOT NULL,
    "actor_user_id" UUID,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effective_at" TIMESTAMPTZ(3) NOT NULL,
    "reason_code" TEXT,
    "request_id" UUID,

    CONSTRAINT "rental_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rental_quotes_user_id_created_at_id_idx" ON "rental_quotes"("user_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "rental_quotes_expires_at_idx" ON "rental_quotes"("expires_at");

-- CreateIndex
CREATE INDEX "rental_quotes_inventory_item_id_idx" ON "rental_quotes"("inventory_item_id");

-- CreateIndex
CREATE INDEX "rental_quotes_tariff_id_idx" ON "rental_quotes"("tariff_id");

-- CreateIndex
CREATE UNIQUE INDEX "rental_quote_ownership_key" ON "rental_quotes"("id", "user_id", "inventory_item_id", "cell_id", "pickup_point_id");

-- CreateIndex
CREATE UNIQUE INDEX "rentals_quote_id_key" ON "rentals"("quote_id");

-- CreateIndex
CREATE INDEX "rentals_user_id_reserved_at_id_idx" ON "rentals"("user_id", "reserved_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "rentals_reserved_at_id_idx" ON "rentals"("reserved_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "rentals_pickup_point_id_reserved_at_id_idx" ON "rentals"("pickup_point_id", "reserved_at" DESC, "id" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "rentals_id_user_id_key" ON "rentals"("id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "rental_claim_target_key" ON "rentals"("id", "inventory_item_id", "cell_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_claims_rental_id_key" ON "inventory_claims"("rental_id");

-- CreateIndex
CREATE INDEX "rental_requests_rental_id_user_id_idx" ON "rental_requests"("rental_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "rental_request_key" ON "rental_requests"("user_id", "operation", "idempotency_key");

-- CreateIndex
CREATE INDEX "rental_jobs_status_run_at_id_idx" ON "rental_jobs"("status", "run_at", "id");

-- CreateIndex
CREATE INDEX "rental_jobs_status_locked_until_idx" ON "rental_jobs"("status", "locked_until");

-- CreateIndex
CREATE UNIQUE INDEX "rental_job_dedupe_key" ON "rental_jobs"("rental_id", "kind", "expected_version");

-- CreateIndex
CREATE UNIQUE INDEX "rental_events_rental_id_sequence_key" ON "rental_events"("rental_id", "sequence");

-- AddForeignKey
ALTER TABLE "rental_quotes" ADD CONSTRAINT "rental_quotes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_quotes" ADD CONSTRAINT "rental_quotes_inventory_item_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "inventory_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_quotes" ADD CONSTRAINT "rental_quotes_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_quotes" ADD CONSTRAINT "rental_quotes_cell_id_fkey" FOREIGN KEY ("cell_id") REFERENCES "locker_cells"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_quotes" ADD CONSTRAINT "rental_quotes_pickup_point_id_fkey" FOREIGN KEY ("pickup_point_id") REFERENCES "pickup_points"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_quotes" ADD CONSTRAINT "rental_quotes_tariff_id_fkey" FOREIGN KEY ("tariff_id") REFERENCES "tariffs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rentals" ADD CONSTRAINT "rental_quote_ownership_fkey" FOREIGN KEY ("quote_id", "user_id", "inventory_item_id", "cell_id", "pickup_point_id") REFERENCES "rental_quotes"("id", "user_id", "inventory_item_id", "cell_id", "pickup_point_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rentals" ADD CONSTRAINT "rentals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rentals" ADD CONSTRAINT "rentals_inventory_item_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "inventory_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rentals" ADD CONSTRAINT "rentals_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rentals" ADD CONSTRAINT "rentals_cell_id_fkey" FOREIGN KEY ("cell_id") REFERENCES "locker_cells"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rentals" ADD CONSTRAINT "rentals_pickup_point_id_fkey" FOREIGN KEY ("pickup_point_id") REFERENCES "pickup_points"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_claims" ADD CONSTRAINT "inventory_claims_rental_id_inventory_item_id_cell_id_fkey" FOREIGN KEY ("rental_id", "inventory_item_id", "cell_id") REFERENCES "rentals"("id", "inventory_item_id", "cell_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_claims" ADD CONSTRAINT "inventory_claims_inventory_item_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "inventory_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_claims" ADD CONSTRAINT "inventory_claims_cell_id_fkey" FOREIGN KEY ("cell_id") REFERENCES "locker_cells"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_requests" ADD CONSTRAINT "rental_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_requests" ADD CONSTRAINT "rental_requests_rental_id_user_id_fkey" FOREIGN KEY ("rental_id", "user_id") REFERENCES "rentals"("id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_jobs" ADD CONSTRAINT "rental_jobs_rental_id_fkey" FOREIGN KEY ("rental_id") REFERENCES "rentals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_events" ADD CONSTRAINT "rental_events_rental_id_fkey" FOREIGN KEY ("rental_id") REFERENCES "rentals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rental_events" ADD CONSTRAINT "rental_events_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Additional invariants beyond the Prisma schema.
CREATE UNIQUE INDEX inventory_claim_one_item ON inventory_claims(inventory_item_id) WHERE released_at IS NULL;
CREATE UNIQUE INDEX inventory_claim_one_cell ON inventory_claims(cell_id) WHERE released_at IS NULL;
CREATE UNIQUE INDEX rental_request_one_creation ON rental_requests(rental_id) WHERE operation = 'create_rental' AND outcome = 'succeeded';

ALTER TABLE tariffs ADD CONSTRAINT tariff_revision_positive CHECK (revision > 0);
CREATE FUNCTION rental_tariff_revision() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP = 'INSERT' THEN
  IF NEW.revision <> 1 THEN RAISE EXCEPTION 'New tariff revision must be one' USING ERRCODE='23514'; END IF;
 ELSE
  IF NEW.revision <> OLD.revision THEN RAISE EXCEPTION 'Tariff revision is server managed' USING ERRCODE='23514'; END IF;
  IF ROW(NEW.product_id,NEW.period_code,NEW.duration_minutes,NEW.amount_minor,NEW.currency,NEW.active)
    IS DISTINCT FROM ROW(OLD.product_id,OLD.period_code,OLD.duration_minutes,OLD.amount_minor,OLD.currency,OLD.active) THEN
   NEW.revision := OLD.revision + 1;
  END IF;
 END IF; RETURN NEW;
END $$;
CREATE TRIGGER tariff_revision_guard BEFORE INSERT OR UPDATE ON tariffs FOR EACH ROW EXECUTE FUNCTION rental_tariff_revision();

CREATE FUNCTION rental_period_valid(period "TariffPeriod", minutes integer) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT CASE period WHEN 'hour' THEN minutes=60 WHEN 'three-hours' THEN minutes=180 WHEN 'day' THEN minutes=1440 ELSE false END
$$;
CREATE FUNCTION rental_object_keys(value jsonb, expected text[]) RETURNS boolean LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE actual text[]; sorted text[];
BEGIN
 IF jsonb_typeof(value) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
 SELECT array_agg(k ORDER BY k) INTO actual FROM jsonb_object_keys(value) AS k;
 SELECT array_agg(k ORDER BY k) INTO sorted FROM unnest(expected) AS k;
 RETURN actual IS NOT DISTINCT FROM sorted;
END $$;
CREATE FUNCTION rental_catalog_fingerprint(value jsonb) RETURNS text LANGUAGE sql IMMUTABLE AS $$
 SELECT encode(sha256(convert_to(jsonb_build_array(value->'inventoryItem',value->'kit',value->'pickupPoint',value->'cell')::text,'UTF8')),'hex')
$$;
CREATE FUNCTION rental_snapshot_valid(q rental_quotes) RETURNS boolean LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE s jsonb := q.snapshot; entry jsonb; positions integer[] := ARRAY[]::integer[]; pos integer;
BEGIN
 IF NOT rental_object_keys(s,ARRAY['version','inventoryItem','kit','pickupPoint','cell','tariff','terms']) OR s->'version' IS DISTINCT FROM '1'::jsonb THEN RETURN false; END IF;
 IF NOT rental_object_keys(s->'inventoryItem',ARRAY['id','productId','displayCode','name','description','conditionLabel','conditionDetails']) OR
  NOT rental_object_keys(s->'pickupPoint',ARRAY['id','name','address']) OR NOT rental_object_keys(s->'cell',ARRAY['id','number']) OR
  NOT rental_object_keys(s->'tariff',ARRAY['id','revision','periodCode','durationMinutes','amountMinor','currency']) OR
  NOT rental_object_keys(s->'terms',ARRAY['version','hash','text']) THEN RETURN false; END IF;
 IF s#>>'{inventoryItem,id}' IS DISTINCT FROM q.inventory_item_id::text OR s#>>'{inventoryItem,productId}' IS DISTINCT FROM q.product_id::text OR
  s#>>'{pickupPoint,id}' IS DISTINCT FROM q.pickup_point_id::text OR s#>>'{cell,id}' IS DISTINCT FROM q.cell_id::text OR
  s#>>'{tariff,id}' IS DISTINCT FROM q.tariff_id::text OR s#>'{tariff,revision}' IS DISTINCT FROM to_jsonb(q.tariff_revision) OR
  s#>>'{tariff,periodCode}' IS DISTINCT FROM q.period_code::text OR s#>'{tariff,durationMinutes}' IS DISTINCT FROM to_jsonb(q.duration_minutes) OR
  s#>'{tariff,amountMinor}' IS DISTINCT FROM to_jsonb(q.amount_minor) OR s#>>'{tariff,currency}' IS DISTINCT FROM q.currency OR
  s#>>'{terms,version}' IS DISTINCT FROM q.terms_version OR s#>>'{terms,hash}' IS DISTINCT FROM q.terms_hash THEN RETURN false; END IF;
 IF jsonb_typeof(s#>'{inventoryItem,name}') IS DISTINCT FROM 'string' OR length(s#>>'{inventoryItem,name}') NOT BETWEEN 1 AND 500 OR
  jsonb_typeof(s#>'{inventoryItem,description}') IS DISTINCT FROM 'string' OR jsonb_typeof(s#>'{inventoryItem,displayCode}') IS DISTINCT FROM 'string' OR jsonb_typeof(s#>'{inventoryItem,conditionLabel}') IS DISTINCT FROM 'string' OR
  jsonb_typeof(s#>'{inventoryItem,conditionDetails}') NOT IN ('string','null') OR
  jsonb_typeof(s#>'{pickupPoint,name}') IS DISTINCT FROM 'string' OR jsonb_typeof(s#>'{pickupPoint,address}') IS DISTINCT FROM 'string' OR
  jsonb_typeof(s#>'{cell,number}') IS DISTINCT FROM 'string' OR jsonb_typeof(s#>'{terms,text}') IS DISTINCT FROM 'string' OR
  length(s#>>'{terms,text}') NOT BETWEEN 1 AND 100000 THEN RETURN false; END IF;
 IF q.terms_hash IS DISTINCT FROM encode(sha256(convert_to(s#>>'{terms,text}','UTF8')),'hex') OR q.catalog_fingerprint IS DISTINCT FROM rental_catalog_fingerprint(s) THEN RETURN false; END IF;
 IF jsonb_typeof(s->'kit') IS DISTINCT FROM 'array' OR jsonb_array_length(s->'kit') > 1000 THEN RETURN false; END IF;
 FOR entry IN SELECT * FROM jsonb_array_elements(s->'kit') LOOP
  IF NOT rental_object_keys(entry,ARRAY['name','quantity','position']) OR jsonb_typeof(entry->'name') IS DISTINCT FROM 'string' OR
    length(entry->>'name') NOT BETWEEN 1 AND 500 OR jsonb_typeof(entry->'quantity') IS DISTINCT FROM 'number' OR
    jsonb_typeof(entry->'position') IS DISTINCT FROM 'number' OR (entry->>'quantity')::integer < 1 OR (entry->>'position')::integer < 0 THEN RETURN false; END IF;
  pos := (entry->>'position')::integer;
  IF pos = ANY(positions) THEN RETURN false; END IF;
  positions := array_append(positions,pos);
 END LOOP;
 RETURN true;
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN RETURN false;
END $$;

ALTER TABLE rental_quotes ADD CONSTRAINT quote_shape CHECK (
 expires_at = created_at + interval '2 minutes' AND tariff_revision > 0 AND rental_period_valid(period_code,duration_minutes) AND
 amount_minor >= 0 AND currency='RUB' AND snapshot_version=1 AND catalog_fingerprint ~ '^[0-9a-f]{64}$' AND
 terms_hash ~ '^[0-9a-f]{64}$' AND length(terms_version) BETWEEN 1 AND 100);
CREATE FUNCTION rental_quote_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE valid boolean;
BEGIN
 IF TG_OP = 'UPDATE' THEN
  IF NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Quote is immutable' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF NOT rental_snapshot_valid(NEW) THEN RAISE EXCEPTION 'Invalid quote snapshot' USING ERRCODE='23514'; END IF;
 SELECT true INTO valid FROM inventory_items i JOIN locker_cells c ON c.id=i.assigned_cell_id
  JOIN locker_devices l ON l.id=c.locker_id JOIN pickup_points p ON p.id=l.pickup_point_id
  JOIN products pr ON pr.id=i.product_id JOIN tariffs t ON t.product_id=pr.id
  WHERE i.id=NEW.inventory_item_id AND i.product_id=NEW.product_id AND c.id=NEW.cell_id AND p.id=NEW.pickup_point_id AND
  t.id=NEW.tariff_id AND t.revision=NEW.tariff_revision AND t.period_code=NEW.period_code AND t.duration_minutes=NEW.duration_minutes AND
  t.amount_minor=NEW.amount_minor AND t.currency=NEW.currency AND t.active AND pr.published AND i.status='in_service' AND
  c.status='available' AND l.status='available' AND p.status='available';
 IF valid IS DISTINCT FROM true THEN RAISE EXCEPTION 'Quote does not match current catalog' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER quote_guard BEFORE INSERT OR UPDATE ON rental_quotes FOR EACH ROW EXECUTE FUNCTION rental_quote_guard();

ALTER TABLE rentals ADD CONSTRAINT rental_shape CHECK (
 version > 0 AND snapshot_version=1 AND amount_minor>=0 AND currency='RUB' AND rental_period_valid(period_code,duration_minutes) AND
 terms_accepted_at=reserved_at AND reservation_expires_at=reserved_at+interval '5 minutes' AND
 ((payment_confirmed_at IS NULL AND pickup_expires_at IS NULL) OR
  (payment_confirmed_at IS NOT NULL AND pickup_expires_at IS NOT NULL AND payment_confirmed_at >= reserved_at AND
   payment_confirmed_at < reservation_expires_at AND pickup_expires_at=payment_confirmed_at+interval '10 minutes' AND payment_state='confirmed')) AND
 ((opened_at IS NULL AND inspection_deadline_at IS NULL) OR
  (opened_at IS NOT NULL AND inspection_deadline_at IS NOT NULL AND inspection_deadline_at=opened_at+interval '5 minutes' AND opened_at >= reserved_at AND payment_confirmed_at IS NOT NULL)) AND
 ((started_at IS NULL AND start_reason IS NULL AND due_at IS NULL) OR
  (started_at IS NOT NULL AND start_reason IS NOT NULL AND due_at IS NOT NULL AND due_at=started_at+duration_minutes*interval '1 minute' AND opened_at IS NOT NULL AND
   ((start_reason='confirmed' AND started_at>=opened_at AND started_at<inspection_deadline_at) OR (start_reason='inspection_timeout' AND started_at=inspection_deadline_at)))) AND
 ((status IN ('expired','cancelled','completed') AND closed_at IS NOT NULL AND closed_at>=reserved_at) OR
  (status NOT IN ('expired','cancelled','completed') AND closed_at IS NULL)) AND
 (status<>'expired' OR (closed_at=reservation_expires_at AND payment_state IN ('none','rejected') AND started_at IS NULL)) AND
 (status<>'cancelled' OR (payment_state IN ('none','rejected') AND started_at IS NULL)) AND
 (closed_at IS NULL OR started_at IS NULL OR closed_at>=started_at) AND
 (status NOT IN ('active','opening_return','return_open','checking_return','completed') OR started_at IS NOT NULL) AND
 (status NOT IN ('reserved','waiting_pickup','opening_pickup','inspecting') OR started_at IS NULL) AND
 (status NOT IN ('waiting_pickup','opening_pickup','inspecting') OR payment_confirmed_at IS NOT NULL) AND
 (status<>'inspecting' OR opened_at IS NOT NULL) AND
 (payment_state<>'confirmed' OR payment_confirmed_at IS NOT NULL) AND
 (status<>'reserved' OR payment_state<>'confirmed') AND
 ((status='review' AND review_from_status IS NOT NULL AND review_from_status NOT IN ('expired','cancelled','completed','review') AND review_reason IS NOT NULL AND length(review_reason) BETWEEN 1 AND 128) OR
  (status<>'review' AND review_from_status IS NULL AND review_reason IS NULL)));
CREATE FUNCTION rental_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE q rental_quotes;
BEGIN
 IF TG_OP='INSERT' THEN
  SELECT * INTO q FROM rental_quotes WHERE id=NEW.quote_id;
  IF NOT FOUND OR ROW(NEW.product_id,NEW.period_code,NEW.duration_minutes,NEW.amount_minor,NEW.currency,NEW.terms_version,NEW.terms_hash,NEW.snapshot_version,NEW.snapshot)
    IS DISTINCT FROM ROW(q.product_id,q.period_code,q.duration_minutes,q.amount_minor,q.currency,q.terms_version,q.terms_hash,q.snapshot_version,q.snapshot) OR
    NEW.reserved_at < q.created_at OR NEW.reserved_at >= q.expires_at OR NEW.status<>'reserved' OR NEW.version<>1 OR NEW.payment_state<>'none' OR
    NEW.payment_confirmed_at IS NOT NULL OR NEW.opened_at IS NOT NULL OR NEW.started_at IS NOT NULL THEN
   RAISE EXCEPTION 'Rental must use the accepted quote' USING ERRCODE='23514';
  END IF;
 ELSE
  IF (to_jsonb(NEW)-ARRAY['status','version','payment_state','payment_confirmed_at','pickup_expires_at','opened_at','inspection_deadline_at','started_at','start_reason','due_at','review_from_status','review_reason','closed_at','updated_at'])
    IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version','payment_state','payment_confirmed_at','pickup_expires_at','opened_at','inspection_deadline_at','started_at','start_reason','due_at','review_from_status','review_reason','closed_at','updated_at']) THEN
   RAISE EXCEPTION 'Rental ownership and agreed terms are immutable' USING ERRCODE='23514';
  END IF;
  IF OLD.status='review' AND NEW.status='review' AND NEW.review_from_status IS DISTINCT FROM OLD.review_from_status THEN RAISE EXCEPTION 'Review origin is immutable' USING ERRCODE='23514'; END IF;
  IF OLD.closed_at IS NOT NULL AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Closed rental is immutable' USING ERRCODE='23514'; END IF;
  IF (to_jsonb(NEW)-ARRAY['version','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['version','updated_at']) THEN
   IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Rental version must advance once' USING ERRCODE='23514'; END IF;
  ELSIF NEW.version<>OLD.version THEN RAISE EXCEPTION 'Version without transition' USING ERRCODE='23514'; END IF;
  IF (OLD.payment_confirmed_at IS NOT NULL AND NEW.payment_confirmed_at IS DISTINCT FROM OLD.payment_confirmed_at) OR
    (OLD.pickup_expires_at IS NOT NULL AND NEW.pickup_expires_at IS DISTINCT FROM OLD.pickup_expires_at) OR
    (OLD.opened_at IS NOT NULL AND NEW.opened_at IS DISTINCT FROM OLD.opened_at) OR
    (OLD.inspection_deadline_at IS NOT NULL AND NEW.inspection_deadline_at IS DISTINCT FROM OLD.inspection_deadline_at) OR
    (OLD.started_at IS NOT NULL AND ROW(NEW.started_at,NEW.start_reason,NEW.due_at) IS DISTINCT FROM ROW(OLD.started_at,OLD.start_reason,OLD.due_at)) THEN
   RAISE EXCEPTION 'Established deadlines and start are immutable' USING ERRCODE='23514';
  END IF;
 END IF; RETURN NEW;
END $$;
CREATE TRIGGER rental_guard BEFORE INSERT OR UPDATE ON rentals FOR EACH ROW EXECUTE FUNCTION rental_guard();

ALTER TABLE inventory_claims ADD CONSTRAINT claim_shape CHECK (
 (released_at IS NULL AND release_reason IS NULL) OR (released_at IS NOT NULL AND released_at>=created_at AND release_reason IS NOT NULL AND length(release_reason) BETWEEN 1 AND 128));
CREATE FUNCTION rental_claim_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE assigned uuid; reserved timestamptz; locker uuid; point uuid; valid boolean;
BEGIN
 IF TG_OP='INSERT' THEN
  SELECT locker_id INTO locker FROM locker_cells WHERE id=NEW.cell_id;
  SELECT pickup_point_id INTO point FROM locker_devices WHERE id=locker;
  PERFORM id FROM pickup_points WHERE id=point FOR NO KEY UPDATE;
  PERFORM id FROM locker_devices WHERE id=locker FOR NO KEY UPDATE;
  PERFORM id FROM locker_cells WHERE id=NEW.cell_id FOR NO KEY UPDATE;
  SELECT assigned_cell_id INTO assigned FROM inventory_items WHERE id=NEW.inventory_item_id FOR NO KEY UPDATE;
  SELECT reserved_at INTO reserved FROM rentals WHERE id=NEW.rental_id;
  SELECT true INTO valid FROM rentals r JOIN inventory_items i ON i.id=r.inventory_item_id
   JOIN locker_cells c ON c.id=i.assigned_cell_id JOIN locker_devices l ON l.id=c.locker_id JOIN pickup_points p ON p.id=l.pickup_point_id
   JOIN products pr ON pr.id=i.product_id WHERE r.id=NEW.rental_id AND c.id=r.cell_id AND c.locker_id=locker AND l.pickup_point_id=point
   AND p.id=r.pickup_point_id AND i.product_id=r.product_id AND i.status='in_service' AND c.status='available' AND l.status='available' AND p.status='available' AND pr.published;
  IF valid IS DISTINCT FROM true OR assigned IS DISTINCT FROM NEW.cell_id OR NEW.released_at IS NOT NULL OR NEW.created_at IS DISTINCT FROM reserved THEN
   RAISE EXCEPTION 'Claim must reserve the current item cell' USING ERRCODE='23514'; END IF;
 ELSE
  IF ROW(NEW.id,NEW.rental_id,NEW.inventory_item_id,NEW.cell_id,NEW.created_at) IS DISTINCT FROM ROW(OLD.id,OLD.rental_id,OLD.inventory_item_id,OLD.cell_id,OLD.created_at) OR
   (OLD.released_at IS NOT NULL AND NEW IS DISTINCT FROM OLD) THEN RAISE EXCEPTION 'Claim identity and release are immutable' USING ERRCODE='23514'; END IF;
 END IF; RETURN NEW;
END $$;
CREATE TRIGGER claim_guard BEFORE INSERT OR UPDATE ON inventory_claims FOR EACH ROW EXECUTE FUNCTION rental_claim_guard();

CREATE FUNCTION rental_placement_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='inventory_items' THEN
  IF ROW(NEW.assigned_cell_id,NEW.product_id) IS DISTINCT FROM ROW(OLD.assigned_cell_id,OLD.product_id) AND
    EXISTS(SELECT 1 FROM inventory_claims WHERE inventory_item_id=OLD.id AND released_at IS NULL) THEN RAISE EXCEPTION 'Claimed item cannot move' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='locker_cells' THEN
  IF NEW.locker_id<>OLD.locker_id AND EXISTS(SELECT 1 FROM inventory_claims WHERE cell_id=OLD.id AND released_at IS NULL) THEN RAISE EXCEPTION 'Claimed cell cannot move' USING ERRCODE='23514'; END IF;
 ELSE
  IF NEW.pickup_point_id<>OLD.pickup_point_id AND EXISTS(SELECT 1 FROM inventory_claims cl JOIN locker_cells c ON c.id=cl.cell_id WHERE c.locker_id=OLD.id AND cl.released_at IS NULL) THEN RAISE EXCEPTION 'Claimed locker cannot move' USING ERRCODE='23514'; END IF;
 END IF; RETURN NEW;
END $$;
CREATE TRIGGER claimed_item_placement BEFORE UPDATE ON inventory_items FOR EACH ROW EXECUTE FUNCTION rental_placement_guard();
CREATE TRIGGER claimed_cell_placement BEFORE UPDATE ON locker_cells FOR EACH ROW EXECUTE FUNCTION rental_placement_guard();
CREATE TRIGGER claimed_locker_placement BEFORE UPDATE ON locker_devices FOR EACH ROW EXECUTE FUNCTION rental_placement_guard();

ALTER TABLE rental_requests ADD CONSTRAINT rental_request_shape CHECK (
 request_hash ~ '^[0-9a-f]{64}$' AND
 ((outcome='processing' AND completed_at IS NULL AND http_status IS NULL AND response_body IS NULL) OR
  (outcome IN ('succeeded','rejected') AND completed_at IS NOT NULL AND completed_at>=created_at AND response_body IS NOT NULL AND http_status IS NOT NULL AND jsonb_typeof(response_body)='object' AND
   ((outcome='succeeded' AND rental_id IS NOT NULL AND ((operation='create_rental' AND http_status=201) OR (operation='cancel_rental' AND http_status=200))) OR
    (outcome='rejected' AND http_status BETWEEN 400 AND 499)))));
CREATE FUNCTION rental_request_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE k text;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF ROW(NEW.id,NEW.user_id,NEW.operation,NEW.idempotency_key,NEW.request_hash,NEW.created_at) IS DISTINCT FROM ROW(OLD.id,OLD.user_id,OLD.operation,OLD.idempotency_key,OLD.request_hash,OLD.created_at) OR
    (OLD.outcome<>'processing' AND NEW IS DISTINCT FROM OLD) THEN RAISE EXCEPTION 'Request result is immutable' USING ERRCODE='23514'; END IF;
 END IF;
 IF NEW.outcome<>'processing' THEN
  FOR k IN SELECT jsonb_object_keys(NEW.response_body) LOOP
   IF k NOT IN ('rentalId','status','inventoryItemId','pickupPointId','periodCode','durationMinutes','amountMinor','currency','termsVersion','reservedAt','reservationExpiresAt','pickupExpiresAt','startedAt','dueAt','serverTime','code','message','requestId','openedAt','inspectionDeadlineAt','reviewReason','closedAt','version') THEN
    RAISE EXCEPTION 'Request response contains an unsupported field' USING ERRCODE='23514'; END IF;
  END LOOP;
  IF NEW.rental_id IS NOT NULL AND NEW.response_body->>'rentalId' IS DISTINCT FROM NEW.rental_id::text THEN RAISE EXCEPTION 'Response rental mismatch' USING ERRCODE='23514'; END IF;
 END IF; RETURN NEW;
END $$;
CREATE TRIGGER rental_request_guard BEFORE INSERT OR UPDATE ON rental_requests FOR EACH ROW EXECUTE FUNCTION rental_request_guard();
CREATE FUNCTION rental_request_complete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM rental_requests WHERE id=NEW.id AND outcome='processing') THEN RAISE EXCEPTION 'Request must complete in its transaction' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER rental_request_complete AFTER INSERT OR UPDATE ON rental_requests DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION rental_request_complete();

ALTER TABLE rental_jobs ADD CONSTRAINT rental_job_shape CHECK (
 expected_version>0 AND run_at>=expected_deadline AND attempts>=0 AND max_attempts>0 AND attempts<=max_attempts AND lease_token>=0 AND
 ((status='running' AND lease_owner IS NOT NULL AND locked_until IS NOT NULL AND finished_at IS NULL) OR
  (status='pending' AND lease_owner IS NULL AND locked_until IS NULL AND finished_at IS NULL) OR
  (status IN ('succeeded','obsolete','failed') AND finished_at IS NOT NULL AND finished_at>=created_at AND lease_owner IS NULL AND locked_until IS NULL)) AND
 (last_error_code IS NULL OR last_error_code ~ '^[A-Z0-9_]{1,64}$'));
CREATE FUNCTION rental_job_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r rentals; expected timestamptz;
BEGIN
 IF TG_OP='INSERT' THEN
  SELECT * INTO r FROM rentals WHERE id=NEW.rental_id;
  expected := CASE NEW.kind WHEN 'reservation_expire' THEN CASE WHEN r.status='reserved' THEN r.reservation_expires_at END
    WHEN 'pickup_expire' THEN CASE WHEN r.status='waiting_pickup' THEN r.pickup_expires_at END
    WHEN 'inspection_expire' THEN CASE WHEN r.status='inspecting' THEN r.inspection_deadline_at END END;
  IF NEW.expected_version IS DISTINCT FROM r.version OR NEW.expected_deadline IS DISTINCT FROM expected OR expected IS NULL OR NEW.status<>'pending' OR NEW.attempts<>0 OR NEW.lease_token<>0 THEN
   RAISE EXCEPTION 'Job must describe the current deadline' USING ERRCODE='23514'; END IF;
 ELSE
  IF ROW(NEW.id,NEW.rental_id,NEW.kind,NEW.expected_version,NEW.expected_deadline,NEW.max_attempts,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.id,OLD.rental_id,OLD.kind,OLD.expected_version,OLD.expected_deadline,OLD.max_attempts,OLD.created_at) OR
    (OLD.status IN ('succeeded','obsolete','failed') AND NEW IS DISTINCT FROM OLD) THEN RAISE EXCEPTION 'Job identity/result is immutable' USING ERRCODE='23514'; END IF;
  IF NEW.status='running' AND (OLD.status<>'running' OR NEW.lease_token<>OLD.lease_token) THEN
   IF OLD.run_at>clock_timestamp() OR NEW.lease_token<>OLD.lease_token+1 OR NEW.attempts<>OLD.attempts+1 OR NEW.locked_until<=clock_timestamp() OR
    (OLD.status='running' AND OLD.locked_until>clock_timestamp()) THEN RAISE EXCEPTION 'Invalid job claim' USING ERRCODE='23514'; END IF;
  ELSIF ROW(NEW.lease_token,NEW.attempts) IS DISTINCT FROM ROW(OLD.lease_token,OLD.attempts) THEN RAISE EXCEPTION 'Stale job token' USING ERRCODE='23514';
  ELSIF OLD.status='running' AND NEW.status='running' AND NEW.lease_owner IS DISTINCT FROM OLD.lease_owner THEN RAISE EXCEPTION 'Worker owner changed without fencing' USING ERRCODE='23514'; END IF;
 END IF; RETURN NEW;
END $$;
CREATE TRIGGER rental_job_guard BEFORE INSERT OR UPDATE ON rental_jobs FOR EACH ROW EXECUTE FUNCTION rental_job_guard();

ALTER TABLE rental_events ADD CONSTRAINT rental_event_shape CHECK (
 sequence>0 AND type ~ '^[a-z][a-z_]{0,63}$' AND ((actor_kind='user')=(actor_user_id IS NOT NULL)) AND effective_at<=occurred_at AND
 (reason_code IS NULL OR reason_code ~ '^[A-Z0-9_]{1,128}$'));
CREATE FUNCTION rental_event_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r rentals; previous "RentalStatus";
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Rental event is append only' USING ERRCODE='23514'; END IF;
 SELECT * INTO r FROM rentals WHERE id=NEW.rental_id;
 IF NEW.sequence IS DISTINCT FROM r.version OR NEW.to_status IS DISTINCT FROM r.status OR NEW.effective_at<r.reserved_at THEN RAISE EXCEPTION 'Event must describe the current transition' USING ERRCODE='23514'; END IF;
 IF NEW.sequence=1 THEN
  IF NEW.from_status IS NOT NULL OR NEW.type<>'reservation_created' OR NEW.to_status<>'reserved' OR NEW.effective_at<>r.reserved_at OR NEW.actor_kind<>'user' OR NEW.actor_user_id IS DISTINCT FROM r.user_id THEN RAISE EXCEPTION 'Invalid initial rental event' USING ERRCODE='23514'; END IF;
 ELSE
  SELECT to_status INTO previous FROM rental_events WHERE rental_id=NEW.rental_id AND sequence=NEW.sequence-1;
  IF NOT FOUND OR NEW.from_status IS DISTINCT FROM previous THEN RAISE EXCEPTION 'Broken rental event sequence' USING ERRCODE='23514'; END IF;
 END IF;
 IF (r.closed_at IS NOT NULL AND NEW.effective_at<>r.closed_at) OR (r.status='active' AND NEW.from_status='inspecting' AND NEW.effective_at IS DISTINCT FROM r.started_at) OR (r.status='review' AND NEW.from_status<>'review' AND r.review_from_status IS DISTINCT FROM NEW.from_status) THEN RAISE EXCEPTION 'Event effective state mismatch' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER rental_event_guard BEFORE INSERT OR UPDATE OR DELETE ON rental_events FOR EACH ROW EXECUTE FUNCTION rental_event_guard();

CREATE FUNCTION rental_commit_invariants() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target uuid; r rentals; active_claims integer; expected_kind "RentalJobKind"; v_deadline timestamptz;
BEGIN
 IF TG_TABLE_NAME='rentals' THEN target:=COALESCE(NEW.id,OLD.id);
 ELSE target:=COALESCE(NEW.rental_id,OLD.rental_id); END IF;
 SELECT * INTO r FROM rentals WHERE id=target;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT count(*) INTO active_claims FROM inventory_claims WHERE rental_id=target AND released_at IS NULL;
 IF (r.closed_at IS NULL AND active_claims<>1) OR (r.closed_at IS NOT NULL AND active_claims<>0) THEN RAISE EXCEPTION 'Rental and active claim must commit together' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT 1 FROM rental_events WHERE rental_id=target AND sequence=r.version AND to_status=r.status) THEN RAISE EXCEPTION 'Rental transition needs its event' USING ERRCODE='23514'; END IF;
 expected_kind:=CASE r.status WHEN 'reserved' THEN 'reservation_expire'::"RentalJobKind" WHEN 'waiting_pickup' THEN 'pickup_expire'::"RentalJobKind" WHEN 'inspecting' THEN 'inspection_expire'::"RentalJobKind" END;
 v_deadline:=CASE r.status WHEN 'reserved' THEN r.reservation_expires_at WHEN 'waiting_pickup' THEN r.pickup_expires_at WHEN 'inspecting' THEN r.inspection_deadline_at END;
 IF expected_kind IS NOT NULL AND NOT EXISTS(SELECT 1 FROM rental_jobs WHERE rental_id=target AND kind=expected_kind AND expected_version=r.version AND expected_deadline=v_deadline AND status IN ('pending','running','failed')) THEN RAISE EXCEPTION 'Rental deadline needs a durable job' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER rental_commit_check AFTER INSERT OR UPDATE ON rentals DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION rental_commit_invariants();
CREATE CONSTRAINT TRIGGER claim_commit_check AFTER INSERT OR UPDATE OR DELETE ON inventory_claims DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION rental_commit_invariants();
CREATE CONSTRAINT TRIGGER job_commit_check AFTER INSERT OR UPDATE OR DELETE ON rental_jobs DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION rental_commit_invariants();

COMMIT;
