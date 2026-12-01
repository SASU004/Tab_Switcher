import { describe, expect, it } from 'vitest';
import { cn } from './cn';

describe('cn', () => {
  it('joins class names and drops falsy values', () => {
    expect(cn('flex', '', null, undefined, 'gap-2')).toBe('flex gap-2');
  });

  it('resolves conflicting Tailwind utilities in favour of the last one', () => {
    expect(cn('px-2 text-sm', 'px-4')).toBe('text-sm px-4');
  });

  it('supports conditional objects', () => {
    expect(cn('base', { active: true, disabled: false })).toBe('base active');
  });
});
