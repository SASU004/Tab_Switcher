import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SETTINGS_STORAGE_KEY } from '@/core/storage';
import type { Settings } from '@/types/storage';
import { installChromeStub } from '@/test/chromeStub';
import { OptionsApp } from './OptionsApp';

let stub: ReturnType<typeof installChromeStub>;

beforeEach(() => {
  stub = installChromeStub();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function storedSettings(): Settings | undefined {
  return stub.local.data.get(SETTINGS_STORAGE_KEY) as Settings | undefined;
}

describe('OptionsApp', () => {
  it('renders appearance settings once chrome.storage loads', async () => {
    render(<OptionsApp />);

    expect(await screen.findByRole('heading', { name: 'Appearance' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Windows Fluent' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /reduce motion/i })).not.toBeChecked();
    expect(screen.getByRole('listbox', { name: 'Theme preview' })).toBeInTheDocument();
  });

  it('applies a theme immediately and persists it', async () => {
    render(<OptionsApp />);

    fireEvent.click(await screen.findByRole('radio', { name: 'Midnight' }));

    expect(document.querySelector('[data-theme="midnight"]')).not.toBeNull();

    await waitFor(() => {
      expect(storedSettings()?.selectedThemeName).toBe('midnight');
    });
  });

  it('loads the persisted theme after a reload', async () => {
    stub.local.data.set(SETTINGS_STORAGE_KEY, {
      selectedThemeName: 'aero-glass',
      reduceMotion: true,
      onboardingCompleted: false,
    });

    render(<OptionsApp />);

    expect(await screen.findByRole('radio', { name: 'Aero Glass' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /reduce motion/i })).toBeChecked();
  });

  it('persists the reduce-motion toggle', async () => {
    render(<OptionsApp />);

    fireEvent.click(await screen.findByRole('checkbox', { name: /reduce motion/i }));

    await waitFor(() => {
      expect(storedSettings()?.reduceMotion).toBe(true);
    });
  });

  it('falls back to the default theme when storage is corrupt', async () => {
    stub.local.data.set(SETTINGS_STORAGE_KEY, { selectedThemeName: 'unknown-theme' });

    render(<OptionsApp />);

    expect(await screen.findByRole('radio', { name: 'Windows Fluent' })).toBeChecked();
  });
});
