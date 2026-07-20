import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { Percent, Loader2, AlertTriangle, Save } from 'lucide-react';

interface AppSetting {
  key: string;
  value: string;
  updated_at: string;
}

interface TaxSettingsProps {
  showNotification: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const TaxSettings: React.FC<TaxSettingsProps> = ({ showNotification }) => {
  const queryClient = useQueryClient();
  const [jpDividendTax, setJpDividendTax] = useState('20.315');
  const [usWithholdingTax, setUsWithholdingTax] = useState('10.0');
  const [jpCapitalGainsTax, setJpCapitalGainsTax] = useState('20.315');

  // Query to fetch settings
  const { data: settings = [], isLoading, error } = useQuery<AppSetting[]>({
    queryKey: ['settings'],
    queryFn: () => client.get<AppSetting[]>('settings'),
  });

  // Load settings into form states
  useEffect(() => {
    if (settings && settings.length > 0) {
      settings.forEach((setting) => {
        const valueNum = parseFloat(setting.value);
        if (!isNaN(valueNum)) {
          const percentageValue = (valueNum * 100).toString();
          if (setting.key === 'jp_dividend_tax_rate') {
            setJpDividendTax(percentageValue);
          } else if (setting.key === 'us_withholding_tax_rate') {
            setUsWithholdingTax(percentageValue);
          } else if (setting.key === 'jp_capital_gains_tax_rate') {
            setJpCapitalGainsTax(percentageValue);
          }
        }
      });
    }
  }, [settings]);

  // Mutation to update settings
  const updateSettingsMutation = useMutation({
    mutationFn: (settingsDict: Record<string, string>) =>
      client.put<{ status: string; message: string }>('settings', settingsDict),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      showNotification('success', '税率設定を保存しました。');
    },
    onError: (err: Error) => {
      showNotification('error', err?.message || '設定の保存に失敗しました。');
    },
  });

  const handleSaveTaxRates = (e: React.FormEvent) => {
    e.preventDefault();

    const jpDiv = parseFloat(jpDividendTax);
    const usWithholding = parseFloat(usWithholdingTax);
    const jpGains = parseFloat(jpCapitalGainsTax);

    if (
      isNaN(jpDiv) || jpDiv < 0 || jpDiv > 100 ||
      isNaN(usWithholding) || usWithholding < 0 || usWithholding > 100 ||
      isNaN(jpGains) || jpGains < 0 || jpGains > 100
    ) {
      showNotification('error', '税率は 0% から 100% の間で入力してください。');
      return;
    }

    const payload = {
      jp_dividend_tax_rate: (jpDiv / 100).toString(),
      us_withholding_tax_rate: (usWithholding / 100).toString(),
      jp_capital_gains_tax_rate: (jpGains / 100).toString(),
    };

    updateSettingsMutation.mutate(payload);
  };

  return (
    <div className="glass-panel p-6 rounded-2xl md:col-span-2 space-y-4">
      <div className="flex items-center gap-2 border-b border-border/30 pb-3">
        <Percent className="h-5 w-5 text-primary" />
        <h2 className="text-xl font-semibold">税率設定</h2>
      </div>

      {isLoading ? (
        <div className="py-12 flex flex-col items-center justify-center gap-2 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
          <span>設定データをロード中...</span>
        </div>
      ) : error ? (
        <div className="py-12 flex flex-col items-center justify-center gap-2 text-rose-500">
          <AlertTriangle className="h-6 w-6" />
          <span>設定のロードに失敗しました。デフォルト値を使用します。</span>
        </div>
      ) : (
        <form onSubmit={handleSaveTaxRates} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* Domestic Dividend Tax Rate */}
            <div className="space-y-2">
              <label className="text-sm font-bold text-foreground block">
                国内配当 日本税率 (%)
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.001"
                  required
                  placeholder="20.315"
                  value={jpDividendTax}
                  onChange={(e) => setJpDividendTax(e.target.value)}
                  className="w-full pl-3 pr-10 py-2.5 bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono text-sm"
                />
                <div className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground">
                  %
                </div>
              </div>
              <span className="text-[11px] text-muted-foreground leading-normal block">
                国内銘柄の配当課税。標準は20.315%（所得税15.315%＋住民税5%）。
              </span>
            </div>

            {/* US Withholding Tax Rate */}
            <div className="space-y-2">
              <label className="text-sm font-bold text-foreground block">
                米国配当 源泉徴収税率 (%)
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.001"
                  required
                  placeholder="10.0"
                  value={usWithholdingTax}
                  onChange={(e) => setUsWithholdingTax(e.target.value)}
                  className="w-full pl-3 pr-10 py-2.5 bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono text-sm"
                />
                <div className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground">
                  %
                </div>
              </div>
              <span className="text-[11px] text-muted-foreground leading-normal block">
                米国株・ETF配当への現地源泉徴収税率。租税条約により原則10%。
              </span>
            </div>

            {/* Capital Gains Tax Rate */}
            <div className="space-y-2">
              <label className="text-sm font-bold text-foreground block">
                売却益 税率 (%)
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.001"
                  required
                  placeholder="20.315"
                  value={jpCapitalGainsTax}
                  onChange={(e) => setJpCapitalGainsTax(e.target.value)}
                  className="w-full pl-3 pr-10 py-2.5 bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono text-sm"
                />
                <div className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground">
                  %
                </div>
              </div>
              <span className="text-[11px] text-muted-foreground leading-normal block">
                譲渡益（キャピタルゲイン）にかかる国内税率。標準は20.315%。
              </span>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={updateSettingsMutation.isPending}
              className="flex items-center gap-2 px-5 py-2.5 text-sm font-bold gradient-bg text-white rounded-xl hover:opacity-95 shadow-md shadow-primary/10 transition-all cursor-pointer disabled:opacity-50"
            >
              {updateSettingsMutation.isPending ? (
                <Loader2 className="h-4.5 w-4.5 animate-spin" />
              ) : (
                <Save className="h-4.5 w-4.5" />
              )}
              <span>税率設定を保存</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
