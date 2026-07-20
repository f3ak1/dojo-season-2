import React from 'react';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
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

describe('TransactionList (TransactionsPage)', () => {
  it('should render transaction items from API', async () => {
    render(<TransactionsPage />, { wrapper: createWrapper() });

    // Verify a filter label is visible (no explicit page h1 in this component)
    expect(screen.getByText('銘柄名 / コード')).toBeInTheDocument();

    // Wait for mock data – security name from api/securities mock
    await waitFor(() => {
      expect(screen.getByText('トヨタ自動車')).toBeInTheDocument();
    });
  });

  it('should open and close the create transaction dialog', async () => {
    render(<TransactionsPage />, { wrapper: createWrapper() });

    const user = userEvent.setup();

    // Click register button - labeled "取引の登録" in TransactionsPage
    const registerButton = screen.getByRole('button', { name: /取引の登録/i });
    await user.click(registerButton);

    // Verify dialog opened
    expect(screen.getByText('新規取引の登録')).toBeInTheDocument();

    // Click close button
    const cancelBtn = screen.getByRole('button', { name: /キャンセル/i });
    await user.click(cancelBtn);

    // Verify dialog closed
    await waitFor(() => {
      expect(screen.queryByText('新規取引の登録')).not.toBeInTheDocument();
    });
  });

  it('should show validation error when required fields are missing', async () => {
    render(<TransactionsPage />, { wrapper: createWrapper() });
    const user = userEvent.setup();

    // Open create dialog
    const registerButton = screen.getByRole('button', { name: /取引の登録/i });
    await user.click(registerButton);
    expect(screen.getByText('新規取引の登録')).toBeInTheDocument();

    // Use fireEvent.submit to bypass HTML5 required validation and directly call the
    // form's onSubmit handler, which performs JS-level validation (formSecurityId is '').
    const submitButton = screen.getByRole('button', { name: '登録する' });
    const form = submitButton.closest('form')!;
    fireEvent.submit(form);

    // Expect JS validation error toast (formSecurityId = '' → !formSecurityId is true)
    await waitFor(() => {
      expect(screen.getByText('必須項目が入力されていません。')).toBeInTheDocument();
    });
  });

  it('should register a transaction and show success toast', async () => {
    render(<TransactionsPage />, { wrapper: createWrapper() });
    const user = userEvent.setup();

    // Wait for the page to load (securities list for dropdown)
    await waitFor(() => {
      expect(screen.getByText('トヨタ自動車')).toBeInTheDocument();
    });

    // Open create dialog
    const registerButton = screen.getByRole('button', { name: /取引の登録/i });
    await user.click(registerButton);
    expect(screen.getByText('新規取引の登録')).toBeInTheDocument();

    // Open the custom security dropdown and select Toyota
    const securityDropdownBtn = screen.getByRole('button', { name: /銘柄を選択してください/i });
    await user.click(securityDropdownBtn);

    // Toyota should appear as an option in the dropdown
    await waitFor(() => {
      expect(screen.getByText('7203 - トヨタ自動車')).toBeInTheDocument();
    });
    await user.click(screen.getByText('7203 - トヨタ自動車'));

    // Fill quantity
    const quantityInput = screen.getByPlaceholderText('口・株数');
    await user.type(quantityInput, '10');

    // Fill price
    const priceInput = screen.getByPlaceholderText('単価');
    await user.type(priceInput, '2500');

    // Select account: scope to the dialog form to avoid ambiguity with the filter's account select
    const submitButton = screen.getByRole('button', { name: '登録する' });
    const form = submitButton.closest('form')!;
    const nisaOption = within(form).getByRole('option', { name: 'NISA口座' }) as HTMLOptionElement;
    await user.selectOptions(nisaOption.closest('select')!, '1');

    // Submit
    await user.click(submitButton);

    // Expect success toast
    await waitFor(() => {
      expect(screen.getByText('取引を登録しました。')).toBeInTheDocument();
    });
  });
});
