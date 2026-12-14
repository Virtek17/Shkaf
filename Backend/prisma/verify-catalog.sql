-- Run after migrate deploy on a dedicated test database or schema.
BEGIN;

DO $$
DECLARE
    point_id uuid := gen_random_uuid();
    device_id uuid := gen_random_uuid();
    cell_id uuid := gen_random_uuid();
    catalog_product_id uuid := gen_random_uuid();
    first_photo text;
BEGIN
    INSERT INTO pickup_points (id, name, address, hours_text)
        VALUES (point_id, 'Test lobby', 'Test address', '09:00-21:00');
    INSERT INTO locker_devices (id, pickup_point_id, code, name)
        VALUES (device_id, point_id, 'test-locker', 'Test locker');
    INSERT INTO locker_cells (id, locker_id, number) VALUES (cell_id, device_id, '01');
    INSERT INTO products (id, name, description, category)
        VALUES (catalog_product_id, 'Test drill', 'A test kit', 'technology');
    INSERT INTO inventory_items (id, product_id, assigned_cell_id, display_code, condition_label)
        VALUES (gen_random_uuid(), catalog_product_id, cell_id, 'test-drill-a', 'good');

    BEGIN
        INSERT INTO inventory_items (id, product_id, assigned_cell_id, display_code, condition_label)
            VALUES (gen_random_uuid(), catalog_product_id, cell_id, 'test-drill-b', 'good');
        RAISE EXCEPTION 'A second item occupied the same cell';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;

    BEGIN
        INSERT INTO locker_devices (id, pickup_point_id, code, name)
            VALUES (gen_random_uuid(), gen_random_uuid(), 'test-orphan', 'Orphan locker');
        RAISE EXCEPTION 'A locker without a pickup point was accepted';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;

    INSERT INTO product_photos (id, product_id, url, position) VALUES
        (gen_random_uuid(), catalog_product_id, 'https://example.com/side.jpg', 1),
        (gen_random_uuid(), catalog_product_id, 'https://example.com/cover.jpg', 0);
    SELECT url INTO first_photo FROM product_photos
        WHERE product_id = catalog_product_id ORDER BY position LIMIT 1;
    IF first_photo IS DISTINCT FROM 'https://example.com/cover.jpg' THEN
        RAISE EXCEPTION 'Photo order did not select the cover';
    END IF;

    BEGIN
        INSERT INTO product_photos (id, product_id, url, position)
            VALUES (gen_random_uuid(), catalog_product_id, 'https://example.com/duplicate.jpg', 0);
        RAISE EXCEPTION 'Duplicate photo position was accepted';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;

    BEGIN
        INSERT INTO kit_items (id, product_id, name, quantity, position)
            VALUES (gen_random_uuid(), catalog_product_id, 'Drill', 0, 0);
        RAISE EXCEPTION 'A kit quantity of zero was accepted';
    EXCEPTION WHEN check_violation THEN NULL;
    END;

    INSERT INTO tariffs (id, product_id, period_code, duration_minutes, amount_minor, active) VALUES
        (gen_random_uuid(), catalog_product_id, 'hour', 60, 15000, true),
        (gen_random_uuid(), catalog_product_id, 'hour', 60, 12000, false);
    BEGIN
        INSERT INTO tariffs (id, product_id, period_code, duration_minutes, amount_minor)
            VALUES (gen_random_uuid(), catalog_product_id, 'hour', 60, 10000);
        RAISE EXCEPTION 'A second active tariff for the same period was accepted';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;

    BEGIN
        INSERT INTO tariffs (id, product_id, period_code, duration_minutes, amount_minor)
            VALUES (gen_random_uuid(), catalog_product_id, 'day', 1440, -1);
        RAISE EXCEPTION 'A negative tariff was accepted';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
END $$;

ROLLBACK;
