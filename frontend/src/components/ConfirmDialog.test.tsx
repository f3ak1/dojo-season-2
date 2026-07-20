import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { ConfirmDialog } from './ConfirmDialog';

describe('ConfirmDialog', () => {
  const defaultProps = {
    isOpen: true,
    title: 'テストダイアログ',
    message: '本当に実行しますか？',
    confirmText: '実行する',
    cancelText: 'やめる',
    onConfirm: vi.fn(),
    onCancel: vi.fn(),
  };

  it('should not render when isOpen is false', () => {
    render(<ConfirmDialog {...defaultProps} isOpen={false} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should render correct title, message and button labels when open', () => {
    render(<ConfirmDialog {...defaultProps} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('テストダイアログ')).toBeInTheDocument();
    expect(screen.getByText('本当に実行しますか？')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '実行する' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'やめる' })).toBeInTheDocument();
  });

  it('should call onConfirm when confirm button is clicked', async () => {
    const onConfirm = vi.fn();
    render(<ConfirmDialog {...defaultProps} onConfirm={onConfirm} />);
    
    const user = userEvent.setup();
    const confirmButton = screen.getByRole('button', { name: '実行する' });
    await user.click(confirmButton);
    
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('should call onCancel when cancel button is clicked', async () => {
    const onCancel = vi.fn();
    render(<ConfirmDialog {...defaultProps} onCancel={onCancel} />);
    
    const user = userEvent.setup();
    const cancelButton = screen.getByRole('button', { name: 'やめる' });
    await user.click(cancelButton);
    
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('should call onCancel when close button is clicked', async () => {
    const onCancel = vi.fn();
    render(<ConfirmDialog {...defaultProps} onCancel={onCancel} />);
    
    const user = userEvent.setup();
    const closeButton = screen.getByRole('button', { name: '閉じる' });
    await user.click(closeButton);
    
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('should call onCancel when Escape key is pressed', async () => {
    const onCancel = vi.fn();
    render(<ConfirmDialog {...defaultProps} onCancel={onCancel} />);
    
    const user = userEvent.setup();
    await user.keyboard('{Escape}');
    
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
