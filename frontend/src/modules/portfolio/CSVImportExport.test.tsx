import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { TransactionsPage } from './TransactionsPage';

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>{children}</BrowserRouter>
    </QueryClientProvider>
  );
};

describe('CSVImportExport', () => {
  it('should open and close CSV import dialog', async () => {
    render(<TransactionsPage />, { wrapper: createWrapper() });

    const user = userEvent.setup();

    // Click CSV Import button
    const csvImportBtn = screen.getByRole('button', { name: /CSVインポート/i });
    await user.click(csvImportBtn);

    // Verify dialog opened
    expect(screen.getByText('取引履歴 CSV インポート')).toBeInTheDocument();

    // Click close button
    const cancelBtn = screen.getByRole('button', { name: /キャンセル/i });
    await user.click(cancelBtn);

    // Verify dialog closed
    await waitFor(() => {
      expect(screen.queryByText('取引履歴 CSV インポート')).not.toBeInTheDocument();
    });
  });

  it('should complete CSV import flow: upload → preview → confirm', async () => {
    const { container } = render(<TransactionsPage />, { wrapper: createWrapper() });
    const user = userEvent.setup();

    // Open CSV import dialog
    await user.click(screen.getByRole('button', { name: /CSVインポート/i }));
    expect(screen.getByText('取引履歴 CSV インポート')).toBeInTheDocument();

    // Upload a CSV file via the hidden file input
    const csvContent = 'trade_date,symbol,trade_type,quantity,price\n2026-06-01,7203,buy,10,2500';
    const csvFile = new File([csvContent], 'transactions.csv', { type: 'text/csv' });
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(fileInput, csvFile);

    // File name should appear after selection
    await waitFor(() => {
      expect(screen.getByText(/選択中のファイル: transactions\.csv/)).toBeInTheDocument();
    });

    // Click "プレビューを表示" to POST to import/preview
    const previewBtn = screen.getByRole('button', { name: /プレビューを表示/i });
    await user.click(previewBtn);

    // Preview panel should show 1 valid row, 0 errors, 0 duplicates
    await waitFor(() => {
      expect(screen.getByText('1 件')).toBeInTheDocument();
    });
    expect(screen.getByText('取り込み可能')).toBeInTheDocument();

    // Click "確定して取り込む" to POST to import/confirm
    const confirmBtn = screen.getByRole('button', { name: /確定して取り込む/i });
    await user.click(confirmBtn);

    // Expect success toast
    await waitFor(() => {
      expect(screen.getByText('1 件の取引データをインポートしました。')).toBeInTheDocument();
    });
  });
});
