import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { CorporateActionsPage } from '../portfolio/CorporateActionsPage';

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

describe('CorporateActionForm (CorporateActionsPage)', () => {
  it('should render corporate actions list from API', async () => {
    render(<CorporateActionsPage />, { wrapper: createWrapper() });

    // Verify filter label
    expect(screen.getByText('ステータス')).toBeInTheDocument();

    // Wait for mock data
    await waitFor(() => {
      expect(screen.getByText('Split 1:2')).toBeInTheDocument();
    });
  });

  it('should open and close the create corporate action modal', async () => {
    render(<CorporateActionsPage />, { wrapper: createWrapper() });

    const user = userEvent.setup();

    // Click register button
    const registerButton = screen.getByRole('button', { name: /新規登録/i });
    await user.click(registerButton);

    // Verify dialog opened
    expect(screen.getByText('コーポレートアクション登録')).toBeInTheDocument();

    // Click close button
    const cancelBtn = screen.getByRole('button', { name: /キャンセル/i });
    await user.click(cancelBtn);

    // Verify dialog closed
    await waitFor(() => {
      expect(screen.queryByText('コーポレートアクション登録')).not.toBeInTheDocument();
    });
  });

  it('should show ratio field for split and switch to target security field for transfer', async () => {
    render(<CorporateActionsPage />, { wrapper: createWrapper() });
    const user = userEvent.setup();

    // Open the modal
    await user.click(screen.getByRole('button', { name: /新規登録/i }));
    expect(screen.getByText('コーポレートアクション登録')).toBeInTheDocument();

    // Default action type is "split" — ratio input should be visible
    expect(screen.getByPlaceholderText('比率を入力 (正の数値)')).toBeInTheDocument();
    // Transfer target field should not exist yet
    expect(screen.queryByPlaceholderText('移行先の銘柄を検索...')).not.toBeInTheDocument();

    // Switch action type to "transfer" via the アクション種別 select
    const transferOption = screen.getByRole('option', {
      name: '株式移行 (Transfer)',
    }) as HTMLOptionElement;
    await user.selectOptions(transferOption.closest('select')!, 'transfer');

    // Ratio field should disappear
    expect(screen.queryByPlaceholderText('比率を入力 (正の数値)')).not.toBeInTheDocument();

    // Transfer target security search field should appear
    expect(screen.getByPlaceholderText('移行先の銘柄を検索...')).toBeInTheDocument();
  });
});
