import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { createProject, getProject, updateProject } from '../api/projects';
import { fieldErrors, isCancelled, normalizeError } from '../api/errors';
import { ErrorMessage, Spinner } from '../components/Feedback';
import { PROJECT_STATUS_LABELS } from '../utils/format';

const MAX_NAME_LENGTH = 100;

function validateName(value) {
  const trimmed = value.trim();
  if (!trimmed) return 'Название обязательно.';
  if (trimmed.length > MAX_NAME_LENGTH) return `Название — не более ${MAX_NAME_LENGTH} символов.`;
  return null;
}

export default function ProjectFormPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', description: '', status: 'active' });
  const [loading, setLoading] = useState(editing);
  const [loadError, setLoadError] = useState(null);
  const [loadKey, setLoadKey] = useState(0);
  const [nameError, setNameError] = useState(null);
  const [serverError, setServerError] = useState(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!editing) return undefined;
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    getProject(id, controller.signal)
      .then((project) => {
        setForm({ name: project.name, description: project.description ?? '', status: project.status });
        setLoading(false);
      })
      .catch((caught) => {
        if (!isCancelled(caught)) {
          setLoadError(normalizeError(caught));
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [editing, id, loadKey]);

  async function handleSubmit(event) {
    event.preventDefault();
    setServerError(null);
    const problem = validateName(form.name);
    setNameError(problem);
    if (problem) return;
    setPending(true);
    try {
      const payload = { name: form.name.trim(), description: form.description, status: form.status };
      const saved = editing ? await updateProject(id, payload) : await createProject(payload);
      navigate(`/projects/${saved.id}`);
    } catch (caught) {
      setServerError(normalizeError(caught));
      setPending(false);
    }
  }

  const serverFieldErrors = serverError ? fieldErrors(serverError) : {};
  const title = editing ? 'Редактирование проекта' : 'Новый проект';

  if (loading) {
    return (
      <section data-testid="project-form-root">
        <h1>{title}</h1>
        <div data-testid="project-form-loading">
          <Spinner label="Загрузка проекта…" />
        </div>
      </section>
    );
  }

  if (loadError) {
    return (
      <section data-testid="project-form-root">
        <h1>{title}</h1>
        <ErrorMessage error={loadError} onRetry={() => setLoadKey((key) => key + 1)} />
      </section>
    );
  }

  return (
    <form className="card form narrow" onSubmit={handleSubmit} data-testid="project-form-root">
      <h1>{title}</h1>
      <label>
        Название
        <input
          type="text"
          value={form.name}
          onChange={(event) => {
            setForm({ ...form, name: event.target.value });
            setNameError(validateName(event.target.value));
          }}
          data-testid="project-form-name"
        />
        {(nameError || serverFieldErrors.name) && (
          <span className="field-error">{nameError || serverFieldErrors.name}</span>
        )}
      </label>
      <label>
        Описание
        <textarea
          rows={4}
          value={form.description}
          onChange={(event) => setForm({ ...form, description: event.target.value })}
          data-testid="project-form-description"
        />
        {serverFieldErrors.description && <span className="field-error">{serverFieldErrors.description}</span>}
      </label>
      <label>
        Статус
        <select
          value={form.status}
          onChange={(event) => setForm({ ...form, status: event.target.value })}
          data-testid="project-form-status"
        >
          {Object.entries(PROJECT_STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {serverFieldErrors.status && <span className="field-error">{serverFieldErrors.status}</span>}
      </label>
      {serverError && <ErrorMessage error={serverError} />}
      <div className="actions">
        <button type="submit" className="btn btn-primary" disabled={pending} data-testid="project-form-submit">
          {pending ? 'Сохранение…' : editing ? 'Сохранить' : 'Создать'}
        </button>
        <Link className="btn" to={editing ? `/projects/${id}` : '/projects'} data-testid="project-form-cancel">
          Отмена
        </Link>
      </div>
    </form>
  );
}
