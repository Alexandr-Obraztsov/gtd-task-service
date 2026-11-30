import { afterEach, describe, expect, test, vi } from 'vitest';

// flags читаются из window.location.search при загрузке модуля, поэтому для
// каждого варианта URL модуль перечитывается заново.
async function loadFlags(search) {
  vi.resetModules();
  window.history.replaceState(null, '', search);
  return import('./flags');
}

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('perf/flags', () => {
  test('по умолчанию все оптимизации включены', async () => {
    const { flags } = await loadFlags('/tasks');
    expect(flags).toEqual({ debounce: true, memo: true, optimistic: true });
  });

  test('?имя=0 выключает конкретный флаг', async () => {
    const { flags } = await loadFlags('/tasks?debounce=0');
    expect(flags).toEqual({ debounce: false, memo: true, optimistic: true });
  });

  test('можно выключить несколько флагов сразу', async () => {
    const { flags } = await loadFlags('/tasks?debounce=0&memo=0&optimistic=0');
    expect(flags).toEqual({ debounce: false, memo: false, optimistic: false });
  });

  test('значение, отличное от «0», флаг не выключает', async () => {
    const { flags } = await loadFlags('/tasks?debounce=1');
    expect(flags.debounce).toBe(true);
  });

  test('DEBOUNCE_MS равен 400', async () => {
    const { DEBOUNCE_MS } = await loadFlags('/tasks');
    expect(DEBOUNCE_MS).toBe(400);
  });

  test('набор флагов заморожен', async () => {
    const { flags } = await loadFlags('/tasks');
    expect(Object.isFrozen(flags)).toBe(true);
  });
});
