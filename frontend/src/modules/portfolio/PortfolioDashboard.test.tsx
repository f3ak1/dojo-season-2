import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { HoldingsPage } from './HoldingsPage';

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

describe('PortfolioDashboard (HoldingsPage)', () => {
  it('should render holdings list and values from API', async () => {
    render(<HoldingsPage />, { wrapper: createWrapper() });

    // Wait for mock data to load – the loading state shows a spinner first
    await waitFor(() => {
      // There may be multiple elements with this text (chart legend + table row)
      const elements = screen.getAllByText('トヨタ自動車');
      expect(elements.length).toBeGreaterThan(0);
    });

    // Check symbol rendered in the table (may appear multiple times - in table + filter)
    const symbolElements = screen.getAllByText('7203');
    expect(symbolElements.length).toBeGreaterThan(0);
  });

  it('should filter holdings when search input is typed', async () => {
    render(<HoldingsPage />, { wrapper: createWrapper() });

    await waitFor(() => {
      const elements = screen.getAllByText('トヨタ自動車');
      expect(elements.length).toBeGreaterThan(0);
    });

    const user = userEvent.setup();
    const searchInput = screen.getByPlaceholderText('AAPL, トヨタ...');

    // Type something that doesn't match any holding
    await user.type(searchInput, 'ホンダ');

    // The table row for トヨタ should be hidden by filter
    // Use queryAllByText to handle duplicate elements (chart vs table)
    await waitFor(() => {
      // The holding row link should not be visible
      expect(screen.queryByRole('link', { name: /トヨタ自動車/i })).not.toBeInTheDocument();
    });

    // Clear and type matching query
    await user.clear(searchInput);
    await user.type(searchInput, 'トヨタ');

    await waitFor(() => {
      expect(screen.getByRole('link', { name: /トヨタ自動車/i })).toBeInTheDocument();
    });
  });

  it('should render tag filter select box and allow choosing a tag', async () => {
    render(<HoldingsPage />, { wrapper: createWrapper() });

    await waitFor(() => {
      expect(screen.getByLabelText('タグ')).toBeInTheDocument();
    });

    const tagSelect = screen.getByLabelText('タグ') as HTMLSelectElement;
    expect(tagSelect.value).toBe('all');
    
    // Growth tag should be an option (mocked to id=1, name='Growth')
    const growthOption = screen.getByRole('option', { name: 'Growth' });
    expect(growthOption).toBeInTheDocument();

    const user = userEvent.setup();
    await user.selectOptions(tagSelect, '1');
    expect(tagSelect.value).toBe('1');
  });
});
