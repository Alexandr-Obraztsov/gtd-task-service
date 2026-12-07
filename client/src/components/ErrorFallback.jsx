// Фолбэк глобального ErrorBoundary в main.jsx: без кнопки пользователь
// мог только вручную обновить страницу и потерять место в приложении.
export function ErrorFallback({ onReload = () => window.location.reload() }) {
  return (
    <div className="state state-error" role="alert" data-testid="error-boundary">
      <strong>Произошла ошибка</strong>
      <p>Что-то пошло не так. Обновите страницу — если ошибка повторится, сообщите разработчикам.</p>
      <button type="button" className="btn btn-primary" onClick={onReload} data-testid="error-boundary-reload">
        Обновить страницу
      </button>
    </div>
  );
}
