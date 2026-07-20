import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

export const handlers = [
  // Portfolio Holdings
  http.get('*/api/portfolio/holdings', () => {
    return HttpResponse.json([
      {
        security_id: 1,
        symbol: '7203',
        name: 'トヨタ自動車',
        asset_class: 'stock',
        exposure: 'stock',
        market: 'JP',
        currency: 'JPY',
        quantity: 100,
        cost_price_local: 2000,
        cost_price_jpy: 200000,
        market_price_local: 2500,
        market_price_jpy: 250000,
        market_value_local: 250000,
        market_value_jpy: 250000,
        cost_value_jpy: 200000,
        unrealized_pnl_local: 50000,
        unrealized_pnl_jpy: 50000,
        pnl_rate: 25.0,
      }
    ]);
  }),

  // Portfolio Summary
  http.get('*/api/portfolio/summary', () => {
    return HttpResponse.json({
      total_value_jpy: 250000,
      asset_classes: { stock: 100 },
      currencies: { JPY: 100 },
      markets: { JP: 100 },
    });
  }),

  // Portfolio History
  http.get('*/api/portfolio/history', () => {
    return HttpResponse.json([
      { date: '2026-06-01', value_jpy: 200000 },
      { date: '2026-06-27', value_jpy: 250000 },
    ]);
  }),

  // Transactions list
  http.get('*/api/transactions', () => {
    return HttpResponse.json({
      total: 1,
      items: [
        {
          id: 1,
          security_id: 1,
          trade_date: '2026-06-01',
          trade_type: 'buy',
          quantity: 100,
          price: 2000,
          commission: 0,
          fx_rate: null,
          account_id: 1,
          account_type: 'nisa',
          notes: 'Test buy',
          tags: [],
        }
      ]
    });
  }),

  // Securities master
  http.get('*/api/securities', () => {
    return HttpResponse.json({
      total: 1,
      items: [
        {
          id: 1,
          symbol: '7203',
          name: 'トヨタ自動車',
          asset_class: 'stock',
          sub_type: null,
          exposure: null,
          market: 'JP',
          currency: 'JPY',
          is_active: true,
          price_unit: 1,
          notes: 'Toyota master',
          created_at: '2026-06-01T00:00:00Z',
          updated_at: '2026-06-01T00:00:00Z',
        }
      ]
    });
  }),

  // Tags
  http.get('*/api/tags', () => {
    return HttpResponse.json([{ id: 1, name: 'Growth' }]);
  }),

  // Accounts
  http.get('*/api/accounts', () => {
    return HttpResponse.json([{ id: 1, name: 'NISA口座', is_nisa: true }]);
  }),

  // Corporate Actions
  http.get('*/api/corporate-actions', () => {
    return HttpResponse.json({
      total: 1,
      items: [
        {
          id: 1,
          security_id: 1,
          action_date: '2026-06-15',
          action_type: 'split',
          ratio: 2.0,
          new_security_id: null,
          status: 'applied',
          applied_at: '2026-06-15T00:00:00Z',
          source: 'manual',
          notes: 'Split 1:2',
        }
      ]
    });
  }),

  // Macro Indicators
  http.get('*/api/research/macro', () => {
    return HttpResponse.json([
      {
        code: 'US_CPI',
        name: '米国消費者物価指数',
        unit: '%',
        source: 'BLS',
        latest_value: 3.1,
        previous_value: 3.4,
        change_from_previous: -0.3,
        is_alert: true,
        snapshot_date: '2026-06-15',
      }
    ]);
  }),

  // Research Themes
  http.get('*/api/research/themes', () => {
    return HttpResponse.json([
      {
        id: 1,
        name: 'EV革命',
        rationale: '電気自動車シフトに伴うサプライチェーンの変化',
        status: 'tracking',
        detected_at: '2026-06-01',
      }
    ]);
  }),

  // Security Overview (details page)
  http.get('*/api/securities/:id/overview', ({ params }) => {
    return HttpResponse.json({
      security: {
        id: Number(params.id),
        symbol: '7203',
        name: 'トヨタ自動車',
        asset_class: 'stock',
        currency: 'JPY',
        exposure: 'stock',
        market: 'JP',
        price_unit: 1,
      },
      latest_price: 2500,
      holding: {
        quantity: 100,
        cost_price_local: 2000,
        cost_price_jpy: 200000,
        market_price_local: 2500,
        market_price_jpy: 250000,
        market_value_local: 250000,
        market_value_jpy: 250000,
        cost_value_jpy: 200000,
        unrealized_pnl_local: 50000,
        unrealized_pnl_jpy: 50000,
        pnl_rate: 25.0,
      },
      dividends: [],
      themes: ['EV革命'],
      decisions: [
        {
          id: 1,
          decision_date: '2026-06-10',
          decision_type: 'buy',
          status: 'completed',
          rationale: 'Good entry point',
          notes: null,
          target_price: null,
          stop_loss_price: null,
        }
      ],
      prices: [],
      financials: null,
      corporate_actions: [],
      transactions: [],
    });
  }),

  // POST create transaction
  http.post('*/api/transactions', () => {
    return HttpResponse.json({
      id: 2,
      security_id: 1,
      trade_date: '2026-06-27',
      trade_type: 'buy',
      quantity: 10,
      price: 2500,
      commission: 0,
      fx_rate: null,
      account_id: 1,
      account_type: 'nisa',
      notes: null,
      tags: [],
    }, { status: 201 });
  }),

  // CSV import preview
  http.post('*/api/transactions/import/preview', () => {
    return HttpResponse.json({
      valid_rows: [
        {
          row_num: 1,
          trade_date: '2026-06-01',
          trade_type: 'buy',
          symbol: '7203',
          quantity: 10,
          price: 2500,
          commission: 0,
          fx_rate: null,
          account_name: 'NISA口座',
          notes: null,
          tags: '',
        }
      ],
      errors: [],
      duplicates: [],
    });
  }),

  // CSV import confirm
  http.post('*/api/transactions/import/confirm', () => {
    return HttpResponse.json({ status: 'ok', imported_count: 1 });
  }),

  // POST create security
  http.post('*/api/securities', () => {
    return HttpResponse.json({
      id: 2,
      symbol: 'TEST',
      name: 'テスト銘柄',
      asset_class: 'stock',
      sub_type: null,
      exposure: null,
      market: 'JP',
      currency: 'JPY',
      is_active: true,
      price_unit: 1,
      notes: '',
      created_at: '2026-06-27T00:00:00Z',
      updated_at: '2026-06-27T00:00:00Z',
    }, { status: 201 });
  }),

  // Advisory Profile (404 initially)
  http.get('*/api/advisory/profile', () => {
    return new HttpResponse(null, { status: 404 });
  }),

  // Advisory Target Allocation (404 initially)
  http.get('*/api/advisory/target-allocation', () => {
    return new HttpResponse(null, { status: 404 });
  }),

  // Advisory Plan (empty initially)
  http.get('*/api/advisory/plan', () => {
    return HttpResponse.json([]);
  }),

  // Allocation Gap
  http.get('*/api/allocation/gap', () => {
    return HttpResponse.json({
      snapshot_date: '2026-06-27',
      total_value_jpy: 250000,
      alert_level: 'info',
      gaps: {
        stock: { actual: 100.0, target: 50.0, gap: 50.0 },
      },
    });
  }),
];

export const server = setupServer(...handlers);
