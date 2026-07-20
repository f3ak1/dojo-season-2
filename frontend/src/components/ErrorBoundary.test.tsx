import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ErrorBoundary } from './ErrorBoundary';

const BadComponent: React.FC<{ shouldThrow?: boolean }> = ({ shouldThrow }) => {
  if (shouldThrow) {
    throw new Error('Test rendering error');
  }
  return <div>正常コンポーネント</div>;
};

describe('ErrorBoundary', () => {
  const originalConsoleError = console.error;
  let reloadSpy = vi.fn();

  beforeEach(() => {
    // Suppress react console errors when testing error boundary
    console.error = vi.fn();
    
    reloadSpy = vi.fn();
    Object.defineProperty(window, 'location', {
      value: { reload: reloadSpy },
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    console.error = originalConsoleError;
  });

  it('should render children when no error occurs', () => {
    render(
      <ErrorBoundary>
        <BadComponent />
      </ErrorBoundary>
    );
    expect(screen.getByText('正常コンポーネント')).toBeInTheDocument();
    expect(screen.queryByText('予期しないエラーが発生しました')).not.toBeInTheDocument();
  });

  it('should render fallback UI and show error message when child throws', () => {
    render(
      <ErrorBoundary>
        <BadComponent shouldThrow />
      </ErrorBoundary>
    );
    expect(screen.queryByText('正常コンポーネント')).not.toBeInTheDocument();
    expect(screen.getByText('予期しないエラーが発生しました')).toBeInTheDocument();
    expect(screen.getByText('Error: Test rendering error')).toBeInTheDocument();
  });

  it('should reload the page when reload button is clicked', async () => {
    render(
      <ErrorBoundary>
        <BadComponent shouldThrow />
      </ErrorBoundary>
    );
    
    const user = userEvent.setup();
    const reloadButton = screen.getByRole('button', { name: '画面をリロードする' });
    await user.click(reloadButton);
    
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });
});
