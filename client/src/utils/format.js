// Глоссарий GTD-списков (C4): одни и те же подписи в навигации, бейджах
// статуса, фильтрах и счётчиках — включая «Жду» для статуса waiting.
export const STATUS_LABELS = Object.freeze({
  inbox: 'Входящие',
  next: 'Следующие',
  waiting: 'Жду',
  scheduled: 'Запланировано',
  someday: 'Когда-нибудь',
  done: 'Готово',
});

export const STATUS_VALUES = Object.freeze(Object.keys(STATUS_LABELS));

// Подписи статусов проекта (C1: active/someday/done) для фильтров и карточек.
export const PROJECT_STATUS_LABELS = Object.freeze({
  active: 'Активен',
  someday: 'Когда-нибудь',
  done: 'Завершён',
});

export const PROJECT_STATUS_VALUES = Object.freeze(Object.keys(PROJECT_STATUS_LABELS));

// Дата со временем в русской локали: «Выполнено», «Просрочено», даты карточки задачи.
export function formatDateTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });
}

// Срок и напоминание тоже показываются со временем (срок — момент, а не весь день),
// поэтому formatDate — то же представление, что и formatDateTime.
export function formatDate(iso) {
  return formatDateTime(iso);
}

// Короткая запись даты со временем для строк списков: «28.11.2026, 18:00» (моноширинная, компактная).
export function formatShort(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}, ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const pad = (number) => String(number).padStart(2, '0');

// ISO (UTC) -> значение <input type="datetime-local"> в локальном времени.
export function toInputValue(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// Значение <input type="datetime-local"> -> ISO (UTC) или null.
export function fromInputValue(value) {
  return value ? new Date(value).toISOString() : null;
}
