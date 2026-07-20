import React, { useEffect, useState, useRef } from 'react';
import { client } from '@/api/client';
import { Loader2, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';

interface FetchStatusProps {
  securityId: number;
  isActive: boolean;
  assetClass: string;
}

export const FetchStatus: React.FC<FetchStatusProps> = ({ securityId, isActive, assetClass }) => {
  const [status, setStatus] = useState<'loading' | 'idle' | 'fetching' | 'completed' | 'failed'>('loading');
  const [latestDate, setLatestDate] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    let initialTimer: ReturnType<typeof setTimeout> | null = null;

    // Check initial fetch status on mount
    const checkInitialStatus = async () => {
      try {
        const res = await client.get<{ status: 'completed' | 'pending'; latest_date: string | null }>(`securities/${securityId}/fetch-status`);
        if (!active) return;
        if (res.status === 'completed') {
          setStatus('completed');
          setLatestDate(res.latest_date);
        } else {
          setStatus('idle'); // No price data -> Show Fetch button
        }
      } catch {
        if (active) setStatus('failed');
      }
    };

    // Stagger initial check to prevent request spike
    initialTimer = setTimeout(() => {
      checkInitialStatus();
    }, Math.random() * 800);

    return () => {
      active = false;
      if (initialTimer) clearTimeout(initialTimer);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [securityId]);

  const handleFetch = async (force: boolean = false) => {
    if (!isActive) return;
    setStatus('fetching');
    try {
      // Trigger the background price fetch for this security
      await client.post(`securities/${securityId}/fetch?force=${force}`);

      let attempts = 0;
      const maxAttempts = 15; // Poll up to 45 seconds (15 * 3s)

      const poll = async () => {
        try {
          const res = await client.get<{ status: 'completed' | 'pending'; latest_date: string | null }>(`securities/${securityId}/fetch-status`);
          if (res.status === 'completed') {
            setStatus('completed');
            setLatestDate(res.latest_date);
          } else {
            attempts++;
            if (attempts >= maxAttempts) {
              setStatus('failed');
            } else {
              timerRef.current = setTimeout(poll, 3000);
            }
          }
        } catch {
          setStatus('failed');
        }
      };

      timerRef.current = setTimeout(poll, 3000);
    } catch {
      setStatus('failed');
    }
  };

  if (status === 'loading') {
    return (
      <span className="inline-flex items-center gap-1 text-muted-foreground animate-pulse-subtle">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span className="text-xs">確認中...</span>
      </span>
    );
  }

  if (status === 'completed') {
    return (
      <div className="inline-flex items-center gap-1.5">
        <span className="inline-flex items-center gap-1 text-emerald-500 font-medium font-mono text-xs">
          <CheckCircle2 className="h-4 w-4 stroke-[2.5]" />
          <span>{latestDate || '完了'}</span>
        </span>
        {assetClass === 'stock' && (
          <button
            onClick={() => handleFetch(true)}
            className="p-0.5 hover:bg-muted rounded text-muted-foreground hover:text-primary transition-all cursor-pointer"
            title="Yahoo Financeから再取得"
          >
            <RefreshCw className="h-3 w-3" />
          </button>
        )}
      </div>
    );
  }

  if (status === 'idle') {
    if (assetClass !== 'stock') {
      return <span className="text-muted-foreground">-</span>;
    }
    return (
      <button
        onClick={() => handleFetch(false)}
        disabled={!isActive}
        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-lg transition-colors cursor-pointer shadow-sm disabled:bg-muted/80 disabled:text-muted-foreground disabled:cursor-not-allowed disabled:shadow-none"
        title={!isActive ? '無効な銘柄のため取得できません' : undefined}
      >
        <span>取得</span>
      </button>
    );
  }

  if (status === 'failed') {
    if (assetClass !== 'stock') {
      return <span className="text-muted-foreground">-</span>;
    }
    return (
      <div className="inline-flex items-center gap-1.5">
        <span className="inline-flex items-center gap-1 text-rose-500 font-medium">
          <AlertCircle className="h-4 w-4" />
          <span>失敗</span>
        </span>
        <button
          onClick={() => handleFetch(true)}
          className="p-0.5 hover:bg-muted rounded text-muted-foreground hover:text-rose-500 transition-all cursor-pointer"
          title="再取得をリクエスト"
        >
          <RefreshCw className="h-3 w-3" />
        </button>
      </div>
    );
  }

  // fetching status
  return (
    <span className="inline-flex items-center gap-1 text-amber-500 font-medium animate-pulse-subtle">
      <Loader2 className="h-4 w-4 animate-spin" />
      <span>更新中</span>
    </span>
  );
};
