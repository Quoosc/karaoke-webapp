import {
  useEffect,
  useId,
  useRef,
  type ComponentPropsWithRef,
  type DialogHTMLAttributes,
  type HTMLAttributes,
  type ReactNode,
  type RefObject,
} from 'react';

import { formatMoney } from '../lib/format';

export function Button({ className = '', ...props }: ComponentPropsWithRef<'button'>) {
  return <button type="button" className={`button ${className}`} {...props} />;
}

export function Card({ className = '', children, ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <section className={`card ${className}`} {...props}>
      {children}
    </section>
  );
}

export function TableScroll({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="data-table-wrap" role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between print:mb-4">
      <div className="min-w-0 max-w-3xl">
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1>{title}</h1>
        {description ? <p className="page-description">{description}</p> : null}
      </div>
      {actions ? <div className="page-actions flex-wrap print:hidden">{actions}</div> : null}
    </header>
  );
}

export function StatusChip({ state, children }: { state: string; children: ReactNode }) {
  return <span className={`status-chip status-${state.toLowerCase()}`}>{children}</span>;
}

export function SuccessNotice({ children }: { children: ReactNode }) {
  return (
    <div role="status" aria-live="polite" aria-atomic="true">
      {children ? (
        <p className="mb-2.5 flex items-center gap-2 rounded-counter-control border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 [&>svg]:shrink-0">
          {children}
        </p>
      ) : null}
    </div>
  );
}

export function LoadingState({ label = 'Đang tải dữ liệu…' }: { label?: string }) {
  return (
    <div className="state-panel" role="status">
      <span className="spinner motion-reduce:animate-none" aria-hidden="true" />
      <p>{label}</p>
    </div>
  );
}

export function EmptyState({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="state-panel empty-state">
      <strong>{title}</strong>
      {detail ? <p>{detail}</p> : null}
    </div>
  );
}

export function ErrorState({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="state-panel error-state" role="alert">
      <span className="state-icon" aria-hidden="true">
        !
      </span>
      <strong>Không thể tải dữ liệu</strong>
      <p>{message}</p>
      {retry ? (
        <Button className="button-secondary" onClick={retry}>
          Thử lại
        </Button>
      ) : null}
    </div>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {error ? (
        <span className="field-error">{error}</span>
      ) : hint ? (
        <span className="field-hint">{hint}</span>
      ) : null}
    </label>
  );
}

export function Modal({
  open,
  title,
  description,
  children,
  footer,
  onClose,
  busy = false,
  className = '',
  returnFocusRef,
  ...props
}: DialogHTMLAttributes<HTMLDialogElement> & {
  title: string;
  description?: string;
  footer?: ReactNode;
  onClose: () => void;
  busy?: boolean;
  returnFocusRef?: RefObject<HTMLElement | null>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    const previouslyFocused =
      returnFocusRef?.current ??
      (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    dialog.showModal();
    return () => {
      dialog.close();
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, [open, returnFocusRef]);

  if (!open) return null;
  return (
    <dialog
      {...props}
      ref={dialogRef}
      className={`modal ${className}`}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      aria-busy={busy}
    >
      <div className="modal-header">
        <div>
          <h2 id={titleId}>{title}</h2>
          {description ? <p id={descriptionId}>{description}</p> : null}
        </div>
        <button
          type="button"
          className="icon-button"
          onClick={onClose}
          aria-label="Đóng"
          disabled={busy}
        >
          ×
        </button>
      </div>
      <div className="modal-body">{children}</div>
      {footer ? <div className="modal-footer">{footer}</div> : null}
    </dialog>
  );
}

export function Money({ value, className = '' }: { value: string; className?: string }) {
  return <span className={`money ${className}`}>{formatMoney(value)}</span>;
}
