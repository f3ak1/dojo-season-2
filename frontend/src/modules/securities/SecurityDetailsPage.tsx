import React, { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { useNotification } from '@/hooks/useNotification';
import { Toast } from '@/components/Toast';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { downloadRawCsv } from '@/utils/csv';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceDot,
  ComposedChart,
  Bar,
  Legend
} from 'recharts';
import {
  ArrowLeft,
  TrendingUp,
  TrendingDown,
  Activity,
  Percent,
  Layers,
  FileText,
  RefreshCw,
  Download,
  Calendar,
  Sparkles,
  ChevronRight
} from 'lucide-react';

interface SecurityOverview {
  security: {
    id: number;
    symbol: string;
    name: string;
    asset_class: string;
    currency: string;
    exposure: string;
    market: string;
    price_unit: number;
  };
  latest_price: number | null;
  holding: {
    quantity: number;
    cost_price_local: number;
    cost_price_jpy: number;
    market_price_local: number;
    market_price_jpy: number;
    market_value_local: number;
    market_value_jpy: number;
    cost_value_jpy: number;
    unrealized_pnl_local: number;
    unrealized_pnl_jpy: number;
    pnl_rate: number;
  } | null;
  dividends: Array<{
    id: number;
    ex_date: string;
    payment_date: string | null;
    amount_per_share: number;
    quantity: number;
    fx_rate: number | null;
    account_type: string;
    is_received: boolean;
    amount_after_tax_jpy: number;
    amount_after_tax_local: number;
  }>;
  themes: string[];
  decisions: Array<{
    id: number;
    decision_date: string;
    decision_type: string;
    status: string;
    target_price: number | null;
    stop_loss_price: number | null;
    rationale: string;
  }>;
  prices: Array<{
    date: string;
    close_price: number;
  }>;
  financials: Array<{
    fiscal_year: number;
    fiscal_period: string;
    report_date: string;
    revenue: number | null;
    operating_profit: number | null;
    net_profit: number | null;
    roe: number | null;
    equity_ratio: number | null;
    operating_cf: number | null;
    free_cf: number | null;
    dividend_per_share: number | null;
    payout_ratio: number | null;
    source: string;
    data_type: 'actual' | 'forecast';
    last_fetched_at: string | null;
    eps: number | null;
    bps: number | null;
  }>;
  corporate_actions: Array<{
    id: number;
    action_date: string;
    action_type: 'split' | 'reverse_split' | 'transfer' | 'delisting';
    ratio: number | null;
    status: string;
    notes: string | null;
  }>;
  transactions: Array<{
    id: number;
    trade_date: string;
    trade_type: 'buy' | 'sell';
    quantity: number;
    price: number;
    commission: number;
    fx_rate: number;
    account_type: string;
    notes: string | null;
    tags: string[];
  }>;
}

const ASSET_CLASS_LABELS: Record<string, string> = {
  stock: '株式',
  bond: '債券',
  reit: 'REIT',
  gold: '金',
  fund: '投資信託'
};

const EXPOSURE_LABELS: Record<string, string> = {
  stock: '株式',
  bond: '債券',
  reit: '不動産(REIT)',
  gold: '金(ゴールド)',
  fund: '投信/その他'
};

const DECISION_TYPE_LABELS: Record<string, string> = {
  buy: '買付',
  sell: '売却',
  watch: '観察継続',
  pass: '見送り'
};

const DECISION_STATUS_LABELS: Record<string, string> = {
  pending: '未実行 (予定)',
  executed: '実行済み',
  cancelled: 'キャンセル',
  watching: '監視中'
};

const CA_TYPE_LABELS: Record<string, string> = {
  split: '分割',
  reverse_split: '併合',
  transfer: '移行',
  delisting: '廃止'
};

// Format currency helper
const formatVal = (val: number, currency: string) => {
  return currency === 'USD'
    ? `$${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `¥${val.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
};

// Localized format for millions/billions/billions of yen
const formatFinancialLargeVal = (val: number | null, currency: string) => {
  if (val === null || val === undefined) return '---';
  if (currency === 'USD') {
    const absVal = Math.abs(val);
    if (absVal >= 1e9) {
      return `$${(val / 1e9).toFixed(2)}B`;
    } else if (absVal >= 1e6) {
      return `$${(val / 1e6).toFixed(2)}M`;
    }
    return `$${val.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
  } else {
    const absVal = Math.abs(val);
    if (absVal >= 1e8) {
      return `¥${(val / 1e8).toFixed(1)}億`;
    } else if (absVal >= 1e4) {
      return `¥${(val / 1e4).toFixed(0)}万`;
    }
    return `¥${val.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
  }
};

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload: {
      date: string;
    };
    value: number;
  }>;
  dividends: SecurityOverview['dividends'];
  corporate_actions: SecurityOverview['corporate_actions'];
  transactions: SecurityOverview['transactions'];
  security: SecurityOverview['security'];
}

