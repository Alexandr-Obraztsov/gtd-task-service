# API GTD Task Service

Базовый URL: `http://localhost:3000`. Все тела запросов и ответов — JSON
(`Content-Type: application/json`). Защищённые маршруты требуют заголовок
`Authorization: Bearer <accessToken>`. Интерактивная документация — Swagger UI
на `/api-docs`, спецификация OpenAPI — `docs/openapi.json` и `GET /api-docs/openapi.json`.

## Формат ошибок

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Некорректные данные запроса",
    "details": [
      { "location": "body", "field": "email", "message": "\"email\" должно быть корректным email", "type": "string.email" }
    ]
  }
}
```

`details` есть только у ошибок валидации. В development у ошибок 500 добавляется `debug`.

| HTTP | code | Когда |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Не прошла Joi-валидация, лишнее поле, некорректный JSON, `scheduled` без `dueDate` |
| 401 | `TOKEN_MISSING` | Нет заголовка `Authorization` |
| 401 | `TOKEN_INVALID` | Подпись, формат или тип токена неверны, пользователь удалён |
| 401 | `TOKEN_EXPIRED` | Истёк access-токен — вызвать `/auth/refresh` |
| 401 | `INVALID_CREDENTIALS` | Неверный email или пароль |
| 401 | `REFRESH_TOKEN_MISSING` / `REFRESH_TOKEN_INVALID` | Нет cookie или токен отозван, истёк, подделан |
| 403 | `INSUFFICIENT_ROLE` | Роль ниже требуемой |
| 403 | `FOREIGN_RESOURCE` | Обращение к чужой задаче, контексту, проекту или уведомлению |
| 403 | `ADMIN_ONLY` | Удаление задачи ролью ниже admin |
| 403 | `CORS_REJECTED` | `Origin` не входит в `CORS_ORIGINS` |
| 404 | `NOT_FOUND` | Нет ресурса или маршрута; чужой контекст или проект в теле задачи |
| 409 | `CONFLICT` | Email уже занят, дубликат контекста, попытка изменить свою роль или удалить себя |
| 413 | `PAYLOAD_TOO_LARGE` | Тело больше `BODY_LIMIT` (10 КБ) |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Тело не `application/json` |
| 423 | `ACCOUNT_LOCKED` | 5 неудачных входов подряд; заголовок `Retry-After` в секундах |
| 429 | `TOO_MANY_REQUESTS` | Превышен лимит; заголовки `RateLimit`, `RateLimit-Policy` |
| 500 | `INTERNAL_ERROR` | Непредвиденная ошибка |
| 503 | — | `/health/ready`: недоступна база данных |

## Пагинация

Списки принимают `limit` (1–100, по умолчанию 20; у уведомлений — 50) и `offset` (≥ 0) и возвращают:

```json
{ "items": [ ... ], "total": 42, "limit": 20, "offset": 0 }
```

Права на списки едины для задач, контекстов и проектов: `user` видит только свои;
`moderator` и `admin` видят все или передают `ownerId` — чужой `ownerId` для `user` даёт
403 `FOREIGN_RESOURCE` и запись в журнал безопасности.

---

## Аутентификация

### POST /auth/register — публичный

Тело: `email` (до 254 символов), `password` (8–72 символа, буква, цифра, спецсимвол).
Другие поля запрещены. Роль всегда `user`.

```json
{ "email": "ivan@example.com", "password": "Str0ng!pass" }
```

`201`:

```json
{ "user": { "id": 4, "email": "ivan@example.com", "role": "user", "emailNotifications": true,
            "createdAt": "2026-11-30T10:00:00.000Z", "updatedAt": "2026-11-30T10:00:00.000Z" } }
```

Ошибки: 400, 409, 413, 415, 429.

### POST /auth/login — публичный

```json
{ "email": "ivan@example.com", "password": "Str0ng!pass" }
```

`200` + cookie `refreshToken` (`HttpOnly; SameSite=Strict; Path=/auth`; при `COOKIE_SAMESITE=none` — `SameSite=None; Secure`):

```json
{ "user": { "id": 4, "email": "ivan@example.com", "role": "user", "emailNotifications": true, "createdAt": "…", "updatedAt": "…" },
  "accessToken": "eyJhbGciOiJIUzI1NiIs…", "tokenType": "Bearer" }
