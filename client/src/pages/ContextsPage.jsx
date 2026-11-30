import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { createContext, deleteContext, listContexts, listPublicContexts, updateContext } from '../api/contexts';
import { isCancelled, normalizeError } from '../api/errors';
import { useAuth } from '../auth/AuthContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState, ErrorMessage, Spinner } from '../components/Feedback';
import './ContextsPage.css';

const NAME_MAX_LENGTH = 50;
const CONFLICT_MESSAGE = 'Такой контекст у вас уже есть';

// 409 сервер отдаёт при повторе имени (уникальный индекс ownerId + name) —
// показываем понятную фразу вместо технического сообщения.
function describeError(error) {
  const normalized = normalizeError(error);
  if (normalized.status === 409 || normalized.code === 'CONFLICT') {
    return CONFLICT_MESSAGE;
  }
  return normalized.message;
}

export default function ContextsPage() {
  const { user } = useAuth();

  // «Мои контексты»
  const [mine, setMine] = useState([]);
  const [mineLoading, setMineLoading] = useState(true);
  const [mineError, setMineError] = useState(null);
  const [mineKey, setMineKey] = useState(0);

  // «Публичный каталог»
  const [catalog, setCatalog] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState(null);
  const [catalogKey, setCatalogKey] = useState(0);

  // форма добавления
  const [name, setName] = useState('');
  const [publicFlag, setPublicFlag] = useState(false);
  const [creating, setCreating] = useState(false);

  // переименование в строке списка
  const [renamingId, setRenamingId] = useState(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renaming, setRenaming] = useState(false);

  // подтверждение удаления и «добавить себе»
  const [pendingDelete, setPendingDelete] = useState(null);
  const [addingId, setAddingId] = useState(null);
  const [addNotice, setAddNotice] = useState(null);

  // ошибка последнего действия — один баннер на страницу
  const [actionError, setActionError] = useState(null);

  const reloadMine = useCallback(() => setMineKey((key) => key + 1), []);
  const reloadCatalog = useCallback(() => setCatalogKey((key) => key + 1), []);

  // Загрузка выполняется внутри async-функции: любой сбой (включая сетевой)
  // превращается в состояние ошибки раздела, а не в падение страницы.
  useEffect(() => {
    const controller = new AbortController();
    setMineLoading(true);
    (async () => {
      try {
        const items = await listContexts({}, controller.signal);
        setMine(items);
        setMineError(null);
      } catch (loadError) {
        if (!isCancelled(loadError)) setMineError(normalizeError(loadError));
      } finally {
        setMineLoading(false);
      }
    })();
    return () => controller.abort();
  }, [mineKey]);

  useEffect(() => {
    const controller = new AbortController();
    setCatalogLoading(true);
    (async () => {
      try {
        const items = await listPublicContexts({}, controller.signal);
        setCatalog(items);
        setCatalogError(null);
      } catch (loadError) {
        if (!isCancelled(loadError)) setCatalogError(normalizeError(loadError));
      } finally {
        setCatalogLoading(false);
      }
    })();
    return () => controller.abort();
  }, [catalogKey]);

  async function runAction(action) {
    setActionError(null);
    setAddNotice(null);
    try {
      await action();
      return true;
    } catch (mutationError) {
      setActionError(describeError(mutationError));
      return false;
    }
  }

  async function handleCreate(event) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || creating) return;
    setCreating(true);
    const ok = await runAction(() => createContext({ name: trimmed, isPublic: publicFlag }));
    setCreating(false);
    if (ok) {
      setName('');
      setPublicFlag(false);
      reloadMine();
      if (publicFlag) reloadCatalog(); // публичный контекст появился и в каталоге
    }
  }

  function startRename(context) {
    setRenamingId(context.id);
    setRenameDraft(context.name);
    setActionError(null);
  }

  function cancelRename() {
    setRenamingId(null);
    setRenameDraft('');
  }

  async function handleRenameSave(event) {
    event.preventDefault();
    const trimmed = renameDraft.trim();
    if (!trimmed || renamingId === null || renaming) return;
    setRenaming(true);
    const ok = await runAction(() => updateContext(renamingId, { name: trimmed }));
    setRenaming(false);
    if (ok) {
      cancelRename();
      reloadMine();
    }
  }

  async function handleTogglePublic(context) {
    const ok = await runAction(() => updateContext(context.id, { isPublic: !context.isPublic }));
    if (ok) {
      reloadMine();
      reloadCatalog(); // видимость контекста меняет состав публичного каталога
    }
  }

  async function handleConfirmDelete() {
    if (!pendingDelete) return;
    const target = pendingDelete;
    const ok = await runAction(() => deleteContext(target.id));
    if (ok) {
      setPendingDelete(null);
      reloadMine();
    }
  }

  async function handleAddToMine(item) {
    if (addingId !== null) return;
    setAddingId(item.id);
    const ok = await runAction(() => createContext({ name: item.name }));
    setAddingId(null);
    if (ok) {
      setAddNotice(`Контекст ${item.name} добавлен вам.`);
      reloadMine();
    }
  }

  const myNames = new Set(mine.map((context) => context.name));

  // Пометка «Ваш» в каталоге: по ownerId, когда сервер его отдаёт; иначе по имени
  // (уникальный индекс ownerId + name делает совпадение надёжным для своих).
  const isMine = (item) => (item.ownerId != null ? item.ownerId === user.id : myNames.has(item.name));

  let mineBody;
  if (mineError) {
    mineBody = <ErrorMessage error={mineError} onRetry={reloadMine} />;
  } else if (mineLoading) {
    mineBody = <Spinner label="Загружаем контексты…" />;
  } else if (mine.length === 0) {
    mineBody = (
      <EmptyState
        title="У вас пока нет контекстов"
        hint="Добавьте контекст в форме выше или выберите подходящий в публичном каталоге."
      />
    );
  } else {
    mineBody = (
      <ul className="contexts-list" data-testid="contexts-list">
        {mine.map((context) => {
          const isRenaming = renamingId === context.id;
          return (
            <li key={context.id} className="contexts-item" data-testid="contexts-item">
              <div className="contexts-item-main">
                <span className="contexts-item-name" data-testid="contexts-item-name">
                  {context.name}
                </span>
                <div className="contexts-item-meta">
                  {context.isPublic ? (
                    <span className="badge contexts-badge-public" data-testid="contexts-item-public">
                      Публичный
                    </span>
                  ) : (
                    <span>Частный</span>
                  )}
                </div>
              </div>
              {isRenaming ? (
                <form className="contexts-rename-form" onSubmit={handleRenameSave} data-testid="contexts-rename-form">
                  <input
                    type="text"
                    value={renameDraft}
                    maxLength={NAME_MAX_LENGTH}
                    aria-label="Новое имя контекста"
                    autoFocus
                    onChange={(event) => setRenameDraft(event.target.value)}
                    data-testid="contexts-rename-input"
                  />
                  <button
                    type="submit"
                    className="btn btn-primary btn-small"
                    disabled={renaming || !renameDraft.trim()}
                    data-testid="contexts-rename-save"
                  >
                    Сохранить
                  </button>
                  <button type="button" className="btn btn-small" onClick={cancelRename} data-testid="contexts-rename-cancel">
                    Отмена
                  </button>
                </form>
              ) : (
                <div className="contexts-item-actions">
                  <Link className="btn btn-small" to={`/tasks?contextId=${context.id}`} data-testid="contexts-item-tasks-link">
                    Открыть задачи
                  </Link>
                  <button type="button" className="btn btn-small" onClick={() => startRename(context)} data-testid="contexts-item-rename">
                    Переименовать
                  </button>
                  <button
                    type="button"
                    className="btn btn-small"
                    aria-pressed={context.isPublic}
                    onClick={() => handleTogglePublic(context)}
                    data-testid="contexts-item-toggle-public"
                  >
                    {context.isPublic ? 'Сделать частным' : 'Сделать публичным'}
                  </button>
                  <button type="button" className="btn btn-danger btn-small" onClick={() => setPendingDelete(context)} data-testid="contexts-item-delete">
                    Удалить
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  let catalogBody;
  if (catalogError) {
    catalogBody = <ErrorMessage error={catalogError} onRetry={reloadCatalog} />;
  } else if (catalogLoading) {
    catalogBody = <Spinner label="Загружаем публичный каталог…" />;
  } else if (catalog.length === 0) {
    catalogBody = (
      <EmptyState title="В публичном каталоге пока пусто" hint="Отметьте свой контекст «Публичный» — он появится здесь." />
    );
  } else {
    catalogBody = (
      <ul className="contexts-list" data-testid="contexts-public-list">
        {catalog.map((item) => {
          const mine = isMine(item);
          return (
            <li key={item.id} className="contexts-item" data-testid="contexts-public-item">
              <div className="contexts-item-main">
                <span className="contexts-item-name" data-testid="contexts-public-item-name">
                  {item.name}
                </span>
              </div>
              <div className="contexts-item-actions">
                {mine ? (
                  <span className="badge contexts-badge-mine" data-testid="contexts-public-mine">
                    Ваш
                  </span>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary btn-small"
                    disabled={addingId === item.id}
                    onClick={() => handleAddToMine(item)}
                    // Копия будет частной, даже если в каталоге контекст публичный
                    // (замечание 5в ревью) — предупреждаем об этом в подсказке.
                    title="Добавить себе как частный контекст"
                    data-testid="contexts-public-add"
                  >
                    {addingId === item.id ? 'Добавляем…' : 'Добавить себе'}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <section data-testid="contexts-root">
      <h1>Контексты</h1>
      <p className="lead">Контексты — места и обстоятельства, в которых можно выполнять задачи.</p>

      {actionError && (
        <div className="state state-error" role="alert" data-testid="contexts-action-error">
          <span>{actionError}</span>
          <button type="button" className="btn btn-small" onClick={() => setActionError(null)} data-testid="contexts-action-error-dismiss">
            Закрыть
          </button>
        </div>
      )}

      <div className="contexts-sections">
        <section aria-labelledby="contexts-my-heading">
          <h2 id="contexts-my-heading">Мои контексты</h2>
          <form className="contexts-create" onSubmit={handleCreate} data-testid="contexts-create-form">
            <input
              type="text"
              value={name}
              maxLength={NAME_MAX_LENGTH}
              placeholder="@офис"
              aria-label="Имя нового контекста"
              onChange={(event) => setName(event.target.value)}
              data-testid="contexts-create-input"
            />
            <label className="contexts-create-flag">
              <input
                type="checkbox"
                checked={publicFlag}
                onChange={(event) => setPublicFlag(event.target.checked)}
                data-testid="contexts-create-public"
              />
              Публичный
            </label>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={creating || !name.trim()}
              data-testid="contexts-create-submit"
            >
              Добавить
            </button>
          </form>
          {mineBody}
        </section>

        <section aria-labelledby="contexts-public-heading">
          <h2 id="contexts-public-heading">Публичный каталог</h2>
          {addNotice && (
            <div className="state state-info" role="status" data-testid="contexts-add-notice">
              {addNotice}
            </div>
          )}
          {catalogBody}
        </section>
      </div>

      {pendingDelete && (
        <ConfirmDialog
          title={`Удалить контекст ${pendingDelete.name}?`}
          message="У задач этот контекст будет очищен"
          onConfirm={handleConfirmDelete}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </section>
  );
}
