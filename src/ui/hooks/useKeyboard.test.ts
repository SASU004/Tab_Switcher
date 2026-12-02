import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { mapSwitcherKey, useKeyboard, type UseKeyboardOptions } from './useKeyboard';

type KeyShape = Parameters<typeof mapSwitcherKey>[0];

function keyEvent(overrides: Partial<KeyShape> = {}): KeyShape {
  return {
    key: '',
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    isComposing: false,
    defaultPrevented: false,
    ...overrides,
  };
}

function handlers(): UseKeyboardOptions {
  return {
    onNext: vi.fn(),
    onPrevious: vi.fn(),
    onFirst: vi.fn(),
    onLast: vi.fn(),
    onConfirm: vi.fn(),
  };
}

function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key,
    cancelable: true,
    bubbles: true,
    ...init,
  });
  window.dispatchEvent(event);
  return event;
}

describe('mapSwitcherKey', () => {
  it('maps navigation keys', () => {
    expect(mapSwitcherKey(keyEvent({ key: 'ArrowDown' }))).toBe('next');
    expect(mapSwitcherKey(keyEvent({ key: 'ArrowUp' }))).toBe('previous');
    expect(mapSwitcherKey(keyEvent({ key: 'Tab' }))).toBe('next');
    expect(mapSwitcherKey(keyEvent({ key: 'Tab', shiftKey: true }))).toBe('previous');
    expect(mapSwitcherKey(keyEvent({ key: 'Home' }))).toBe('first');
    expect(mapSwitcherKey(keyEvent({ key: 'End' }))).toBe('last');
    expect(mapSwitcherKey(keyEvent({ key: 'Enter' }))).toBe('confirm');
  });

  it('does not map Escape to an exit action', () => {
    expect(mapSwitcherKey(keyEvent({ key: 'Escape' }))).toBeNull();
    expect(mapSwitcherKey(keyEvent({ key: 'Esc' }))).toBeNull();
  });

  it('ignores keys that do not belong to the switcher', () => {
    expect(mapSwitcherKey(keyEvent({ key: 'a' }))).toBeNull();
    expect(mapSwitcherKey(keyEvent({ key: ' ' }))).toBeNull();
  });

  it('leaves browser and system modifier combinations alone', () => {
    expect(mapSwitcherKey(keyEvent({ key: 'ArrowDown', ctrlKey: true }))).toBeNull();
    expect(mapSwitcherKey(keyEvent({ key: 'Tab', metaKey: true }))).toBeNull();
    expect(mapSwitcherKey(keyEvent({ key: 'Tab', altKey: true }))).toBeNull();
  });

  it('ignores composing and already-handled events', () => {
    expect(mapSwitcherKey(keyEvent({ key: 'Enter', isComposing: true }))).toBeNull();
    expect(mapSwitcherKey(keyEvent({ key: 'Enter', defaultPrevented: true }))).toBeNull();
  });
});

describe('useKeyboard', () => {
  it('dispatches mapped actions and prevents the default', () => {
    const options = handlers();
    renderHook(() => useKeyboard(options));

    const down = press('ArrowDown');
    const up = press('ArrowUp');
    press('Tab', { shiftKey: true });
    press('Home');
    press('End');
    press('Enter');

    expect(options.onNext).toHaveBeenCalledTimes(1);
    expect(options.onPrevious).toHaveBeenCalledTimes(2);
    expect(options.onFirst).toHaveBeenCalledTimes(1);
    expect(options.onLast).toHaveBeenCalledTimes(1);
    expect(options.onConfirm).toHaveBeenCalledTimes(1);
    expect(down.defaultPrevented).toBe(true);
    expect(up.defaultPrevented).toBe(true);
  });

  it('does not intercept unrelated keys', () => {
    const options = handlers();
    renderHook(() => useKeyboard(options));

    const event = press('a');

    expect(event.defaultPrevented).toBe(false);
    expect(options.onNext).not.toHaveBeenCalled();
    expect(options.onConfirm).not.toHaveBeenCalled();
  });

  it('uses the latest handlers without rebinding', () => {
    const first = handlers();
    const second = handlers();
    const { rerender } = renderHook(({ options }) => useKeyboard(options), {
      initialProps: { options: first },
    });

    rerender({ options: second });
    press('ArrowDown');

    expect(first.onNext).not.toHaveBeenCalled();
    expect(second.onNext).toHaveBeenCalledTimes(1);
  });

  it('detaches when disabled', () => {
    const options = handlers();
    renderHook(() => useKeyboard({ ...options, enabled: false }));

    press('ArrowDown');

    expect(options.onNext).not.toHaveBeenCalled();
  });

  it('detaches on unmount', () => {
    const options = handlers();
    const { unmount } = renderHook(() => useKeyboard(options));

    unmount();
    press('ArrowDown');

    expect(options.onNext).not.toHaveBeenCalled();
  });
});
