import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { listContexts } from '../api/contexts';
import { listProjects } from '../api/projects';
import { fieldErrors, isCancelled, normalizeError } from '../api/errors';
import { createTask, getTask, replaceTask } from '../api/tasks';
import { ErrorMessage, Spinner } from '../components/Feedback';
import { STATUS_LABELS, STATUS_VALUES, fromInputValue, toInputValue } from '../utils/format';

const EMPTY_FORM = { title: '', notes: '', status: 'inbox', dueDate: '', remindAt: '', contextId: '', projectId: '', waitingFor: '' };

function validate(form) {
  const errors = {};
  if (!form.title.trim()) errors.title = 'Введите название задачи';
  if (form.notes.length > 2000) errors.notes = 'Не более 2000 символов';
  if (form.waitingFor.length > 200) errors.waitingFor = 'Не более 200 символов';
  if (form.status === 'scheduled' && !form.dueDate) errors.dueDate = 'Для статуса «Запланировано» нужен срок';
  if (form.remindAt && form.dueDate && new Date(form.remindAt) >= new Date(form.dueDate)) {
    errors.remindAt = 'Напоминание должно быть раньше срока';
  }
  return errors;
}

function toPayload(form) {
  return {
    title: form.title.trim(),
    notes: form.notes,
    status: form.status,
    dueDate: fromInputValue(form.dueDate),
    remindAt: fromInputValue(form.remindAt),
    contextId: form.contextId === '' ? null : Number(form.contextId),
    projectId: form.projectId === '' ? null : Number(form.projectId),
    waitingFor: form.waitingFor.trim() === '' ? null : form.waitingFor.trim(),
  };
}

function toForm(task) {
  return {
    title: task.title,
    notes: task.notes,
    status: task.status,
    dueDate: toInputValue(task.dueDate),
    remindAt: toInputValue(task.remindAt),
    contextId: task.contextId == null ? '' : String(task.contextId),
    projectId: task.projectId == null ? '' : String(task.projectId),
    waitingFor: task.waitingFor ?? '',
  };
}

export default function TaskFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState(() => ({ ...EMPTY_FORM, projectId: searchParams.get('projectId') ?? '' }));
  const [contexts, setContexts] = useState([]);
  const [contextsFailed, setContextsFailed] = useState(false);
  const [contextsKey, setContextsKey] = useState(0);
  const [projects, setProjects] = useState([]);
  const [projectsFailed, setProjectsFailed] = useState(false);
  const [projectsKey, setProjectsKey] = useState(0);
  const [loading, setLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState(null);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    listContexts(controller.signal)
      .then((list) => {
        setContexts(list);
        setContextsFailed(false);
      })
      .catch((error) => {
        if (!isCancelled(error)) setContextsFailed(true);
      });
    return () => controller.abort();
  }, [contextsKey]);

  useEffect(() => {
    const controller = new AbortController();
    listProjects({ limit: 100 }, controller.signal)
      .then((result) => {
        setProjects(result.items);
        setProjectsFailed(false);
      })
      .catch((error) => {
        if (!isCancelled(error)) setProjectsFailed(true);
      });
    return () => controller.abort();
  }, [projectsKey]);

  useEffect(() => {
    if (!isEdit) return undefined;
    const controller = new AbortController();
    getTask(id, controller.signal)
      .then((task) => {
        setForm(toForm(task));
        setLoading(false);
      })
      .catch((error) => {
        if (!isCancelled(error)) {
          setLoadError(normalizeError(error));
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [id, isEdit]);

  function handleChange(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    setSubmitError(null);
    try {
      const saved = isEdit ? await replaceTask(id, toPayload(form)) : await createTask(toPayload(form));
      navigate('/tasks/' + saved.id);
    } catch (error) {
      const normalized = normalizeError(error);
      setErrors(fieldErrors(normalized));
      setSubmitError(normalized);
      setSaving(false);
    }
  }

  if (loading) return <Spinner label="Загружаем задачу…" />;
  if (loadError) return <ErrorMessage error={loadError} />;

  return (
    <form className="card form" onSubmit={handleSubmit} noValidate data-testid="task-form">
      <h1>{isEdit ? 'Редактирование задачи' : 'Новая задача'}</h1>

      <label>
        Название
        <input name="title" value={form.title} onChange={handleChange} maxLength={200} autoFocus data-testid="task-form-title" />
        {errors.title && <span className="field-error">{errors.title}</span>}
      </label>

      <label>
        Заметки
        <textarea name="notes" rows={4} value={form.notes} maxLength={2000} onChange={handleChange} data-testid="task-form-notes" />
        <span className="field-counter" data-testid="task-form-notes-counter">
          {form.notes.length}/2000
        </span>
        {errors.notes && <span className="field-error">{errors.notes}</span>}
      </label>

      <div className="form-row">
        <label>
          Статус
          <select name="status" value={form.status} onChange={handleChange} data-testid="task-form-status">
            {STATUS_VALUES.map((value) => (
              <option key={value} value={value}>
                {STATUS_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Контекст
          <select name="contextId" value={form.contextId} onChange={handleChange} data-testid="task-form-context">
            <option value="">Без контекста</option>
            {contexts.map((context) => (
              <option key={context.id} value={context.id}>
                {context.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="form-row">
        <label>
          Проект
          <select name="projectId" value={form.projectId} onChange={handleChange} data-testid="task-form-project">
            <option value="">Без проекта</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Ждём (кого или чего)
          <input
            name="waitingFor"
            value={form.waitingFor}
            maxLength={200}
            placeholder="Например: Ивана, ответ подрядчика…"
            onChange={handleChange}
            data-testid="task-form-waiting-for"
          />
          {errors.waitingFor && <span className="field-error">{errors.waitingFor}</span>}
        </label>
      </div>

      {contextsFailed && (
        <div className="state state-error" role="alert" data-testid="task-form-contexts-error">
          <span>Не удалось загрузить контексты.</span>{' '}
          <button type="button" className="btn btn-small" onClick={() => setContextsKey((key) => key + 1)} data-testid="task-form-contexts-retry">
            Повторить
          </button>
        </div>
      )}

      {projectsFailed && (
        <div className="state state-error" role="alert" data-testid="task-form-projects-error">
          <span>Не удалось загрузить проекты.</span>{' '}
          <button type="button" className="btn btn-small" onClick={() => setProjectsKey((key) => key + 1)} data-testid="task-form-projects-retry">
            Повторить
          </button>
        </div>
      )}

      <div className="form-row">
        <label>
          Срок
          <input type="datetime-local" name="dueDate" value={form.dueDate} onChange={handleChange} data-testid="task-form-due-date" />
          {errors.dueDate && <span className="field-error">{errors.dueDate}</span>}
        </label>
        <label>
          Напоминание
          <input type="datetime-local" name="remindAt" value={form.remindAt} onChange={handleChange} data-testid="task-form-remind-at" />
          {errors.remindAt && <span className="field-error">{errors.remindAt}</span>}
        </label>
      </div>

      {submitError && <ErrorMessage error={submitError} />}

      <div className="actions">
        <button type="submit" className="btn btn-primary" disabled={saving} data-testid="task-form-submit">
          {saving ? 'Сохранение…' : 'Сохранить'}
        </button>
        <Link className="btn" to={isEdit ? `/tasks/${id}` : '/tasks'} data-testid="task-form-cancel">
          Отмена
        </Link>
      </div>
    </form>
  );
}
