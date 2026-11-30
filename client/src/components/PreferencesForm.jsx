import { useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { normalizeError } from '../api/errors';

/**
 * Настройки напоминаний (страница /notifications): флажок «Напоминания письмом».
 * Переключение сразу вызывает AuthContext.updateUser({ emailNotifications }),
 * тот отправляет PATCH /auth/me (updatePreferences) и подставляет свежего
 * пользователя в контекст; при ошибке флажок возвращается к прежнему значению.
 */
export default function PreferencesForm() {
  const { user, updateUser } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const checked = Boolean(user?.emailNotifications);

  async function handleChange(event) {
    const emailNotifications = event.target.checked;
    setError(null);
    setSaving(true);
    try {
      await updateUser({ emailNotifications });
    } catch (saveError) {
      setError(normalizeError(saveError).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="preferences" data-testid="preferences-root">
      <label>
        <input
          type="checkbox"
          checked={checked}
          disabled={saving}
          onChange={handleChange}
          data-testid="preferences-checkbox"
        />
        Напоминания письмом
      </label>
      <p className="hint">{saving ? 'Сохраняем…' : 'Письма о напоминаниях и наступивших сроках задач.'}</p>
      {error && (
        <p className="field-error" role="alert" data-testid="preferences-error">
          {error}
        </p>
      )}
    </div>
  );
}
