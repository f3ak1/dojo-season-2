import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { SecuritiesPage } from '../portfolio/SecuritiesPage';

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

describe('SecurityList (SecuritiesPage)', () => {
  it('should render securities list from API', async () => {
    render(<SecuritiesPage />, { wrapper: createWrapper() });

    // Verify header
    expect(screen.getByText('銘柄マスタ管理')).toBeInTheDocument();

    // Wait for mock data
    await waitFor(() => {
      expect(screen.getByText('トヨタ自動車')).toBeInTheDocument();
    });

    expect(screen.getByText('7203')).toBeInTheDocument();
  });

  it('should open and close the create security dialog', async () => {
    render(<SecuritiesPage />, { wrapper: createWrapper() });

    const user = userEvent.setup();

    // Click register button
    const registerButton = screen.getByRole('button', { name: /新規登録/i });
    await user.click(registerButton);

    // Verify dialog opened
    expect(screen.getByText('新規銘柄の登録')).toBeInTheDocument();

    // Click close button
    const cancelBtn = screen.getByRole('button', { name: /キャンセル/i });
    await user.click(cancelBtn);

    // Verify dialog closed
    await waitFor(() => {
      expect(screen.queryByText('新規銘柄の登録')).not.toBeInTheDocument();
    });
  });

  it('should show validation error when symbol and name contain only whitespace', async () => {
    render(<SecuritiesPage />, { wrapper: createWrapper() });
    const user = userEvent.setup();

    // Open create dialog
    await user.click(screen.getByRole('button', { name: /新規登録/i }));
    expect(screen.getByText('新規銘柄の登録')).toBeInTheDocument();

    // Type whitespace in both fields (passes HTML5 required but fails JS trim check)
    const symbolInput = screen.getByPlaceholderText('例: 7203.T, AAPL, VOO');
    await user.type(symbolInput, ' ');

    const nameInput = screen.getByPlaceholderText('例: トヨタ自動車, Apple Inc.');
    await user.type(nameInput, ' ');

    // Submit
    const submitButton = within(
      screen.getByText('新規銘柄の登録').closest('div')!.parentElement!
    ).getByRole('button', { name: '登録する' });
    await user.click(submitButton);

    // Expect JS validation error toast
    await waitFor(() => {
      expect(screen.getByText('銘柄コードと銘柄名は必須項目です。')).toBeInTheDocument();
    });
  });

  it('should register a security and show success toast', async () => {
    render(<SecuritiesPage />, { wrapper: createWrapper() });
    const user = userEvent.setup();

    // Open create dialog
    await user.click(screen.getByRole('button', { name: /新規登録/i }));
    expect(screen.getByText('新規銘柄の登録')).toBeInTheDocument();

    // Fill symbol
    const symbolInput = screen.getByPlaceholderText('例: 7203.T, AAPL, VOO');
    await user.type(symbolInput, 'TEST');

    // Fill name
    const nameInput = screen.getByPlaceholderText('例: トヨタ自動車, Apple Inc.');
    await user.type(nameInput, 'テスト銘柄');

    // Submit
    await user.click(screen.getByRole('button', { name: '登録する' }));

    // Expect success toast with security name from API response
    await waitFor(() => {
      expect(screen.getByText('銘柄「テスト銘柄 (TEST)」を登録しました。')).toBeInTheDocument();
    });
  });

  it('should disable sub-type select when asset class is changed to bond', async () => {
    render(<SecuritiesPage />, { wrapper: createWrapper() });
    const user = userEvent.setup();

    // Open create dialog
    await user.click(screen.getByRole('button', { name: /新規登録/i }));
    expect(screen.getByText('新規銘柄の登録')).toBeInTheDocument();

    // Find the create form (via submit button's parent form)
    const submitBtn = screen.getByRole('button', { name: '登録する' });
    const form = submitBtn.closest('form')!;
    const withinForm = within(form);

    // Sub-type select starts enabled (default asset class is "stock")
    // Find sub-type select via its unique "-" option
    const dashOption = withinForm.getByRole('option', { name: '-' }) as HTMLOptionElement;
    const subTypeSelect = dashOption.closest('select')!;
    expect(subTypeSelect).not.toBeDisabled();

    // Find asset class select via its unique "投信" option (distinct from "投信・コモディティ" in exposure)
    const fundOption = withinForm.getByRole('option', { name: '投信' }) as HTMLOptionElement;
    const assetClassSelect = fundOption.closest('select')!;
    await user.selectOptions(assetClassSelect, 'bond');

    // Sub-type select should now be disabled
    expect(subTypeSelect).toBeDisabled();
  });
});
