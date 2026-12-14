# A04 — dev-вход и серверные сессии

Дата: 2026-11-26. Статус: принят владельцем сообщением «принято выполняй A06».
Основание: принятые [A01](a01-auth-flow.md), [A02](a02-identity-data-model.md), [A03](a03-identity-migration.md).

## Что реализовано

Регистрация и вход по логину/паролю без подтверждений. Постоянный User получает только роль renter. Пароль, роли и идентификатор пользователя из произвольных полей запроса не принимаются. Одновременно допускаются три активные сессии; четвёртый вход возвращает 409, существующие сессии сохраняются.

Access-токен действует 10 минут, refresh — 30 дней бездействия, абсолютная граница сессии — 90 дней. Токены — независимые случайные 32 байта в base64url; в БД хранится SHA-256. Refresh одноразовый: старый помечается использованным, выдаётся новая пара. Повтор использованного refresh отзывает всю его сессию, остальные устройства сохраняют доступ. Клиент A06 должен обновлять токены одним запросом за раз. Потеря ответа refresh может потребовать повторного входа — согласованный компромисс A01.

Выход отзывает сессию в БД. Выход со всех устройств отзывает все сессии пользователя. Каждый запрос текущей сессии проверяет её сроки, отзыв, статус User, статус AuthIdentity и текущие роли. Изменение роли не требует перевыпуска access. Данные каталога и пунктов остаются публичными.

Новых миграций нет: используется схема A03. Telegram, мобильный интерфейс входа, редактирование профиля и аренды не реализуются этим этапом.

## Настройка

В `Backend/.env`:

```dotenv
AUTH_DEV_ENABLED=true
AUTH_RATE_LIMIT_SECRET=<случайный секрет минимум 32 символа>
```

Для генерации секрета из `D:\Shkaf\Backend`:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Без явного `AUTH_DEV_ENABLED=true` регистрация/вход отключены, ранее выданные dev-сессии также не аутентифицируются. `NODE_ENV=production` вместе с включённым dev-входом останавливает запуск. Неверный флаг и отсутствие секрета при включённом входе тоже останавливают запуск. Секрет находится только на сервере; его изменение сбрасывает привязку действующих rate limit buckets к ключам, поэтому не менять его ради обхода лимитов. При будущем Telegram-адаптере A05 конфигурация общих сессий будет проверена отдельно.

Логин: trim + lowercase, 3–32 символа `a-z`, `0-9`, `_`, `.`, `-`. Пароль: 12–128 Unicode-символов, максимум 512 байт UTF-8, пробелы/регистр сохраняются. Хеширование: асинхронный scrypt, N=32768, r=8, p=3, случайная соль 16 байт, ключ 64 байта; версия формата хранится. Сравнение через timingSafeEqual. Неизвестный логин тоже проходит вычисление KDF. Не более четырёх KDF одновременно на процесс, без неограниченной очереди; переполнение — 429 с Retry-After.

