import { STATUS_LABELS, STATUS_VALUES } from '../utils/format';

/**
 * Панель фильтров списка задач: поиск, статус, контекст, проект.
 * Значения фильтров синхронизируются с параметрами URL в TaskListPage,
 * поэтому компонент только показывает значения и возвращает выбор наверх.
 * children (например, счётчик «Всего») рендерится после фильтров в той же строке.
 */
export function TaskFilters({ search, status, contextId, projectId, contexts, projects, onSearch, onStatus, onContext, onProject, children }) {
  return (
    <div className="filters" data-testid="task-filters">
      <input
        type="search"
        value={search}
        maxLength={100}
        placeholder="Поиск по названию…"
        aria-label="Поиск по названию"
        onChange={(event) => onSearch(event.target.value)}
        data-testid="tasks-search-input"
      />
      <select value={status} onChange={(event) => onStatus(event.target.value)} aria-label="Фильтр по статусу" data-testid="tasks-status-filter">
        <option value="">Все статусы</option>
        {STATUS_VALUES.map((value) => (
          <option key={value} value={value}>
            {STATUS_LABELS[value]}
          </option>
        ))}
      </select>
      <select value={contextId} onChange={(event) => onContext(event.target.value)} aria-label="Фильтр по контексту" data-testid="tasks-context-filter">
        <option value="">Все контексты</option>
        {contexts.map((context) => (
          <option key={context.id} value={context.id}>
            {context.name}
          </option>
        ))}
      </select>
      <select value={projectId} onChange={(event) => onProject(event.target.value)} aria-label="Фильтр по проекту" data-testid="tasks-project-filter">
        <option value="">Все проекты</option>
        {projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
          </option>
        ))}
      </select>
      {children}
    </div>
  );
}
