import type { CSSProperties } from 'react';
import './Avatar.css';

export type AvatarSize = 'sm' | 'md' | 'lg';

export interface AvatarProps {
  name: string;
  size?: AvatarSize | number;
  className?: string;
}

/** Инициалы: «Иванов И.И.» → «ИИ». */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
}

export function Avatar({ name, size = 'md', className }: AvatarProps) {
  const numeric = typeof size === 'number';
  const classes = [
    'ui-avatar',
    numeric ? 'ui-avatar--custom' : 'ui-avatar--' + size,
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const style: CSSProperties | undefined = numeric
    ? { width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.38)) }
    : undefined;

  return (
    <span className={classes} style={style} role="img" aria-label={name} title={name}>
      {initialsOf(name)}
    </span>
  );
}
