-- C08 layout: two original points plus MIDiS. Also corrects the previous three-extra-points seed.
BEGIN;

CREATE FUNCTION pg_temp.c08_id(key text) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT
    AS $$ SELECT md5('beri:c08:points:' || key)::uuid $$;
CREATE FUNCTION pg_temp.c04_id(key text) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT
    AS $$ SELECT md5('beri:c04:' || key)::uuid $$;

CREATE TEMP TABLE c08_source ON COMMIT DROP AS
SELECT i.product_id, right(i.display_code, 2) AS cell FROM inventory_items i
WHERE i.display_code IN ('DEMO-C04-01', 'DEMO-C04-02', 'DEMO-C04-03', 'DEMO-C04-04',
                         'DEMO-C04-05', 'DEMO-C04-06', 'DEMO-C04-07', 'DEMO-C04-08');
DO $$ BEGIN
    IF (SELECT count(*) FROM c08_source) <> 8 OR
       (SELECT count(*) FROM pickup_points WHERE id IN (pg_temp.c04_id('point:main'), pg_temp.c04_id('point:empty'))) <> 2 THEN
        RAISE EXCEPTION 'Requires the two original C04 points and eight C04 products.';
    END IF;
    IF EXISTS (SELECT 1 FROM c08_source s JOIN products p ON p.id = s.product_id
               WHERE NOT p.published OR NOT EXISTS (SELECT 1 FROM tariffs t WHERE t.product_id = p.id AND t.active)) THEN
        RAISE EXCEPTION 'C04 products must be published and have active tariffs. Existing edits were not overwritten.';
    END IF;
END $$;

-- Rename only the untouched original default; preserve the owner's name (house 18).
UPDATE pickup_points SET name = 'Холл дома № 18'
WHERE id = pg_temp.c04_id('point:main') AND name = 'Холл дома № 12';

-- Reuse the previous empty fixture identity; no new duplicate point on repeat runs.
INSERT INTO pickup_points (id, name, address, hours_text)
VALUES (pg_temp.c08_id('point:empty'), 'Холл МИДиС', 'МИДиС · холл', 'Ежедневно, круглосуточно')
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, address = EXCLUDED.address
WHERE pickup_points.name = 'Тест — пустой шкаф';

-- The mixed fixture belongs to the existing house 24, not an extra point.
INSERT INTO locker_devices (id, pickup_point_id, code, name) VALUES
    (pg_temp.c08_id('locker:mixed'), pg_temp.c04_id('point:empty'), 'DEMO-C08-MIXED', 'Шкаф дома № 24'),
    (pg_temp.c08_id('locker:empty'), pg_temp.c08_id('point:empty'), 'DEMO-C08-EMPTY', 'Шкаф МИДиС')
ON CONFLICT (id) DO UPDATE SET pickup_point_id = EXCLUDED.pickup_point_id;

INSERT INTO locker_cells (id, locker_id, number)
SELECT pg_temp.c08_id('cell:' || p.key || ':' || lpad(n::text, 2, '0')),
       pg_temp.c08_id('locker:' || p.key), lpad(n::text, 2, '0')
FROM (VALUES ('mixed'), ('empty')) AS p(key) CROSS JOIN generate_series(1, 8) AS cells(n)
ON CONFLICT (id) DO NOTHING;

INSERT INTO inventory_items (id, product_id, assigned_cell_id, display_code, condition_label, status)
SELECT pg_temp.c08_id('item:mixed:' || s.cell), s.product_id,
       pg_temp.c08_id('cell:mixed:' || s.cell), 'DEMO-C08-MIXED-' || s.cell, 'Хорошее',
       CASE WHEN s.cell IN ('06', '07', '08') THEN 'maintenance'::"InventoryStatus"
            ELSE 'in_service'::"InventoryStatus" END
FROM c08_source s ON CONFLICT (id) DO NOTHING;

-- Remove only the unused extra full-fixture items and their exact demo-owned cells/device/points.
-- Foreign keys prevent deleting unexpected linked records; the whole correction is atomic.
DELETE FROM inventory_items i USING generate_series(1, 8) AS cells(n)
WHERE i.id = pg_temp.c08_id('item:full:' || lpad(n::text, 2, '0'))
  AND i.display_code = 'DEMO-C08-FULL-' || lpad(n::text, 2, '0');
DELETE FROM locker_cells c USING generate_series(1, 8) AS cells(n)
WHERE c.id = pg_temp.c08_id('cell:full:' || lpad(n::text, 2, '0'));
DELETE FROM locker_devices WHERE id = pg_temp.c08_id('locker:full') AND code = 'DEMO-C08-FULL';
DELETE FROM pickup_points WHERE id IN (pg_temp.c08_id('point:full'), pg_temp.c08_id('point:mixed'));

-- The full demonstration cabinet has eight occupied cells. Keep any nonempty original extra cells.
DELETE FROM locker_cells c
WHERE c.id IN (pg_temp.c04_id('cell:09'), pg_temp.c04_id('cell:10'))
  AND NOT EXISTS (SELECT 1 FROM inventory_items i WHERE i.assigned_cell_id = c.id);

COMMIT;
