const { collectFires } = require('../../src/reminder/reminder.service');

// collectFires (замечание 4б ревью: явное приведение remindAt/dueDate к Date) | условие | результат | названия тестов
// remindAt/dueDate как Date | прошлое срабатывает, будущее нет | «даты-объекты Date работают как раньше…»
// remindAt/dueDate как ISO-строки | срабатывают как даты, fireFor — Date | «ISO-строки сравниваются как даты…»
// обе даты строками у одной задачи | два срабатывания: reminder, затем due | «обе даты строками дают два срабатывания…»
// null/undefined даты | без срабатываний | «пустые даты не дают срабатываний»
// флаги remindedAt/dueRemindedAt уже стоят | без повторного срабатывания | «поставленный флаг блокирует повтор…»

const NOW = new Date('2030-05-10T12:00:00.000Z');
const PAST = new Date('2030-05-10T10:00:00.000Z');
const PAST_LATER = new Date('2030-05-10T11:00:00.000Z');
const FUTURE = new Date('2030-06-10T10:00:00.000Z');

describe('collectFires', () => {
  test('даты-объекты Date работают как раньше: прошлое срабатывает, будущее нет', () => {
    const fired = collectFires({ title: 'Дедлайн', remindAt: PAST, remindedAt: null, dueDate: FUTURE, dueRemindedAt: null }, NOW);
    expect(fired).toHaveLength(1);
    expect(fired[0].type).toBe('reminder');
    expect(fired[0].fireFor).toBe(PAST);
    expect(fired[0].message).toBe('Напоминание: Дедлайн');

    const none = collectFires({ title: 'Будущее', remindAt: FUTURE, remindedAt: null, dueDate: FUTURE, dueRemindedAt: null }, NOW);
    expect(none).toEqual([]);
  });

  test('ISO-строки сравниваются как даты, а не молча отбрасываются; fireFor — Date', () => {
    // Без приведения к Date строка '2030-…' при сравнении с now давала NaN и
    // напоминание не срабатывало вовсе.
    const fired = collectFires(
      { title: 'Строчная', remindAt: PAST.toISOString(), remindedAt: null, dueDate: null, dueRemindedAt: null },
      NOW,
    );
    expect(fired).toHaveLength(1);
    expect(fired[0].type).toBe('reminder');
    expect(fired[0].fireFor).toBeInstanceOf(Date);
    expect(fired[0].fireFor.toISOString()).toBe(PAST.toISOString());
  });

  test('обе даты строками дают два срабатывания: сначала reminder, затем due', () => {
    const fired = collectFires(
      { title: 'Оба', remindAt: PAST.toISOString(), remindedAt: null, dueDate: PAST_LATER.toISOString(), dueRemindedAt: null },
      NOW,
    );
    expect(fired.map((fire) => fire.type)).toEqual(['reminder', 'due']);
    expect(fired[0].message).toBe('Напоминание: Оба');
    expect(fired[1].message).toBe('Наступил срок: Оба');
  });

  test('пустые даты (null и undefined) не дают срабатываний', () => {
    const fired = collectFires({ title: 'Пусто', remindAt: null, remindedAt: null, dueDate: undefined, dueRemindedAt: null }, NOW);
    expect(fired).toEqual([]);
  });

  test('поставленный флаг (remindedAt/dueRemindedAt) блокирует повторное срабатывание', () => {
    const fired = collectFires(
      { title: 'Уже', remindAt: PAST, remindedAt: NOW, dueDate: PAST, dueRemindedAt: NOW },
      NOW,
    );
    expect(fired).toEqual([]);
  });

  test('ненастоящая строка даты не падает при приведении, но и не срабатывает', () => {
    const fired = collectFires({ title: 'Мусор', remindAt: 'не дата', remindedAt: null, dueDate: null, dueRemindedAt: null }, NOW);
    expect(fired).toEqual([]);
  });
});