Параметры сверены с [Node.js 24 crypto](https://nodejs.org/docs/latest-v24.x/api/crypto.html#cryptoscryptpassword-salt-keylen-options-callback) и одним из профилей [OWASP scrypt](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#scrypt). Нативных зависимостей не добавлено.

## HTTP-контракт

Префикс `/api/v1/auth`. POST с `Content-Type: application/json`. Неизвестные поля тела отклоняются. Bearer передаётся только через заголовок Authorization. Токены не передавать через URL. Ответы auth имеют `Cache-Control: no-store`.

| Метод и путь | Запрос | Результат |
| --- | --- | --- |
| POST `/dev/register` | `{login,password}` | 201, User/session и пара токенов |
| POST `/dev/login` | `{login,password}` | 200, такой же ответ |
| POST `/sessions/refresh` | `{refreshToken}` | 200, новая пара в той же сессии |
| GET `/sessions/current` | `Authorization: Bearer <accessToken>` | 200, `{userId,sessionId,roles}` |
| POST `/sessions/logout` | Bearer access и `{}`, либо `{refreshToken}` без Bearer | 204; повтор с корректно оформленным токеном тоже 204 |
| POST `/sessions/logout-all` | Bearer access и `{}` | 204; неактивный токен — 401 |

`sessions/current` — проверка аутентификации для A06, не API редактирования профиля A07. Ответы register/login/refresh:

```json
{
  "user": {"userId":"uuid", "sessionId":"uuid", "roles":["renter"]},
  "accessToken":"opaque-token",
  "refreshToken":"opaque-token",
  "accessExpiresAt":"ISO-8601 UTC",
  "refreshExpiresAt":"ISO-8601 UTC"
}
```

Ошибки сценариев: `{code,message,requestId,retryAfterSeconds?}`. 400 INVALID_REQUEST; 401 INVALID_CREDENTIALS/AUTH_REQUIRED; 409 LOGIN_UNAVAILABLE/SESSION_LIMIT_REACHED; 429 RATE_LIMITED; 404 DEV_AUTH_DISABLED; 503 SERVICE_UNAVAILABLE; безопасный 500 INTERNAL_ERROR. Неверный пароль, неизвестный логин и заблокированная/отключённая учётная запись дают одинаковый INVALID_CREDENTIALS. Проверка занятого логина при регистрации предусмотрена A01.

Лимиты хранятся в PostgreSQL, счётчик увеличивается атомарно. Общий лимит регистрации/входа: 30 запросов с IP и 10 по нормализованному логину за фиксированное окно 15 минут; успешные запросы тоже учитываются. Refresh: 120 запросов с IP за минуту. Превышение — 429 с Retry-After. Ключи — HMAC-SHA-256, сырые IP/логины в buckets не записываются; просроченные buckets удаляются при следующей проверке. IP берётся из socket.remoteAddress; X-Forwarded-For не доверяем. При размещении за прокси E01 потребуется отдельно настроить доверенные прокси и пересмотреть лимит общего IP.

## Где искать код

- `Backend/src/modules/identity/domain/`: чистые типы, сроки, правила состояния и порты.
- `identity/application/auth-service.ts`: сценарии, лимиты, проверка credentials, ротация и отзыв.
- `identity/controllers/`: HTTP, валидация, безопасные ошибки.
- `identity/infrastructure/`: Node crypto, Prisma и сборка адаптера хранилища.
- `Backend/src/modules/users/index.ts`: публичная транзакционная операция создания арендатора; запись users/role grants принадлежит users. Её адаптер принимает существующую Prisma-транзакцию; доменные порты identity не зависят от Prisma.
- `Backend/src/config/auth-environment.ts`: разрешение dev-провайдера и проверка секрета.
- `Backend/test/auth.test.cjs`: HTTP/БД, конкуренция, KDF, ограничения и отзыв.

Создание User/роли/identity/credential/первой сессии/аудита — одна транзакция. Уникальность логина защищена БД. Для входа, refresh и выхода используется блокировка строки User; конкурентные сценарии сериализуются. Replay возвращает ошибку **после коммита** отзыва сессии. Audit сохраняет успешную регистрацию, вход, refresh, logout, logout-all, обнаруженный replay и неверные credentials без паролей/токенов. Rate limit, валидация и остальные отказы не создают отдельную audit-запись. Аудит не содержит тел запросов. Политика длительного хранения сессий/аудита — отдельное эксплуатационное решение; использованные refresh нельзя удалять до завершения окна обнаружения replay.

## Самостоятельная проверка

Перезапустить backend из `D:\Shkaf\Backend`:

```powershell
npm run start:build
```

В другом PowerShell создать тестовый аккаунт (данные будут сохранены в локальной БД):

```powershell
$api = 'http://127.0.0.1:3000/api/v1/auth'
$body = @{ login = 'tester01'; password = 'My test password 123!' } | ConvertTo-Json
$session = Invoke-RestMethod "$api/dev/register" -Method Post -ContentType 'application/json' -Body $body
$headers = @{ Authorization = "Bearer $($session.accessToken)" }
Invoke-RestMethod "$api/sessions/current" -Headers $headers
```

Ожидается ваш userId, sessionId, роль renter. При повторной регистрации того же логина — 409; для повторного входа заменить `dev/register` на `dev/login`.

```powershell
$refreshBody = @{ refreshToken = $session.refreshToken } | ConvertTo-Json
$updated = Invoke-RestMethod "$api/sessions/refresh" -Method Post -ContentType 'application/json' -Body $refreshBody
$headers = @{ Authorization = "Bearer $($updated.accessToken)" }
Invoke-RestMethod "$api/sessions/current" -Headers $headers
Invoke-RestMethod "$api/sessions/logout" -Method Post -Headers $headers -ContentType 'application/json' -Body '{}'
Invoke-RestMethod "$api/sessions/current" -Headers $headers
```

Последний запрос должен вернуть 401. Для проверки replay вместо logout повторить запрос со **старым** `$refreshBody`: 401, после него `$updated.accessToken` тоже перестаёт работать. Токены и пароль не прикладывать к отчёту. Экран входа в приложении появится только на отдельно разрешённом A06.

## Проверки агента

Выполнен полный `npm run check:ci` в отдельной временной PostgreSQL-базе: миграции/seed, typecheck, lint, сборка, **34 теста без пропусков**, архитектура без циклов. Проверены конкурентная регистрация и вход, конкурентный refresh, replay, отзыв текущей/всех сессий, восстановление в новом экземпляре приложения, блокировка/отключение identity, изменение ролей, сроки, сохранение лимитов, недоверие X-Forwarded-For, безопасный отказ БД, повреждённый/слишком большой JSON и production-конфигурация. Временная БД удалена.

Локальный dev-вход включён в `.env` с отдельным случайным секретом. Выполнен smoke с локальной `beri` без создания аккаунтов: health, каталог, пункты, 401 для неизвестной сессии и 400 для пустой регистрации. Полные записи всех восьми таблиц каталога до/после совпали: 3 пункта, 16 экземпляров, users=0. Схема не менялась. Frontend и удалённый GitHub CI не запускались: код мобильного приложения не менялся, commit/push не выполнялись.
