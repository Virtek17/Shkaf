BEGIN;

-- Stable IDs scoped to the demo catalog. Keep the namespace when editing this file.
CREATE FUNCTION pg_temp.c04_id(key text) RETURNS uuid
    LANGUAGE sql IMMUTABLE STRICT
    AS $$ SELECT md5('beri:c04:' || key)::uuid $$;

INSERT INTO pickup_points (id, name, address, hours_text) VALUES
    (pg_temp.c04_id('point:main'), 'Холл дома № 12', 'ул. Примерная, 12', 'Ежедневно, 09:00–22:00'),
    (pg_temp.c04_id('point:empty'), 'Холл дома № 24', 'ул. Примерная, 24', 'Ежедневно, 09:00–22:00')
ON CONFLICT (id) DO NOTHING;

INSERT INTO locker_devices (id, pickup_point_id, code, name)
VALUES (pg_temp.c04_id('locker:main'), pg_temp.c04_id('point:main'), 'DEMO-C04-A', 'Демонстрационный шкаф A')
ON CONFLICT (id) DO NOTHING;

INSERT INTO locker_cells (id, locker_id, number)
SELECT pg_temp.c04_id('cell:' || lpad(n::text, 2, '0')), pg_temp.c04_id('locker:main'), lpad(n::text, 2, '0')
FROM generate_series(1, 10) AS cells(n)
ON CONFLICT (id) DO NOTHING;

CREATE TEMP TABLE c04_products (
    key text PRIMARY KEY,
    cell text UNIQUE NOT NULL,
    name text NOT NULL,
    description text NOT NULL,
    category "ProductCategory" NOT NULL,
    hourly_minor integer NOT NULL,
    kit jsonb NOT NULL
) ON COMMIT DROP;

INSERT INTO c04_products VALUES
    ('spatula', '01', 'Шпатель', 'Для мелкого ремонта. При возврате проверьте кромку.', 'technology', 2000,
        '[["Шпатель", 1]]'),
    ('pry-bar', '02', 'Монтировка', 'Цельный инструмент. При возврате проверьте, что он не погнут.', 'technology', 3000,
        '[["Монтировка", 1]]'),
    ('clamp', '03', 'Струбцина', 'Винтовой зажим. При возврате проверьте, что винт крутится и зажим держит.', 'technology', 2500,
        '[["Струбцина", 1]]'),
    ('bike-pump', '04', 'Ручной насос для велосипеда', 'Проверьте насос, шланг и оба переходника.', 'technology', 4000,
        '[["Насос", 1], ["Шланг", 1], ["Переходник", 2]]'),
    ('badminton', '05', 'Набор для бадминтона', 'Перед возвратом пересчитайте ракетки и воланы.', 'leisure', 6000,
        '[["Ракетка", 2], ["Волан", 3], ["Чехол", 1]]'),
    ('bike-repair', '06', 'Набор для ремонта велосипеда', 'Верните мультитул, монтажки и сумку. Заплатки входят в выдачу как расходник.', 'technology', 7000,
        '[["Мультитул", 1], ["Монтажка", 3], ["Сумка", 1]]'),
    ('sewing-machine', '07', 'Мини-швейная машина', 'Проверьте наличие деталей и включение машинки.', 'technology', 11000,
        '[["Швейная машина", 1], ["Педаль", 1], ["Блок питания", 1], ["Шпулька", 2]]'),
    ('action-camera', '08', 'Экшн-камера с креплениями', 'Проверьте комплект, включение камеры и запись видео.', 'leisure', 15000,
        '[["Камера", 1], ["Аккумулятор", 1], ["Кабель", 1], ["Карта памяти", 1], ["Крепление", 2], ["Кейс", 1]]');

INSERT INTO products (id, name, description, category, published)
SELECT pg_temp.c04_id('product:' || key), name, description, category, true FROM c04_products
ON CONFLICT (id) DO NOTHING;

INSERT INTO inventory_items (id, product_id, assigned_cell_id, display_code, condition_label)
SELECT pg_temp.c04_id('item:' || key), pg_temp.c04_id('product:' || key),
       pg_temp.c04_id('cell:' || cell), 'DEMO-C04-' || cell, 'Хорошее'
FROM c04_products
ON CONFLICT (id) DO NOTHING;

INSERT INTO kit_items (id, product_id, name, quantity, position)
SELECT pg_temp.c04_id('kit:' || product.key || ':' || item.position), pg_temp.c04_id('product:' || product.key),
       item.entry ->> 0, (item.entry ->> 1)::integer, (item.position - 1)::integer
FROM c04_products AS product
CROSS JOIN LATERAL jsonb_array_elements(product.kit) WITH ORDINALITY AS item(entry, position)
ON CONFLICT (id) DO NOTHING;

INSERT INTO tariffs (id, product_id, period_code, duration_minutes, amount_minor)
SELECT pg_temp.c04_id('tariff:' || product.key || ':' || period.code), pg_temp.c04_id('product:' || product.key),
       period.code::"TariffPeriod", period.hours * 60, product.hourly_minor * period.hours
FROM c04_products AS product
CROSS JOIN (VALUES ('hour', 1), ('three-hours', 3), ('day', 24)) AS period(code, hours)
ON CONFLICT (id) DO NOTHING;

COMMIT;
