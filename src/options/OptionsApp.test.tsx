import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { OptionsApp } from './OptionsApp';

describe('OptionsApp', () => {
  it('renders the Phase 1 placeholder content', () => {
    render(<OptionsApp />);

    expect(screen.getByRole('heading', { name: 'Tab Switcher' })).toBeInTheDocument();
    expect(screen.getByText(/Settings and onboarding arrive in a later phase/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Phase 1 placeholder' })).toBeInTheDocument();
  });
});
