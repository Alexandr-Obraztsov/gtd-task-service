import { beforeEach, describe, expect, test } from 'vitest';
import { countRender, onProfilerRender, resetStats, stats, trackRequest } from './stats';

beforeEach(() => {
  resetStats();
});

describe('perf/stats', () => {
  test('countRender считает рендеры по имени компонента', () => {
    countRender('TaskItem');
    countRender('TaskItem');
    countRender('TaskList');
    expect(stats.renders).toEqual({ TaskItem: 2, TaskList: 1 });
  });

  test('trackRequest записывает метод в верхнем регистре, url и округлённое время', () => {
    trackRequest('get', '/tasks?limit=20');
    trackRequest('POST', '/auth/login');
    expect(stats.requests).toHaveLength(2);
    expect(stats.requests[0]).toMatchObject({ method: 'GET', url: '/tasks?limit=20' });
    expect(stats.requests[1]).toMatchObject({ method: 'POST', url: '/auth/login' });
    expect(Number.isInteger(stats.requests[0].t)).toBe(true);
    expect(stats.requests[0].t).toBeGreaterThanOrEqual(0);
  });

  test('onProfilerRender копит коммиты Profiler', () => {
    onProfilerRender('TaskList', 'update', 3.4);
    onProfilerRender('TaskList', 'update', 1.6);
    expect(stats.commits.count).toBe(2);
    expect(stats.commits.actualDuration).toBeCloseTo(5, 5);
  });

  test('resetStats очищает все счётчики', () => {
    countRender('TaskItem');
    trackRequest('get', '/tasks');
    onProfilerRender('TaskList', 'mount', 2);
    resetStats();
    expect(stats.renders).toEqual({});
    expect(stats.requests).toEqual([]);
    expect(stats.commits).toEqual({ count: 0, actualDuration: 0 });
  });

  test('счётчики доступны в консоли как window.__perf', () => {
    expect(window.__perf.stats).toBe(stats);
    expect(typeof window.__perf.resetStats).toBe('function');
  });
});
