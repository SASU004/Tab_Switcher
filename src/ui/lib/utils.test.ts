import { describe, expect, it } from 'vitest';
import {
  getFaviconUrl,
  getThumbnailForTab,
  getTitleInitial,
  normalizeTitle,
  truncateTitle,
  UNTITLED_TAB,
} from './utils';

describe('normalizeTitle', () => {
  it('trims and falls back for empty titles', () => {
    expect(normalizeTitle('  Docs  ')).toBe('Docs');
    expect(normalizeTitle('   ')).toBe(UNTITLED_TAB);
  });
});

describe('truncateTitle', () => {
  it('leaves short titles untouched', () => {
    expect(truncateTitle('Mail', 10)).toBe('Mail');
  });

  it('truncates with an ellipsis', () => {
    expect(truncateTitle('abcdefghij', 5)).toBe('abcd…');
    expect(truncateTitle('abcdefghij', 5)).toHaveLength(5);
  });

  it('truncates the untitled fallback through the same path', () => {
    expect(truncateTitle('', 5)).toBe('Unti…');
  });
});

describe('favicon and thumbnail helpers', () => {
  it('treats missing and blank favicons as unavailable', () => {
    expect(getFaviconUrl(null)).toBeNull();
    expect(getFaviconUrl(undefined)).toBeNull();
    expect(getFaviconUrl('   ')).toBeNull();
    expect(getFaviconUrl(' https://example.com/favicon.ico ')).toBe(
      'https://example.com/favicon.ico',
    );
  });

  it('looks up a tab thumbnail and falls back to null', () => {
    const thumbnails = { 7: 'data:image/jpeg;base64,abc' };

    expect(getThumbnailForTab(thumbnails, 7)).toBe('data:image/jpeg;base64,abc');
    expect(getThumbnailForTab(thumbnails, 8)).toBeNull();
    expect(getThumbnailForTab(undefined, 7)).toBeNull();
  });

  it('derives the placeholder initial from the untitled fallback', () => {
    expect(getTitleInitial('mail')).toBe('M');
    expect(getTitleInitial('')).toBe('U');
  });
});
