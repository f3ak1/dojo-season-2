import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Toast } from './Toast';

describe('Toast', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should render message and icon', () => {
    render(<Toast message="テストメッセージ" type="success" onClose={vi.fn()} />);
    expect(screen.getByText('テストメッセージ')).toBeInTheDocument();
  });

  it('should call onClose after default duration (4000ms)', () => {
    const onClose = vi.fn();
    render(<Toast message="テストメッセージ" type="info" onClose={onClose} />);
    
    expect(onClose).not.toHaveBeenCalled();
    
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('should call onClose after custom duration', () => {
    const onClose = vi.fn();
    render(<Toast message="テストメッセージ" type="info" onClose={onClose} duration={2000} />);
    
    act(() => {
      vi.advanceTimersByTime(1999);
    });
    expect(onClose).not.toHaveBeenCalled();
    
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('should call onClose when close button is clicked', async () => {
    vi.useRealTimers();
    const onClose = vi.fn();
    render(<Toast message="テストメッセージ" type="error" onClose={onClose} />);
    
    const user = userEvent.setup();
    const closeButton = screen.getByRole('button');
    await user.click(closeButton);
    
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
