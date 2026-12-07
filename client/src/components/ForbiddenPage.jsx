import { Link } from 'react-router-dom';

// Раздел недоступен текущей роли: заголовок, пояснение и ссылка на задачи.
export default function ForbiddenPage() {
  return (
    <section className="state state-forbidden" data-testid="forbidden-root">
      <h1>Недостаточно прав</h1>
      <p>Этот раздел доступен только модераторам и администраторам.</p>
      <Link className="btn" to="/tasks" data-testid="forbidden-tasks-link">
        К задачам
      </Link>
    </section>
  );
}
