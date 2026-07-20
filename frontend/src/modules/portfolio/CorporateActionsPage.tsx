import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { Link } from 'react-router-dom';
import { useNotification } from '@/hooks/useNotification';
import { Toast } from '@/components/Toast';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { downloadBlobAsCsv } from '@/utils/csv';
import {
  GitMerge,
  Plus,
  Download,
  Loader2,
  X,
  Check,
  AlertTriangle,
  Search,
  BookOpen,
  Calendar,
  ArrowRight
} from 'lucide-react';

interface Security {
  id: number;
  symbol: string;
  name: string;
  asset_class: string;
  currency: string;
}

interface CorporateAction {
  id: number;
  security_id: number;
  action_date: string;
  action_type: 'split' | 'reverse_split' | 'transfer' | 'delisting';
  ratio: number | null;
  new_security_id: number | null;
  status: 'pending' | 'applied' | 'cancelled';
  applied_at: string | null;
  source: string;
  notes: string | null;
}

const ACTION_TYPE_LABELS: Record<string, string> = {
  split: '株式分割',
  reverse_split: '株式併合',
  transfer: '株式移行',
  delisting: '上場廃止'
};

const ACTION_TYPE_BADGES: Record<string, string> = {
  split: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20',
  reverse_split: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20',
  transfer: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20',
  delisting: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
};

const STATUS_LABELS: Record<string, string> = {
  pending: '未適用 (待機中)',
  applied: '適用済み',
  cancelled: 'キャンセル'
};

const STATUS_BADGES: Record<string, string> = {
  pending: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20',
  applied: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20',
  cancelled: 'bg-muted text-muted-foreground border border-border/50'
};

