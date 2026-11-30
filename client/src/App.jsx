import { lazy } from 'react';
import { Link, Route, Routes, Outlet } from 'react-router-dom';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import { useAuth } from './auth/AuthContext';

// Route-based code splitting: код каждой страницы загружается отдельным чанком
// при первом переходе на неё, а не входит в стартовый бандл.
// <Suspense> с индикатором загрузки лежит в Layout вокруг <Outlet />.
const HomePage = lazy(() => import('./pages/HomePage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const RegisterPage = lazy(() => import('./pages/RegisterPage'));
const TaskListPage = lazy(() => import('./pages/TaskListPage'));
const TaskDetailsPage = lazy(() => import('./pages/TaskDetailsPage'));
const TaskFormPage = lazy(() => import('./pages/TaskFormPage'));
const InboxPage = lazy(() => import('./pages/InboxPage'));
const ContextsPage = lazy(() => import('./pages/ContextsPage'));
const ProjectsPage = lazy(() => import('./pages/ProjectsPage'));
const ProjectFormPage = lazy(() => import('./pages/ProjectFormPage'));
const ProjectDetailsPage = lazy(() => import('./pages/ProjectDetailsPage'));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'));
const WeeklyReviewPage = lazy(() => import('./pages/WeeklyReviewPage'));
const UsersPage = lazy(() => import('./pages/UsersPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

// Защита раздела пользователей по роли: роли user вместо страницы показывается
// каркас «Недостаточно прав» со ссылкой на задачи.
function ModeratorRoute() {
  const { user } = useAuth();
  if (user?.role !== 'moderator' && user?.role !== 'admin') {
    return (
      <section data-testid="users-forbidden-root">
        <h1>Недостаточно прав</h1>
        <p>Раздел доступен только модераторам и администраторам.</p>
        <p>
          <Link to="/tasks" data-testid="users-forbidden-tasks">
            Перейти к задачам
          </Link>
        </p>
      </section>
    );
  }
  return <Outlet />;
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route element={<ProtectedRoute />}>
          <Route path="inbox" element={<InboxPage />} />
          <Route path="tasks" element={<TaskListPage />} />
          <Route path="tasks/new" element={<TaskFormPage />} />
          <Route path="tasks/:id" element={<TaskDetailsPage />} />
          <Route path="tasks/:id/edit" element={<TaskFormPage />} />
          <Route path="contexts" element={<ContextsPage />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="projects/new" element={<ProjectFormPage />} />
          <Route path="projects/:id/edit" element={<ProjectFormPage />} />
          <Route path="projects/:id" element={<ProjectDetailsPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="review" element={<WeeklyReviewPage />} />
          <Route element={<ModeratorRoute />}>
            <Route path="users" element={<UsersPage />} />
          </Route>
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
