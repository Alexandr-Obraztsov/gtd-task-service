// Строки-фикстуры для tests/unit/check-api-coverage.test.js: примеры вызовов
// supertest. Вынесены из тестового файла, чтобы механическая проверка
// покрытия (она читает только файлы *.test.js) не считала эти литералы
// реальным покрытием маршрутов.
module.exports = {
  MATCHING_CALLS: [
    ['GET', '/tasks', ".get('/tasks')"],
    ['POST', '/auth/register', ".post('/auth/register')"],
    ['GET', '/tasks/:id', ".get('/tasks/12')"],
    ['GET', '/tasks/:id', '.get(`/tasks/12`)'],
    ['GET', '/tasks/reminders/due', ".get('/tasks/reminders/due')"],
    ['GET', '/dashboard/dashboard.js', ".get('/dashboard/dashboard.js')"],
    ['PATCH', '/users/:id/role', ".patch('/users/5/role')"],
    ['PATCH', '/users/:id/role', ".patch( '/users/5/role')"],
  ],
  NON_MATCHING_CALLS: [
    ['GET', '/tasks', ".get('/tasks?status=next')"],
    ['GET', '/tasks/:id', ".get('/tasks/reminders/due')"],
    ['DELETE', '/dashboard/dashboard.js', ".delete('/dashboard/dashboardxjs')"],
    ['GET', '/users/:id/role', ".patch('/users/5/role')"],
  ],
};
