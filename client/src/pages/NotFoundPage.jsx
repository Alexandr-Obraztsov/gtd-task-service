import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <section className="not-found">
      <span className="not-found-mark" aria-hidden="true">
        404
      </span>
      <h1>Страница не найдена</h1>
      <p className="lead">Такой страницы нет: возможно, задача удалена или ссылка устарела.</p>
      <Link className="btn btn-primary" to="/" data-testid="not-found-home">
        На главную
      </Link>
    </section>
  );
}