export const CorporateActionsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'applied' | 'cancelled'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [searchQuery, setSearchQuery] = useState('');

  // Notification Banner Hook
  const { notification, showNotification, clearNotification } = useNotification();

  // Confirm states
  const [confirmApplyId, setConfirmApplyId] = useState<{ id: number, label: string } | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null);

  interface PaginatedResponse<T> {
    total: number;
    items: T[];
  }

  // Reset page when filter or search changes
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCurrentPage(1);
  }, [searchQuery, statusFilter]);

  // Modal State
  const [isOpenModal, setIsOpenModal] = useState(false);
  const [secQuery, setSecQuery] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  
  const [formSecurityId, setFormSecurityId] = useState<number | null>(null);
  const [formActionDate, setFormActionDate] = useState('');
  const [formActionType, setFormActionType] = useState<'split' | 'reverse_split' | 'transfer' | 'delisting'>('split');
  const [formRatio, setFormRatio] = useState('');
  const [formNewSecurityId, setFormNewSecurityId] = useState<number | null>(null);
  const [newSecQuery, setNewSecQuery] = useState('');
  const [isNewSecDropdownOpen, setIsNewSecDropdownOpen] = useState(false);
  const [formNotes, setFormNotes] = useState('');

  // Fetch corporate actions
  const { data: actionsPage = { total: 0, items: [] }, isLoading, error } = useQuery<PaginatedResponse<CorporateAction>>({
    queryKey: [
      'corporate-actions',
      {
        page: currentPage,
        pageSize,
        status: statusFilter,
        q: searchQuery,
      }
    ],
    queryFn: () => {
      const params = new URLSearchParams();
      params.append('skip', String((currentPage - 1) * pageSize));
      params.append('limit', String(pageSize));
      if (statusFilter !== 'all') params.append('status', statusFilter);
      if (searchQuery) params.append('q', searchQuery);

      return client.get<PaginatedResponse<CorporateAction>>(`corporate-actions?${params.toString()}`);
    }
  });

  const actions = actionsPage?.items ?? [];
  const totalCount = actionsPage?.total ?? 0;
  const totalPages = Math.ceil(totalCount / pageSize) || 1;
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalCount);

  // Fetch securities for search/select
  const { data: securitiesOut } = useQuery<{ items: Security[] }>({
    queryKey: ['securities-all'],
    queryFn: () => client.get<{ items: Security[] }>('securities?limit=500')
  });
  const securities = securitiesOut?.items || [];

  // Create CA mutation
  const createMutation = useMutation({
    mutationFn: (data: Omit<CorporateAction, 'id' | 'applied_at'>) => client.post<CorporateAction>('corporate-actions', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['corporate-actions'] });
      resetForm();
      setIsOpenModal(false);
      showNotification('success', 'コーポレートアクションを登録しました。');
    },
    onError: (err: Error) => {
      showNotification('error', `登録に失敗しました: ${err.message}`);
    }
  });

  // Apply CA mutation
  const applyMutation = useMutation({
    mutationFn: (id: number) => client.patch<CorporateAction>(`corporate-actions/${id}/apply`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['corporate-actions'] });
      queryClient.invalidateQueries({ queryKey: ['portfolio-holdings'] });
      showNotification('success', 'コーポレートアクションを適用しました。取引データと株価履歴が再計算されました。');
    },
    onError: (err: Error) => {
      showNotification('error', `適用に失敗しました: ${err.message}`);
    }
  });

  // Cancel CA mutation
  const cancelMutation = useMutation({
    mutationFn: (id: number) => client.patch<CorporateAction>(`corporate-actions/${id}/cancel`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['corporate-actions'] });
      showNotification('success', 'コーポレートアクションをキャンセルしました。');
    },
    onError: (err: Error) => {
      showNotification('error', `キャンセルに失敗しました: ${err.message}`);
    }
  });

  const resetForm = () => {
    setFormSecurityId(null);
    setSecQuery('');
    setFormActionDate('');
    setFormActionType('split');
    setFormRatio('');
    setFormNewSecurityId(null);
    setNewSecQuery('');
    setFormNotes('');
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formSecurityId) {
      showNotification('error', '銘柄を選択してください。');
      return;
    }
    if (!formActionDate) {
      showNotification('error', '権利割当基準日を入力してください。');
      return;
    }
    if ((formActionType === 'split' || formActionType === 'reverse_split') && !formRatio) {
      showNotification('error', '比率を入力してください。');
      return;
    }
    if (formActionType === 'transfer' && !formNewSecurityId) {
      showNotification('error', '移行先銘柄を選択してください。');
      return;
    }

    const payload: Omit<CorporateAction, 'id' | 'applied_at'> = {
      security_id: formSecurityId,
      action_date: formActionDate,
      action_type: formActionType,
      ratio: formRatio ? parseFloat(formRatio) : null,
      new_security_id: formActionType === 'transfer' ? formNewSecurityId : null,
      notes: formNotes || null,
      source: 'manual',
      status: 'pending'
    };

    createMutation.mutate(payload);
  };

  const downloadCSV = async () => {
    const params = new URLSearchParams();
    params.append('format', 'csv');
    if (statusFilter !== 'all') params.append('status', statusFilter);
    if (searchQuery) params.append('q', searchQuery);

    try {
      const blob = await client.get<Blob>(`corporate-actions?${params.toString()}`);
      downloadBlobAsCsv(blob, `corporate_actions_${new Date().toISOString().split('T')[0]}.csv`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'エラーが発生しました';
      showNotification('error', `CSVのダウンロードに失敗しました: ${message}`);
    }
  };


  const filteredSecurities = securities.filter(
    s =>
      s.symbol.toLowerCase().includes(secQuery.toLowerCase()) ||
      s.name.toLowerCase().includes(secQuery.toLowerCase())
  );

  const filteredNewSecurities = securities.filter(
    s =>
      s.symbol.toLowerCase().includes(newSecQuery.toLowerCase()) ||
      s.name.toLowerCase().includes(newSecQuery.toLowerCase())
  );

  const selectedSecurity = securities.find(s => s.id === formSecurityId);
  const selectedNewSecurity = securities.find(s => s.id === formNewSecurityId);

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

      {/* Confirmation Dialogs */}
      <ConfirmDialog
        isOpen={confirmApplyId !== null}
        title="コーポレートアクションの適用"
        message={
          confirmApplyId
            ? `${confirmApplyId.label}を適用しますか？\n（基準日より前のすべての取引数量・単価・配当額・株価履歴が自動調整されます。この操作は取り消せません）`
            : ""
        }
        type="warning"
        confirmText="適用する"
        onConfirm={() => {
          if (confirmApplyId) {
            applyMutation.mutate(confirmApplyId.id);
            setConfirmApplyId(null);
          }
        }}
        onCancel={() => setConfirmApplyId(null)}
      />

      <ConfirmDialog
        isOpen={confirmCancelId !== null}
        title="アクションのキャンセル"
        message="このアクションをキャンセルしますか？"
        type="danger"
        confirmText="キャンセルする"
        onConfirm={() => {
          if (confirmCancelId) {
            cancelMutation.mutate(confirmCancelId);
            setConfirmCancelId(null);
          }
        }}
        onCancel={() => setConfirmCancelId(null)}
      />
      {/* Filters (similar to SecuritiesPage) */}
      <div className="glass-panel p-5 rounded-2xl space-y-4">
        <div className="flex flex-wrap gap-4 items-end">
          {/* Text Search */}
          <div className="flex-1 min-w-[200px] space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground">検索キー (銘柄コード・名称)</label>
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                placeholder="コードや会社名で検索..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all text-foreground placeholder:text-muted-foreground"
              />
            </div>
          </div>

          {/* Status Filter */}
          <div className="w-[180px] space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground">ステータス</label>
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value as 'all' | 'pending' | 'applied' | 'cancelled')}
              className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all text-foreground"
            >
              <option value="all">すべて</option>
              <option value="pending">未適用</option>
              <option value="applied">適用済み</option>
              <option value="cancelled">キャンセル</option>
            </select>
          </div>
        </div>

        {/* Action Buttons Row */}
        <div className="flex justify-between items-center pt-2 border-t border-border/30">
          <div className="text-xs text-muted-foreground font-mono">
            検索結果: {totalCount} 件
          </div>
          <div className="flex items-center gap-3">
            {/* CSV Download */}
            <button
              onClick={downloadCSV}
              className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold bg-secondary hover:bg-secondary/80 text-secondary-foreground rounded-lg transition-all cursor-pointer border border-border/40"
              title="CSV形式でダウンロード"
            >
              <Download className="h-4 w-4" />
              <span>CSVダウンロード</span>
            </button>

            {/* New Registration */}
            <button
              onClick={() => {
                resetForm();
                setIsOpenModal(true);
              }}
              className="flex items-center gap-2 px-3 py-1.5 text-xs font-bold bg-primary hover:bg-primary/95 text-primary-foreground rounded-lg shadow-sm transition-all cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>新規登録</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main List Table */}
      <div className="glass-panel rounded-2xl overflow-hidden border border-border/50">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center p-12 gap-3">
            <Loader2 className="h-7 w-7 text-primary animate-spin" />
            <span className="text-xs text-muted-foreground">コーポレートアクションを読み込み中...</span>
          </div>
        ) : error ? (
          <div className="p-8 text-center text-xs text-red-500">
            読み込みエラーが発生しました。
          </div>
        ) : actions.length === 0 ? (
          <div className="p-12 text-center text-sm text-muted-foreground space-y-2">
            <BookOpen className="h-8 w-8 text-muted-foreground/50 mx-auto" />
            <p>登録されているコーポレートアクションはありません。</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border/50 text-muted-foreground font-bold">
                  <th className="px-5 py-3.5">権利割当基準日</th>
                  <th className="px-5 py-3.5">銘柄</th>
                  <th className="px-4 py-3.5 text-center">アクション種別</th>
                  <th className="px-4 py-3.5 text-right">比率 / 移行先</th>
                  <th className="px-4 py-3.5 text-center">ステータス</th>
                  <th className="px-5 py-3.5">適用日時 / 備考</th>
                  <th className="px-5 py-3.5 text-center">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/20">
                {actions.map(action => {
                  const sec = securities.find(s => s.id === action.security_id);
                  const newSec = action.new_security_id
                    ? securities.find(s => s.id === action.new_security_id)
                    : null;

                  return (
                    <tr key={action.id} className="hover:bg-muted/10 transition-colors">
                      {/* Action Date */}
                      <td className="px-5 py-4 font-mono font-medium text-muted-foreground whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5" />
                          {action.action_date}
                        </div>
                      </td>

                      {/* Security */}
                      <td className="px-5 py-4 font-medium max-w-[200px] truncate">
                        {sec ? (
                          <Link
                            to={`/securities/${sec.id}`}
                            className="hover:text-primary hover:underline transition-colors block"
                          >
                            <div className="font-bold font-mono tracking-tight">{sec.symbol}</div>
                            <div className="text-[11px] text-muted-foreground truncate" title={sec.name}>
                              {sec.name}
                            </div>
                          </Link>
                        ) : (
                          <span className="text-muted-foreground">ID: {action.security_id}</span>
                        )}
                      </td>

                      {/* Action Type */}
                      <td className="px-4 py-4 text-center whitespace-nowrap">
                        <span className={`inline-block px-2.5 py-0.5 rounded text-[10px] font-bold ${ACTION_TYPE_BADGES[action.action_type]}`}>
                          {ACTION_TYPE_LABELS[action.action_type]}
                        </span>
                      </td>

                      {/* Ratio / Target */}
                      <td className="px-4 py-4 text-right font-mono font-semibold whitespace-nowrap">
                        {action.action_type === 'split' && (
                          <span className="text-blue-500">1 → {action.ratio ? Number(action.ratio) : ''} 分割</span>
                        )}
                        {action.action_type === 'reverse_split' && (
                          <span className="text-indigo-500">{action.ratio ? Number(action.ratio) : ''} → 1 併合</span>
                        )}
                        {action.action_type === 'transfer' && newSec && (
                          <div className="flex items-center justify-end gap-1.5">
                            <span className="text-[11px] text-muted-foreground font-mono">{sec?.symbol}</span>
                            <ArrowRight className="h-3 w-3 text-muted-foreground" />
                            <Link to={`/securities/${newSec.id}`} className="text-xs text-primary font-bold hover:underline">
                              {newSec.symbol}
                            </Link>
                          </div>
                        )}
                        {action.action_type === 'delisting' && (
                          <span className="text-rose-500">価値ゼロ扱い</span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="px-4 py-4 text-center whitespace-nowrap">
                        <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${STATUS_BADGES[action.status]}`}>
                          {STATUS_LABELS[action.status]}
                        </span>
                      </td>

                      {/* Date Applied / Notes */}
                      <td className="px-5 py-4 max-w-[250px] truncate text-muted-foreground">
                        {action.status === 'applied' && action.applied_at && (
                          <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-medium mb-1">
                            適用: {new Date(action.applied_at).toLocaleString()}
                          </div>
                        )}
                        <div className="text-[11px] truncate" title={action.notes || ''}>
                          {action.notes || <span className="text-muted-foreground/30 italic">なし</span>}
                        </div>
                      </td>

                      {/* Action buttons */}
                      <td className="px-5 py-4 text-center whitespace-nowrap">
                        {action.status === 'pending' ? (
                          <div className="flex items-center justify-center gap-2">
                            <button
                              onClick={() => {
                                setConfirmApplyId({
                                  id: action.id,
                                  label: `「${sec?.symbol}」の${ACTION_TYPE_LABELS[action.action_type]}`
                                });
                              }}
                              disabled={applyMutation.isPending}
                              className="flex items-center justify-center px-2 py-1 bg-emerald-500 text-white rounded text-[10px] font-bold shadow-sm hover:bg-emerald-600 hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
                            >
                              <Check className="h-3 w-3 mr-0.5" />
                              適用
                            </button>
                            <button
                              onClick={() => {
                                setConfirmCancelId(action.id);
                              }}
                              disabled={cancelMutation.isPending}
                              className="flex items-center justify-center px-2 py-1 bg-secondary text-secondary-foreground rounded border border-border text-[10px] font-bold hover:bg-muted/80 transition-all cursor-pointer disabled:opacity-50"
                            >
                              <X className="h-3 w-3 mr-0.5" />
                              取消
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-muted-foreground/40">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Row */}
        {!isLoading && actions.length > 0 && (
          <div className="px-5 py-4 border-t border-border/30 bg-muted/10 flex flex-wrap justify-between items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">表示件数:</span>
              <select
                value={pageSize}
                onChange={e => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="px-2.5 py-1 text-xs bg-background border border-border/60 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary text-foreground"
              >
                <option value={10}>10 件</option>
                <option value={20}>20 件</option>
                <option value={50}>50 件</option>
              </select>
              <span className="text-xs text-muted-foreground font-mono">
                {startIndex + 1} - {endIndex} / 全 {totalCount} 件
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="px-3 py-1.5 text-xs font-semibold bg-background border border-border/50 rounded-lg hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed transition-all text-foreground cursor-pointer"
              >
                前へ
              </button>
              <div className="flex items-center gap-1 px-1">
                {Array.from({ length: totalPages }).map((_, idx) => (
                  <button
                    key={`page-${idx + 1}`}
                    onClick={() => setCurrentPage(idx + 1)}
                    className={`h-7 w-7 rounded-lg text-xs font-bold transition-all cursor-pointer ${currentPage === idx + 1
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'bg-background hover:bg-muted text-muted-foreground border border-border/40'
                      }`}
                  >
                    {idx + 1}
                  </button>
                ))}
              </div>
              <button
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="px-3 py-1.5 text-xs font-semibold bg-background border border-border/50 rounded-lg hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed transition-all text-foreground cursor-pointer"
              >
                次へ
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Manual Registration Modal */}
      {isOpenModal && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl shadow-xl w-full max-w-lg p-6 space-y-4 relative overflow-hidden animate-in fade-in zoom-in duration-200">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-border/40 pb-3">
              <div className="flex items-center gap-2">
                <GitMerge className="h-5 w-5 text-primary" />
                <h3 className="text-lg font-bold text-foreground">コーポレートアクション登録</h3>
              </div>
              <button
                onClick={() => setIsOpenModal(false)}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-all cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleCreate} className="space-y-4 text-xs">
              {/* Security Select */}
              <div className="space-y-1.5 relative">
                <label className="font-bold text-muted-foreground">対象銘柄</label>
                <div className="relative">
                  <input
                    type="text"
                    placeholder="銘柄コードや会社名で検索..."
                    value={secQuery}
                    onChange={e => {
                      setSecQuery(e.target.value);
                      setIsDropdownOpen(true);
                    }}
                    onFocus={() => setIsDropdownOpen(true)}
                    className="w-full bg-background border border-border/50 rounded-xl pl-9 pr-3.5 py-2 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all"
                  />
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  {selectedSecurity && (
                    <span className="absolute right-3 top-2 px-2 py-0.5 bg-primary/10 text-primary font-bold font-mono rounded">
                      選択中: {selectedSecurity.symbol}
                    </span>
                  )}
                </div>

                {isDropdownOpen && secQuery && (
                  <div className="absolute z-10 w-full mt-1 bg-card border border-border rounded-xl shadow-lg max-h-48 overflow-y-auto divide-y divide-border/20">
                    {filteredSecurities.length > 0 ? (
                      filteredSecurities.map(s => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => {
                            setFormSecurityId(s.id);
                            setSecQuery(`${s.symbol} - ${s.name}`);
                            setIsDropdownOpen(false);
                          }}
                          className="w-full text-left px-4 py-2 hover:bg-primary/5 hover:text-primary transition-colors flex items-center justify-between"
                        >
                          <span className="font-bold font-mono text-foreground">{s.symbol}</span>
                          <span className="text-muted-foreground truncate max-w-[200px]">{s.name}</span>
                        </button>
                      ))
                    ) : (
                      <div className="px-4 py-2 text-muted-foreground">該当する銘柄がありません</div>
                    )}
                  </div>
                )}
              </div>

              {/* Action Date & Action Type */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="font-bold text-muted-foreground">権利割当基準日 (権利落ち日)</label>
                  <input
                    type="date"
                    value={formActionDate}
                    onChange={e => setFormActionDate(e.target.value)}
                    className="w-full bg-background border border-border/50 rounded-xl px-3.5 py-2 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="font-bold text-muted-foreground">アクション種別</label>
                  <select
                    value={formActionType}
                    onChange={e => {
                      setFormActionType(e.target.value as 'split' | 'reverse_split' | 'transfer' | 'delisting');
                      setFormRatio('');
                      setFormNewSecurityId(null);
                      setNewSecQuery('');
                    }}
                    className="w-full bg-background border border-border/50 rounded-xl px-3.5 py-2 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all font-semibold"
                  >
                    <option value="split">株式分割 (Split)</option>
                    <option value="reverse_split">株式併合 (Reverse Split)</option>
                    <option value="transfer">株式移行 (Transfer)</option>
                    <option value="delisting">上場廃止 (Delisting)</option>
                  </select>
                </div>
              </div>

              {/* Ratio input for split / reverse_split */}
              {(formActionType === 'split' || formActionType === 'reverse_split') && (
                <div className="space-y-1.5">
                  <label className="font-bold text-muted-foreground">
                    {formActionType === 'split' ? '分割比率 (例: 2:1分割なら「2」を入力)' : '併合比率 (例: 1:10併合なら「10」を入力)'}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="any"
                      placeholder="比率を入力 (正の数値)"
                      value={formRatio}
                      onChange={e => setFormRatio(e.target.value)}
                      className="w-full bg-background border border-border/50 rounded-xl px-3.5 py-2 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all font-mono"
                    />
                    <span className="font-bold text-muted-foreground">倍</span>
                  </div>
                </div>
              )}

              {/* Transfer Target select for transfer */}
              {formActionType === 'transfer' && (
                <div className="space-y-1.5 relative">
                  <label className="font-bold text-muted-foreground">移行先銘柄 (新コード)</label>
                  <div className="relative">
                    <input
                      type="text"
                      placeholder="移行先の銘柄を検索..."
                      value={newSecQuery}
                      onChange={e => {
                        setNewSecQuery(e.target.value);
                        setIsNewSecDropdownOpen(true);
                      }}
                      onFocus={() => setIsNewSecDropdownOpen(true)}
                      className="w-full bg-background border border-border/50 rounded-xl pl-9 pr-3.5 py-2 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all"
                    />
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    {selectedNewSecurity && (
                      <span className="absolute right-3 top-2 px-2 py-0.5 bg-amber-500/10 text-amber-600 dark:text-amber-400 font-bold font-mono rounded">
                        選択中: {selectedNewSecurity.symbol}
                      </span>
                    )}
                  </div>

                  {isNewSecDropdownOpen && newSecQuery && (
                    <div className="absolute z-10 w-full mt-1 bg-card border border-border rounded-xl shadow-lg max-h-48 overflow-y-auto divide-y divide-border/20">
                      {filteredNewSecurities.length > 0 ? (
                        filteredNewSecurities.map(s => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              setFormNewSecurityId(s.id);
                              setNewSecQuery(`${s.symbol} - ${s.name}`);
                              setIsNewSecDropdownOpen(false);
                            }}
                            className="w-full text-left px-4 py-2 hover:bg-primary/5 hover:text-primary transition-colors flex items-center justify-between"
                          >
                            <span className="font-bold font-mono text-foreground">{s.symbol}</span>
                            <span className="text-muted-foreground truncate max-w-[200px]">{s.name}</span>
                          </button>
                        ))
                      ) : (
                        <div className="px-4 py-2 text-muted-foreground">該当する銘柄がありません</div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Notes */}
              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">メモ / 情報源</label>
                <textarea
                  placeholder="分割理由や参考URLなど..."
                  value={formNotes}
                  onChange={e => setFormNotes(e.target.value)}
                  rows={2}
                  className="w-full bg-background border border-border/50 rounded-xl px-3.5 py-2 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all resize-none"
                />
              </div>

              {/* Warnings on Apply */}
              <div className="flex gap-2.5 p-3.5 bg-amber-500/5 text-amber-600 dark:text-amber-400 border border-amber-500/10 rounded-xl">
                <AlertTriangle className="h-5 w-5 shrink-0" />
                <p className="text-[11px] leading-relaxed">
                  登録直後は<strong>「未適用 (pending)」</strong>状態になります。一覧表の「適用」ボタンを押すことで、指定日より前に登録されている当該銘柄の過去すべての取引履歴および取得単価・保有株数・受取配当金が正式に書き換えられます。
                </p>
              </div>

              {/* Modal Buttons */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsOpenModal(false)}
                  className="px-4 py-2 bg-secondary text-secondary-foreground font-semibold rounded-xl hover:bg-muted/80 border border-border transition-all cursor-pointer"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="px-4 py-2 bg-primary text-primary-foreground font-bold rounded-xl hover:bg-primary/95 shadow-md transition-all cursor-pointer flex items-center gap-1.5"
                >
                  {createMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  登録する
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
