import { useParams } from 'react-router-dom';

export default function ProjectFormPage() {
  const { id } = useParams();
  return (
    <section data-testid="project-form-root">
      <h1>{id ? 'Редактирование проекта' : 'Новый проект'}</h1>
    </section>
  );
}
