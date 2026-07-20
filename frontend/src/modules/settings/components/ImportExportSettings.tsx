import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { FileText, Upload, Loader2, Database, Download, Check, AlertTriangle, X } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';

interface ImportExportSettingsProps {
  showNotification: (type: 'success' | 'error' | 'info', message: string) => void;
}

interface PricePreviewRow {
  row_num: number;
  symbol: string;
  name: string;
  date: string;
  close_price: number;
}

interface PricePreviewError {
  row: number;
  message: string;
}

interface PricePreviewData {
  valid_rows: PricePreviewRow[];
  errors: PricePreviewError[];
  overwrites: PricePreviewRow[];
}

interface SqliteValidationData {
  valid: boolean;
  message: string;
}

export const ImportExportSettings: React.FC<ImportExportSettingsProps> = ({ showNotification }) => {
  const queryClient = useQueryClient();

  // Confirm states
  const [isRestoreConfirmOpen, setIsRestoreConfirmOpen] = useState(false);

  // CSV Price Import states
  const [priceFile, setPriceFile] = useState<File | null>(null);
  const [pricePreview, setPricePreview] = useState<PricePreviewData | null>(null);
  const [allowOverwrites, setAllowOverwrites] = useState(true);
  const [isPriceUploading, setIsPriceUploading] = useState(false);
  const [isPriceModalOpen, setIsPriceModalOpen] = useState(false);

  // SQLite Restore states
  const [sqliteFile, setSqliteFile] = useState<File | null>(null);
  const [sqliteValidation, setSqliteValidation] = useState<SqliteValidationData | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);

  // CSV Price Export states
  const [exportDate, setExportDate] = useState<string>(() => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const date = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${date}`;
  });
  const [isExporting, setIsExporting] = useState(false);

  React.useEffect(() => {
    if (!isPriceModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsPriceModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPriceModalOpen]);

  // CSV Price Import Handlers
  const handlePriceFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setPriceFile(e.target.files[0]);
      setPricePreview(null);
    }
  };

  const handlePreviewPrices = async () => {
    if (!priceFile) return;
    setIsPriceUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', priceFile);

      const resData = await client.postForm<PricePreviewData>('prices/import/preview', formData);
      setPricePreview(resData);
      setIsPriceModalOpen(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'インポートプレビューの生成に失敗しました。';
      showNotification('error', message);
    } finally {
      setIsPriceUploading(false);
    }
  };

  const handleConfirmPriceImport = async () => {
    if (!pricePreview) return;
    setIsPriceUploading(true);
    try {
      const finalRows = allowOverwrites 
        ? [...pricePreview.valid_rows, ...pricePreview.overwrites]
        : pricePreview.valid_rows;

      if (finalRows.length === 0) {
        showNotification('error', 'インポート対象のデータ行がありません。');
        return;
      }

      const res = await client.post<{ status: string; imported_count: number }>('prices/import/confirm', finalRows);
      showNotification('success', `${res.imported_count} 件の価格データをインポートしました。`);
      
      // Reset state
      setPriceFile(null);
      setPricePreview(null);
      setIsPriceModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['holdings'] });
    } catch (err) {
      const message = err instanceof Error ? err.message : '価格データの確定インポートに失敗しました。';
      showNotification('error', message);
    } finally {
      setIsPriceUploading(false);
    }
  };

  // CSV Price Export Handlers
  const handleExportPrices = async () => {
    if (!exportDate) return;
    setIsExporting(true);
    try {
      const blob = await client.get<Blob>(`export/prices?target_date=${exportDate}`);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `prices_${exportDate}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showNotification('success', `${exportDate} 基準の価格データをエクスポートしました。`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'エクスポートに失敗しました。';
      showNotification('error', message);
    } finally {
      setIsExporting(false);
    }
  };

  // SQLite Backup/Restore Handlers
  const handleDownloadSQLite = async () => {
    try {
      const blob = await client.get<Blob>('export/sqlite');
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `asset_navigator_backup_${new Date().toISOString().split('T')[0]}.sqlite`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showNotification('success', 'SQLiteバックアップファイルのダウンロードを開始しました。');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'バックアップファイルのダウンロードに失敗しました。';
      showNotification('error', message);
    }
  };

  const handleDownloadCSVZip = async () => {
    try {
      const blob = await client.get<Blob>('export/csv');
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `asset_navigator_csvs_${new Date().toISOString().split('T')[0]}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showNotification('success', '全テーブルCSV (ZIP) のダウンロードを開始しました。');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'エクスポートに失敗しました。';
      showNotification('error', message);
    }
  };

  const handleSqliteFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setSqliteFile(file);
      setSqliteValidation(null);
      setIsRestoring(true);

      try {
        const formData = new FormData();
        formData.append('file', file);
        
        const data = await client.postForm<SqliteValidationData>('import/sqlite/validate', formData);
        setSqliteValidation(data);
        if (data.valid) {
          showNotification('success', 'バックアップファイルの検証に成功しました。復元が可能です。');
        } else {
          showNotification('error', `検証エラー: ${data.message}`);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : '検証中にエラーが発生しました。';
        showNotification('error', message);
      } finally {
        setIsRestoring(false);
      }
    }
  };

  const handleRestoreSQLite = async () => {
    setIsRestoring(true);
    try {
      const formData = new FormData();
      formData.append('file', sqliteFile!);

      const data = await client.postForm<{ message?: string }>('import/sqlite/restore', formData);
      showNotification('success', data.message || 'データベースを復元しました。');
      
      // Clear file inputs
      setSqliteFile(null);
      setSqliteValidation(null);

      // Refresh database cache
      queryClient.invalidateQueries();
    } catch (err) {
      const message = err instanceof Error ? err.message : '復元処理に失敗しました。';
      showNotification('error', message);
    } finally {
      setIsRestoring(false);
    }
  };

  return (
    <>
      <ConfirmDialog
        isOpen={isRestoreConfirmOpen}
        title="データベースの復元"
        message="本当に復元を実行しますか？&#10;現在のデータベースデータはすべて上書きされ、直前の状態が自動バックアップされます。"
        type="danger"
        confirmText="復元を実行"
        onConfirm={handleRestoreSQLite}
        onCancel={() => setIsRestoreConfirmOpen(false)}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* CSV Import */}
        <div className="glass-panel p-6 rounded-2xl space-y-4">
          <div className="flex items-center gap-2 border-b border-border/30 pb-3">
            <FileText className="h-5 w-5 text-primary" />
            <h3 className="font-semibold text-lg">価格データ CSVインポート</h3>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            投資信託・債券・個別株などの価格ヒストリーデータをCSV形式で一括インポートします。<br />
            ※ ヘッダー行には <code className="bg-muted px-1.5 py-0.5 rounded font-mono text-[10px]">date,symbol,close_price</code> を指定してください。
          </p>

          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <input
                type="file"
                accept=".csv"
                id="price-csv-input"
                onChange={handlePriceFileChange}
                className="hidden"
              />
              <label
                htmlFor="price-csv-input"
                className="flex items-center gap-2 px-4 py-2.5 text-xs font-bold bg-muted/60 hover:bg-muted text-foreground rounded-xl border border-border/60 transition-all cursor-pointer"
              >
                <Upload className="h-4 w-4" />
                <span>CSVファイルを選択</span>
              </label>
              <span className="text-xs text-muted-foreground font-mono truncate max-w-[200px]">
                {priceFile ? priceFile.name : 'ファイルが選択されていません'}
              </span>
            </div>

            <button
              onClick={handlePreviewPrices}
              disabled={!priceFile || isPriceUploading}
              className="w-full flex items-center justify-center gap-2 py-2.5 text-xs font-bold bg-primary text-primary-foreground rounded-xl hover:opacity-90 transition-all cursor-pointer disabled:opacity-50"
            >
              {isPriceUploading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileText className="h-4 w-4" />
              )}
              <span>インポートプレビューを表示</span>
            </button>
          </div>
        </div>

        {/* CSV Export */}
        <div className="glass-panel p-6 rounded-2xl space-y-4">
          <div className="flex items-center gap-2 border-b border-border/30 pb-3">
            <Download className="h-5 w-5 text-primary" />
            <h3 className="font-semibold text-lg">価格データ エクスポート</h3>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            指定した基準日における全ての資産の最新価格データをCSV形式でエクスポートします。
          </p>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">基準日</label>
              <input
                type="date"
                value={exportDate}
                onChange={e => setExportDate(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 text-foreground"
              />
            </div>

            <button
              onClick={handleExportPrices}
              disabled={!exportDate || isExporting}
              className="w-full flex items-center justify-center gap-2 py-2.5 text-xs font-bold bg-primary text-primary-foreground rounded-xl hover:opacity-90 transition-all cursor-pointer disabled:opacity-50"
            >
              {isExporting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>CSVエクスポート</span>
            </button>
          </div>
        </div>

        {/* Database Backup & Restore */}
        <div className="glass-panel p-6 rounded-2xl space-y-4">
          <div className="flex items-center gap-2 border-b border-border/30 pb-3">
            <Database className="h-5 w-5 text-primary" />
            <h3 className="font-semibold text-lg">SQLite バックアップと復元</h3>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            データベース(SQLite)ファイルを直接エクスポート、またはアップロードして以前のバックアップからリストアを行います。
          </p>

          <div className="grid grid-cols-2 gap-3 pb-2">
            <button
              onClick={handleDownloadSQLite}
              className="flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-bold bg-muted/60 hover:bg-muted text-foreground rounded-xl border border-border/60 transition-all cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>DBダウンロード</span>
            </button>
            <button
              onClick={handleDownloadCSVZip}
              className="flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-bold bg-muted/60 hover:bg-muted text-foreground rounded-xl border border-border/60 transition-all cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>CSV一括(ZIP)</span>
            </button>
          </div>

          <div className="border-t border-border/20 pt-4 space-y-3">
            <label className="text-xs font-bold text-foreground block">
              バックアップからDB復元 (.sqlite)
            </label>
            <div className="flex items-center gap-3">
              <input
                type="file"
                accept=".sqlite,.db"
                id="sqlite-restore-input"
                onChange={handleSqliteFileChange}
                className="hidden"
                disabled={isRestoring}
              />
              <label
                htmlFor="sqlite-restore-input"
                className="flex items-center gap-2 px-4 py-2.5 text-xs font-bold bg-muted/60 hover:bg-muted text-foreground rounded-xl border border-border/60 transition-all cursor-pointer disabled:opacity-50"
              >
                {isRestoring ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                <span>SQLiteを選択</span>
              </label>
              <span className="text-xs text-muted-foreground font-mono truncate max-w-[200px]">
                {sqliteFile ? sqliteFile.name : 'ファイルが選択されていません'}
              </span>
            </div>

            {sqliteValidation && (
              <div className={`p-3 rounded-xl border text-xs leading-relaxed ${
                sqliteValidation.valid 
                  ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' 
                  : 'bg-rose-500/10 border-rose-500/20 text-rose-400'
              }`}>
                <div className="font-bold flex items-center gap-1.5 mb-0.5">
                  {sqliteValidation.valid ? <Check className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                  <span>{sqliteValidation.valid ? 'スキーマ検証成功' : '検証エラー'}</span>
                </div>
                <p>{sqliteValidation.message}</p>
                
                {sqliteValidation.valid && (
                  <button
                    onClick={() => setIsRestoreConfirmOpen(true)}
                    className="mt-2.5 w-full py-1.5 text-xs font-black bg-rose-500 text-white rounded-lg hover:bg-rose-600 transition-all cursor-pointer shadow-md shadow-rose-500/10"
                  >
                    復元を実行する (上書き)
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* CSV Price Preview Modal */}
      {isPriceModalOpen && pricePreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in" role="dialog" aria-modal="true">
          <div className="glass-panel w-full max-w-2xl rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh] border border-border/40 animate-slide-in">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-border/30">
              <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
                <FileText className="h-5 w-5 text-primary" />
                <span>価格CSV インポートプレビュー</span>
              </h3>
              <button
                onClick={() => setIsPriceModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-all cursor-pointer"
                aria-label="閉じる"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="flex-1 p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl text-center">
                  <div className="text-2xl font-black font-mono">{pricePreview.valid_rows.length}</div>
                  <div className="text-[10px] font-bold">新規取り込み行</div>
                </div>
                <div className="p-3.5 bg-amber-500/10 border border-amber-500/20 text-amber-400 rounded-xl text-center">
                  <div className="text-2xl font-black font-mono">{pricePreview.overwrites.length}</div>
                  <div className="text-[10px] font-bold">重複上書き行</div>
                </div>
                <div className="p-3.5 bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-xl text-center">
                  <div className="text-2xl font-black font-mono">{pricePreview.errors.length}</div>
                  <div className="text-[10px] font-bold">エラー行 (スキップ)</div>
                </div>
              </div>

              {pricePreview.overwrites.length > 0 && (
                <label className="flex items-center gap-2.5 p-3.5 bg-amber-500/5 border border-amber-500/10 rounded-xl cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowOverwrites}
                    onChange={(e) => setAllowOverwrites(e.target.checked)}
                    className="h-4.5 w-4.5 rounded border-border text-primary focus:ring-primary/30 cursor-pointer"
                  />
                  <span className="text-xs font-semibold text-foreground leading-snug">
                    既存の価格データと日付が重複する行を上書きする
                  </span>
                </label>
              )}

              {/* Errors Section */}
              {pricePreview.errors.length > 0 && (
                <div className="space-y-2">
                  <span className="text-xs font-bold text-rose-500 block">エラーログ</span>
                  <div className="bg-rose-500/5 border border-rose-500/15 rounded-xl p-3 max-h-[150px] overflow-y-auto space-y-1 font-mono text-[10px] text-rose-400">
                    {pricePreview.errors.map((err, idx) => (
                      <div key={`err-${idx}`} className="flex gap-2">
                        <span className="font-bold opacity-60">行 {err.row}:</span>
                        <span>{err.message}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Sample Data Table */}
              <div className="space-y-2">
                <span className="text-xs font-bold text-foreground block">取り込みデータサンプル (上位5件)</span>
                <div className="border border-border/30 rounded-xl overflow-hidden">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-muted/40 font-bold border-b border-border/30">
                      <tr>
                        <th className="px-4 py-2">行</th>
                        <th className="px-4 py-2">コード</th>
                        <th className="px-4 py-2">銘柄名</th>
                        <th className="px-4 py-2">日付</th>
                        <th className="px-4 py-2 text-right">終値</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...pricePreview.valid_rows, ...pricePreview.overwrites].slice(0, 5).map((row, idx) => (
                        <tr key={`sample-${idx}`} className="border-b border-border/20 last:border-0 hover:bg-muted/10 font-mono">
                          <td className="px-4 py-2 text-muted-foreground">{row.row_num}</td>
                          <td className="px-4 py-2 font-bold">{row.symbol}</td>
                          <td className="px-4 py-2 font-sans text-foreground truncate max-w-[120px]">{row.name}</td>
                          <td className="px-4 py-2 text-muted-foreground">{row.date}</td>
                          <td className="px-4 py-2 text-right text-foreground font-bold">
                            {row.close_price.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex justify-end gap-3 px-6 py-4 bg-muted/20 border-t border-border/30">
              <button
                onClick={() => setIsPriceModalOpen(false)}
                className="px-5 py-2.5 text-xs font-bold bg-muted hover:bg-muted/80 text-foreground rounded-xl transition-all cursor-pointer"
              >
                キャンセル
              </button>
              <button
                onClick={handleConfirmPriceImport}
                disabled={isPriceUploading}
                className="flex items-center gap-2 px-5 py-2.5 text-xs font-bold gradient-bg text-white rounded-xl hover:opacity-95 shadow-md shadow-primary/10 transition-all cursor-pointer"
              >
                {isPriceUploading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>確定インポート</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
