import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

/**
 * Модальное подтверждение разрушительного действия — вместо window.confirm.
 * При открытии фокус ставится на «Отмена», Escape закрывает диалог,
 * при закрытии фокус возвращается на элемент, который его открыл.
 */
export function ConfirmDialog({ title, message, confirmLabel = 'Подтвердить', cancelLabel = 'Отмена', onConfirm, onCancel }) {
  const cancelRef = useRef(null);
  const openerRef = useRef(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  const titleId = useId();

  useEffect(() => {
    openerRef.current = document.activeElement;
    cancelRef.current?.focus();
    function handleKeyDown(event) {
      if (event.key === 'Escape') onCancelRef.current();
    }
    document.addEventListener('keydown', handleKeyDown);
    const opener = openerRef.current;
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      opener?.focus?.(); // возврат фокуса туда, где был пользователь до диалога
    };
  }, []);

  return createPortal(
    <div className="confirm-overlay" role="presentation">
      <div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} data-testid="confirm-dialog">
        <h2 id={titleId}>{title}</h2>
        <p>{message}</p>
        <div className="confirm-actions">
          <button type="button" className="btn" ref={cancelRef} onClick={onCancel} data-testid="confirm-cancel">
            {cancelLabel}
          </button>
          <button type="button" className="btn btn-danger" onClick={onConfirm} data-testid="confirm-ok">
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
