// Важно: этот импорт — первый (подменяет AuthContext).
import { renderWithProviders } from '../test/render';
import { screen } from '@testing-library/react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import ProtectedRoute from './ProtectedRoute';

function LoginMarker() {
  const location = useLocation();
  return <div>страница-входа: возврат на {String(location.state?.from)}</div>;
}

function renderProtected(status) {
  return renderWithProviders(
    <Routes>
      <Route element={<ProtectedRoute />}>
        <Route path="/secret" element={<div>секретная-страница</div>} />
      </Route>
      <Route path="/login" element={<LoginMarker />} />
      <Route path="*" element={<Navigate to="/secret" replace />} />
    </Routes>,
    { status, route: '/secret' },
  );
}

test('пока сессия проверяется — спиннер «Проверяем сессию…»', () => {
  renderProtected('loading');
  expect(screen.getByRole('status')).toHaveTextContent('Проверяем сессию…');
  expect(screen.queryByText('секретная-страница')).not.toBeInTheDocument();
});

test('анонимный — переводит на «/login», запомнив исходный путь в state.from', () => {
  renderProtected('anonymous');
  expect(screen.getByText('страница-входа: возврат на /secret')).toBeInTheDocument();
  expect(screen.queryByText('секретная-страница')).not.toBeInTheDocument();
});

test('авторизованный — содержимое маршрута доступно', () => {
  renderProtected('authenticated');
  expect(screen.getByText('секретная-страница')).toBeInTheDocument();
});
