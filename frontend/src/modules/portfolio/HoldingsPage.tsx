import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { client } from '@/api/client';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip
} from 'recharts';
import {
  TrendingUp,
  TrendingDown,
  PieChartIcon,
  Activity,
  Download,
  AlertTriangle,
  Loader2,
  Layers,
  Globe,
  Search,
  Calendar
} from 'lucide-react';
import { formatJPY, formatLocalCurrency } from '@/utils/format';
import { downloadRawCsv } from '@/utils/csv';

interface Holding {
  security_id: number;
  symbol: string;
  name: string;
  asset_class: 'stock' | 'bond' | 'fund';
  sub_type?: string | null;
  exposure: 'stock' | 'bond' | 'reit' | 'gold' | 'fund';
  market: 'JP' | 'foreign';
  currency: 'JPY' | 'USD';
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
}

interface PortfolioSummary {
  total_value_jpy: number;
  asset_classes: Record<string, number>;
  currencies: Record<string, number>;
  markets?: Record<string, number>;
}

interface HistoryPoint {
  date: string;
  total_value_jpy: number;
}

const COLORS = {
  stock: '#3b82f6', // blue
  bond: '#10b981',  // green
  reit: '#f97316',  // orange
  gold: '#f59e0b',  // amber
  fund: '#8b5cf6',  // purple
  JPY: '#6366f1',   // indigo
  USD: '#ec4899',   // pink
  JP: '#3b82f6',    // blue
  US: '#ef4444',    // red/rose
};

const EXPOSURE_LABELS: Record<string, string> = {
  stock: '株式',
  bond: '債券',
  reit: 'REIT',
  gold: '金 (Gold)',
  fund: '投信/その他',
};

const ASSET_CLASS_LABELS: Record<string, string> = {
  stock: '株式',
  bond: '債券',
  fund: '投資信託',
};

const MARKET_LABELS: Record<string, string> = {
  JP: '日本',
  foreign: '海外',
};

const SUB_TYPE_LABELS: Record<string, string> = {
  individual: '個別株',
  etf: 'ETF',
  reit: 'REIT',
};

interface Tag {
  id: number;
  name: string;
  color?: string;
}

