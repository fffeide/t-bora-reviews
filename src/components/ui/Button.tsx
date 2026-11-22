/**
 * Toque — Botón Principal Liquid Glass (Button)
 * Respeta 44px táctiles mínimos, respuesta inmediata al presionar (:active),
 * y variantes de jerarquía: primario (blanco puro luminoso), secundario (vidrio),
 * contorno, fantasma y peligro.
 */

import React, { ButtonHTMLAttributes, forwardRef } from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  icon?: React.ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({
  children,
  variant = 'primary',
  size = 'md',
  isLoading = false,
  disabled,
  leftIcon,
  rightIcon,
  icon,
  onPointerDown,
  className = '',
  ...props
}, ref) => {
  const effectiveLeftIcon = leftIcon || icon;
  const baseClasses = 'tb-directional-press inline-flex items-center justify-center font-medium rounded-full transition-all duration-150 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 select-none min-touch';

  const sizeClasses = {
    sm: 'text-xs px-3.5 py-2 min-h-[44px] gap-1.5',
    md: 'text-sm px-4 py-2 min-h-[44px] gap-2',
    lg: 'text-base px-6 py-2.5 min-h-[48px] gap-2.5 font-semibold',
  }[size];

  const variantClasses = {
    primary: 'bg-[var(--star)] text-[var(--star-ink)] font-semibold hover:bg-[var(--star-hi)] border border-[var(--star)]',
    secondary: 'aurora-tool-btn px-4 py-2 text-[var(--fg)] active:scale-[0.98]',
    outline: 'bg-transparent text-[var(--fg)] border border-[var(--line-2)] hover:bg-[var(--surface-2)] active:scale-[0.98]',
    ghost: 'bg-transparent text-[var(--muted)] hover:text-[var(--fg)] hover:bg-[var(--surface-2)] active:scale-[0.98] border border-transparent',
    danger: 'bg-rose-500/80 hover:bg-rose-500 text-white shadow-sm border border-rose-400/30 active:scale-[0.98]',
  }[variant];

  return (
    <button
      ref={ref}
      disabled={disabled || isLoading}
      onPointerDown={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        const x = (event.clientX - rect.left) / Math.max(rect.width, 1) - 0.5;
        const y = (event.clientY - rect.top) / Math.max(rect.height, 1) - 0.5;
        event.currentTarget.style.setProperty('--press-x', `${(x * 7).toFixed(2)}deg`);
        event.currentTarget.style.setProperty('--press-y', `${(-y * 7).toFixed(2)}deg`);
        onPointerDown?.(event);
      }}
      onPointerLeave={(event) => {
        event.currentTarget.style.setProperty('--press-x', '0deg');
        event.currentTarget.style.setProperty('--press-y', '0deg');
      }}
      onPointerUp={(event) => {
        event.currentTarget.style.setProperty('--press-x', '0deg');
        event.currentTarget.style.setProperty('--press-y', '0deg');
      }}
      className={`${baseClasses} ${sizeClasses} ${variantClasses} ${className}`}
      {...props}
    >
      {isLoading ? (
        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
      ) : (
        effectiveLeftIcon && <span className="shrink-0">{effectiveLeftIcon}</span>
      )}
      <span>{children}</span>
      {!isLoading && rightIcon && <span className="shrink-0">{rightIcon}</span>}
    </button>
  );
});

Button.displayName = 'Button';