```

Ошибки: 400, 401 `INVALID_CREDENTIALS`, 423 `ACCOUNT_LOCKED`, 429.

### POST /auth/refresh — cookie `refreshToken`

Тело не требуется. Отзывает предъявленный refresh-токен и выдаёт новую пару:
ответ как у `/auth/login`. Повторное предъявление отозванного токена отзывает
все сессии пользователя. Ошибки: 401 `REFRESH_TOKEN_MISSING` / `REFRESH_TOKEN_INVALID`, 429.

### POST /auth/logout — cookie `refreshToken`

Отзывает refresh-токен и очищает cookie. `204` без тела.

### GET /auth/me — любая роль

`200`:

```json
{ "user": { "id": 4, "email": "ivan@example.com", "role": "user", "emailNotifications": true,
            "createdAt": "…", "updatedAt": "…" } }
```

Ошибки: 400, 401.

### PATCH /auth/me — предпочтения уведомлений, любая роль

Тело: `emailNotifications` (boolean, обязательно), другие поля запрещены.
Управляет доставкой писем напоминаний (см. раздел «Уведомления и напоминания»).

```json
{ "emailNotifications": false }
```

`200`: публичный пользователь с обновлённым `emailNotifications`. Ошибки: 400, 401, 413, 415.

---

## Пользователи

### GET /users — moderator, admin

Query: `role` (`user` | `moderator` | `admin`), `limit`, `offset`.

```
GET /users?role=user&limit=10
```

`200`: страница пользователей. Ошибки: 400, 401, 403 `INSUFFICIENT_ROLE`.

### GET /users/:id — moderator, admin

`200`: `{ "id": 3, "email": "user@gtd.local", "role": "user", "emailNotifications": true, "createdAt": "…", "updatedAt": "…" }`.
Ошибки: 400, 401, 403, 404.

### PATCH /users/:id/role — admin

```json
{ "role": "moderator" }
```

`200`: пользователь с новой ролью. Ошибки: 400, 401, 403, 404, 409 (своя роль).

### DELETE /users/:id — admin

`204`. Вместе с пользователем удаляются его задачи, контексты, проекты, уведомления и refresh-токены.
Ошибки: 400, 401, 403, 404, 409 (удаление себя).

---

## Контексты

Имя: начинается с `@`, затем буквы, цифры, `_`, `-`; длина 2–50; уникально у владельца.
`isPublic` (boolean, по умолчанию `false`) — показывать ли контекст в публичном каталоге.

### GET /contexts/public — публичный, без токена

Каталог контекстов, которые владельцы отметили `isPublic: true`: готовые имена,
которые можно взять себе. Query: `limit`, `offset`. Отдаются только `id`, `name`,
`ownerId`, `createdAt`: `ownerId` нужен клиенту, чтобы помечать «Ваш» по
принадлежности, и не раскрывает ничего, кроме факта «контекст принадлежит
владельцу» (e-mail и роль владельца не отдаются).

```json
{ "items": [ { "id": 3, "name": "@calls", "ownerId": 2, "createdAt": "…" } ], "total": 1, "limit": 20, "offset": 0 }
```

Ошибки: 400 (например, `limit=0` или неизвестный параметр), 429.

### GET /contexts — любая роль

Query: `ownerId`, `limit`, `offset`. Права — см. «Пагинация».

### POST /contexts — любая роль

```json
{ "name": "@office", "isPublic": false }
```

`201`:

```json
{ "id": 4, "name": "@office", "isPublic": false, "ownerId": 4, "createdAt": "…", "updatedAt": "…" }
```

Ошибки: 400, 401, 409.

### GET /contexts/:id — владелец, moderator, admin

`200` или 400, 401, 403 `FOREIGN_RESOURCE`, 404.

### PATCH /contexts/:id — владелец

Непустое подмножество `name`, `isPublic`, например `{ "isPublic": true }`.
`200` или 400, 401, 403, 404, 409.

### DELETE /contexts/:id — владелец, admin

`204`. У задач этого контекста `contextId` становится `null`. Ошибки: 400, 401, 403, 404.

---

## Проекты

Проект группирует задачи. Статусы: `active` (по умолчанию), `someday`, `done`.

| Поле | Тип | Правила |
|---|---|---|
| `name` | string | 1–100 символов, обязательно при создании |
| `description` | string | до 1000 символов, по умолчанию `''` |
| `status` | enum | `active`, `someday`, `done` |
| `completedAt` | ISO 8601 \| null | только для чтения; ставит сервер при переходе в `done` |

Каждый проект в ответе дополнен полем `stats`, которое сервер считает по задачам проекта:

```json
{ "total": 5, "done": 2, "active": 3, "nextActionId": 42, "nextActionTitle": "Подготовить отчёт" }
```

`nextActionId` / `nextActionTitle` — первая задача со статусом `next`
(сортировка `dueDate` пустые в конце, затем `id`); `null`, если такой нет.

### GET /projects — любая роль

Query: `ownerId`, `status`, `limit`, `offset`. Сортировка `name ASC, id ASC`.
Права — см. «Пагинация».

```json
{ "items": [ { "id": 1, "ownerId": 4, "name": "Курсовая работа", "description": "Разделы 1–3",
               "status": "active", "completedAt": null,
               "createdAt": "…", "updatedAt": "…",
               "stats": { "total": 5, "done": 2, "active": 3, "nextActionId": 42, "nextActionTitle": "Подготовить отчёт" } } ],
  "total": 1, "limit": 20, "offset": 0 }
