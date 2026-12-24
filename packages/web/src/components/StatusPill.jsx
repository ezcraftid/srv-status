import { STATUS_META } from '../utils/format.js';

export function StatusPill({ status = 'no_data', label, size = 'sm', pulse = false }) {
  const meta = STATUS_META[status] || STATUS_META.no_data;
  const text = label || meta.label;
  const sizeClass =
    size === 'md'
      ? 'px-2.5 py-1 text-xs gap-2'
      : 'px-2 py-0.5 text-[11px] gap-1.5';

  return (
    <span
      className={`inline-flex items-center rounded-md border font-medium tracking-wide whitespace-nowrap ${meta.badgeClass} ${sizeClass}`}
    >
      <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
        {pulse && status === 'operational' && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#22C55E] opacity-55" />
        )}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${meta.dotClass}`} />
      </span>
      <span>{text}</span>
    </span>
  );
}
