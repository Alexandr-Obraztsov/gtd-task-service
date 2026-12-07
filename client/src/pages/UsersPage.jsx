import { useCallback, useEffect, useState } from 'react';
import { changeRole, deleteUser, listUsers } from '../api/users';
import { isCancelled, normalizeError } from '../api/errors';
import { useAuth } from '../auth/AuthContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState, ErrorMessage, Spinner } from '../components/Feedback';
import { formatDate } from '../utils/format';
import './UsersPage.css';

const PAGE_SIZE = 20;

const ROLE_LABELS = { user: 'Пользователь', moderator: 'Модератор', admin: 'Администратор' };
const ROLE_OPTIONS = ['user', 'moderator', 'admin'];

// Строка таблицы: для администратора — смена роли и удаление,
// для собственной строки оба действия недоступны (сервер отклоняет их с 409).
function UserRow({ row, currentUserId, canManage, busy, onSuccess, onError, onChanged, onRequestDelete }) {
  const isSelf = row.id === currentUserId;
  const [role, setRole] = useState(row.role);
  const [saving, setSaving] = useState(false);

  async function submitRole() {
    if (role === row.role) return;
    setSaving(true);
    onSuccess(null); // предыдущее сообщение об успехе неактуально
    try {
      await changeRole(row.id, role);
      onSuccess(`Роль пользователя ${row.email} изменена на «${ROLE_LABELS[role]}»`);
      onChanged(); // список перечитывается, чтобы роль пришла с сервера
    } catch (submitError) {
      setRole(row.role); // выбор откатывается к текущей роли
      onError(submitError);
    } finally {
      setSaving(false);
    }
  }

  return (
    <tr data-testid={`users-row-${row.id}`}>
      <td className="users-email">{row.email}</td>
      <td>
        <span className={`badge badge-role-${row.role}`}>{ROLE_LABELS[row.role] ?? row.role}</span>
      </td>
      <td>{formatDate(row.createdAt)}</td>
      {canManage && (
        <td className="users-actions">
          <span className="users-role-change">
            <select
              value={role}
              disabled={isSelf || saving || busy}
              aria-label={`Новая роль для ${row.email}`}
              onChange={(event) => setRole(event.target.value)}
              data-testid={`users-role-select-${row.id}`}
            >
              {ROLE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {ROLE_LABELS[option]}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-small"
              disabled={isSelf || saving || busy || role === row.role}
              onClick={submitRole}
              data-testid={`users-role-submit-${row.id}`}
            >
              Сменить роль
            </button>
          </span>
          <button
            type="button"
            className="btn btn-small btn-danger"
            disabled={isSelf || busy}
            onClick={() => onRequestDelete(row)}
            data-testid={`users-delete-${row.id}`}
          >
            Удалить
          </button>
          {isSelf && <span className="hint">Собственную учётную запись изменить нельзя</span>}
        </td>
      )}
    </tr>
  );
}

export default function UsersPage() {
  const { user } = useAuth();
  const canManage = user.role === 'admin';

  const [page, setPage] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [mutationError, setMutationError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [roleFilter, setRoleFilter] = useState('');
  const [pageNumber, setPageNumber] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Доступ по роли проверяет ModeratorRoute (App.jsx): страница доступна
  // только модератору и администратору, отдельная проверка здесь не нужна.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    listUsers({ role: roleFilter, limit: PAGE_SIZE, offset: pageNumber * PAGE_SIZE }, controller.signal)
      .then((data) => {
        setPage(data);
        setLoading(false);
      })
      .catch((loadError) => {
        if (!isCancelled(loadError)) {
          setError(normalizeError(loadError));
          setLoading(false);
        }
      });
    return () => controller.abort(); // устаревший запрос отменяется при смене фильтра/страницы
  }, [roleFilter, pageNumber, reloadKey]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);
  const handleMutationError = useCallback((error) => setMutationError(normalizeError(error)), []);

  // После удаления последней записи на текущей странице возвращаемся на предыдущую.
  useEffect(() => {
    if (!loading && page.items.length === 0 && pageNumber > 0) {
      setPageNumber((current) => current - 1);
    }
  }, [loading, page.items.length, pageNumber]);

  async function confirmDelete() {
    const target = deleteTarget;
    setDeleteTarget(null);
    setSuccess(null);
    try {
      await deleteUser(target.id);
      setSuccess(`Пользователь ${target.email} удалён`);
      reload();
    } catch (deleteError) {
      setMutationError(normalizeError(deleteError));
    }
  }

  const pages = Math.max(1, Math.ceil(page.total / PAGE_SIZE));
  const filtered = Boolean(roleFilter);

  let body;
  if (error) {
    body = <ErrorMessage error={error} onRetry={reload} />;
  } else if (loading && page.items.length === 0) {
    body = <Spinner label="Загружаем пользователей…" />;
  } else if (page.items.length === 0) {
    body = filtered ? (
      <EmptyState title="Никого не найдено" hint="С фильтром по роли пользователей нет. Выберите другую роль." />
    ) : (
      <EmptyState title="Пользователей нет" hint="Зарегистрируйте первого пользователя." />
    );
  } else {
    body = (
      <div className="users-table-wrap">
        <table className="users-table" data-testid="users-list">
          <thead>
            <tr>
              <th scope="col">E-mail</th>
              <th scope="col">Роль</th>
              <th scope="col">Дата регистрации</th>
              {canManage && <th scope="col">Действия</th>}
            </tr>
          </thead>
          <tbody aria-busy={loading}>
            {page.items.map((row) => (
              <UserRow
                key={row.id}
                row={row}
                currentUserId={user.id}
                canManage={canManage}
                busy={loading}
                onSuccess={setSuccess}
                onError={handleMutationError}
                onChanged={reload}
                onRequestDelete={setDeleteTarget}
              />
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <section data-testid="users-root">
      <div className="page-head">
        <h1>Пользователи</h1>
      </div>

      {mutationError && (
        <div className="state state-error" role="alert" data-testid="users-error">
          <span>{mutationError.message}</span>
          <button type="button" className="btn btn-small" onClick={() => setMutationError(null)} data-testid="users-error-dismiss">
            Закрыть
          </button>
        </div>
      )}
      {success && (
        <div className="state state-info" role="status" data-testid="users-success">
          {success}
        </div>
      )}

      <div className="filters">
        <select
          value={roleFilter}
          aria-label="Фильтр по роли"
          onChange={(event) => {
            setRoleFilter(event.target.value);
            setPageNumber(0); // смена фильтра возвращает на первую страницу
          }}
          data-testid="users-role-filter"
        >
          <option value="">Все роли</option>
          {ROLE_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {ROLE_LABELS[option]}
            </option>
          ))}
        </select>
        <span className="total">Всего: {page.total}</span>
      </div>

      {body}

      {!error && page.total > PAGE_SIZE && (
        <div className="pager">
          <button
            type="button"
            className="btn"
            disabled={pageNumber === 0}
            onClick={() => setPageNumber(pageNumber - 1)}
            data-testid="users-pager-prev"
          >
            Назад
          </button>
          <span>
            Страница {pageNumber + 1} из {pages}
          </span>
          <button
            type="button"
            className="btn"
            disabled={pageNumber + 1 >= pages}
            onClick={() => setPageNumber(pageNumber + 1)}
            data-testid="users-pager-next"
          >
            Вперёд
          </button>
        </div>
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Удалить пользователя?"
          message={`Пользователь ${deleteTarget.email} будет удалён вместе со своими задачами, проектами и уведомлениями.`}
          confirmLabel="Удалить"
          onConfirm={confirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </section>
  );
}