```

Ошибки: 400, 401, 403.

### POST /projects — любая роль

```json
{ "name": "Курсовая работа", "description": "Разделы 1–3", "status": "active" }
```

`201`: созданный проект с `stats` (у нового — нули). Создание со статусом `done` ставит `completedAt`.
Ошибки: 400, 401, 413, 415.

### GET /projects/:id — владелец, moderator, admin

`200`: проект с `stats`. Ошибки: 400, 401, 403 `FOREIGN_RESOURCE`, 404.

### PATCH /projects/:id — только владелец

Непустое подмножество `name`, `description`, `status`. Переход в `done` ставит
`completedAt = now`, выход из `done` обнуляет его.

```json
{ "status": "done" }
```

`200`: проект с `stats`. Ошибки: 400, 401, 403 `FOREIGN_RESOURCE` (чужой проект — в том числе
для `moderator`), 404, 413, 415.

### DELETE /projects/:id — владелец, admin

`204`. Сами задачи не удаляются: у них `projectId` становится `null`.
Ошибки: 400, 401, 403 `FOREIGN_RESOURCE`, 404.

---

## Задачи

| Поле | Тип | Правила |
|---|---|---|
| `title` | string | 1–200 символов, обязательно при создании |
| `notes` | string | до 2000 символов |
| `status` | enum | `inbox` (по умолчанию), `next`, `waiting`, `scheduled`, `someday`, `done` |
| `dueDate` | ISO 8601 \| null | 2000–2100 год; обязательна для статуса `scheduled` |
| `remindAt` | ISO 8601 \| null | 2000–2100 год; момент напоминания |
| `contextId` | integer \| null | контекст владельца задачи |
| `projectId` | integer \| null | проект владельца задачи |
| `waitingFor` | string \| null | до 200 символов; кого или чего ждут (для статуса `waiting`) |

Поля `id`, `ownerId`, `createdAt`, `updatedAt`, `completedAt`, `previousStatus`,
`remindedAt`, `dueRemindedAt` задаёт сервер; попытка передать их — 400.

| Серверное поле | Значение |
|---|---|
| `completedAt` | Когда задача стала `done` (время сервера); `null` вне статуса `done` |
| `previousStatus` | Статус до перехода в `done`; `null`, если задача создана сразу со статусом `done` |
| `remindedAt` | Когда планировщик создал уведомление по `remindAt` |
| `dueRemindedAt` | Когда планировщик создал уведомление по `dueDate` |

Правила статусов и дат:

- переход в `done`: `completedAt = now`, `previousStatus = <статус до изменения>`;
- выход из `done` (в любой другой статус): `completedAt = null`, `previousStatus` сохраняется;
- статус `scheduled` требует непустого `dueDate` в итоговом состоянии задачи (создание,
  `PUT`, `PATCH`), иначе 400 с деталью по полю `dueDate`;
- изменился `remindAt` — планировщикный флаг `remindedAt` сбрасывается в `null`;
  изменилась `dueDate` — сбрасывается `dueRemindedAt`; не изменились — флаги сохраняются;
- ссылка на чужой `contextId` или `projectId` — 404 `NOT_FOUND`.

### GET /tasks — любая роль

Query: `status`, `contextId`, `projectId`, `ownerId`, `dueBefore` (ISO 8601), `q`
(подстрока названия без учёта регистра, 1–100 символов), `limit`, `offset`.
Права `ownerId` — см. «Пагинация». Сортировка: `dueDate` (пустые в конце), затем `id`.

```
GET /tasks?status=next&projectId=1
```

```json
{ "items": [ { "id": 4, "title": "Подготовить отчёт", "notes": "", "status": "next",
               "dueDate": null, "remindAt": "2026-11-25T10:00:00.000Z", "contextId": 4, "projectId": 1,
               "completedAt": null, "previousStatus": null, "waitingFor": null,
               "remindedAt": null, "dueRemindedAt": null,
               "ownerId": 4, "createdAt": "…", "updatedAt": "…" } ],
  "total": 1, "limit": 20, "offset": 0 }
