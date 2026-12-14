# A07.3 — API собственного профиля

Дата: 2026-11-27. Статус: принят владельцем 2026-11-27 сообщением «А07, А07.3 приняты переходи к А08».
Основание: [контракт A07.1](a07-profile-design.md), исправленный A07.2 принят сообщением «Принято переходи к следующему этапу».

## Реализованные маршруты

Все запросы используют `Authorization: Bearer <accessToken>`. PATCH принимает `Content-Type: application/json`. Ответы имеют `Cache-Control: no-store`.

| Метод / путь | Тело | Результат |
| --- | --- | --- |
| GET `/api/v1/me` | — | Собственный профиль |
| PATCH `/api/v1/me` | `{displayName?,email?}` | Сохранённый полный профиль |
| PATCH `/api/v1/me/preferences` | `{rentalReminders:boolean}` | Сохранённый полный профиль |

Ответ:

```json
{
  "id": "uuid",
  "displayName": "Александр",
  "email": null,
  "preferences": {"rentalReminders": true}
}
```

`preferences` — только группировка JSON-ответа. Настройка хранится в `users.rental_reminders`, отдельной таблицы нет. Тема остаётся на устройстве. Роли, пароли, токены, статус и Telegram-данные не возвращаются этим API.

## Правила ввода

- Имя: trim, 1–50 Unicode-символов, запрещены управляющие и форматирующие символы. Считаются Unicode code points, не визуальные графемы.
- Email: необязательный, trim, максимум 254 символа, базовая проверка формата как в демонстрационном профиле. null и пустая строка очищают значение. Адрес не подтверждается, не становится способом входа и не обязан быть уникальным.
- Напоминания: только boolean; строка `"false"` не принимается.
- PATCH должен содержать хотя бы одно разрешённое поле. Неизвестные поля, theme, userId/id, role/status/password, query-параметры и неверные типы отклоняются. Тело GET не является источником выбора пользователя.
- Пропущенные поля сохраняются. Параллельные изменения разных полей не затирают друг друга. Для одного поля применяется последнее успешно выполненное сохранение.

Ошибки: `{code,message,requestId}`. 400 INVALID_REQUEST; 401 AUTH_REQUIRED; 503 SERVICE_UNAVAILABLE; безопасный 500 INTERNAL_ERROR. Для несуществующего `/me/<id>` — 404 NOT_FOUND. Повреждённый JSON и слишком большой запрос проходят безопасную обработку HTTP-ошибок; лимит штатного body parser — 100 КБ, переполнение даёт 413 INVALID_REQUEST.

## Доступ и транзакции

Профиль выбирается по владельцу действующей access-сессии. Даже operator получает через `/me` только себя. Refresh не подходит вместо access. Отозванная/истёкшая сессия, blocked/archived User, disabled identity и выключенный dev-провайдер дают 401.

Общая операция `identity.AuthService.authorize` используется и текущей сессией A04, и профилем. Users не копирует правила истечения, провайдера и отзыва. В инфраструктуре `PrismaAuthTransaction` подключает её к той же Prisma-транзакции, в которой users читает/изменяет свой профиль.

Порядок: найти токен → заблокировать строку User → удержать SHARE-блокировки session/identity/token → повторно прочитать состояние и сроки → прочитать/сохранить профиль → commit. Выход A04 берёт ту же блокировку User. Если отзыв/блокировка произошли первыми, сохранение отклоняется; если сохранение первым получило блокировку и прошло проверку, оно завершается до отзыва. Прямые изменения session/identity/token также ждут удерживаемых SHARE-блокировок. Будущие административные сценарии должны соблюдать порядок блокировок User → Session → Identity → Token.

Записи профиля не добавляют историю с именем/email в аудит. В технических логах ошибок — только безопасный код и requestId, без тела/токенов. Авторизационный аудит A04 сохранён.

## Где находится код

| Путь в Backend/src | Назначение |
| --- | --- |
| `modules/users/domain/profile.ts` | Поля, правила ввода и порт хранилища |
| `modules/users/application/profile-service.ts` | Чтение и сохранение собственного профиля |
| `modules/users/controllers/profile.controller.ts` | HTTP, Bearer, query и Content-Type |
| `modules/users/infrastructure/prisma-profile-store.ts` | Транзакционная авторизация и запись users |
| `modules/users/infrastructure/profile-provider.ts` | Сборка адаптеров |
| `modules/users/users.module.ts` | Подключение зависимостей Nest |
| `modules/identity/application/auth-service.ts` | Общая проверка действующей сессии |

Domain не зависит от Nest/Prisma. Между модулями используются публичные index. В index users не экспортируется UsersModule: это предотвращает цикл через существующую регистрацию identity → users. Адаптер Prisma из identity используется только инфраструктурой users, не domain.

## Проверка владельцем

Перезапустить backend в `D:\Shkaf\Backend`:

```powershell
npm run start:dev
```

В другом PowerShell войти существующим dev-аккаунтом (подставить свои данные, не отправлять пароль/токены в чат):

```powershell
$base = 'http://127.0.0.1:3000/api/v1'
$credentials = @{login='ваш_логин';password='ваш пароль'} | ConvertTo-Json
$session = Invoke-RestMethod "$base/auth/dev/login" -Method Post -ContentType 'application/json' -Body $credentials
Remove-Variable credentials
$headers = @{Authorization="Bearer $($session.accessToken)"}
Invoke-RestMethod "$base/me" -Headers $headers

$body = @{displayName='Александр';email='alex@example.com'} | ConvertTo-Json
Invoke-RestMethod "$base/me" -Method Patch -Headers $headers -ContentType 'application/json' -Body $body

$body = @{rentalReminders=$false} | ConvertTo-Json
Invoke-RestMethod "$base/me/preferences" -Method Patch -Headers $headers -ContentType 'application/json' -Body $body
Invoke-RestMethod "$base/me" -Headers $headers
```

Изменения сохраняются в локальной БД. После перезапуска сервера войти снова/переиспользовать действующий access и проверить значения. Для проверки запрета после выхода:

```powershell
Invoke-RestMethod "$base/auth/sessions/logout" -Method Post -Headers $headers -ContentType 'application/json' -Body '{}'
Invoke-RestMethod "$base/me" -Headers $headers
```

Последний запрос должен вернуть 401. Без Authorization также 401; попытка передать `role`/`userId` в PATCH с действующей сессией — 400. CORS разрешённых web-origin поддерживает PATCH.

## Проверки агента

Полный `check:ci` выполнен с отдельной временной PostgreSQL: 45 тестов без пропусков, typecheck/lint/build и архитектура без циклов (36 TS-файлов). Проверены старые API вместе с A07.3. `test/profile.test.cjs` покрывает два аккаунта, роль operator, нормализацию/ошибки, частичные конкурентные сохранения, восстановление в новом экземпляре сервера, блокировку/отзыв при ожидающем сохранении, logout, выключенный dev-провайдер и безопасную недоступность БД. Проверки истечения и refresh сохраняются в тестах общей авторизации A04. Фикстуры очищаются, временная БД удаляется.

Схема/миграции не менялись. Мобильный профиль остаётся демонстрационным до A08. Тестовые аккаунты и изменения профиля не применяются к локальной beri; локальная проверка ограничена запуском, публичным каталогом и отказом запросам без доступа.

Локальная проверка прошла: GET /me и PATCH /me/preferences без сессии — 401, каталог — 200 и 16 товаров, данные пользователей до/после совпали. Проверка интерфейса в приложении не выполнялась: A08 ещё не реализован.
