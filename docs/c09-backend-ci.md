# C09 — CI backend и API-контракт

Дата: 2026-11-26. Статус: принято владельцем 2026-11-26: «Принято, приступай к следующему». Следующий этап — A01. Удалённый GitHub run агентом не выполнялся.

## Что выполняется

В `.github/workflows/check.yml` сохранён frontend job и добавлен независимый job «Backend / PostgreSQL contract». Он запускается при push и pull_request на Ubuntu с Node.js 24 и сервисом PostgreSQL 18. PostgreSQL имеет healthcheck; лимит backend job — 15 минут. Workflow имеет только `contents: read`, доступа к реальной инфраструктуре и секретов БД не требует.

После `npm ci` выполняется `npm run check:ci`:

1. Проверка, что DATABASE_URL и TEST_DATABASE_URL совпадают и указывают на базу с тестовым префиксом.
2. Миграции C03 в отдельную пустую БД.
3. Базовые демоданные C04.
4. Типы, линтер, сборка, тесты, проверка циклов.

В CI оба PostgreSQL-набора обязательны. Отсутствие/неверный TEST_DATABASE_URL завершает проверку ошибкой вместо зелёного результата с пропущенными тестами. Имена `beri_c05_test_*` и `beri_c06_test_*` оставлены совместимыми с существующей защитой интеграционных тестов; номер префикса не обозначает текущий этап.

Пароль `ci_test_only` относится только к одноразовому service container, это не пароль локальной или рабочей БД. После завершения job контейнер удаляется платформой GitHub Actions. Deploy отсутствует. Схема service container соответствует [документации GitHub](https://docs.github.com/en/actions/tutorials/use-containerized-services/create-postgresql-service-containers).

## Контракт

Проверяется принятый S03 реальными HTTP-запросами к NestJS с PostgreSQL: поля и типы списка/детали, цены в копейках и валюта, отсутствие лишних публичных полей, комплект, действующие тарифы и порядок фото; фильтры и поиск; пустой результат; доступность и счётчики; ошибки 400/404/503 с requestId. Дополнительно усилены проверки типов полей каталога, целой цены и точного набора полей детали.

Проверки ручные по контракту S03, это не генерация OpenAPI. Frontend остаётся отдельным job. Базовая тестовая фикстура — два пункта и восемь вещей C04; пользовательские три шкафа и сгенерированные картинки в CI не загружаются и локально не изменяются.

## Локальное воспроизведение

Создайте отдельную пустую базу, например `beri_c06_test_manual`, в локальном контейнере:

```powershell
cd D:\Shkaf\Backend
docker compose up -d
docker compose exec -T postgres psql -U beri -d postgres -c "CREATE DATABASE beri_c06_test_manual"
$env:DATABASE_URL = 'postgresql://beri:ВАШ_URL_ENCODED_ПАРОЛЬ@127.0.0.1:5432/beri_c06_test_manual?schema=public'
$env:TEST_DATABASE_URL = $env:DATABASE_URL
$env:CI = 'true'
npm run check:ci
```

Пароль взять из своего локального окружения и URL-кодировать специальные символы; не публиковать его. Для этой команды не использовать `beri`: guard отклонит такое имя. Ожидаемый результат — 20 тестов, 0 failed, 0 skipped, успешная проверка типов, линтера и импортов.

После завершения тестовый адрес нужно убрать из терминала, чтобы последующие команды снова использовали `.env`:

```powershell
docker compose exec -T postgres psql -U beri -d postgres -c "DROP DATABASE beri_c06_test_manual"
Remove-Item Env:DATABASE_URL, Env:TEST_DATABASE_URL, Env:CI -ErrorAction SilentlyContinue
```

Удаляется только отдельная тестовая база с указанным именем, локальная `beri` не затрагивается.

## Проверка в GitHub

После отправки изменений владельцем открыть **Actions → Check application**. Должны завершиться оба job: существующий frontend `check` и новый «Backend / PostgreSQL contract». В backend посмотреть шаг «Migrations, seed and mandatory API contract checks»: 20 тестов без пропусков. Для воспроизведения падения изменить ожидаемое поле контракта в отдельной тестовой ветке и убедиться, что тесты отклоняют несовместимый ответ; затем вернуть изменение.

## Проверки агента

- Локальный `npm run check:ci` с `CI=true` прошёл на новой временной PostgreSQL 18: миграция, seed, типы, линтер, сборка, 20 тестов без пропусков и архитектурный граф. Тестовая база удалена в finally.
- Frontend `npm run check`: 41 тест, типы, линтер и архитектура — успешно.
- YAML workflow разобран установленным js-yaml; проверено наличие обоих job, PostgreSQL 18 и команды check:ci.
- Реальный удалённый запуск GitHub Actions не выполнялся: commit/push не запрашивались. Успешный локальный запуск не выдаётся за успешный GitHub run. Просмотр результата в Actions остаётся частью приёмки владельца.
- Docker Desktop и локальный контейнер PostgreSQL запущены для теста. Данные `beri` не изменялись.
