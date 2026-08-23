import type { ButtonHTMLAttributes, DialogHTMLAttributes, HTMLAttributes, ReactNode } from 'react';

export function Button({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button className={`button ${className}`} {...props} />;
}

export function Card({ className = '', children, ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <section className={`card ${className}`} {...props}>
      {children}
    </section>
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
    <header className="page-header">
      <div>
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1>{title}</h1>
        {description ? <p className="page-description">{description}</p> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </header>
  );
}

export function StatusChip({ state, children }: { state: string; children: ReactNode }) {
  return <span className={`status-chip status-${state.toLowerCase()}`}>{children}</span>;
}

export function LoadingState({ label = 'Đang tải dữ liệu…' }: { label?: string }) {
  return (
    <div className="state-panel" role="status">
      <span className="spinner" />
      <p>{label}</p>
    </div>
  );
}

export function EmptyState({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="state-panel empty-state">
      <span className="state-icon">◇</span>
      <strong>{title}</strong>
      {detail ? <p>{detail}</p> : null}
    </div>
  );
}

export function ErrorState({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="state-panel error-state" role="alert">
      <span className="state-icon">!</span>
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
  ...props
}: DialogHTMLAttributes<HTMLDialogElement> & {
  title: string;
  description?: string;
  footer?: ReactNode;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <dialog
        {...props}
        open
        className="modal"
        onMouseDown={(event) => event.stopPropagation()}
        aria-labelledby="modal-title"
      >
        <div className="modal-header">
          <div>
            <h2 id="modal-title">{title}</h2>
            {description ? <p>{description}</p> : null}
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Đóng">
            ×
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-footer">{footer}</div> : null}
      </dialog>
    </div>
  );
}

export function Money({ value, className = '' }: { value: string; className?: string }) {
  const integer = value.split('.')[0] || '0';
  let formatted = value;
  try {
    formatted = new Intl.NumberFormat('vi-VN').format(BigInt(integer));
  } catch {
    // Exact server string is the safe fallback.
  }
  return <span className={`money ${className}`}>{formatted} ₫</span>;
}
