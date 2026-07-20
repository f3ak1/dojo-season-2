import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { useNotification } from '@/hooks/useNotification';
import { Toast } from '@/components/Toast';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid
} from 'recharts';
import {
  TrendingUp,
  TrendingDown,
  Activity,
  Loader2,
  AlertTriangle,
  Info,
  DollarSign,
  Globe,
  RefreshCw
} from 'lucide-react';

interface MarketIndexData {
  id: number;
  index_date: string;
  index_code: string;
  index_name: string;
  close_value: number;
}

interface ExchangeRateData {
  id: number;
  rate_date: string;
  usd_jpy: number;
  source: string;
}

export const IndicesPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [range, setRange] = useState<'1m' | '3m' | '1y' | '3y' | 'all'>('3m');
  const [activeTab, setActiveTab] = useState<'N225' | 'GSPC'>('N225');
  const [isSyncing, setIsSyncing] = useState(false);

  // Notification Toast Hook
  const { notification, showNotification, clearNotification } = useNotification();

  const handleSync = async () => {
    setIsSyncing(true);
    try {
      await client.post('rates/fetch');
      await client.post('indices/fetch');
      
      // Invalidate target queries
      queryClient.invalidateQueries({ queryKey: ['rates'] });
      queryClient.invalidateQueries({ queryKey: ['indices'] });
      queryClient.invalidateQueries({ queryKey: ['holdings'] });
      queryClient.invalidateQueries({ queryKey: ['portfolio-summary'] });
      
      showNotification('success', '為替・指標データを同期しました。');
    } catch (e) {
      console.error(e);
      showNotification('error', '為替・指標データの同期に失敗しました。');
    } finally {
      setIsSyncing(false);
    }
  };

  // Fetch queries
  const { data: indices = [], isLoading: isIndicesLoading, error: indicesError } = useQuery<MarketIndexData[]>({
    queryKey: ['indices'],
    queryFn: () => client.get<MarketIndexData[]>('indices'),
  });

  const { data: rates = [], isLoading: isRatesLoading, error: ratesError } = useQuery<ExchangeRateData[]>({
    queryKey: ['rates'],
    queryFn: () => client.get<ExchangeRateData[]>('rates'),
  });

  const isLoading = isIndicesLoading || isRatesLoading;
  const isError = indicesError || ratesError;

  // Filter logic
  const filterByRange = (dateStr: string) => {
    if (range === 'all') return true;
    const limitDate = new Date();
    if (range === '1m') {
      limitDate.setMonth(limitDate.getMonth() - 1);
    } else if (range === '3m') {
      limitDate.setMonth(limitDate.getMonth() - 3);
    } else if (range === '1y') {
      limitDate.setFullYear(limitDate.getFullYear() - 1);
    } else if (range === '3y') {
      limitDate.setFullYear(limitDate.getFullYear() - 3);
    }
    return new Date(dateStr) >= limitDate;
  };

  // Sort ascending by date
  const sortedIndices = [...indices].sort((a, b) => new Date(a.index_date).getTime() - new Date(b.index_date).getTime());
  const sortedRates = [...rates].sort((a, b) => new Date(a.rate_date).getTime() - new Date(b.rate_date).getTime());

  // Filtered lists
  const filteredIndices = sortedIndices.filter(i => filterByRange(i.index_date));
  const filteredRates = sortedRates.filter(r => filterByRange(r.rate_date));

  // Extract latest and previous values for indicators
  const getLatestIndex = (code: string) => {
    const list = sortedIndices.filter(i => i.index_code === code);
    return list[list.length - 1];
  };

  const getPreviousIndex = (code: string) => {
    const list = sortedIndices.filter(i => i.index_code === code);
    return list.length > 1 ? list[list.length - 2] : null;
  };

  const latestN225 = getLatestIndex('^N225');
  const prevN225 = getPreviousIndex('^N225');

  const latestGSPC = getLatestIndex('^GSPC');
  const prevGSPC = getPreviousIndex('^GSPC');

  const latestRate = sortedRates[sortedRates.length - 1];
  const prevRate = sortedRates.length > 1 ? sortedRates[sortedRates.length - 2] : null;

  // Calculate changes
  const calculateChange = (latest: number | undefined, prev: number | undefined) => {
    if (latest === undefined || prev === undefined || prev === 0) return { diff: 0, pct: 0 };
    const diff = latest - prev;
    const pct = (diff / prev) * 100;
    return { diff, pct };
  };

  const n225Change = latestN225 && prevN225 ? calculateChange(Number(latestN225.close_value), Number(prevN225.close_value)) : { diff: 0, pct: 0 };
  const gspcChange = latestGSPC && prevGSPC ? calculateChange(Number(latestGSPC.close_value), Number(prevGSPC.close_value)) : { diff: 0, pct: 0 };
  const rateChange = latestRate && prevRate ? calculateChange(Number(latestRate.usd_jpy), Number(prevRate.usd_jpy)) : { diff: 0, pct: 0 };

  // Prepare chart data
  const n225ChartData = filteredIndices
    .filter(i => i.index_code === '^N225')
    .map(i => ({
      date: i.index_date,
      value: Number(i.close_value)
    }));

  const gspcChartData = filteredIndices
    .filter(i => i.index_code === '^GSPC')
    .map(i => ({
      date: i.index_date,
      value: Number(i.close_value)
    }));

  const ratesChartData = filteredRates.map(r => ({
    date: r.rate_date,
    value: Number(r.usd_jpy)
  }));

  const formatCurrency = (val: number, isJPY: boolean) => {
    if (isJPY) {
      return new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'JPY', maximumFractionDigits: 0 }).format(val);
    }
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }).format(val);
  };

  const renderIndicatorCard = (
    title: string,
    market: string,
    latestValue: number | undefined,
    change: { diff: number; pct: number },
    isJPY: boolean,
    icon: React.ReactNode
  ) => {
    const isUp = change.diff >= 0;
    return (
      <div className="glass-panel p-5 rounded-2xl flex flex-col justify-between hover-scale relative overflow-hidden group">
        <div className="absolute -right-6 -bottom-6 opacity-5 group-hover:scale-110 transition-transform duration-300">
          {icon}
        </div>
        <div className="space-y-2">
          <div className="flex justify-between items-center">
            <span className="text-sm font-semibold text-muted-foreground">{title}</span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
              {market}
            </span>
          </div>
          {latestValue !== undefined ? (
            <div className="space-y-1">
              <div className="text-2xl font-black font-mono tracking-tight text-foreground">
                {isJPY ? formatCurrency(latestValue, true) : latestValue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </div>
              <div className={`flex items-center gap-1 text-xs font-bold ${isUp ? 'text-emerald-500' : 'text-rose-500'}`}>
                {isUp ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                <span>
                  {isUp ? '+' : ''}
                  {change.diff.toLocaleString(undefined, { minimumFractionDigits: 2 })} ({isUp ? '+' : ''}
                  {change.pct.toFixed(2)}%)
                </span>
                <span className="text-[10px] text-muted-foreground font-normal ml-1">前日比</span>
              </div>
            </div>
          ) : (
            <span className="text-sm text-muted-foreground">データなし</span>
          )}
        </div>
      </div>
    );
  };

  if (isLoading) {
    return (
      <div className="min-h-[400px] flex flex-col items-center justify-center gap-3">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
        <span className="text-sm text-muted-foreground font-medium">指標と為替レートのデータをロード中...</span>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="glass-panel p-8 rounded-2xl text-center space-y-4 max-w-lg mx-auto mt-12 border border-rose-500/20 bg-rose-500/5">
        <AlertTriangle className="h-12 w-12 text-rose-500 mx-auto" />
        <h3 className="text-lg font-bold text-rose-500">データのロードに失敗しました</h3>
        <p className="text-sm text-muted-foreground">
          バックエンドサーバーが稼働しているか、また yfinance によるデータ取得が完了しているか確認してください。
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {notification && (
        <Toast
          message={notification.message}
          type={notification.type}
          onClose={clearNotification}
        />
      )}
      {/* Time Range Filter & Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground">主要市場指標・為替</h2>
          <p className="text-xs text-muted-foreground">世界の主要インデックスとUSD/JPYの為替レートの動きを可視化します。</p>
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
          {/* Sync Button */}
          <button
            onClick={handleSync}
            disabled={isSyncing}
            className="flex items-center justify-center gap-1.5 px-4 py-1.5 text-xs font-bold rounded-xl border border-border/40 bg-muted/20 hover:bg-muted/40 text-foreground transition-all cursor-pointer disabled:opacity-50"
          >
            {isSyncing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5 text-muted-foreground" />
            )}
            <span>同期</span>
          </button>

          <div className="flex bg-muted/40 p-1 rounded-xl border border-border/40 gap-1 w-full sm:w-auto">
            {[
              { label: '1か月', value: '1m' },
              { label: '3か月', value: '3m' },
              { label: '1年', value: '1y' },
              { label: '3年', value: '3y' },
              { label: '全期間', value: 'all' },
            ].map((t) => (
              <button
                key={t.value}
                onClick={() => setRange(t.value as '1m' | '3m' | '1y' | '3y' | 'all')}
                className={`flex-1 sm:flex-none px-4 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                  range === t.value
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/30'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {renderIndicatorCard(
          '日経平均株価 (Nikkei 225)',
          '日本 (JP)',
          latestN225 ? Number(latestN225.close_value) : undefined,
          n225Change,
          true,
          <Globe className="h-16 w-16 text-primary" />
        )}
        {renderIndicatorCard(
          'S&P 500 Index',
          '米国 (US)',
          latestGSPC ? Number(latestGSPC.close_value) : undefined,
          gspcChange,
          false,
          <Globe className="h-16 w-16 text-primary" />
        )}
        {renderIndicatorCard(
          'USD/JPY Exchange Rate',
          '為替 (FX)',
          latestRate ? Number(latestRate.usd_jpy) : undefined,
          rateChange,
          false,
          <DollarSign className="h-16 w-16 text-primary" />
        )}
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Market Index Chart */}
        <div className="glass-panel p-6 rounded-3xl space-y-4">
          <div className="flex justify-between items-center border-b border-border/30 pb-3">
            <div className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-primary animate-pulse" />
              <h3 className="font-bold text-lg text-foreground">株価指数推移</h3>
            </div>
            <div className="flex bg-muted/40 p-0.5 rounded-lg border border-border/40 text-xs">
              <button
                onClick={() => setActiveTab('N225')}
                className={`px-3 py-1 font-bold rounded-md transition-all cursor-pointer ${
                  activeTab === 'N225' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                日経平均
              </button>
              <button
                onClick={() => setActiveTab('GSPC')}
                className={`px-3 py-1 font-bold rounded-md transition-all cursor-pointer ${
                  activeTab === 'GSPC' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                S&P 500
              </button>
            </div>
          </div>

          <div className="h-[320px] w-full pt-2">
            {activeTab === 'N225' && n225ChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={n225ChartData}>
                  <defs>
                    <linearGradient id="n225Grad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.8}/>
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-border/20" vertical={false} />
                  <XAxis
                    dataKey="date"
                    stroke="currentColor"
                    className="text-[10px] text-muted-foreground"
                    dy={10}
                    tickLine={false}
                  />
                  <YAxis
                    stroke="currentColor"
                    className="text-[10px] text-muted-foreground"
                    dx={-10}
                    domain={['auto', 'auto']}
                    tickLine={false}
                    tickFormatter={(v) => `¥${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'rgba(23, 23, 23, 0.85)',
                      backdropFilter: 'blur(12px)',
                      borderColor: 'rgba(255, 255, 255, 0.1)',
                      borderRadius: '16px',
                      color: '#fff',
                    }}
                    labelStyle={{ fontSize: '11px', color: '#a3a3a3', fontWeight: 'bold' }}
                    itemStyle={{ fontSize: '13px', fontWeight: 'bold' }}
                    formatter={(value: unknown) => [`¥${Number(value).toLocaleString(undefined, { maximumFractionDigits: 0 })}`, '終値']}
                  />
                  <Line
                    type="monotone"
                    dataKey="value"
                    name="日経平均株価"
                    stroke="#3b82f6"
                    strokeWidth={3}
                    dot={false}
                    activeDot={{ r: 6, strokeWidth: 0 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : activeTab === 'GSPC' && gspcChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={gspcChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-border/20" vertical={false} />
                  <XAxis
                    dataKey="date"
                    stroke="currentColor"
                    className="text-[10px] text-muted-foreground"
                    dy={10}
                    tickLine={false}
                  />
                  <YAxis
                    stroke="currentColor"
                    className="text-[10px] text-muted-foreground"
                    dx={-10}
                    domain={['auto', 'auto']}
                    tickLine={false}
                    tickFormatter={(v) => v.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'rgba(23, 23, 23, 0.85)',
                      backdropFilter: 'blur(12px)',
                      borderColor: 'rgba(255, 255, 255, 0.1)',
                      borderRadius: '16px',
                      color: '#fff',
                    }}
                    labelStyle={{ fontSize: '11px', color: '#a3a3a3', fontWeight: 'bold' }}
                    itemStyle={{ fontSize: '13px', fontWeight: 'bold' }}
                    formatter={(value: unknown) => [Number(value).toLocaleString(undefined, { minimumFractionDigits: 2 }), '終値']}
                  />
                  <Line
                    type="monotone"
                    dataKey="value"
                    name="S&P 500"
                    stroke="#10b981"
                    strokeWidth={3}
                    dot={false}
                    activeDot={{ r: 6, strokeWidth: 0 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-muted-foreground text-sm">
                十分な期間の指標履歴がありません。
              </div>
            )}
          </div>
        </div>

        {/* Currency (USD/JPY) Chart */}
        <div className="glass-panel p-6 rounded-3xl space-y-4">
          <div className="flex justify-between items-center border-b border-border/30 pb-3">
            <div className="flex items-center gap-2">
              <DollarSign className="h-5 w-5 text-pink-500" />
              <h3 className="font-bold text-lg text-foreground">為替レート推移 (USD/JPY)</h3>
            </div>
            <span className="text-[10px] text-muted-foreground font-mono bg-pink-500/10 text-pink-500 border border-pink-500/20 px-2 py-0.5 rounded-lg font-bold">
              USDJPY=X
            </span>
          </div>

          <div className="h-[320px] w-full pt-2">
            {ratesChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={ratesChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-border/20" vertical={false} />
                  <XAxis
                    dataKey="date"
                    stroke="currentColor"
                    className="text-[10px] text-muted-foreground"
                    dy={10}
                    tickLine={false}
                  />
                  <YAxis
                    stroke="currentColor"
                    className="text-[10px] text-muted-foreground"
                    dx={-10}
                    domain={['auto', 'auto']}
                    tickLine={false}
                    tickFormatter={(v) => `¥${Number(v).toFixed(1)}`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'rgba(23, 23, 23, 0.85)',
                      backdropFilter: 'blur(12px)',
                      borderColor: 'rgba(255, 255, 255, 0.1)',
                      borderRadius: '16px',
                      color: '#fff',
                    }}
                    labelStyle={{ fontSize: '11px', color: '#a3a3a3', fontWeight: 'bold' }}
                    itemStyle={{ fontSize: '13px', fontWeight: 'bold' }}
                    formatter={(value: unknown) => [`¥${Number(value).toFixed(3)}`, '仲値']}
                  />
                  <Line
                    type="monotone"
                    dataKey="value"
                    name="USD/JPY"
                    stroke="#ec4899"
                    strokeWidth={3}
                    dot={false}
                    activeDot={{ r: 6, strokeWidth: 0 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-muted-foreground text-sm">
                十分な期間の為替履歴がありません。
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="glass-panel p-4 rounded-xl border border-blue-500/15 bg-blue-500/5 flex gap-3 text-xs text-muted-foreground items-start leading-relaxed">
        <Info className="h-5 w-5 text-blue-500 shrink-0 mt-0.5" />
        <div>
          <p className="font-bold text-foreground mb-0.5">指標・為替データの同期について</p>
          <p>
            これらの指標および為替レートデータは、yfinance (Yahoo Finance) から自動取得されます。
            最新の値に手動で更新したい場合は、<b>「環境設定」</b>画面にある手動バッチ起動トリガー（主要指標の取得 / 為替レートの取得）を起動してください。
          </p>
        </div>
      </div>
    </div>
  );
};