export const HoldingsPage: React.FC = () => {
  const [historyDays, setHistoryDays] = useState(30);
  const [tagFilter, setTagFilter] = useState('all');
  const [targetDate, setTargetDate] = useState('');
  const [tempDate, setTempDate] = useState('');

  // Fetch Tags
  const { data: tags = [] } = useQuery<Tag[]>({
    queryKey: ['tags'],
    queryFn: () => client.get<Tag[]>('tags'),
  });

  // 1. Fetch Holdings
  const { data: holdings = [], isLoading: isHoldingsLoading, error: holdingsError } = useQuery<Holding[]>({
    queryKey: ['holdings', tagFilter, targetDate],
    queryFn: () => {
      const params = new URLSearchParams();
      if (tagFilter !== 'all') {
        params.append('tag_id', tagFilter === 'untagged' ? '-1' : tagFilter);
      }
      if (targetDate) {
        params.append('date', targetDate);
      }
      return client.get<Holding[]>(`portfolio/holdings?${params.toString()}`);
    },
  });

  // 2. Fetch Summary
  const { data: summary, isLoading: isSummaryLoading } = useQuery<PortfolioSummary>({
    queryKey: ['portfolio-summary', tagFilter, targetDate],
    queryFn: () => {
      const params = new URLSearchParams();
      if (tagFilter !== 'all') {
        params.append('tag_id', tagFilter === 'untagged' ? '-1' : tagFilter);
      }
      if (targetDate) {
        params.append('date', targetDate);
      }
      return client.get<PortfolioSummary>(`portfolio/summary?${params.toString()}`);
    },
  });

  // 3. Fetch History
  const { data: history = [], isLoading: isHistoryLoading } = useQuery<HistoryPoint[]>({
    queryKey: ['portfolio-history', historyDays, tagFilter],
    queryFn: () => {
      const params = new URLSearchParams();
      params.append('days', String(historyDays));
      if (tagFilter !== 'all') {
        params.append('tag_id', tagFilter === 'untagged' ? '-1' : tagFilter);
      }
      return client.get<HistoryPoint[]>(`portfolio/history?${params.toString()}`);
    },
  });

  const [sortBy, setSortBy] = useState<keyof Holding | 'market' | 'exposure' | 'symbol' | 'name' | 'currency' | 'quantity' | 'cost_price_local' | 'market_price_local' | 'market_value_jpy' | 'unrealized_pnl_jpy' | 'pnl_rate'>('market');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  // Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [marketFilter, setMarketFilter] = useState('all');
  const [exposureFilter, setExposureFilter] = useState('all');
  const [activeTab, setActiveTab] = useState('');

  // 存在するアセットクラスと通貨の組み合わせを動的に抽出
  const availableTabs = React.useMemo(() => {
    const combos = new Map<string, { asset_class: string; sub_type?: string | null; currency: string }>();
    holdings.forEach(h => {
      const hSubType = h.sub_type ? h.sub_type.toLowerCase() : 'other';
      const key = h.asset_class === 'stock'
        ? `${h.asset_class}-${hSubType}-${h.currency}`
        : `${h.asset_class}-${h.currency}`;
      if (!combos.has(key)) {
        combos.set(key, { asset_class: h.asset_class, sub_type: h.sub_type, currency: h.currency });
      }
    });

    const order = { stock: 1, bond: 2, fund: 3 };
    const subTypeOrder = { individual: 1, etf: 2, reit: 3 };

    const sortedCombos = Array.from(combos.values()).sort((a, b) => {
      const classOrderA = order[a.asset_class as keyof typeof order] || 99;
      const classOrderB = order[b.asset_class as keyof typeof order] || 99;
      if (classOrderA !== classOrderB) {
        return classOrderA - classOrderB;
      }
      if (a.asset_class === 'stock' && b.asset_class === 'stock') {
        const subA = (a.sub_type || 'other').toLowerCase();
        const subB = (b.sub_type || 'other').toLowerCase();
        const subOrderA = subTypeOrder[subA as keyof typeof subTypeOrder] || 99;
        const subOrderB = subTypeOrder[subB as keyof typeof subTypeOrder] || 99;
        if (subOrderA !== subOrderB) {
          return subOrderA - subOrderB;
        }
      }
      return a.currency.localeCompare(b.currency);
    });

    return sortedCombos.map(c => {
      if (c.asset_class === 'stock') {
        const subKey = c.sub_type ? c.sub_type.toLowerCase() : 'other';
        const subLabel = SUB_TYPE_LABELS[subKey] || 'その他';
        return {
          key: `${c.asset_class}-${subKey}-${c.currency}`,
          label: `${subLabel} (${c.currency})`,
        };
      }
      return {
        key: `${c.asset_class}-${c.currency}`,
        label: `${ASSET_CLASS_LABELS[c.asset_class] || c.asset_class} (${c.currency})`,
      };
    });
  }, [holdings]);

  // デフォルトタブおよびフィルタ等でタブが消滅した際のアクティブタブ自動設定
  React.useEffect(() => {
    if (availableTabs.length > 0) {
      if (!activeTab || !availableTabs.some(t => t.key === activeTab)) {
        setActiveTab(availableTabs[0].key);
      }
    }
  }, [availableTabs, activeTab]);

  const handleSort = (field: typeof sortBy) => {
    if (sortBy === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
  };

  // Filter holdings first (without activeTab filter)
  const preFilteredHoldings = holdings.filter(h => {
    const matchesSearch = searchQuery === '' ||
      h.symbol.toLowerCase().includes(searchQuery.toLowerCase()) ||
      h.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesMarket = marketFilter === 'all' || h.market === marketFilter;
    const matchesExposure = exposureFilter === 'all' || h.exposure === exposureFilter;

    return matchesSearch && matchesMarket && matchesExposure;
  });

  // Apply tab filter for table display
  const filteredHoldings = preFilteredHoldings.filter(h => {
    const currentTab = activeTab || (availableTabs[0]?.key || '');
    if (!currentTab) return true;
    const parts = currentTab.split('-');
    if (parts.length === 3) {
      const [ac, subType, curr] = parts;
      const hSubType = h.sub_type ? h.sub_type.toLowerCase() : 'other';
      const targetSubType = subType.toLowerCase();
      return h.asset_class === ac && hSubType === targetSubType && h.currency === curr;
    } else {
      const [ac, curr] = parts;
      return h.asset_class === ac && h.currency === curr;
    }
  });

  const getTabCount = (tabKey: string) => {
    const parts = tabKey.split('-');
    if (parts.length === 3) {
      const [ac, subType, curr] = parts;
      const targetSubType = subType.toLowerCase();
      return preFilteredHoldings.filter(h => {
        const hSubType = h.sub_type ? h.sub_type.toLowerCase() : 'other';
        return h.asset_class === ac && hSubType === targetSubType && h.currency === curr;
      }).length;
    } else {
      const [ac, curr] = parts;
      return preFilteredHoldings.filter(h => h.asset_class === ac && h.currency === curr).length;
    }
  };

  // Sort filtered holdings dynamically based on column selection
  const sortedHoldings = [...filteredHoldings].sort((a, b) => {
    let valA = a[sortBy];
    let valB = b[sortBy];

    if (valA === undefined) valA = '';
    if (valB === undefined) valB = '';

    if (typeof valA === 'string' && typeof valB === 'string') {
      return sortOrder === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
    } else {
      return sortOrder === 'asc' ? (valA as number) - (valB as number) : (valB as number) - (valA as number);
    }
  });

  // Total Portfolio Cost JPY
  const totalCostJpy = holdings.reduce((sum, h) => sum + h.cost_value_jpy, 0);
  const totalPnlJpy = summary?.total_value_jpy ? summary.total_value_jpy - totalCostJpy : 0;
  const totalPnlRate = totalCostJpy > 0 ? (totalPnlJpy / totalCostJpy) * 100 : 0;

  // Prepare Exposure Pie Data
  const exposureData = summary?.asset_classes
    ? Object.entries(summary.asset_classes)
        .filter(([, value]) => value > 0)
        .map(([key, value]) => ({
          name: EXPOSURE_LABELS[key] || key,
          value: Number(value),
          color: COLORS[key as keyof typeof COLORS] || '#94a3b8',
        }))
    : [];

  // Prepare Market Pie Data
  const marketData = summary?.markets
    ? Object.entries(summary.markets)
        .filter(([, value]) => value > 0)
        .map(([key, value]) => ({
          name: MARKET_LABELS[key] || key,
          value: Number(value),
          color: COLORS[key as keyof typeof COLORS] || '#94a3b8',
        }))
    : (() => {
        // Fallback local calculation
        const localMarkets: Record<string, number> = {};
        holdings.forEach(h => {
          const m = h.market || 'JP';
          localMarkets[m] = (localMarkets[m] || 0) + h.market_value_jpy;
        });
        return Object.entries(localMarkets)
          .filter(([, value]) => value > 0)
          .map(([key, value]) => ({
            name: MARKET_LABELS[key] || key,
            value: value,
            color: COLORS[key as keyof typeof COLORS] || '#94a3b8',
          }));
      })();

  // Sort holdings by absolute P&L to find top gainers and losers
  const sortedHoldingsByPnl = [...holdings].sort((a, b) => b.unrealized_pnl_jpy - a.unrealized_pnl_jpy);
  const topGainers = sortedHoldingsByPnl.slice(0, 5).filter(h => h.unrealized_pnl_jpy > 0);
  const topLosers = [...sortedHoldingsByPnl].reverse().slice(0, 5).filter(h => h.unrealized_pnl_jpy < 0);

  const downloadCsv = () => {
    if (holdings.length === 0) return;
    const headers = ['銘柄コード', '銘柄名', '資産クラス', 'エクスポージャ', '通貨', '保有数量', '平均取得価額', '現在値', '現在評価額(現地)', '現在評価額(JPY)', '投資元本(JPY)', '評価損益(現地)', '評価損益(JPY)', '損益率'];
    
    // Sort by asset_class, currency, symbol
    const sortedForCsv = [...holdings].sort((a, b) => {
      const classA = a.asset_class || '';
      const classB = b.asset_class || '';
      if (classA !== classB) {
        return classA.localeCompare(classB);
      }
      const currA = a.currency || '';
      const currB = b.currency || '';
      if (currA !== currB) {
        return currA.localeCompare(currB);
      }
      const symA = a.symbol || '';
      const symB = b.symbol || '';
      return symA.localeCompare(symB);
    });

    const rows = sortedForCsv.map(h => [
      h.symbol,
      h.name,
      h.asset_class,
      h.exposure,
      h.currency,
      h.quantity,
      h.cost_price_local,
      h.market_price_local,
      h.market_value_local,
      h.market_value_jpy,
      h.cost_value_jpy,
      h.unrealized_pnl_local,
      h.unrealized_pnl_jpy,
      h.pnl_rate.toFixed(2) + '%'
    ]);

    downloadRawCsv(headers, rows, `holdings_${new Date().toISOString().split('T')[0]}.csv`);
  };

  if (isHoldingsLoading || isSummaryLoading) {
    return (
      <div className="h-96 flex flex-col items-center justify-center gap-3 text-muted-foreground">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <span>保有状況を分析中...</span>
      </div>
    );
  }

  if (holdingsError) {
    return (
      <div className="h-96 flex flex-col items-center justify-center gap-3 text-rose-500">
        <AlertTriangle className="h-8 w-8" />
        <span>ポートフォリオの取得に失敗しました。取引履歴を確認してください。</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Total Assets */}
        <div className="glass-panel p-6 rounded-2xl flex items-center justify-between shadow-sm">
          <div className="space-y-1">
            <span className="text-xs font-semibold text-muted-foreground">総資産評価額 (JPY)</span>
            <div className="text-3xl font-extrabold tracking-tight text-foreground font-mono">
              {formatJPY(summary?.total_value_jpy || 0)}
            </div>
            <div className="text-xs text-muted-foreground font-mono">
              投資元本: {formatJPY(totalCostJpy)}
            </div>
          </div>
          <div className="h-12 w-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold">
            ¥
          </div>
        </div>

        {/* P&L JPY */}
        <div className="glass-panel p-6 rounded-2xl flex items-center justify-between shadow-sm">
          <div className="space-y-1">
            <span className="text-xs font-semibold text-muted-foreground">通算評価損益 (税引前)</span>
            <div className={`text-3xl font-extrabold tracking-tight font-mono flex items-center gap-1.5 ${
              totalPnlJpy >= 0 ? 'text-emerald-500' : 'text-rose-500'
            }`}>
              {totalPnlJpy >= 0 ? '+' : ''}
              {formatJPY(totalPnlJpy)}
            </div>
            <div className={`text-xs font-semibold flex items-center gap-1 ${
              totalPnlJpy >= 0 ? 'text-emerald-500' : 'text-rose-500'
            }`}>
              {totalPnlJpy >= 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
              <span>{totalPnlJpy >= 0 ? '+' : ''}{totalPnlRate.toFixed(2)}%</span>
            </div>
          </div>
          <div className={`h-12 w-12 rounded-xl flex items-center justify-center ${
            totalPnlJpy >= 0 ? 'bg-emerald-500/10 text-emerald-500' : 'bg-rose-500/10 text-rose-500'
          }`}>
            {totalPnlJpy >= 0 ? <TrendingUp className="h-6 w-6" /> : <TrendingDown className="h-6 w-6" />}
          </div>
        </div>

        {/* Reference Date Selector */}
        <div className="glass-panel p-6 rounded-2xl flex items-center justify-between shadow-sm">
          <div className="space-y-2 w-full">
            <div className="flex items-center gap-2">
              <Calendar className="h-4.5 w-4.5 text-primary" />
              <span className="text-xs font-semibold text-muted-foreground">表示基準日</span>
            </div>
            <div className="flex items-center gap-2 w-full">
              <input
                type="date"
                value={tempDate}
                onChange={(e) => setTempDate(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setTargetDate(tempDate);
                  }
                }}
                className="w-full px-3 py-1.5 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/20 text-foreground"
              />
              {tempDate !== targetDate && (
                <button
                  onClick={() => setTargetDate(tempDate)}
                  className="px-3 py-1.5 text-xs font-semibold bg-primary hover:bg-primary/95 text-primary-foreground rounded-xl transition-all cursor-pointer whitespace-nowrap animate-fade-in"
                >
                  適用
                </button>
              )}
              {targetDate && (
                <button
                  onClick={() => {
                    setTempDate('');
                    setTargetDate('');
                  }}
                  className="px-3 py-1.5 text-xs font-semibold bg-secondary hover:bg-secondary/80 text-secondary-foreground rounded-xl transition-all cursor-pointer whitespace-nowrap"
                >
                  本日
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* History Area Chart */}
        <div className="glass-panel p-6 rounded-2xl lg:col-span-2 space-y-4 shadow-sm">
          <div className="flex justify-between items-center border-b border-border/30 pb-3">
            <div className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-primary" />
              <h2 className="text-base font-bold text-foreground">資産評価額推移</h2>
            </div>
            {/* Days Toggle */}
            <div className="flex gap-1.5 bg-muted/60 p-0.5 rounded-lg border border-border/40">
              {[30, 90, 180, 365].map((d) => (
                <button
                  key={d}
                  onClick={() => setHistoryDays(d)}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                    historyDays === d
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {d === 365 ? '1年' : `${d}日`}
                </button>
              ))}
            </div>
          </div>

          <div className="h-64 w-full">
            {isHistoryLoading ? (
              <div className="h-full flex items-center justify-center text-muted-foreground text-xs">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
            ) : history.length === 0 ? (
              <div className="h-full flex items-center justify-center text-muted-foreground text-xs font-medium">
                推移データがありません。
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={history} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorValue" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.25}/>
                      <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0.0}/>
                    </linearGradient>
                  </defs>
                  <XAxis
                    dataKey="date"
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(str) => str.substring(5)}
                  />
                  <YAxis
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(val) => `¥${val / 10000}万`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--card))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '12px',
                    }}
                    labelStyle={{ color: 'hsl(var(--muted-foreground))', fontSize: '11px', fontFamily: 'monospace' }}
                    itemStyle={{ color: 'hsl(var(--foreground))', fontSize: '12px', fontWeight: 'bold' }}
                    formatter={(value: unknown) => [formatJPY(Number(value)), '総資産額']}
                  />
                  <Area type="monotone" dataKey="total_value_jpy" stroke="hsl(var(--primary))" strokeWidth={2.5} fillOpacity={1} fill="url(#colorValue)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Allocation Pie Charts */}
        <div className="glass-panel p-6 rounded-2xl space-y-5 shadow-sm">
          <div className="flex items-center gap-2 border-b border-border/30 pb-3">
            <PieChartIcon className="h-5 w-5 text-primary" />
            <h3 className="text-base font-bold text-foreground">資産比率</h3>
          </div>

          <div className="flex flex-col gap-6">
            {/* Exposure Pie */}
            <div className="flex items-center gap-6">
              <div className="h-36 w-36 relative flex-shrink-0">
                {exposureData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-muted-foreground text-xs">データなし</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={exposureData}
                        cx="50%"
                        cy="50%"
                        innerRadius={36}
                        outerRadius={58}
                        paddingAngle={2}
                        dataKey="value"
                      >
                        {exposureData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value: unknown) => [formatJPY(Number(value)), '']} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
              <div className="flex-1 space-y-2">
                <span className="text-xs font-bold text-muted-foreground flex items-center gap-1">
                  <Layers className="h-3.5 w-3.5" />
                  <span>エクスポージャ</span>
                </span>
                <div className="text-xs w-full space-y-1.5 max-h-36 overflow-y-auto">
                  {exposureData.map((item) => (
                    <div key={item.name} className="flex justify-between items-center gap-4">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="h-2.5 w-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: item.color }} />
                        <span className="text-foreground font-medium truncate" title={item.name}>{item.name}</span>
                      </div>
                      <span className="font-mono text-muted-foreground font-semibold flex-shrink-0">
                        {formatJPY(item.value)} ({summary?.total_value_jpy ? ((item.value / summary.total_value_jpy) * 100).toFixed(0) : 0}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Market Pie */}
            <div className="flex items-center gap-6">
              <div className="h-36 w-36 relative flex-shrink-0">
                {marketData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-muted-foreground text-xs">データなし</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={marketData}
                        cx="50%"
                        cy="50%"
                        innerRadius={36}
                        outerRadius={58}
                        paddingAngle={2}
                        dataKey="value"
                      >
                        {marketData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value: unknown) => [formatJPY(Number(value)), '']} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
              <div className="flex-1 space-y-2">
                <span className="text-xs font-bold text-muted-foreground flex items-center gap-1">
                  <Globe className="h-3.5 w-3.5" />
                  <span>投資対象国</span>
                </span>
                <div className="text-xs w-full space-y-1.5 max-h-36 overflow-y-auto">
                  {marketData.map((item) => (
                    <div key={item.name} className="flex justify-between items-center gap-4">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="h-2.5 w-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: item.color }} />
                        <span className="text-foreground font-medium truncate" title={item.name}>{item.name}</span>
                      </div>
                      <span className="font-mono text-muted-foreground font-semibold flex-shrink-0">
                        {formatJPY(item.value)} ({summary?.total_value_jpy ? ((item.value / summary.total_value_jpy) * 100).toFixed(0) : 0}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Filters (Holdings Search filter pattern) */}
      <div className="glass-panel p-5 rounded-2xl space-y-4 shadow-sm">
        <div className="flex flex-wrap gap-4 items-end">
          {/* Text Search */}
          <div className="flex-1 min-w-[200px] space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground">検索キー (コード・名称)</label>
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                placeholder="AAPL, トヨタ..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all text-foreground placeholder:text-muted-foreground"
              />
            </div>
          </div>

          {/* Exposure Filter */}
          <div className="w-[140px] space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground">エクスポージャ</label>
            <select
              value={exposureFilter}
              onChange={e => setExposureFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all text-foreground"
            >
              <option value="all">すべて</option>
              <option value="stock">株式</option>
              <option value="bond">債券</option>
              <option value="reit">REIT</option>
              <option value="gold">金 (Gold)</option>
              <option value="fund">投信/その他</option>
            </select>
          </div>

          {/* Market Filter */}
          <div className="w-[120px] space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground">投資対象国</label>
            <select
              value={marketFilter}
              onChange={e => setMarketFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all text-foreground"
            >
              <option value="all">すべて</option>
              <option value="JP">日本</option>
              <option value="foreign">海外</option>
            </select>
          </div>


          {/* Tag Filter */}
          <div className="w-[140px] space-y-1.5">
            <label htmlFor="tag-filter" className="text-xs font-semibold text-muted-foreground">タグ</label>
            <select
              id="tag-filter"
              value={tagFilter}
              onChange={e => setTagFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all text-foreground"
            >
              <option value="all">すべて</option>
              <option value="untagged">タグなし</option>
              {tags.map(t => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* 3. Holdings Table (Bottom Section) */}
      <div className="glass-panel rounded-2xl overflow-hidden shadow-lg border border-border/30">
        <div className="p-5 border-b border-border/30 bg-muted/5 flex justify-between items-center">
          <h3 className="font-bold text-foreground text-base">持ち高明細リスト</h3>
          <button
            onClick={downloadCsv}
            disabled={holdings.length === 0}
            className="flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold bg-secondary hover:bg-secondary/80 text-secondary-foreground rounded-lg transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Download className="h-4 w-4" />
            <span>保有CSVダウンロード</span>
          </button>
        </div>

        {/* Asset Class & Currency Tabs */}
        {holdings.length > 0 && (
          <div className="flex border-b border-border/30 bg-muted/10 px-5 overflow-x-auto scrollbar-none">
            {availableTabs.map((tab) => {
              const count = getTabCount(tab.key);
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`py-3 px-4 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                    isActive
                      ? 'border-primary text-primary'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                    isActive
                      ? 'bg-primary/10 text-primary'
                      : 'bg-muted text-muted-foreground'
                  }`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {holdings.length === 0 ? (
          <div className="p-12 text-center text-muted-foreground text-sm">
            保有しているアセットがありません。約定履歴に買い取引を追加してください。
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-muted/30 border-b border-border/40 text-xs text-muted-foreground uppercase font-semibold">
                  <th className="px-4 py-2.5 text-center font-semibold min-w-[100px] cursor-pointer hover:bg-muted/40 transition-colors select-none" onClick={() => handleSort('market')}>
                    投資対象国 {sortBy === 'market' && (sortOrder === 'asc' ? '▲' : '▼')}
                  </th>
                  <th className="px-4 py-2.5 text-center font-semibold min-w-[140px] cursor-pointer hover:bg-muted/40 transition-colors select-none" onClick={() => handleSort('exposure')}>
                    エクスポージャ {sortBy === 'exposure' && (sortOrder === 'asc' ? '▲' : '▼')}
                  </th>
                  <th className="px-5 py-2.5 font-semibold cursor-pointer hover:bg-muted/40 transition-colors select-none" onClick={() => handleSort('symbol')}>
                    コード {sortBy === 'symbol' && (sortOrder === 'asc' ? '▲' : '▼')}
                  </th>
                  <th className="px-5 py-2.5 font-semibold cursor-pointer hover:bg-muted/40 transition-colors select-none" onClick={() => handleSort('name')}>
                    銘柄名 {sortBy === 'name' && (sortOrder === 'asc' ? '▲' : '▼')}
                  </th>
                  <th className="px-4 py-2.5 text-center font-semibold min-w-[100px] cursor-pointer hover:bg-muted/40 transition-colors select-none" onClick={() => handleSort('currency')}>
                    通貨 {sortBy === 'currency' && (sortOrder === 'asc' ? '▲' : '▼')}
                  </th>
                  <th className="px-4 py-2.5 text-right font-semibold cursor-pointer hover:bg-muted/40 transition-colors select-none" onClick={() => handleSort('quantity')}>
                    保有数量 {sortBy === 'quantity' && (sortOrder === 'asc' ? '▲' : '▼')}
                  </th>
                  <th className="px-4 py-2.5 text-right font-semibold cursor-pointer hover:bg-muted/40 transition-colors select-none" onClick={() => handleSort('cost_price_local')}>
                    平均取得価額 {sortBy === 'cost_price_local' && (sortOrder === 'asc' ? '▲' : '▼')}
                  </th>
                  <th className="px-4 py-2.5 text-right font-semibold cursor-pointer hover:bg-muted/40 transition-colors select-none" onClick={() => handleSort('market_price_local')}>
                    現在値 {sortBy === 'market_price_local' && (sortOrder === 'asc' ? '▲' : '▼')}
                  </th>
                  <th className="px-4 py-2.5 text-right font-semibold cursor-pointer hover:bg-muted/40 transition-colors select-none" onClick={() => handleSort('market_value_jpy')}>
                    時価評価額 {sortBy === 'market_value_jpy' && (sortOrder === 'asc' ? '▲' : '▼')}
                  </th>
                  <th className="px-5 py-2.5 text-right font-semibold cursor-pointer hover:bg-muted/40 transition-colors select-none" onClick={() => handleSort('unrealized_pnl_jpy')}>
                    評価損益 {sortBy === 'unrealized_pnl_jpy' && (sortOrder === 'asc' ? '▲' : '▼')}
                  </th>
                  <th className="px-5 py-2.5 text-right font-semibold cursor-pointer hover:bg-muted/40 transition-colors select-none" onClick={() => handleSort('pnl_rate')}>
                    損益率 {sortBy === 'pnl_rate' && (sortOrder === 'asc' ? '▲' : '▼')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30 bg-card/10">
                {sortedHoldings.map((h) => (
                  <tr key={h.security_id} className="hover:bg-muted/20 transition-colors">
                    {/* Market */}
                    <td className="px-4 py-2.5 text-center">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold ${
                        h.market === 'JP' ? 'bg-red-500/5 text-rose-600 border border-red-500/15' : 'bg-sky-500/5 text-sky-600 border border-sky-500/15'
                      }`}>
                        {h.market === 'JP' ? '日本' : '海外'}
                      </span>
                    </td>

                    {/* Exposure */}
                    <td className="px-4 py-2.5 text-center">
                      <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${
                        h.exposure === 'stock' ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20' :
                        h.exposure === 'bond' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20' :
                        h.exposure === 'reit' ? 'bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20' :
                        h.exposure === 'gold' ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20' :
                        'bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/20'
                      }`}>
                        {EXPOSURE_LABELS[h.exposure] || h.exposure}
                      </span>
                    </td>

                    {/* Code */}
                    <td className="px-5 py-2.5 font-mono font-bold text-foreground">
                      {h.symbol}
                    </td>

                    {/* Name */}
                    <td className="px-5 py-2.5 truncate max-w-[200px] font-medium text-foreground" title={h.name}>
                      <Link to={`/securities/${h.security_id}`} className="hover:text-primary hover:underline transition-colors">
                        {h.name}
                      </Link>
                    </td>

                    {/* Currency */}
                    <td className="px-4 py-2.5 text-center font-mono font-semibold text-xs text-muted-foreground">
                      {h.currency}
                    </td>

                    {/* Quantity */}
                    <td className="px-4 py-2.5 text-right font-mono font-semibold text-foreground">
                      {h.quantity.toLocaleString(undefined, { maximumFractionDigits: 4 })}
                    </td>

                    {/* Avg Cost */}
                    <td className="px-4 py-2.5 text-right font-mono text-xs">
                      <div className="font-semibold text-foreground">
                        {formatLocalCurrency(h.cost_price_local, h.currency)}
                      </div>
                    </td>

                    {/* Market Price */}
                    <td className="px-4 py-2.5 text-right font-mono text-xs">
                      <div className="font-semibold text-foreground">
                        {formatLocalCurrency(h.market_price_local, h.currency)}
                      </div>
                    </td>

                    {/* Market Value */}
                    <td className="px-4 py-2.5 text-right font-mono text-xs">
                      <div className="font-semibold text-foreground">
                        {formatLocalCurrency(h.market_value_local, h.currency)}
                      </div>
                      {h.currency !== 'JPY' && (
                        <div className="text-[10px] text-muted-foreground">
                          {formatJPY(h.market_value_jpy)}
                        </div>
                      )}
                    </td>

                    {/* PnL */}
                    <td className="px-5 py-2.5 text-right font-mono text-xs">
                      <div className={`font-semibold ${h.unrealized_pnl_local >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                        {h.unrealized_pnl_local >= 0 ? '+' : ''}
                        {formatLocalCurrency(h.unrealized_pnl_local, h.currency)}
                      </div>
                      {h.currency !== 'JPY' && (
                        <div className={`text-[10px] ${h.unrealized_pnl_jpy >= 0 ? 'text-emerald-500/80' : 'text-rose-500/80'}`}>
                          {h.unrealized_pnl_jpy >= 0 ? '+' : ''}
                          {formatJPY(h.unrealized_pnl_jpy)}
                        </div>
                      )}
                    </td>

                    {/* PnL Rate */}
                    <td className={`px-5 py-2.5 text-right font-mono font-bold text-xs ${
                      h.pnl_rate >= 0 ? 'text-emerald-500' : 'text-rose-500'
                    }`}>
                      {h.pnl_rate >= 0 ? '+' : ''}
                      {h.pnl_rate.toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 4. Gainers & Losers Ranking */}
      {holdings.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Top Gainers */}
          <div className="glass-panel p-5 rounded-2xl space-y-3 shadow-sm border border-emerald-500/10">
            <h4 className="text-sm font-bold text-emerald-500 flex items-center gap-1.5">
              <TrendingUp className="h-4.5 w-4.5" />
              <span>評価益ランキング (上位5件)</span>
            </h4>
            <div className="divide-y divide-border/30">
              {topGainers.length === 0 ? (
                <div className="text-xs text-muted-foreground py-4 text-center">現在、評価益が出ている銘柄はありません。</div>
              ) : (
                topGainers.map((g) => (
                  <div key={g.security_id} className="flex justify-between items-center py-2 text-xs">
                    <div>
                      <span className="font-mono font-bold text-foreground mr-2">{g.symbol}</span>
                      <span className="text-muted-foreground truncate max-w-[120px] inline-block align-middle">{g.name}</span>
                    </div>
                    <div className="text-right">
                      <div className="font-mono font-bold text-emerald-500">+{formatJPY(g.unrealized_pnl_jpy)}</div>
                      <div className="text-[10px] text-emerald-400 font-bold font-mono">+{g.pnl_rate.toFixed(1)}%</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Top Losers */}
          <div className="glass-panel p-5 rounded-2xl space-y-3 shadow-sm border border-rose-500/10">
            <h4 className="text-sm font-bold text-rose-500 flex items-center gap-1.5">
              <TrendingDown className="h-4.5 w-4.5" />
              <span>評価損ランキング (上位5件)</span>
            </h4>
            <div className="divide-y divide-border/30">
              {topLosers.length === 0 ? (
                <div className="text-xs text-muted-foreground py-4 text-center">現在、評価損が出ている銘柄はありません。</div>
              ) : (
                topLosers.map((l) => (
                  <div key={l.security_id} className="flex justify-between items-center py-2 text-xs">
                    <div>
                      <span className="font-mono font-bold text-foreground mr-2">{l.symbol}</span>
                      <span className="text-muted-foreground truncate max-w-[120px] inline-block align-middle">{l.name}</span>
                    </div>
                    <div className="text-right">
                      <div className="font-mono font-bold text-rose-500">{formatJPY(l.unrealized_pnl_jpy)}</div>
                      <div className="text-[10px] text-rose-400 font-bold font-mono">{l.pnl_rate.toFixed(1)}%</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
