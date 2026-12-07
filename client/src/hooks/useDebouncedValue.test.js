import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { useDebouncedValue } from './useDebouncedValue';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test('возвращает начальное значение сразу', () => {
  const { result } = renderHook(() => useDebouncedValue('начало', 400));
  expect(result.current).toBe('начало');
});

test('пока пользователь печатает — значение не меняется', () => {
  const { result, rerender } = renderHook(({ value }) => useDebouncedValue(value, 400), { initialProps: { value: 'начало' } });
  rerender({ value: 'начало ' });
  act(() => {
    vi.advanceTimersByTime(399);
  });
  expect(result.current).toBe('начало');
});

test('после паузы в delay значение обновляется', () => {
  const { result, rerender } = renderHook(({ value }) => useDebouncedValue(value, 400), { initialProps: { value: 'начало' } });
  rerender({ value: 'начало и продолжение' });
  act(() => {
    vi.advanceTimersByTime(400);
  });
  expect(result.current).toBe('начало и продолжение');
});

test('каждый новый сброс значения откладывает обновление заново', () => {
  const { result, rerender } = renderHook(({ value }) => useDebouncedValue(value, 400), { initialProps: { value: 'а' } });
  rerender({ value: 'аб' });
  act(() => {
    vi.advanceTimersByTime(300);
  });
  rerender({ value: 'абв' });
  act(() => {
    vi.advanceTimersByTime(300);
  });
  expect(result.current).toBe('а'); // до последнего сброса 400 мс ещё не прошло
  act(() => {
    vi.advanceTimersByTime(100);
  });
  expect(result.current).toBe('абв');
});

test('нестандартная задержка учитывается', () => {
  const { result, rerender } = renderHook(({ value }) => useDebouncedValue(value, 1000), { initialProps: { value: 'а' } });
  rerender({ value: 'б' });
  act(() => {
    vi.advanceTimersByTime(999);
  });
  expect(result.current).toBe('а');
  act(() => {
    vi.advanceTimersByTime(1);
  });
  expect(result.current).toBe('б');
});

test('размонтирование не вызывает обновление состояния', () => {
  const { unmount, rerender } = renderHook(({ value }) => useDebouncedValue(value, 400), { initialProps: { value: 'а' } });
  rerender({ value: 'б' });
  unmount();
  expect(() => act(() => vi.advanceTimersByTime(1000))).not.toThrow();
});
