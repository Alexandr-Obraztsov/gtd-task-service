# Gates fix — round 1: сквозные тесты (Playwright)

Провалы: `e2e/tasks.spec.js:31` «создание через форму открывает карточку задачи»
и `e2e/tasks.spec.js:49` «редактирование меняет название задачи». Остальные 9 — зелёные.

## Причина (общая для обоих)

`TaskFormPage` отправляла на сервер поля `projectId` и `waitingFor`, которых нет в
контракте задачи. Сервер отклоняет неизвестные поля кодом 400
(`src/validators/messages.js:5` → «Поле "waitingFor" не допускается»; текст виден в
`error-context.md` провального прогона), форма оставалась на месте, навигация на
карточку не происходила — оба теста ждали URL `/tasks/<id>` и не дождались.

Подтверждение, что поля не входят в контракт (сервер прав, клиент ошибался):

- `API.md` (POST/PUT /tasks): поля задачи — `title, notes, status, dueDate, remindAt, contextId`;
- `docs/openapi.json`: `waitingFor` и `projectId` в спецификации отсутствуют;
- `src/validators/task.validator.js:32-52` — create/update/replace без этих полей;
- `src/models/task.model.js:9-21` — в модели `Task` нет ни `projectId`, ни `waitingFor`,
  модели `Project` на сервере нет вовсе (нет и маршрута `/projects`).

Отсюда же вторая видимая проблема формы из error-context: alert «Не удалось загрузить
проекты.» — клиент запрашивал `GET /projects`, которого на сервере не существует.

Тесты не тронуты (e2e-проверки остались как были), исправлен только клиент.

## Исправление

**`client/src/pages/TaskFormPage.jsx`** — форма приведена к контракту:

- `EMPTY_FORM`, `validate()`, `toPayload()`, `toForm()` — без `projectId`/`waitingFor`
  (client/src/pages/TaskFormPage.jsx:11-46);
- удалены поле «Проект» (select на `listProjects`), поле «Ждём», предзаполнение из
  `?projectId=` и блок ошибки/повтора загрузки проектов — UI для несуществующего API
  (client/src/pages/TaskFormPage.jsx:94-113 после правки);
- осталась только загрузка контекстов (`listContexts`, endpoint существует).

**`client/src/pages/TaskFormPage.test.jsx`** — тесты, кодировавшие дефект (блок
«проект и waitingFor в форме задачи», 6 тестов + 2 утверждения в общих тестах),
заменены на 4 теста-хранителя контракта (client/src/pages/TaskFormPage.test.jsx:283-325):

- payload `createTask` и `replaceTask` — ровно поля контракта, без `projectId`/`waitingFor`;
- полей «Проект» и «Ждём» в форме нет; `listProjects` не вызывается.

Итого по файлу: было 553 теста клиента, стало 551 (−6 снятых с удалённой
функциональностью, +4 новых).

## Вывод повторной проверки (дословно)

Команда: `npm run test:e2e` (корень репозитория; контейнер gtd-postgres up healthy)

```
Running 11 tests using 1 worker

  ✓   1 [chromium] › e2e/auth.spec.js:7:3 › Аутентификация › регистрация приводит на список задач (1.1s)
  ✓   2 [chromium] › e2e/auth.spec.js:20:3 › Аутентификация › выход возвращает на страницу входа (956ms)
  ✓   3 [chromium] › e2e/auth.spec.js:31:3 › Аутентификация › вход под учётной записью стенда открывает список задач (417ms)
  ✓   4 [chromium] › e2e/auth.spec.js:39:3 › Аутентификация › вход с неверным паролем показывает сообщение об ошибке (1.2s)
  ✓   5 [chromium] › e2e/tasks.spec.js:20:3 › Задачи › быстрое добавление появляется в списке (910ms)
  ✓   6 [chromium] › e2e/tasks.spec.js:31:3 › Задачи › создание через форму открывает карточку задачи (1.1s)
  ✓   7 [chromium] › e2e/tasks.spec.js:49:3 › Задачи › редактирование меняет название задачи (1.2s)
  ✓   8 [chromium] › e2e/tasks.spec.js:69:3 › Задачи › отметка «готово» и возврат в прежний статус (919ms)
  ✓   9 [chromium] › e2e/tasks.spec.js:85:3 › Задачи › поиск оставляет только совпадающие задачи (1.7s)
  ✓  10 [chromium] › e2e/tasks.spec.js:99:3 › Задачи › фильтр статуса показывает только выбранный статус (897ms)
  ✓  11 [chromium] › e2e/tasks.spec.js:113:3 › Задачи › администратор удаляет задачу пользователя (1.7s)

  11 passed (15.0s)
```

Сопутствующие проверки:

- `npm test` (client) — `Tests  551 passed (551)`;
- `npx eslint client/src/pages/TaskFormPage.jsx client/src/pages/TaskFormPage.test.jsx` — 0 errors.

## Не входило в задание (для сведения оркестратора)

Тот же дефект «клиент против контракта» остаётся вне провальных тестов:

- `client/src/pages/InboxPage.jsx:42` шлёт `PATCH /tasks/:id { status: 'waiting', waitingFor }` —
  в рантайме сервер вернёт 400 (юнит-тесты это не видят: `patchTask` замокан);
- страницы «Проекты» (`ProjectsPage`, `ProjectDetailsPage`, `ProjectFormPage`) и
  `client/src/api/projects.js` вызывают несуществующий `/projects`;
- отображение `task.waitingFor` в `TaskItem`, `TaskDetailsPage`, `WeeklyReviewPage` —
  безвредно (поле от сервера никогда не приходит), но функционально мёртвое.

Требуется решение: либо реализовать `waitingFor` и проекты на сервере (изменение
контракта), либо убрать эти фичи из клиента отдельной задачей.
