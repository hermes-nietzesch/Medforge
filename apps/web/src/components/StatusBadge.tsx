/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface StatusBadgeProps {
  label: string;
  variant?: 'primary' | 'muted';
}

export const StatusBadge = ({label, variant = 'primary'}: StatusBadgeProps) => {
  const styles =
    variant === 'primary'
      ? 'text-primary bg-primary/10'
      : 'text-on-surface-variant bg-surface-container-high';

  return (
    <span
      className={`text-[10px] font-bold uppercase tracking-widest px-3 py-1 rounded-full ${styles}`}
    >
      {label}
    </span>
  );
};
