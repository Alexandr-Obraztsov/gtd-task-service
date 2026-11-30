// Важно: этот импорт — первый (подменяет AuthContext).
import { useState } from 'react';
import { renderWithProviders } from '../test/render';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmDialog } from './ConfirmDialog';

function renderDialog(props = {}) {
  const onConfirm = props.onConfirm ?? vi.fn();
  const onCancel = props.onCancel ?? vi.fn();
  renderWithProviders(
    <>
      <button type="button" data-testid="opener">
        Открывашка
      </button>
      <ConfirmDialog title="Удалить задачу?" message="Задача «Отчёт» будет удалена безвозвратно." onConfirm={onConfirm} onCancel={onCancel} {...props} />
    </>,
  );
  return { onConfirm, onCancel };
}

test('confirm-dialog — role="dialog", aria-modal="true", заголовок связан через aria-labelledby', () => {
  renderDialog();
  const dialog = screen.getByTestId('confirm-dialog');
  expect(dialog).toHaveAttribute('role', 'dialog');
  expect(dialog).toHaveAttribute('aria-modal', 'true');
  const labelledBy = dialog.getAttribute('aria-labelledby');
  expect(labelledBy).toBeTruthy();
  expect(document.getElementById(labelledBy)).toHaveTextContent('Удалить задачу?');
  expect(screen.getByText('Задача «Отчёт» будет удалена безвозвратно.')).toBeInTheDocument();
});

test('confirm-cancel — фокус при открытии на «Отмена» с надписью «Отмена»', () => {
  renderDialog();
  const cancel = screen.getByTestId('confirm-cancel');
  expect(cancel).toHaveFocus();
  expect(cancel).toHaveTextContent('Отмена');
});

test('confirm-ok — кнопка «Подтвердить» вызывает onConfirm', async () => {
  const user = userEvent.setup();
  const { onConfirm } = renderDialog();
  const ok = screen.getByTestId('confirm-ok');
  expect(ok).toHaveTextContent('Подтвердить');
  await user.click(ok);
  expect(onConfirm).toHaveBeenCalledTimes(1);
});

test('confirm-cancel — «Отмена» вызывает onCancel', async () => {
  const user = userEvent.setup();
  const { onCancel } = renderDialog();
  await user.click(screen.getByTestId('confirm-cancel'));
  expect(onCancel).toHaveBeenCalledTimes(1);
});

test('Escape закрывает диалог: onCancel вызван, onConfirm нет', () => {
  const { onConfirm, onCancel } = renderDialog();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(onConfirm).not.toHaveBeenCalled();
});

test('при закрытии фокус возвращается на элемент, который открыл диалог', async () => {
  const user = userEvent.setup();
  // Диалог появляется по клику, как в реальных страницах: активным элементом
  // в момент открытия остаётся кнопка, и ей же возвращается фокус при закрытии.
  function Page() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" data-testid="opener" onClick={() => setOpen(true)}>
          Открывашка
        </button>
        {open && <ConfirmDialog title="Точно?" message="Описание." onConfirm={vi.fn()} onCancel={() => setOpen(false)} />}
      </>
    );
  }
  renderWithProviders(<Page />);

  await user.click(screen.getByTestId('opener'));
  expect(screen.getByTestId('confirm-cancel')).toHaveFocus();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.getByTestId('opener')).toHaveFocus();
  expect(screen.queryByTestId('confirm-dialog')).not.toBeInTheDocument();
});

test('кастомные подписи кнопок подставляются в confirm-ok и confirm-cancel', () => {
  renderDialog({ confirmLabel: 'Удалить', cancelLabel: 'Не удалять' });
  expect(screen.getByTestId('confirm-ok')).toHaveTextContent('Удалить');
  expect(screen.getByTestId('confirm-cancel')).toHaveTextContent('Не удалять');
});
