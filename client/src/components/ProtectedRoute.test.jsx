// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders, mockAuthValue } from '../test/render';
import { screen } from '@testing-library/react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import ProtectedRoute from './ProtectedRoute';

function LoginMarker() {
  const location = useLocation();
  return (
    <div>
      страница-входа: возврат на {String(location.state?.from)}, истечение сеанса: {String(location.state?.sessionExpired)}
    </div>
  );
}

function renderProtected(status, { expired } = {}) {
  return renderWithProviders(
    <Routes>
      <Route element={<ProtectedRoute />}>
        <Route path="/secret" element={<div>секретная-страница</div>} />
      </Route>
      <Route path="/login" element={<LoginMarker />} />
      <Route path="*" element={<Navigate to="/secret" replace />} />
    </Routes>,
    { status, expired, route: '/secret' },
  );
}

test('пока сессия проверяется — спиннер «Проверяем сессию…»', () => {
  renderProtected('loading');
  expect(screen.getByRole('status')).toHaveTextContent('Проверяем сессию…');
  expect(screen.queryByText('секретная-страница')).not.toBeInTheDocument();
});

test('анонимный — переводит на «/login», запомнив исходный путь в state.from', () => {
  renderProtected('anonymous');
  expect(screen.getByText('страница-входа: возврат на /secret, истечение сеанса: false')).toBeInTheDocument();
  expect(screen.queryByText('секретная-страница')).not.toBeInTheDocument();
});

test('анонимный после истечения сеанса — в state.sessionExpired передаётся true', () => {
  renderProtected('anonymous', { expired: true });
  expect(screen.getByText('страница-входа: возврат на /secret, истечение сеанса: true')).toBeInTheDocument();
  expect(screen.queryByText('секретная-страница')).not.toBeInTheDocument();
});

test('авторизованный — содержимое маршрута доступно', () => {
  renderProtected('authenticated');
  expect(screen.getByText('секретная-страница')).toBeInTheDocument();
});
