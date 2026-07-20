import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { useStore } from '@/store/useStore';
import { Key, Calendar, Loader2, Play } from 'lucide-react';

interface SystemSettingsProps {
  showNotification: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const SystemSettings: React.FC<SystemSettingsProps> = () => {
  const { apiKey, setApiKey } = useStore();

  return (
    <div className="glass-panel p-6 rounded-2xl space-y-4 h-full">
      <div className="flex items-center gap-2 border-b border-border/30 pb-3">
        <Key className="h-5 w-5 text-primary" />
        <h3 className="font-semibold text-lg text-foreground">API キー設定</h3>
      </div>
      <div className="space-y-4">
        <p className="text-xs text-muted-foreground leading-relaxed">
          バックエンドの認証（APP_API_KEY）が有効な場合、ここにAPIキーを入力してください。
        </p>
        <div className="space-y-2">
          <input
            type="password"
            placeholder="API キーを入力"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            className="w-full px-3 py-2 bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono text-sm"
          />
          <span className="text-[11px] text-muted-foreground leading-normal block">
            ※ 入力されたキーはブラウザのセッション（sessionStorage）に保存されます。
          </span>
        </div>
      </div>
    </div>
  );
};

export const BatchSettings: React.FC<SystemSettingsProps> = ({ showNotification }) => {
  const queryClient = useQueryClient();
  const { apiKey } = useStore();

  const [runningBatch, setRunningBatch] = useState<string | null>(null);
  const [priceFetchProgress, setPriceFetchProgress] = useState<{ current: number; total: number; symbol: string } | null>(null);

  const getYesterdayString = () => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}/${month}/${day}`;
  };

  // Run Price Fetch Batch with streaming progress
  const handleRunPriceFetchBatch = async () => {
    const batchType = '株価データ取得';
    setRunningBatch(batchType);
    setPriceFetchProgress(null);
    try {
      const headers: Record<string, string> = {};
      if (apiKey) {
        headers['X-API-Key'] = apiKey;
      }
      const response = await fetch('/api/prices/fetch', {
        method: 'POST',
        headers,
      });

      if (!response.ok) {
        throw new Error('株価一括取得のリクエストに失敗しました。');
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error('レスポンスの読み込みに失敗しました。');
      }

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.trim() === '') continue;
          try {
            const progress = JSON.parse(line);
            setPriceFetchProgress(progress);
          } catch (e) {
            console.error('Failed to parse progress line:', line, e);
          }
        }
      }

      if (buffer.trim() !== '') {
        try {
          const progress = JSON.parse(buffer);
          setPriceFetchProgress(progress);
        } catch (e) {
          console.error('Failed to parse final progress buffer:', buffer, e);
        }
      }

      showNotification('success', 'すべての株価一括取得が完了しました。');
      queryClient.invalidateQueries({ queryKey: ['holdings'] });
      queryClient.invalidateQueries({ queryKey: ['portfolio-summary'] });
    } catch (err) {
      const message = err instanceof Error ? err.message : '株価一括取得に失敗しました。';
      showNotification('error', message);
    } finally {
      setRunningBatch(null);
      setPriceFetchProgress(null);
    }
  };

  // Run Manual Batch Handler
  const handleRunBatch = async (batchType: string, endpoint: string) => {
    setRunningBatch(batchType);
    try {
      const res = await client.post<{ status: string; message?: string }>(endpoint);
      showNotification('success', res.message || `${batchType}のバッチ処理を実行しました。`);
      
      // Invalidate target queries
      if (endpoint.includes('prices') || endpoint.includes('rates')) {
        queryClient.invalidateQueries({ queryKey: ['holdings'] });
        queryClient.invalidateQueries({ queryKey: ['portfolio-summary'] });
      }
      if (endpoint.includes('indices')) {
        queryClient.invalidateQueries({ queryKey: ['indices'] });
      }
      if (endpoint.includes('rates')) {
        queryClient.invalidateQueries({ queryKey: ['rates'] });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : `${batchType}のバッチ処理に失敗しました。`;
      showNotification('error', message);
    } finally {
      setRunningBatch(null);
    }
  };

  return (
    <div className="glass-panel p-6 rounded-2xl space-y-4">
      <div className="flex items-center justify-between border-b border-border/30 pb-3 flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <Calendar className="h-5 w-5 text-primary" />
          <h3 className="font-semibold text-lg text-foreground">価格・指標バッチ手動実行</h3>
        </div>
        <div className="text-xs text-muted-foreground flex items-center gap-1.5 bg-muted/30 px-3 py-1.5 rounded-lg border border-border/30">
          <span className="font-medium text-foreground/80">取得終了日 (前日):</span>
          <span className="font-mono text-primary font-bold">{getYesterdayString()}</span>
        </div>
      </div>
      
      <div className="space-y-4">

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
          <button
            onClick={handleRunPriceFetchBatch}
            disabled={runningBatch !== null}
            className="flex flex-col items-center justify-center gap-1.5 px-4 py-4 text-xs font-bold bg-muted/40 hover:bg-muted text-foreground border border-border/40 rounded-xl transition-all cursor-pointer disabled:opacity-50 w-full min-h-[70px]"
          >
            <div className="flex items-center justify-center gap-2 w-full">
              <span>株価一括取得</span>
              {runningBatch === '株価データ取得' ? (
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
              ) : (
                <Play className="h-3.5 w-3.5 text-muted-foreground" />
              )}
            </div>
            {runningBatch === '株価データ取得' && priceFetchProgress && (
              <span className="text-[10px] text-muted-foreground font-normal font-mono">
                {priceFetchProgress.current} / {priceFetchProgress.total} ({priceFetchProgress.symbol})
              </span>
            )}
          </button>

          <button
            onClick={() => handleRunBatch('為替レート取得', '/api/rates/fetch')}
            disabled={runningBatch !== null}
            className="flex items-center justify-center gap-2 px-4 py-4 text-xs font-bold bg-muted/40 hover:bg-muted text-foreground border border-border/40 rounded-xl transition-all cursor-pointer disabled:opacity-50 min-h-[70px]"
          >
            <span>為替レート取得</span>
            {runningBatch === '為替レート取得' ? (
              <Loader2 className="h-4 w-4 animate-spin text-pink-500" />
            ) : (
              <Play className="h-3.5 w-3.5 text-muted-foreground" />
            )}
          </button>

          <button
            onClick={() => handleRunBatch('主要指標取得', '/api/indices/fetch')}
            disabled={runningBatch !== null}
            className="flex items-center justify-center gap-2 px-4 py-4 text-xs font-bold bg-muted/40 hover:bg-muted text-foreground border border-border/40 rounded-xl transition-all cursor-pointer disabled:opacity-50 min-h-[70px]"
          >
            <span>主要指標取得</span>
            {runningBatch === '主要指標取得' ? (
              <Loader2 className="h-4 w-4 animate-spin text-blue-500" />
            ) : (
              <Play className="h-3.5 w-3.5 text-muted-foreground" />
            )}
          </button>

          <button
            onClick={() => handleRunBatch('アロケーション履歴作成', '/api/allocation/snapshot')}
            disabled={runningBatch !== null}
            className="flex items-center justify-center gap-2 px-4 py-4 text-xs font-bold bg-muted/40 hover:bg-muted text-foreground border border-border/40 rounded-xl transition-all cursor-pointer disabled:opacity-50 min-h-[70px]"
          >
            <span>アロケーション履歴</span>
            {runningBatch === 'アロケーション履歴作成' ? (
              <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
            ) : (
              <Play className="h-3.5 w-3.5 text-muted-foreground" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