```

Ошибки: 400 (например, `status=wrong`), 401, 403.

### GET /tasks/reminders/due — любая роль

Собственные задачи с `remindAt <= now` и статусом не `done`, по возрастанию
`remindAt`. Query: `limit`, `offset`. Ответ — страница задач.

### POST /tasks — любая роль

```json
{ "title": "Подготовить отчёт", "notes": "Раздел 3", "status": "next",
  "contextId": 4, "projectId": 1, "remindAt": "2026-11-25T10:00:00Z" }
```

`201`: созданная задача. Создание со статусом `done` ставит `completedAt = now`,
`previousStatus = null`. HTML-теги в строках удаляются:
`"<script>alert(1)</script>Купить <b>хлеб</b>"` сохраняется как `"Купить хлеб"`.
Оставшиеся `<`, `>`, `&` в JSON-ответе кодируются как `\u003c`, `\u003e`, `\u0026`,
поэтому ответ безопасно вставлять в HTML-страницу.
Ошибки: 400, 401, 404 (контекст или проект не принадлежат пользователю), 413, 415.

### GET /tasks/:id — владелец, moderator, admin

`200` или 400, 401, 403 `FOREIGN_RESOURCE`, 404.

### PUT /tasks/:id — владелец, admin

Полная замена задачи. Обязателен `title`; не переданные записываемые поля
(`notes`, `status`, `dueDate`, `remindAt`, `contextId`, `projectId`, `waitingFor`)
сбрасываются к значениям по умолчанию (`''`, `inbox`, `null`…).

```json
{ "title": "Подготовить отчёт", "status": "next", "notes": "Полная замена" }
```

`200`: обновлённая задача. Ошибки: 400 (нет `title`), 401, 403 `FOREIGN_RESOURCE`, 404, 413, 415.

### PATCH /tasks/:id — владелец, admin

Любое непустое подмножество полей задачи.

```json
{ "status": "waiting", "waitingFor": "Ответ рецензента" }
```

`200`: обновлённая задача. Ошибки: 400, 401, 403, 404, 413, 415.

### DELETE /tasks/:id — владелец, admin

`204` или 400, 401, 403 `FOREIGN_RESOURCE` (чужая задача — в том числе для `moderator`), 404.

---

## Уведомления и напоминания

Уведомления создаёт только планировщик напоминаний (`src/reminder`), клиентского POST нет.
Пользователь видит и меняет только свои уведомления: moderator и admin — тоже только свои.

| Поле | Значение |
|---|---|
| `type` | `reminder` — по `remindAt`; `due` — по `dueDate` |
| `title` | Название задачи в момент срабатывания |
| `message` | «Напоминание: {title}» или «Наступил срок: {title}» |
| `fireFor` | Дата, вызвавшая уведомление (`remindAt` или `dueDate`) |
| `readAt` | `null` — не прочитано |

Повторы исключены уникальным индексом `(taskId, type, fireFor)`.

### GET /notifications — любая роль

Query: `unreadOnly` (boolean, по умолчанию `false`), `limit` (1–100, по умолчанию 50), `offset`.
Сортировка `createdAt DESC, id DESC`.

```json
{ "items": [ { "id": 7, "ownerId": 4, "taskId": 12, "type": "reminder",
               "title": "Подготовить отчёт", "message": "Напоминание: Подготовить отчёт",
               "fireFor": "2026-11-25T10:00:00.000Z", "readAt": null,
               "createdAt": "2026-11-25T10:00:01.000Z" } ],
  "total": 1, "unreadCount": 1, "limit": 50, "offset": 0 }
