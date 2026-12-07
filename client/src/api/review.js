import { http } from './http';

// Ответ 200 с generatedAt, period, counts, completedLastWeek, overdue,
// dueSoon, projectsWithoutNext, staleWaiting и someday.
export async function getWeeklyReview(signal) {
  const { data } = await http.get('/review/weekly', { signal });
  return data;
}
