import { CanceledError } from 'axios';
import { describe, expect, test } from 'vitest';
import { fieldErrors, isCancelled, normalizeError } from './errors';

describe('isCancelled', () => {
  test('отмена axios распознаётся', () => {
    expect(isCancelled(new CanceledError())).toBe(true);
  });

  test('обычная ошибка — не отмена', () => {
    expect(isCancelled(new Error('boom'))).toBe(false);
    expect(isCancelled(null)).toBe(false);
  });
});

describe('normalizeError', () => {
  test('ошибка в формате сервера { error: { code, message, details } }', () => {
    const error = {
      response: {
        status: 404,
        data: { error: { code: 'NOT_FOUND', message: 'Задача не найдена', details: [] } },
      },
    };
    expect(normalizeError(error)).toEqual({ status: 404, code: 'NOT_FOUND', message: 'Задача не найдена', details: [] });
  });

  test('details по умолчанию — пустой массив', () => {
    const error = { response: { status: 409, data: { error: { code: 'CONFLICT', message: 'Конфликт' } } } };
    expect(normalizeError(error).details).toEqual([]);
  });

  test('ответ без тела ошибки — «Ошибка сервера (код)»', () => {
    const error = { response: { status: 500, data: 'Internal Server Error' } };
    expect(normalizeError(error)).toEqual({ status: 500, code: 'HTTP_ERROR', message: 'Ошибка сервера (500)', details: [] });
  });

  test('таймаут запроса', () => {
    const error = Object.assign(new Error('timeout'), { code: 'ECONNABORTED' });
    expect(normalizeError(error)).toEqual({ status: 0, code: 'TIMEOUT', message: 'Сервер не ответил вовремя. Повторите попытку.', details: [] });
  });

  test('сетевая ошибка и любая другая', () => {
    expect(normalizeError(new Error('сеть недоступна'))).toEqual({ status: 0, code: 'NETWORK_ERROR', message: 'Нет связи с сервером. Проверьте подключение.', details: [] });
    expect(normalizeError(undefined)).toEqual({ status: 0, code: 'NETWORK_ERROR', message: 'Нет связи с сервером. Проверьте подключение.', details: [] });
  });
});

describe('fieldErrors', () => {
  test('детали Joi превращаются в { поле: сообщение }', () => {
    const normalized = { details: [{ field: 'email', message: 'Введите email' }, { field: 'password', message: 'Неверный пароль' }] };
    expect(fieldErrors(normalized)).toEqual({ email: 'Введите email', password: 'Неверный пароль' });
  });

  test('без деталей — пустой объект', () => {
    expect(fieldErrors({ details: [] })).toEqual({});
    expect(fieldErrors({})).toEqual({});
  });
});