```

`unreadCount` — число непрочитанных своих уведомлений независимо от фильтра `unreadOnly`.
Ошибки: 400, 401.

### GET /notifications/unread-count — любая роль

`200`: `{ "unreadCount": 3 }`. Ошибки: 400, 401.

### PATCH /notifications/read-all — любая роль

Все непрочитанные свои уведомления получают `readAt = now`. `204` без тела.
Ошибки: 400, 401, 415.

### PATCH /notifications/:id/read — владелец

`200`: уведомление с `readAt = now`. Повторный вызов возвращает его же без изменений.
Ошибки: 400, 401, 403 `FOREIGN_RESOURCE` (чужое — в том числе для moderator и admin), 404, 415.

### DELETE /notifications/:id — владелец

`204`. Ошибки: 400, 401, 403 `FOREIGN_RESOURCE`, 404.

### Как работают напоминания

Планировщик (`src/reminder/scheduler.js`) запускается при старте сервера, если
`REMINDER_SCHEDULER=true`, и каждые `REMINDER_POLL_SECONDS` секунд вызывает
`processDueReminders`. Проход: задачи со статусом не `done`, где наступил непустой
`remindAt` (флаг `remindedAt` пуст) или `dueDate` (флаг `dueRemindedAt` пуст), партия до 200.
Для каждой задачи — отдельная транзакция с перечитыванием строки под блокировкой;
задаче с обоими условиями создаются два уведомления (сначала `reminder`).
Письмо (`REMINDER_MAIL_TRANSPORT`) отправляется владельцу после фиксации транзакции,
только если у него `PATCH /auth/me` не выключил `emailNotifications`; ошибка SMTP не
останавливает обработку и попадает в журнал. Переменные — см. `README.md`, раздел
«Переменные окружения».

---

## Еженедельный обзор

### GET /review/weekly — любая роль

Данные только текущего пользователя. Параметры запроса не допускаются:
любой query-параметр — 400 `VALIDATION_ERROR`.

`200`:

```json
{
  "generatedAt": "2026-11-30T12:00:00.000Z",
  "period": { "from": "2026-11-23T12:00:00.000Z", "to": "2026-11-30T12:00:00.000Z" },
  "counts": { "inbox": 3, "next": 5, "waiting": 2, "scheduled": 4, "someday": 1, "done": 12 },
  "completedLastWeek": 6,
  "overdue": [],
  "dueSoon": [],
  "projectsWithoutNext": [ { "id": 1, "name": "Курсовая работа", "active": 3 } ],
  "staleWaiting": [],
  "someday": [ { "id": 2, "name": "Хобби", "description": "Когда-нибудь" } ]
}
```

| Поле | Содержимое |
|---|---|
| `period` | `to` — момент формирования, `from` = `to` − 7 суток |
| `counts` | Число своих задач по каждому статусу |
| `completedLastWeek` | Число задач с `completedAt` в `[from, to]` |
| `overdue` | Свои задачи: статус не `done`, `dueDate < now`; сортировка `dueDate ASC`; не более 20 |
| `dueSoon` | Статус не `done`, `dueDate` в `[now, now + 7 суток]`; сортировка `dueDate ASC`; не более 20 |
| `projectsWithoutNext` | Свои проекты в статусе `active`, где есть незавершённые задачи, но ни одной `next`; `name ASC`; не более 50; `active` — число незавершённых задач |
| `staleWaiting` | Задачи в статусе `waiting`, `updatedAt < now − 14 суток`; сортировка `updatedAt ASC`; не более 20 |
| `someday` | Свои проекты со статусом `someday`: `id`, `name`, `description`; `name ASC`; не более 50 |

Задачи в списках отдаются тем же представлением, что и `GET /tasks`.
Ошибки: 400, 401.

---

## Служебное

### GET /health — публичный

`200`: `{ "status": "ok" }`. Любой query-параметр — 400.

### GET /health/ready — публичный

Readiness: выполняет `SELECT 1` с таймаутом 3 с.

`200`:

```json
{ "status": "ok", "uptimeSeconds": 360, "checks": { "database": { "status": "up", "latencyMs": 2 } } }
```

`503` (база недоступна):

```json
{ "status": "unavailable", "uptimeSeconds": 360, "checks": { "database": { "status": "down", "reason": "query_failed" } } }
```

Ошибки: 400, 429. Этот маршрут опрашивают Uptime Kuma, деплой и CI.

### GET /metrics — `Bearer <METRICS_TOKEN>` или access-токен admin

`200` (с `Cache-Control: no-store`): JSON-снимок — версия сервиса и релиз, uptime,
память процесса (rss, heap), load average, свободная память, счётчики запросов
по классам статуса и среднее время ответа:

```json
{
  "status": "ok",
  "timestamp": "2026-11-30T12:00:00.000Z",
  "service": { "name": "gtd-task-service", "version": "1.1.0", "release": "local", "environment": "development" },
  "uptimeSeconds": 360,
  "process": { "pid": 12345, "node": "v24.0.0", "memory": { "rssMb": 85.5, "heapTotalMb": 40, "heapUsedMb": 32.1, "externalMb": 2, "arrayBuffersMb": 1.2 } },
  "system": { "loadAverage": [1.5, 1.2, 0.9], "freeMemoryMb": 4096, "totalMemoryMb": 16384, "cpuCount": 8 },
  "requests": { "total": 120, "inFlight": 0, "byStatusClass": { "1xx": 0, "2xx": 100, "3xx": 2, "4xx": 18, "5xx": 0 }, "averageDurationMs": 4.5, "sinceSeconds": 360 }
}
```

Без токена — 401; токен не admin — 403. Метрики закрыты, потому что раскрывают
версию Node, память и профиль трафика; токен сравнивается через `timingSafeEqual`.

### GET /dashboard — публичная страница

HTML-дашборд метрик с автообновлением; свои скрипт `/dashboard/dashboard.js` и стили
`/dashboard/dashboard.css`. Для страницы действует отдельная CSP: только собственные
файлы, без inline-скриптов. Данные дашборд получает из `GET /metrics` — доступ по
`METRICS_TOKEN` или входу администратора.

### GET /api-docs и GET /api-docs/openapi.json — публичные

Swagger UI по спецификации OpenAPI 3.0 из `docs/openapi.json`; сама спецификация —
`GET /api-docs/openapi.json`. Для страницы документации действует отдельная CSP,
разрешающая собственные скрипты и стили.

### POST /debug/sentry-test — только admin

Искусственная ошибка для проверки интеграции с Sentry/GlitchTip: тело не требуется,
ответ — `500 INTERNAL_ERROR`, запись в журнал ошибок и событие в Sentry.
Ошибки: 400, 401, 403 `INSUFFICIENT_ROLE`.
