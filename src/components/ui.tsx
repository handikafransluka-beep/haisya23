import React from 'react';
import { X, AlertCircle, CheckCircle2, FileText } from 'lucide-react';
import { SCALE_STYLE_MAP, WORKFLOW_LABELS } from '../lib/constants';
import type { ReportWorkflowStatus } from '../types';

export function ScaleValue({ value }: { value?: string | null }) {
  const key = (value ?? '').trim().toUpperCase();
  if (!key) {
    return <span className="text-xs text-[#7D867E]">—</span>;
  }
  const style = SCALE_STYLE_MAP[key];
  if (!style) {
    return <span className="font-mono text-xs text-[#55635B] tabular-nums">{value}</span>;
  }
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 rounded font-mono text-[11px] font-semibold tracking-tight whitespace-nowrap"
      style={{ color: style.text, backgroundColor: style.bg }}
      title={style.label}
    >
      {style.short}
    </span>
  );
}

export function WorkflowStatusText({ status }: { status: ReportWorkflowStatus }) {
  const colorMap: Record<ReportWorkflowStatus, string> = {
    DRAFT: 'text-[#6D756D]',
    REVIEW_GURU: 'text-[#8C6226]',
    REVIEW_KEPSEK: 'text-[#1E467A]',
    APPROVED: 'text-[#267451]',
    PUBLISHED: 'text-[#123D30] font-semibold',
  };
  return (
    <span className={`text-xs whitespace-nowrap ${colorMap[status]}`}>
      {WORKFLOW_LABELS[status]}
    </span>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 pb-4 sm:pb-6 border-b border-[#DFD6C3]">
      <div className="min-w-0">
        <h1 className="font-display text-xl sm:text-[28px] font-semibold text-[#123D30] tracking-tight leading-tight">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1.5 text-xs sm:text-sm text-[#55635B] leading-relaxed max-w-2xl">
            {subtitle}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </div>
  );
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'gold';
  size?: 'sm' | 'md';
}) {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#123D30]';
  const sizes = {
    sm: 'text-xs px-3 py-1.5 min-h-[36px] sm:min-h-[34px]',
    md: 'text-sm px-4 py-2 min-h-[40px]',
  };
  const variants = {
    primary: 'bg-[#123D30] text-white hover:bg-[#0B2920]',
    secondary: 'bg-white text-[#1E2B25] border border-[#D4CBB7] hover:bg-[#F3EDE0]',
    ghost: 'text-[#123D30] hover:bg-[#EDE6D6]',
    danger: 'bg-[#F8EAE4] text-[#8F3E28] hover:bg-[#F0D6CB]',
    gold: 'bg-[#C5A568] text-[#14221C] font-semibold hover:bg-[#B49354]',
  };
  return (
    <button
      className={`${base} ${sizes[size]} ${variants[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function Field({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs font-medium text-[#35443C]">
        {label}
        {required && <span className="text-[#A9684A] ml-0.5">*</span>}
      </span>
      {children}
      {hint && <span className="block text-[11px] text-[#70786F]">{hint}</span>}
    </label>
  );
}

export const inputCls =
  'w-full rounded-lg border border-[#D4CBB7] bg-white px-3 py-2 text-sm text-[#1E2B25] placeholder:text-[#8E968E] focus:outline-none focus:border-[#123D30] focus:ring-1 focus:ring-[#123D30] transition-colors';

export const selectCls =
  'w-full rounded-lg border border-[#D4CBB7] bg-white px-3 py-2 text-sm text-[#1E2B25] focus:outline-none focus:border-[#123D30] focus:ring-1 focus:ring-[#123D30] transition-colors';

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidth = 'max-w-2xl',
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-[#0B2920]/35 backdrop-blur-[2px] no-print"
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidth} max-h-[92dvh] flex flex-col bg-white rounded-xl border border-[#DFD6C3] shadow-xl fade-in`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#ECE5D4]">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-semibold text-[#123D30] truncate">
              {title}
            </h2>
            {subtitle && <p className="text-xs text-[#647068] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 -mr-1 rounded-lg text-[#55635B] hover:bg-[#F3EDE0] hover:text-[#123D30] transition-colors cursor-pointer shrink-0"
            aria-label="Tutup dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-4 sm:p-6 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
}

export function Banner({
  type,
  message,
  onDismiss,
}: {
  type: 'error' | 'success';
  message: string;
  onDismiss?: () => void;
}) {
  if (!message) return null;
  const isError = type === 'error';
  return (
    <div
      className={`flex items-start gap-2.5 px-4 py-3 rounded-lg text-sm border ${
        isError
          ? 'bg-[#F8EAE4] border-[#E4C2B3] text-[#7D3520]'
          : 'bg-[#E9F3ED] border-[#B8D9C6] text-[#123D30]'
      }`}
    >
      {isError ? (
        <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
      ) : (
        <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
      )}
      <span className="flex-1 leading-relaxed">{message}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
          aria-label="Tutup pesan"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-6 bg-white rounded-xl border border-dashed border-[#D4CBB7]">
      <div className="w-11 h-11 rounded-full bg-[#F3EDE0] flex items-center justify-center text-[#123D30] mb-3">
        <FileText className="w-5 h-5" />
      </div>
      <h3 className="text-base font-semibold text-[#1E2B25]">{title}</h3>
      <p className="mt-1 text-sm text-[#647068] max-w-md leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function MetricBlock({
  label,
  value,
  meta,
}: {
  label: string;
  value: string | number;
  meta?: string;
}) {
  return (
    <div className="bg-white rounded-xl border border-[#DFD6C3] px-3.5 py-3 sm:px-5 sm:py-4 flex flex-col justify-between h-full min-w-0">
      <span className="text-[11px] sm:text-xs font-medium text-[#647068] leading-snug">{label}</span>
      <div className="mt-1.5 sm:mt-2 font-mono text-xl sm:text-2xl font-semibold text-[#123D30] tabular-nums tracking-tight break-words">
        {value}
      </div>
      {meta && <span className="mt-1 text-[10px] sm:text-[11px] text-[#7A7465] leading-snug">{meta}</span>}
    </div>
  );
}

export function SafeLogo({
  src,
  alt,
  className = 'w-10 h-10 object-contain',
}: {
  src?: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = React.useState(false);
  if (!src || failed) {
    return (
      <div
        className={`${className} rounded-lg bg-[#123D30] text-[#F6F1E5] flex items-center justify-center font-display font-bold text-sm`}
      >
        H
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

/**
 * Avatar murid tanpa foto asli anak:
 * - gender 'L' -> /images/ilustrasi/avatar-ikhwan.webp
 * - gender 'P' -> /images/ilustrasi/avatar-akhwat.webp
 * - kosong     -> inisial nama dalam lingkaran lembut
 * Alt text sengaja tanpa nama anak demi privasi.
 */
export function StudentAvatar({
  gender,
  name,
  size = 'sm',
  className = '',
}: {
  gender?: 'L' | 'P' | '' | null;
  name?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const [failed, setFailed] = React.useState(false);
  const sizeCls =
    size === 'lg'
      ? 'w-14 h-14 text-base'
      : size === 'md'
        ? 'w-10 h-10 text-sm'
        : 'w-8 h-8 text-xs';

  const normalized = String(gender ?? '').trim().toUpperCase();
  const src =
    normalized === 'L'
      ? '/images/ilustrasi/avatar-ikhwan.webp'
      : normalized === 'P'
        ? '/images/ilustrasi/avatar-akhwat.webp'
        : null;
  const altText =
    normalized === 'L'
      ? 'Ilustrasi avatar murid laki-laki tanpa wajah'
      : 'Ilustrasi avatar murid perempuan tanpa wajah';

  const initial = (name ?? '').trim().charAt(0).toUpperCase() || '?';

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={altText}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${sizeCls} rounded-full object-cover border border-[#CBECF4] bg-[#E7F8FC] shrink-0 ${className}`}
      />
    );
  }

  return (
    <div
      className={`${sizeCls} rounded-full bg-[#E7F8FC] text-[#0F2A33] border border-[#CBECF4] font-semibold flex items-center justify-center shrink-0 ${className}`}
      aria-label="Inisial murid"
    >
      {initial}
    </div>
  );
}

