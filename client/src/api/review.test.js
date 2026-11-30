import { beforeEach, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ http: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));

vi.mock('./http', () => ({ http: mocks.http }));

import { getWeeklyReview } from './review';

const REVIEW = {
  generatedAt: '2026-01-05T12:00:00.000Z',
  period: { from: '2025-12-29T12:00:00.000Z', to: '2026-01-05T12:00:00.000Z' },
  counts: { inbox: 3, next: 2, waiting: 1, scheduled: 4, someday: 0, done: 5 },
  completedLastWeek: 5,
  overdue: [],
  dueSoon: [],
  projectsWithoutNext: [{ id: 1, name: 'Переезд', active: 2 }],
  staleWaiting: [],
  someday: [{ id: 2, name: 'Отпуск', description: '' }],
};

beforeEach(() => {
  mocks.http.get.mockReset();
});

test('getWeeklyReview запрашивает GET /review/weekly без параметров и возвращает обзор', async () => {
  mocks.http.get.mockResolvedValueOnce({ data: REVIEW });
  const controller = new AbortController();
  const review = await getWeeklyReview(controller.signal);
  expect(review).toEqual(REVIEW);
  expect(mocks.http.get).toHaveBeenCalledTimes(1);
  expect(mocks.http.get).toHaveBeenCalledWith('/review/weekly', { signal: controller.signal });
});
