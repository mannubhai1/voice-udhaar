// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { StatusBanner } from '../../src/ui/StatusBanner';

afterEach(cleanup);

describe('[REQ-005][REQ-023] StatusBanner mic notice', () => {
  it('shows the English HTTPS/localhost message', () => {
    render(<StatusBanner micNotice="insecure-context" />);
    expect(screen.getByText('Microphone requires HTTPS or localhost')).toBeTruthy();
  });
  it('shows the permission-denied message', () => {
    render(<StatusBanner micNotice="permission-denied" />);
    expect(screen.getByText(/permission denied/)).toBeTruthy();
  });
  it('shows nothing extra without a notice', () => {
    render(<StatusBanner />);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