const CustomTooltip = ({ active, payload, dividends, corporate_actions, transactions, security }: CustomTooltipProps) => {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    const price = payload[0].value;
    
    const divOnDate = dividends.find(d => d.ex_date === data.date);
    const caOnDate = corporate_actions.find(c => c.action_date === data.date);
    const txsOnDate = transactions.filter(t => t.trade_date === data.date);

    const divLabel = security.asset_class === 'bond' ? '利金' : security.asset_class === 'fund' ? '分配金' : '配当金';
    const qtySuffix = security.asset_class === 'bond' ? '円' : security.asset_class === 'fund' ? '口' : '株';

    return (
      <div className="glass-panel p-3.5 rounded-2xl border border-border shadow-lg space-y-1.5 text-xs text-foreground bg-card/95 min-w-[220px]">
        <div className="font-mono text-[10px] text-muted-foreground border-b border-border/40 pb-1">{data.date}</div>
        <div className="flex justify-between gap-4 font-bold">
          <span className="text-muted-foreground">価格:</span>
          <span className="font-mono text-right">{formatVal(price, security.currency)}</span>
        </div>
        <div className={`flex justify-between gap-4 font-bold ${divOnDate ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground/40'}`}>
          <span className="text-muted-foreground">{divLabel} (DPS):</span>
          <span className="font-mono text-right">
            {divOnDate ? formatVal(divOnDate.amount_per_share, security.currency) : '-'}
          </span>
        </div>
        <div className={`flex justify-between gap-4 font-bold ${caOnDate ? 'text-blue-600 dark:text-blue-400' : 'text-muted-foreground/40'}`}>
          <span className="text-muted-foreground">CA:</span>
          <span className="font-mono text-right">
            {caOnDate ? `${CA_TYPE_LABELS[caOnDate.action_type]} ${caOnDate.ratio ? `(1→${Number(caOnDate.ratio)})` : ''}` : '-'}
          </span>
        </div>
        {txsOnDate.length > 0 && (
          <div className="border-t border-border/40 pt-1.5 mt-1.5 space-y-1">
            {txsOnDate.map(t => (
              <div key={t.id} className={`flex justify-between gap-4 font-bold ${t.trade_type === 'buy' ? 'text-teal-600 dark:text-teal-400' : 'text-rose-600 dark:text-rose-400'}`}>
                <span>{t.trade_type === 'buy' ? '買付' : '売却'}:</span>
                <span className="font-mono text-right">
                  {t.quantity.toLocaleString(undefined, { maximumFractionDigits: 1 })}{qtySuffix} @ {formatVal(t.price, security.currency)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }
  return null;
};

export const SecurityDetailsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const securityId = Number(id);

  const [chartRange, setChartRange] = useState<'1m' | '3m' | '1y' | '3y' | 'all'>('1y');
  const [financialPeriod, setFinancialPeriod] = useState<'all' | 'annual' | 'quarterly'>('all');

  // Notification Toast Hook
  const { notification, showNotification, clearNotification } = useNotification();
  const [isUpdatePriceConfirmOpen, setIsUpdatePriceConfirmOpen] = useState(false);

  const { data: overview, isLoading, error } = useQuery<SecurityOverview>({
    queryKey: ['security-overview', securityId],
    queryFn: () => client.get<SecurityOverview>(`securities/${securityId}/overview`),
    enabled: !isNaN(securityId)
  });

  // Mutate for update price
  const updatePricesMutation = useMutation({
    mutationFn: (force: boolean) => client.post(`securities/${securityId}/fetch?force=${force}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['security-overview', securityId] });
      showNotification('success', '株価データの更新リクエストを送信しました。（バックグラウンドで処理されます）');
    },
    onError: (err: Error) => {
      showNotification('error', `更新に失敗しました: ${err.message}`);
    }
  });

  // Mutate for update financials
  const updateFinancialsMutation = useMutation({
    mutationFn: () => client.post(`research/financials/fetch?security_id=${securityId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['security-overview', securityId] });
      showNotification('success', '財務データを更新しました。');
    },
    onError: (err: Error) => {
      showNotification('error', `財務データ更新に失敗しました: ${err.message}`);
    }
  });

  if (isNaN(securityId)) {
    return (
      <div className="p-8 text-center bg-red-500/10 text-red-500 rounded-2xl border border-red-500/20">
        無効な銘柄IDです。
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] gap-3">
        <RefreshCw className="h-8 w-8 text-primary animate-spin" />
        <span className="text-sm text-muted-foreground">銘柄詳細データを読み込み中...</span>
      </div>
    );
  }

  if (error || !overview) {
    return (
      <div className="p-8 text-center bg-red-500/10 text-red-500 rounded-2xl border border-red-500/20 space-y-4">
        <h2 className="text-lg font-semibold">データの取得に失敗しました</h2>
        <p className="text-sm text-muted-foreground">{(error as Error)?.message || '銘柄が存在しないか、システムエラーが発生しました。'}</p>
        <button onClick={() => navigate(-1)} className="px-4 py-2 bg-secondary text-secondary-foreground rounded-lg">
          戻る
        </button>
      </div>
    );
  }

  const { security, latest_price, holding, dividends, themes, decisions, prices, financials, corporate_actions = [], transactions = [] } = overview;

  // Filter prices by range
  const getFilteredPrices = () => {
    if (!prices || prices.length === 0) return [];
    const now = new Date();
    const cutoffDate = new Date();
    if (chartRange === '1m') cutoffDate.setMonth(now.getMonth() - 1);
    else if (chartRange === '3m') cutoffDate.setMonth(now.getMonth() - 3);
    else if (chartRange === '1y') cutoffDate.setFullYear(now.getFullYear() - 1);
    else if (chartRange === '3y') cutoffDate.setFullYear(now.getFullYear() - 3);
    else return prices;

    return prices.filter(p => new Date(p.date) >= cutoffDate);
  };

  const filteredPrices = getFilteredPrices();

  // Helper to find price on a specific date for ReferenceDot
  const findPriceOnDate = (dateStr: string) => {
    if (!prices || prices.length === 0) return null;
    // exact match
    const p = prices.find(x => x.date === dateStr);
    if (p) return p.close_price;
    // closest preceding price (business day fallback)
    const targetTime = new Date(dateStr).getTime();
    let closest = null;
    let minDiff = Infinity;
    for (const price of prices) {
      const diff = targetTime - new Date(price.date).getTime();
      if (diff >= 0 && diff < minDiff) {
        minDiff = diff;
        closest = price;
      }
    }
    return closest ? closest.close_price : null;
  };

  // Generate ReferenceDots for Dividends and Corporate Actions
  const renderChartAnnotations = () => {
    if (filteredPrices.length === 0) return null;
    const minDateStr = filteredPrices[0].date;
    const maxDateStr = filteredPrices[filteredPrices.length - 1].date;
    const minTime = new Date(minDateStr).getTime();
    const maxTime = new Date(maxDateStr).getTime();

    const dots: React.ReactNode[] = [];

    // 1. Dividends
    dividends.forEach((d, i) => {
      const dTime = new Date(d.ex_date).getTime();
      if (dTime >= minTime && dTime <= maxTime) {
        const yVal = findPriceOnDate(d.ex_date);
        if (yVal !== null) {
          dots.push(
            <ReferenceDot
              key={`div-${i}`}
              x={d.ex_date}
              y={yVal}
              r={4}
              fill="#10b981"
              stroke="#ffffff"
              strokeWidth={1}
              className="cursor-help"
            />
          );
        }
      }
    });

    // 2. Corporate Actions
    corporate_actions.forEach((c, i) => {
      const cTime = new Date(c.action_date).getTime();
      if (cTime >= minTime && cTime <= maxTime) {
        const yVal = findPriceOnDate(c.action_date);
        if (yVal !== null) {
          dots.push(
            <ReferenceDot
              key={`ca-${i}`}
              x={c.action_date}
              y={yVal}
              r={4}
              fill="#3b82f6"
              stroke="#ffffff"
              strokeWidth={1}
              className="cursor-help"
            />
          );
        }
      }
    });

    // 3. Transactions (grouped by date)
    const txGroups: Record<string, 'buy' | 'sell' | 'both'> = {};
    transactions.forEach(t => {
      const existing = txGroups[t.trade_date];
      if (existing) {
        if (existing !== t.trade_type) {
          txGroups[t.trade_date] = 'both';
        }
      } else {
        txGroups[t.trade_date] = t.trade_type;
      }
    });

    Object.entries(txGroups).forEach(([tDate, tType]) => {
      const tTime = new Date(tDate).getTime();
      if (tTime >= minTime && tTime <= maxTime) {
        const yVal = findPriceOnDate(tDate);
        if (yVal !== null) {
          let color = '#8b5cf6'; // purple for both
          if (tType === 'buy') {
            color = '#0d9488'; // teal for buy
          } else if (tType === 'sell') {
            color = '#e11d48'; // rose for sell
          }
          dots.push(
            <ReferenceDot
              key={`tx-${tDate}`}
              x={tDate}
              y={yVal}
              r={4}
              fill={color}
              stroke="#ffffff"
              strokeWidth={1}
              className="cursor-help"
            />
          );
        }
      }
    });

    return dots;
  };

  // Filter financials by period type
  const getFilteredFinancials = () => {
    if (!financials) return [];
    let items = [...financials];
    if (financialPeriod === 'annual') {
      items = items.filter(f => f.fiscal_period === 'annual');
    } else if (financialPeriod === 'quarterly') {
      items = items.filter(f => f.fiscal_period !== 'annual');
    }
    return items.slice(-8);
  };

  const filteredFinancials = getFilteredFinancials();



  const downloadCSV = (type: 'transactions' | 'dividends') => {
    if (type === 'dividends') {
      const headers = ['ex_date', 'payment_date', 'amount_per_share', 'quantity', 'fx_rate', 'account_type', 'is_received', 'amount_after_tax_local', 'amount_after_tax_jpy'];
      const rows = dividends.map(d => [
        d.ex_date,
        d.payment_date || '',
        d.amount_per_share,
        d.quantity,
        d.fx_rate || '',
        d.account_type,
        d.is_received,
        d.amount_after_tax_local,
        d.amount_after_tax_jpy
      ]);
      downloadRawCsv(headers, rows, `${security.symbol}_dividends.csv`);
    } else if (type === 'transactions') {
      const headers = ['trade_date', 'trade_type', 'quantity', 'price', 'commission', 'fx_rate', 'account_type', 'notes'];
      const rows = transactions.map(t => [
        t.trade_date,
        t.trade_type,
        t.quantity,
        t.price,
        t.commission,
        t.fx_rate,
        t.account_type,
        t.notes || ''
      ]);
      downloadRawCsv(headers, rows, `${security.symbol}_transactions.csv`);
    }
  };



  return (
    <div className="space-y-8 pb-12">
      {/* Toast Notification */}
      {notification && (
        <Toast
          message={notification.message}
          type={notification.type}
          onClose={clearNotification}
        />
      )}

      {/* Confirmation Dialogs */}
      <ConfirmDialog
        isOpen={isUpdatePriceConfirmOpen}
        title="株価履歴データの更新"
        message="Yahoo Financeから過去5年間の株価履歴を完全に再取得・上書きしますか？&#10;[再取得] を選ぶと上書きし、[差分更新] を選ぶと不足分のみを更新します。"
        type="warning"
        confirmText="再取得"
        cancelText="差分更新"
        onConfirm={() => {
          setIsUpdatePriceConfirmOpen(false);
          updatePricesMutation.mutate(true);
        }}
        onCancel={() => {
          setIsUpdatePriceConfirmOpen(false);
          updatePricesMutation.mutate(false);
        }}
      />

      {/* Navigation Header */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors font-medium cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          一覧に戻る
        </button>

        <div className="flex items-center gap-3">
          <Link
            to={`/portfolio/transactions?security_id=${security.id}`}
            className="px-4 py-2 text-xs font-semibold bg-primary text-primary-foreground rounded-xl shadow-md hover:bg-primary/95 transition-all"
          >
            取引を追加
          </Link>
          {security.asset_class === 'stock' && (
            <button
              onClick={() => setIsUpdatePriceConfirmOpen(true)}
              disabled={updatePricesMutation.isPending}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-secondary text-secondary-foreground rounded-xl hover:bg-secondary/90 transition-all border border-border cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${updatePricesMutation.isPending ? 'animate-spin' : ''}`} />
              価格更新
            </button>
          )}
        </div>
      </div>

      {/* Main Security Header with 50/50 Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Left half: Symbol, Name and Price */}
        <div className="glass-panel p-6 md:p-8 rounded-3xl flex flex-col md:flex-row md:items-center justify-between gap-6 relative overflow-hidden">
          <div className="absolute right-0 top-0 w-32 h-32 bg-primary/5 rounded-full filter blur-3xl pointer-events-none" />
          <div className="space-y-3.5">
            <div className="flex items-center gap-2.5">
              <span className="px-3 py-1 text-xs font-bold bg-primary/10 text-primary rounded-full uppercase tracking-wider font-mono">
                {security.symbol}
              </span>
              <span className="px-2.5 py-0.5 text-xs font-medium bg-muted text-muted-foreground rounded-md">
                {security.market === 'JP' ? '東証' : '海外市場'}
              </span>
              <span className="px-2.5 py-0.5 text-xs font-medium bg-secondary text-secondary-foreground rounded-md">
                {EXPOSURE_LABELS[security.exposure] || ASSET_CLASS_LABELS[security.asset_class]}
              </span>
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-foreground">{security.name}</h1>
            </div>
          </div>

          {/* Current Price Block */}
          <div className="flex flex-row md:flex-col items-baseline md:items-end justify-between gap-2 border-t md:border-t-0 md:border-l border-border/60 pt-4 md:pt-0 md:pl-8">
            <span className="text-xs text-muted-foreground uppercase font-semibold tracking-wider">現在値</span>
            <div className="text-right">
              <div className="text-3xl font-black font-mono tracking-tight text-foreground">
                {latest_price !== null ? formatVal(latest_price, security.currency) : '---'}
              </div>
              <div className="text-xs text-muted-foreground mt-0.5 font-mono">
                通貨: {security.currency}
              </div>
            </div>
          </div>
        </div>

        {/* Right half: Holding situation metrics */}
        <div className="glass-panel p-6 md:p-8 rounded-3xl relative overflow-hidden flex flex-col justify-center">
          <div className="absolute right-0 top-0 w-32 h-32 bg-primary/5 rounded-full filter blur-3xl pointer-events-none" />
          {holding ? (
            <div className="space-y-3.5 w-full">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider block">保有状況</span>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="bg-secondary/40 p-3 rounded-2xl border border-border/30">
                  <span className="text-[10px] font-bold text-muted-foreground block uppercase">
                    {security.asset_class === 'bond' ? '額面金額' : security.asset_class === 'fund' ? '口数' : '保有数量'}
                  </span>
                  <span className="text-base font-black font-mono text-foreground mt-0.5 block">
                    {security.asset_class === 'bond'
                      ? formatVal(holding.quantity, security.currency)
                      : `${holding.quantity.toLocaleString(undefined, { maximumFractionDigits: 4 })}${security.asset_class === 'fund' ? '口' : '株'}`
                    }
                  </span>
                </div>

                <div className="bg-secondary/40 p-3 rounded-2xl border border-border/30">
                  <span className="text-[10px] font-bold text-muted-foreground block uppercase">平均取得単価</span>
                  <span className="text-base font-black font-mono text-foreground mt-0.5 block">
                    {formatVal(holding.cost_price_local, security.currency)}
                  </span>
                </div>

                <div className="bg-secondary/40 p-3 rounded-2xl border border-border/30">
                  <span className="text-[10px] font-bold text-muted-foreground block uppercase">時価評価額 (円)</span>
                  <span className="text-base font-black font-mono text-foreground mt-0.5 block">
                    ¥{holding.market_value_jpy.toLocaleString()}
                  </span>
                  {security.currency !== 'JPY' && (
                    <span className="text-[9px] text-muted-foreground font-mono mt-0.5 block">
                      現地: {formatVal(holding.market_value_local, security.currency)}
                    </span>
                  )}
                </div>

                <div className={`p-3 rounded-2xl border ${
                  holding.unrealized_pnl_jpy >= 0
                    ? 'bg-emerald-500/5 text-emerald-600 dark:text-emerald-400 border-emerald-500/10'
                    : 'bg-rose-500/5 text-rose-600 dark:text-rose-400 border-rose-500/10'
                }`}>
                  <span className="text-[10px] font-bold text-muted-foreground block uppercase">評価損益</span>
                  <span className="text-base font-black font-mono mt-0.5 block">
                    {holding.unrealized_pnl_jpy >= 0 ? '+' : ''}
                    ¥{holding.unrealized_pnl_jpy.toLocaleString()}
                  </span>
                  <span className="flex items-center gap-1 text-[10px] font-bold mt-0.5">
                    {holding.unrealized_pnl_jpy >= 0 ? (
                      <TrendingUp className="h-3 w-3" />
                    ) : (
                      <TrendingDown className="h-3 w-3" />
                    )}
                    {holding.unrealized_pnl_jpy >= 0 ? '+' : ''}
                    {holding.cost_value_jpy > 0 ? ((holding.market_value_jpy - holding.cost_value_jpy) / holding.cost_value_jpy * 100).toFixed(2) : '0.00'}%
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-center py-6 text-sm text-muted-foreground border border-dashed border-border rounded-2xl">
              現在、この銘柄は保有していません。
            </div>
          )}
        </div>
      </div>

      {/* Row 1: Stock Price Chart & Investment Indicators */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left: Stock Price Chart Section (2/3 width) */}
        <div className="glass-panel p-6 rounded-3xl space-y-4 lg:col-span-2">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-primary" />
              <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2 flex-wrap">
                価格推移
                <span className="text-[10px] px-2 py-0.5 bg-emerald-500/10 text-emerald-600 rounded font-normal flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 inline-block animate-pulse" />
                  配: 配当/分配金/利金
                </span>
                <span className="text-[10px] px-2 py-0.5 bg-blue-500/10 text-blue-600 rounded font-normal flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-blue-500 inline-block animate-pulse" />
                  事: CA
                </span>
                <span className="text-[10px] px-2 py-0.5 bg-teal-500/10 text-teal-600 dark:text-teal-400 rounded font-normal flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-teal-500 inline-block animate-pulse" />
                  買: 買付
                </span>
                <span className="text-[10px] px-2 py-0.5 bg-rose-500/10 text-rose-600 dark:text-rose-400 rounded font-normal flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-rose-500 inline-block animate-pulse" />
                  売: 売却
                </span>
              </h2>
            </div>
            {/* Chart range selector */}
            <div className="flex bg-secondary p-1 rounded-xl border border-border">
              {(['1m', '3m', '1y', '3y', 'all'] as const).map(range => (
                <button
                  key={range}
                  onClick={() => setChartRange(range)}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                    chartRange === range
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {range === '1m' ? '1ヶ月' : range === '3m' ? '3ヶ月' : range === '1y' ? '1年' : range === '3y' ? '3年' : '全期間'}
                </button>
              ))}
            </div>
          </div>
     
          <div className="h-[320px] w-full pt-4">
            {filteredPrices.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={filteredPrices} margin={{ top: 15, right: 15, left: 15, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border) / 0.3)" />
                  <XAxis
                    dataKey="date"
                    tickFormatter={d => {
                      const date = new Date(d);
                      return chartRange === '1m' || chartRange === '3m'
                        ? `${date.getMonth() + 1}/${date.getDate()}`
                        : `${date.getFullYear()}/${date.getMonth() + 1}`;
                    }}
                    tickLine={false}
                    axisLine={false}
                    stroke="hsl(var(--muted-foreground))"
                    style={{ fontSize: 10, fontFamily: 'monospace' }}
                  />
                  <YAxis
                    domain={['auto', 'auto']}
                    tickLine={false}
                    axisLine={false}
                    stroke="hsl(var(--muted-foreground))"
                    style={{ fontSize: 10, fontFamily: 'monospace' }}
                    tickFormatter={v => (security.currency === 'USD' ? `$${v}` : `¥${v.toLocaleString()}`)}
                  />
                  <Tooltip content={<CustomTooltip dividends={dividends} corporate_actions={corporate_actions} transactions={transactions} security={security} />} />
                  <Line
                    type="monotone"
                    dataKey="close_price"
                    stroke="hsl(var(--primary))"
                    strokeWidth={2.5}
                    dot={false}
                    activeDot={{ r: 5 }}
                  />
                  {/* Overlay dots */}
                  {renderChartAnnotations()}
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground border border-dashed border-border rounded-2xl">
                価格データが登録されていません。上の「価格更新」をクリックして取得してください。
              </div>
            )}
          </div>
        </div>

        {/* Right: Investment Indicators Section (1/3 width) */}
        <div className="glass-panel p-6 rounded-3xl space-y-4 lg:col-span-1 flex flex-col justify-between">
          <div className="space-y-3.5">
            <div className="flex items-center gap-2">
              <Percent className="h-5 w-5 text-primary" />
              <h2 className="text-xl font-bold tracking-tight text-foreground">投資指標</h2>
            </div>

            {filteredFinancials.length > 0 ? (
              (() => {
                const actualFinancials = filteredFinancials.filter(f => f.data_type === 'actual');
                const forecastFinancials = filteredFinancials.filter(f => f.data_type === 'forecast');

                const latestAct = actualFinancials[actualFinancials.length - 1];
                const latestFc = forecastFinancials[forecastFinancials.length - 1] || null;

                if (!latestAct) {
                  return (
                    <div className="flex flex-col items-center justify-center p-8 text-center border border-dashed border-border rounded-2xl text-muted-foreground text-sm min-h-[260px]">
                      <span>指標データがありません。</span>
                    </div>
                  );
                }

                const currentPrice = latest_price;
                const fcEps = latestFc?.eps || null;
                const actBps = latestAct.bps || null;
                
                const fcPer = currentPrice && fcEps ? currentPrice / fcEps : null;
                const actPbr = currentPrice && actBps ? currentPrice / actBps : null;

                // Calculate Dividend Yield Forecast (%)
                const fcDps = latestFc?.dividend_per_share || null;
                const divYieldFc = currentPrice && fcDps ? (fcDps / currentPrice) * 100 : null;

                // Get current fiscal year code representation (e.g. 26/03期)
                const dateObj = new Date(latestAct.report_date);
                const fiscalTerm = !isNaN(dateObj.getTime())
                  ? `${String(dateObj.getFullYear()).slice(-2)}/${String(dateObj.getMonth() + 1).padStart(2, '0')}期`
                  : `${latestAct.fiscal_year}期`;

                return (
                  <div className="space-y-3.5">
                    <p className="text-[10px] text-muted-foreground font-semibold">
                      基準決算期: {latestFc ? `${latestFc.fiscal_year % 100}/${latestFc.fiscal_period === 'annual' ? '12' : '03'}期` : fiscalTerm}(連)
                    </p>
                    
                    <div className="divide-y divide-border/20 border border-border/40 rounded-xl overflow-hidden bg-secondary/5 font-sans">
                      <div className="flex justify-between items-center py-1.5 px-4">
                        <span className="text-xs text-muted-foreground bg-secondary/15 py-0.5 px-2 rounded">予想PER</span>
                        <span className="text-sm font-bold font-mono text-foreground">{fcPer !== null ? `${fcPer.toFixed(2)}倍` : '---'}</span>
                      </div>
                      <div className="flex justify-between items-center py-1.5 px-4">
                        <span className="text-xs text-muted-foreground bg-secondary/15 py-0.5 px-2 rounded">実績PBR</span>
                        <span className="text-sm font-bold font-mono text-foreground">{actPbr !== null ? `${actPbr.toFixed(2)}倍` : '---'}</span>
                      </div>
                      <div className="flex justify-between items-center py-1.5 px-4">
                        <span className="text-xs text-muted-foreground bg-secondary/15 py-0.5 px-2 rounded">予想配当利</span>
                        <span className="text-sm font-bold font-mono text-foreground">{divYieldFc !== null ? `${divYieldFc.toFixed(2)}%` : '---'}</span>
                      </div>
                      <div className="flex justify-between items-center py-1.5 px-4">
                        <span className="text-xs text-muted-foreground bg-secondary/15 py-0.5 px-2 rounded">予想EPS</span>
                        <span className="text-sm font-bold font-mono text-foreground">{fcEps !== null ? fcEps.toFixed(0) : '---'}</span>
                      </div>
                      <div className="flex justify-between items-center py-1.5 px-4">
                        <span className="text-xs text-muted-foreground bg-secondary/15 py-0.5 px-2 rounded">実績BPS</span>
                        <span className="text-sm font-bold font-mono text-foreground">{actBps !== null ? actBps.toFixed(2) : '---'}</span>
                      </div>
                      <div className="flex justify-between items-center py-1.5 px-4">
                        <span className="text-xs text-muted-foreground bg-secondary/15 py-0.5 px-2 rounded">予想1株配当</span>
                        <span className="text-sm font-bold font-mono text-foreground">{fcDps !== null ? fcDps.toFixed(0) : '---'}</span>
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="flex flex-col items-center justify-center p-8 text-center border border-dashed border-border rounded-2xl text-muted-foreground text-sm min-h-[260px]">
                <span>財務データがまだありません。</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Row 2: Financial Summary Section (Shikaho-style Table Layout) */}
      <div className="glass-panel p-6 rounded-3xl space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-4 border-b border-border/40 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              <h2 className="text-xl font-bold tracking-tight text-foreground">業績推移</h2>
            </div>
            {financials && financials.length > 0 && financials[financials.length - 1]?.last_fetched_at && (
              <p className="text-[10px] text-muted-foreground">
                同期日時: {new Date(financials[financials.length - 1].last_fetched_at!).toLocaleString('ja-JP', { hour12: false })}
              </p>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => updateFinancialsMutation.mutate()}
              disabled={updateFinancialsMutation.isPending}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-secondary text-secondary-foreground text-xs font-bold rounded-xl hover:bg-secondary/90 transition-all border border-border cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${updateFinancialsMutation.isPending ? 'animate-spin' : ''}`} />
              財務データを取得
            </button>
            <div className="flex bg-secondary p-0.5 rounded-lg border border-border">
              {(['all', 'annual', 'quarterly'] as const).map(p => (
                <button
                  key={p}
                  onClick={() => setFinancialPeriod(p)}
                  className={`px-2.5 py-1 text-xs font-bold rounded transition-all cursor-pointer ${
                    financialPeriod === p
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {p === 'all' ? 'すべて' : p === 'annual' ? '通期' : '四半期'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredFinancials.length > 0 ? (
          (() => {
            const chartFinancialData = filteredFinancials.map(f => {
              const reportDate = new Date(f.report_date);
              const periodStr = !isNaN(reportDate.getTime())
                ? `${String(reportDate.getFullYear()).slice(-2)}/${reportDate.getMonth() + 1}${f.data_type === 'forecast' ? '予' : ''}`
                : `${f.fiscal_year}.12${f.data_type === 'forecast' ? '予' : ''}`;
              return {
                ...f,
                displayPeriod: periodStr,
                revenueVal: f.revenue || 0,
                profitVal: f.operating_profit || 0,
                netProfitVal: f.net_profit || 0
              };
            });

            return (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* Left: Financials Table */}
                <div className="space-y-3">
                  <div className="overflow-x-auto border border-border/40 rounded-xl bg-card">
                    <table className="w-full text-right text-xs font-mono min-w-[640px]">
                      <thead>
                        <tr className="border-b border-border/30 text-muted-foreground bg-secondary/20 text-[10px]">
                          <th className="py-1.5 px-3 text-left font-sans font-bold">決算期</th>
                          <th className="py-1.5 px-3 font-sans font-bold">売上高</th>
                          <th className="py-1.5 px-3 font-sans font-bold">営業利益</th>
                          <th className="py-1.5 px-3 font-sans font-bold">純利益</th>
                          <th className="py-1.5 px-3 font-sans font-bold">1株益 (EPS)</th>
                          <th className="py-1.5 px-3 font-sans font-bold">1株配 (DPS)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/20">
                        {filteredFinancials.map((f, idx) => {
                          const isForecast = f.data_type === 'forecast';
                          
                          const reportDate = new Date(f.report_date);
                          const displayPeriod = !isNaN(reportDate.getTime())
                            ? `連${String(reportDate.getFullYear()).slice(-2)}.${reportDate.getMonth() + 1}`
                            : `連${f.fiscal_year}.12`;

                          const suffix = isForecast ? '予' : '';

                          return (
                            <tr key={idx} className={`hover:bg-muted/10 transition-colors ${isForecast ? 'bg-secondary/10' : ''}`}>
                              <td className="py-1.5 px-3 text-left font-sans font-bold text-foreground">
                                {displayPeriod}{suffix}
                              </td>
                              <td className="py-1.5 px-3 text-foreground">
                                {f.revenue !== null ? formatFinancialLargeVal(f.revenue, security.currency).replace('¥', '').replace('$', '') : '---'}
                              </td>
                              <td className="py-1.5 px-3 text-foreground">
                                {f.operating_profit !== null ? formatFinancialLargeVal(f.operating_profit, security.currency).replace('¥', '').replace('$', '') : '---'}
                              </td>
                              <td className="py-1.5 px-3 text-foreground">
                                {f.net_profit !== null ? formatFinancialLargeVal(f.net_profit, security.currency).replace('¥', '').replace('$', '') : '---'}
                              </td>
                              <td className="py-1.5 px-3 text-foreground font-semibold">
                                {f.eps !== null ? f.eps.toFixed(1) : '---'}
                              </td>
                              <td className="py-1.5 px-3 text-amber-600 dark:text-amber-400 font-semibold">
                                {f.dividend_per_share !== null ? f.dividend_per_share.toFixed(0) : '---'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="text-[10px] text-muted-foreground text-right">
                    ※ 売上・利益数値の単位: {security.currency === 'USD' ? 'USD (M:百万ドル / B:十億ドル)' : 'JPY (万/億円)'}
                  </div>
                </div>

                {/* Right: Trend Chart */}
                <div className="bg-secondary/5 border border-border/30 rounded-xl p-4 flex flex-col justify-between min-h-[300px]">
                  <div className="text-xs font-bold text-muted-foreground mb-2 flex items-center gap-1.5">
                    <span className="w-1 h-3 bg-primary rounded-full" />
                    <span>業績トレンド (売上高・営業利益)</span>
                  </div>
                  <div className="h-[240px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={chartFinancialData} margin={{ top: 10, right: -5, left: -5, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border) / 0.3)" />
                        <XAxis
                          dataKey="displayPeriod"
                          tickLine={false}
                          axisLine={false}
                          stroke="hsl(var(--muted-foreground))"
                          style={{ fontSize: 10, fontFamily: 'monospace' }}
                        />
                        <YAxis
                          yAxisId="left"
                          orientation="left"
                          tickLine={false}
                          axisLine={false}
                          stroke="hsl(var(--muted-foreground))"
                          style={{ fontSize: 10, fontFamily: 'monospace' }}
                          tickFormatter={v => formatFinancialLargeVal(v, security.currency).replace('¥', '').replace('$', '')}
                        />
                        <YAxis
                          yAxisId="right"
                          orientation="right"
                          tickLine={false}
                          axisLine={false}
                          stroke="hsl(var(--muted-foreground))"
                          style={{ fontSize: 10, fontFamily: 'monospace' }}
                          tickFormatter={v => formatFinancialLargeVal(v, security.currency).replace('¥', '').replace('$', '')}
                        />
                        <Tooltip
                          formatter={(value: any, name: any) => {
                            const label = name === 'revenueVal' ? '売上高' : '営業利益';
                            return [formatFinancialLargeVal(value as number, security.currency), label];
                          }}
                          contentStyle={{
                            backgroundColor: 'hsl(var(--card))',
                            borderColor: 'hsl(var(--border))',
                            borderRadius: '0.75rem',
                            fontSize: '11px',
                            fontFamily: 'sans-serif'
                          }}
                        />
                        <Legend
                          verticalAlign="top"
                          height={36}
                          iconSize={10}
                          formatter={(value) => {
                            return (
                              <span className="text-[10px] text-muted-foreground font-bold">
                                {value === 'revenueVal' ? '売上高 (左軸)' : '営業利益 (右軸)'}
                              </span>
                            );
                          }}
                        />
                        <Bar
                          yAxisId="left"
                          dataKey="revenueVal"
                          fill="hsl(var(--primary) / 0.4)"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={40}
                        />
                        <Line
                          yAxisId="right"
                          type="monotone"
                          dataKey="profitVal"
                          stroke="hsl(var(--primary))"
                          strokeWidth={2}
                          dot={{ r: 3 }}
                          activeDot={{ r: 5 }}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            );
          })()
        ) : (
          <div className="flex flex-col items-center justify-center p-8 text-center border border-dashed border-border rounded-2xl text-muted-foreground text-sm gap-3">
            <span>財務データがまだありません。</span>
          </div>
        )}
      </div>

      {/* Grid: Transactions & Dividends History side-by-side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Transaction History Section */}
        <div className="glass-panel p-6 rounded-3xl space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              <h2 className="text-xl font-bold tracking-tight text-foreground">取引履歴</h2>
            </div>
            {transactions.length > 0 && (
              <button
                onClick={() => downloadCSV('transactions')}
                className="flex items-center gap-1 text-xs font-bold text-muted-foreground hover:text-foreground transition-all cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                CSVダウンロード
              </button>
            )}
          </div>

          {transactions.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border/50 text-muted-foreground font-bold">
                    <th className="py-2.5 px-3">取引日</th>
                    <th className="py-2.5 px-3 text-center">種別</th>
                    <th className="py-2.5 px-3 text-right">
                      {security.asset_class === 'bond' ? '額面金額' : security.asset_class === 'fund' ? '口数' : '数量'}
                    </th>
                    <th className="py-2.5 px-3 text-right">単価</th>
                    <th className="py-2.5 px-3 text-right">手数料</th>
                    {security.currency !== 'JPY' && <th className="py-2.5 px-3 text-right">為替レート</th>}
                    <th className="py-2.5 px-3 text-center">口座種別</th>
                    <th className="py-2.5 px-3">タグ / 備考</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/20">
                  {transactions.slice(0, 10).map(t => {
                    const qtyVal = security.asset_class === 'bond'
                      ? formatVal(t.quantity, security.currency)
                      : `${t.quantity.toLocaleString(undefined, { maximumFractionDigits: 4 })}${security.asset_class === 'fund' ? '口' : '株'}`;
                    return (
                      <tr key={t.id} className="hover:bg-muted/10 transition-colors">
                        <td className="py-2.5 px-3 font-mono text-muted-foreground">{t.trade_date}</td>
                        <td className="py-2.5 px-3 text-center">
                          <span className={`inline-block px-2.5 py-0.5 rounded text-[10px] font-bold ${
                            t.trade_type === 'buy'
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                              : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                          }`}>
                            {t.trade_type === 'buy' ? '買付' : '売却'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-foreground">
                          {qtyVal}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold">
                          {formatVal(t.price, security.currency)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-muted-foreground">
                          {formatVal(t.commission, security.currency)}
                        </td>
                        {security.currency !== 'JPY' && (
                          <td className="py-2.5 px-3 text-right font-mono text-muted-foreground">
                            {t.fx_rate ? `¥${t.fx_rate.toFixed(2)}` : '-'}
                          </td>
                        )}
                        <td className="py-2.5 px-3 text-center text-foreground font-medium">
                          {t.account_type === 'specific' ? '特定' : t.account_type === 'nisa' ? 'NISA' : '一般'}
                        </td>
                        <td className="py-2.5 px-3 text-muted-foreground">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {t.tags.map((tag) => (
                               <span key={`tag-${tag}`} className="px-1.5 py-0.5 bg-secondary text-secondary-foreground rounded text-[9px] border border-border">
                                {tag}
                              </span>
                            ))}
                            {t.notes && <span className="text-[10px] truncate max-w-[120px]" title={t.notes}>{t.notes}</span>}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center border border-dashed border-border rounded-2xl text-muted-foreground text-sm">
              この銘柄の取引履歴はありません。
            </div>
          )}
        </div>

        {/* Dividend Management */}
        <div className="glass-panel p-6 rounded-3xl space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Percent className="h-5 w-5 text-primary" />
              <h2 className="text-xl font-bold tracking-tight text-foreground">
                {security.asset_class === 'bond' ? '利金履歴' : security.asset_class === 'fund' ? '分配金履歴' : '配当履歴'}
              </h2>
            </div>
            {dividends && dividends.length > 0 && (
              <button
                onClick={() => downloadCSV('dividends')}
                className="flex items-center gap-1 text-xs font-bold text-muted-foreground hover:text-foreground transition-all cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                CSVダウンロード
              </button>
            )}
          </div>

          {dividends && dividends.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border/50 text-muted-foreground font-bold">
                    <th className="py-2.5 font-bold">権利確定日</th>
                    <th className="py-2.5 font-bold">支払日</th>
                    <th className="py-2.5 text-right font-bold">
                      {security.asset_class === 'bond' ? '利回り/単価' : security.asset_class === 'fund' ? '1口分配金' : '1株配当'}
                    </th>
                    <th className="py-2.5 text-right font-bold">
                      {security.asset_class === 'bond' ? '額面金額' : security.asset_class === 'fund' ? '口数' : '保有数'}
                    </th>
                    <th className="py-2.5 text-right font-bold">受取額 (税後)</th>
                    <th className="py-2.5 text-center font-bold">受領</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/20">
                  {dividends.slice(0, 5).map(d => {
                    const qtyVal = security.asset_class === 'bond'
                      ? formatVal(d.quantity, security.currency)
                      : `${d.quantity.toLocaleString()}${security.asset_class === 'fund' ? '口' : ''}`;
                    return (
                      <tr key={d.id} className={`${!d.is_received ? 'opacity-60' : ''}`}>
                        <td className="py-2.5 font-mono">{d.ex_date}</td>
                        <td className="py-2.5 font-mono">{d.payment_date || '-'}</td>
                        <td className="py-2.5 text-right font-mono font-semibold">
                          {formatVal(d.amount_per_share, security.currency)}
                        </td>
                        <td className="py-2.5 text-right font-mono">
                          {qtyVal}
                        </td>
                        <td className="py-2.5 text-right font-mono font-semibold text-foreground">
                          ¥{d.amount_after_tax_jpy.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                        </td>
                        <td className="py-2.5 text-center">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            d.is_received ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                          }`}>
                            {d.is_received ? '済' : '未'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="border-t border-border/50 pt-3 mt-3 text-right">
                <Link
                  to={`/portfolio/dividends?security_id=${security.id}`}
                  className="text-xs font-bold text-primary flex items-center gap-1 hover:underline justify-end"
                >
                  {security.asset_class === 'bond' ? '利金管理で確認' : security.asset_class === 'fund' ? '分配金管理で確認' : 'インカム管理で確認'}
                  <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ) : (
            <div className="p-8 text-center border border-dashed border-border rounded-2xl text-muted-foreground text-sm">
              配当履歴はありません。
            </div>
          )}
        </div>
      </div>

      {/* Grid: Themes & Decisions side-by-side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Associated Themes */}
        <div className="glass-panel p-6 rounded-3xl space-y-4">
          <div className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-primary" />
            <h2 className="text-xl font-bold tracking-tight text-foreground">紐付けされたテーマ</h2>
          </div>
          {themes && themes.length > 0 ? (
            <div className="flex flex-wrap gap-2 pt-2">
              {themes.map((theme) => (
                 <span
                   key={`theme-${theme}`}
                   className="flex items-center gap-1 px-3 py-1.5 bg-primary/5 text-primary rounded-xl text-xs font-bold border border-primary/10"
                 >
                  <Sparkles className="h-3 w-3" />
                  {theme}
                </span>
              ))}
            </div>
          ) : (
            <div className="p-8 text-center border border-dashed border-border rounded-2xl text-muted-foreground text-sm">
              この銘柄が紐づく投資テーマはありません。
            </div>
          )}
        </div>

        {/* Investment Decisions History */}
        <div className="glass-panel p-6 rounded-3xl space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="h-5 w-5 text-primary" />
              <h2 className="text-xl font-bold tracking-tight text-foreground">投資判断履歴</h2>
            </div>
            <Link
              to={`/research`}
              className="text-xs font-bold text-primary hover:underline"
            >
              判断記録へ
            </Link>
          </div>

          {decisions && decisions.length > 0 ? (
            <div className="space-y-4 pt-2">
              {decisions.slice(0, 3).map((dec) => (
                 <div key={`dec-${dec.id}`} className="p-3.5 bg-secondary/30 rounded-2xl border border-border/30 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                        dec.decision_type === 'buy' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' :
                        dec.decision_type === 'sell' ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400' :
                        'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                      }`}>
                        {DECISION_TYPE_LABELS[dec.decision_type] || dec.decision_type}
                      </span>
                      <span className="text-[10px] text-muted-foreground font-semibold">
                        {DECISION_STATUS_LABELS[dec.status] || dec.status}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-muted-foreground font-medium">{dec.decision_date}</span>
                  </div>
                  <p className="text-xs text-foreground line-clamp-2">{dec.rationale}</p>
                  {(dec.target_price || dec.stop_loss_price) && (
                    <div className="flex items-center gap-4 text-[10px] font-mono text-muted-foreground border-t border-border/20 pt-2">
                      {dec.target_price && (
                        <span>目標: {formatVal(dec.target_price, security.currency)}</span>
                      )}
                      {dec.stop_loss_price && (
                        <span>ロスカット: {formatVal(dec.stop_loss_price, security.currency)}</span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 text-center border border-dashed border-border rounded-2xl text-muted-foreground text-sm">
              過去の判断記録はありません。
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
