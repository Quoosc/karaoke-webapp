import type { ReactNode } from 'react';

export interface ProductBadgeProps {
  children: ReactNode;
  className?: string;
}

export function ProductBadge({ children, className = '' }: ProductBadgeProps) {
  return (
    <span
      className={`inline-flex rounded-full border border-current px-3 py-1 text-xs font-semibold tracking-[0.18em] uppercase ${className}`}
    >
      {children}
    </span>
  );
}
