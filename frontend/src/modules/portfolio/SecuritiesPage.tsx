import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import { FetchStatus } from './components/FetchStatus';
import type { PaginatedResponse } from './TransactionsPage';
import {
  Search,
  Plus,
  Trash2,
  Download,
  Edit2,
  Trash,
  Loader2,
  X,
  Check,
  AlertTriangle,
  Info,
  RefreshCw
} from 'lucide-react';
import { useNotification } from '@/hooks/useNotification';
import { Toast } from '@/components/Toast';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { downloadBlobAsCsv } from '@/utils/csv';

// Define Security Interface
interface Security {
  id: number;
  symbol: string;
  name: string;
  asset_class: 'stock' | 'bond' | 'fund';
  sub_type?: string | null;
  exposure?: string | null;
  market: 'JP' | 'foreign';
  currency: 'JPY' | 'USD';
  is_active: boolean;
  price_unit: number;
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

export const SecuritiesPage: React.FC = () => {
  const queryClient = useQueryClient();

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [assetClassFilter, setAssetClassFilter] = useState('all');
  const [marketFilter, setMarketFilter] = useState('all');
  const [currencyFilter, setCurrencyFilter] = useState('all');
  const [activeFilter, setActiveFilter] = useState('all');

  // Selection state for bulk delete
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  // Dialog State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editingSecurity, setEditingSecurity] = useState<Security | null>(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [deletingSecurity, setDeletingSecurity] = useState<Security | null>(null);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);

  // Notification Banner Hook
  const { notification, showNotification, clearNotification } = useNotification();

  // Confirm states
  const [isBulkPriceFetchConfirmOpen, setIsBulkPriceFetchConfirmOpen] = useState(false);

  // Form State
  const [formSymbol, setFormSymbol] = useState('');
  const [formName, setFormName] = useState('');
  const [formAssetClass, setFormAssetClass] = useState<'stock' | 'bond' | 'fund'>('stock');
  const [formSubType, setFormSubType] = useState('');
  const [formExposure, setFormExposure] = useState('');
  const [formMarket, setFormMarket] = useState<'JP' | 'foreign'>('JP');
  const [formCurrency, setFormCurrency] = useState<'JPY' | 'USD'>('JPY');
  const [formIsActive, setFormIsActive] = useState(true);
  const [formPriceUnit, setFormPriceUnit] = useState<number>(1);
  const [formNotes, setFormNotes] = useState('');

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Fetch Securities Query
  const { data: securitiesPage = { total: 0, items: [] }, isLoading, error } = useQuery<PaginatedResponse<Security>>({
    queryKey: [
      'securities',
      {
        page: currentPage,
        pageSize,
        q: searchQuery,
        asset_class: assetClassFilter !== 'all' ? assetClassFilter : undefined,
        market: marketFilter !== 'all' ? marketFilter : undefined,
        currency: currencyFilter !== 'all' ? currencyFilter : undefined,
        is_active: activeFilter === 'active' ? true : activeFilter === 'inactive' ? false : undefined,
      }
    ],
    queryFn: () => {
      const params = new URLSearchParams();
      params.append('skip', String((currentPage - 1) * pageSize));
      params.append('limit', String(pageSize));
      if (searchQuery) params.append('q', searchQuery);
      if (assetClassFilter !== 'all') params.append('asset_class', assetClassFilter);
      if (marketFilter !== 'all') params.append('market', marketFilter);
      if (currencyFilter !== 'all') params.append('currency', currencyFilter);
      if (activeFilter === 'active') params.append('is_active', 'true');
      if (activeFilter === 'inactive') params.append('is_active', 'false');

      return client.get<PaginatedResponse<Security>>(`securities?${params.toString()}`);
    },
  });

  const securities = securitiesPage?.items ?? [];
  const totalCount = securitiesPage?.total ?? 0;

  // Create Security Mutation
  const createMutation = useMutation({
    mutationFn: (newSec: Omit<Security, 'id' | 'created_at' | 'updated_at'>) =>
      client.post<Security>('securities', newSec),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['securities'] });
      setIsCreateOpen(false);
      showNotification('success', `銘柄「${data.name} (${data.symbol})」を登録しました。`);
      resetForm();
    },
    onError: (err: Error) => {
      showNotification('error', err?.message || '銘柄の登録に失敗しました。');
    }
  });

  // Update Security Mutation
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<Security> }) =>
      client.put<Security>(`securities/${id}`, data),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['securities'] });
      setIsEditOpen(false);
      showNotification('success', `銘柄「${data.name}」を更新しました。`);
      resetForm();
    },
    onError: (err: Error) => {
      showNotification('error', err?.message || '銘柄の更新に失敗しました。');
    }
  });

  // Delete Security Mutation
  const deleteMutation = useMutation({
    mutationFn: (id: number) => client.delete(`securities/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['securities'] });
      setSelectedIds(prev => prev.filter(id => id !== deletingSecurity?.id));
      setIsDeleteOpen(false);
      showNotification('success', `銘柄を削除しました。`);
      setDeletingSecurity(null);
    },
    onError: (err: Error) => {
      showNotification('error', err?.message || '銘柄の削除に失敗しました。');
    }
  });

  // Bulk Delete Mutation
  const bulkDeleteMutation = useMutation({
    mutationFn: async (ids: number[]) => {
      const results = await Promise.allSettled(
        ids.map(id => client.delete(`securities/${id}`).then(() => id))
      );
      
      const succeededIds: number[] = [];
      const failedErrors: Error[] = [];
      
      results.forEach((res) => {
        if (res.status === 'fulfilled') {
          succeededIds.push(res.value);
        } else {
          failedErrors.push(res.reason as Error);
        }
      });

      return { succeededIds, failedErrors, totalCount: ids.length };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['securities'] });
      
      if (data.failedErrors.length > 0) {
        setSelectedIds(prev => prev.filter(id => !data.succeededIds.includes(id)));
        showNotification(
          'error',
          `${data.totalCount}件中、${data.failedErrors.length}件の銘柄削除に失敗しました（${data.succeededIds.length}件成功）。`
        );
      } else {
        showNotification('success', `選択した ${data.totalCount} 件の銘柄を削除しました。`);
        setSelectedIds([]);
      }
      setIsBulkDeleteOpen(false);
    },
    onError: (err: Error) => {
      showNotification('error', err?.message || '銘柄の一括削除に失敗しました。');
    }
  });



  // Form helpers
  const resetForm = () => {
    setFormSymbol('');
    setFormName('');
    setFormAssetClass('stock');
    setFormSubType('');
    setFormExposure('');
    setFormMarket('JP');
    setFormCurrency('JPY');
    setFormIsActive(true);
    setFormPriceUnit(1);
    setFormNotes('');
    setEditingSecurity(null);
  };

  const openCreateDialog = () => {
    resetForm();
    setIsCreateOpen(true);
  };

  const openEditDialog = (sec: Security) => {
    setEditingSecurity(sec);
    setFormSymbol(sec.symbol);
    setFormName(sec.name);
    setFormAssetClass(sec.asset_class);
    setFormSubType(sec.sub_type || '');
    setFormExposure(sec.exposure || '');
    setFormMarket(sec.market);
    setFormCurrency(sec.currency);
    setFormIsActive(sec.is_active);
    setFormPriceUnit(sec.price_unit || 1);
    setFormNotes(sec.notes || '');
    setIsEditOpen(true);
  };

  // Auto-fill defaults for exposure based on asset class & subtype
  const handleAssetClassChange = (val: 'stock' | 'bond' | 'fund') => {
    setFormAssetClass(val);
    if (val !== 'stock') {
      setFormSubType('-');
      setFormExposure(val);
    } else {
      setFormSubType('individual');
      setFormExposure('stock');
    }
    // Suggest default price unit and currency
    if (val === 'fund') {
      setFormCurrency('JPY');
      setFormPriceUnit(10000);
    } else if (val === 'bond') {
      setFormPriceUnit(100);
    } else {
      setFormPriceUnit(1);
    }
  };

  const handleSubTypeChange = (val: string) => {
    setFormSubType(val);
    if (val === 'reit') {
      setFormExposure('reit');
    }
  };

  const handleMarketChange = (val: 'JP' | 'foreign') => {
    setFormMarket(val);
    // Sync currency
    if (val === 'JP') {
      setFormCurrency('JPY');
    } else {
      setFormCurrency('USD');
    }
  };

  const handleSubmitCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formSymbol.trim() || !formName.trim()) {
      showNotification('error', '銘柄コードと銘柄名は必須項目です。');
      return;
    }
    createMutation.mutate({
      symbol: formSymbol.trim(),
      name: formName.trim(),
      asset_class: formAssetClass,
      sub_type: formSubType.trim() || null,
      exposure: formExposure.trim() || formAssetClass,
      market: formMarket,
      currency: formCurrency,
      is_active: formIsActive,
      price_unit: formPriceUnit,
      notes: formNotes.trim() || null,
    });
  };

  const handleSubmitEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSecurity) return;
    if (!formSymbol.trim() || !formName.trim()) {
      showNotification('error', '銘柄コードと銘柄名は必須項目です。');
      return;
    }
    updateMutation.mutate({
      id: editingSecurity.id,
      data: {
        symbol: formSymbol.trim(),
        name: formName.trim(),
        asset_class: formAssetClass,
        sub_type: formSubType.trim() || null,
        exposure: formExposure.trim() || formAssetClass,
        market: formMarket,
        currency: formCurrency,
        is_active: formIsActive,
        price_unit: formPriceUnit,
        notes: formNotes.trim() || null,
      }
    });
  };

  const triggerDelete = (sec: Security) => {
    setDeletingSecurity(sec);
    setIsDeleteOpen(true);
  };

  const confirmDelete = () => {
    if (deletingSecurity) {
      deleteMutation.mutate(deletingSecurity.id);
    }
  };

  const triggerBulkDelete = () => {
    if (selectedIds.length === 0) return;
    setIsBulkDeleteOpen(true);
  };

  const confirmBulkDelete = () => {
    bulkDeleteMutation.mutate(selectedIds);
  };

  // Toggle selection for bulk delete
  const toggleSelectRow = (id: number) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = (filteredSecs: Security[]) => {
    const filteredIds = filteredSecs.map(s => s.id);
    const allSelected = filteredIds.every(id => selectedIds.includes(id));
    if (allSelected) {
      // Deselect all filtered
      setSelectedIds(prev => prev.filter(id => !filteredIds.includes(id)));
    } else {
      // Select all filtered (keeping already selected ones outside this filter)
      setSelectedIds(prev => {
        const union = new Set([...prev, ...filteredIds]);
        return Array.from(union);
      });
    }
  };

  // Prefetch next page
  const totalPages = Math.ceil(totalCount / pageSize) || 1;

  const getPageNumbers = () => {
    const pages: (number | string)[] = [];
    const maxVisible = 5;
    if (totalPages <= maxVisible) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      if (currentPage <= 3) {
        pages.push(1, 2, 3, 4, '...', totalPages);
      } else if (currentPage >= totalPages - 2) {
        pages.push(1, '...', totalPages - 3, totalPages - 2, totalPages - 1, totalPages);
      } else {
        pages.push(1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages);
      }
    }
    return pages;
  };

  React.useEffect(() => {
    if (currentPage < totalPages) {
      const nextPage = currentPage + 1;
      const params = new URLSearchParams();
      params.append('skip', String((nextPage - 1) * pageSize));
      params.append('limit', String(pageSize));
      if (searchQuery) params.append('q', searchQuery);
      if (assetClassFilter !== 'all') params.append('asset_class', assetClassFilter);
      if (marketFilter !== 'all') params.append('market', marketFilter);
      if (currencyFilter !== 'all') params.append('currency', currencyFilter);
      if (activeFilter === 'active') params.append('is_active', 'true');
      if (activeFilter === 'inactive') params.append('is_active', 'false');

      queryClient.prefetchQuery({
        queryKey: [
          'securities',
          {
            page: nextPage,
            pageSize,
            q: searchQuery,
            asset_class: assetClassFilter !== 'all' ? assetClassFilter : undefined,
            market: marketFilter !== 'all' ? marketFilter : undefined,
            currency: currencyFilter !== 'all' ? currencyFilter : undefined,
            is_active: activeFilter === 'active' ? true : activeFilter === 'inactive' ? false : undefined,
          }
        ],
        queryFn: () => client.get<PaginatedResponse<Security>>(`securities?${params.toString()}`),
      });
    }
  }, [currentPage, pageSize, searchQuery, assetClassFilter, marketFilter, currencyFilter, activeFilter, totalPages, queryClient]);

  // Server-side CSV Download
  const downloadCsv = async () => {
    const params = new URLSearchParams();
    params.append('format', 'csv');
    if (searchQuery) params.append('q', searchQuery);
    if (assetClassFilter !== 'all') params.append('asset_class', assetClassFilter);
    if (marketFilter !== 'all') params.append('market', marketFilter);
    if (currencyFilter !== 'all') params.append('currency', currencyFilter);
    if (activeFilter !== 'all') params.append('is_active', activeFilter === 'active' ? 'true' : 'false');

    try {
      const blob = await client.get<Blob>(`securities?${params.toString()}`);
      downloadBlobAsCsv(blob, `securities_${new Date().toISOString().split('T')[0]}.csv`);
      showNotification('success', 'CSVダウンロードを開始しました。');
    } catch {
      showNotification('error', 'CSVのダウンロードに失敗しました。');
    }
  };

  // Bulk Price Fetch from Yahoo Finance
  const triggerBulkPriceFetch = () => {
    setIsBulkPriceFetchConfirmOpen(true);
  };

  const handleBulkPriceFetch = async () => {
    setIsBulkPriceFetchConfirmOpen(false);
    try {
      await client.post('prices/fetch?force=true');
      showNotification('success', '株価一括再取得タスクを開始しました。反映まで数分かかる場合があります。');
      // Refresh the queries after a short delay
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['securities'] });
      }, 2000);
    } catch (err) {
      const message = err instanceof Error ? err.message : '価格一括再取得の開始に失敗しました。';
      showNotification('error', message);
    }
  };

  // Pagination logic
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + securities.length, totalCount);
  const paginatedSecurities = securities;
  const filteredSecurities = securities;

  // Reset page when filter changes
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCurrentPage(1);
  }, [searchQuery, assetClassFilter, marketFilter, currencyFilter, activeFilter]);

  return (
    <div className="space-y-6">
      {/* Top Banner Alert (Floating Alert style) */}
      {notification && (
        <Toast
          message={notification.message}
          type={notification.type}
          onClose={clearNotification}
        />
      )}

      {/* Confirmation Dialogs */}
      <ConfirmDialog
        isOpen={isBulkPriceFetchConfirmOpen}
        title="株価一括再取得"
        message="有効な全株式銘柄の過去5年間の株価データをYahoo Financeから再取得・上書きしますか？&#10;（バックグラウンドタスクとして処理が開始されます）"
        type="warning"
        confirmText="再取得を実行"
        onConfirm={handleBulkPriceFetch}
        onCancel={() => setIsBulkPriceFetchConfirmOpen(false)}
      />

      <ConfirmDialog
        isOpen={isDeleteOpen && deletingSecurity !== null}
        title={deletingSecurity?.is_active ? "銘柄の無効化" : "銘柄の完全削除"}
        message={
          deletingSecurity
            ? deletingSecurity.is_active
              ? `銘柄「${deletingSecurity.name} (${deletingSecurity.symbol})」を非アクティブ（無効化）にしますか？&#10;取引履歴や価格データは保持されます。無効のものを再度削除すると完全に削除されます。`
              : `すでに無効化されている銘柄「${deletingSecurity.name} (${deletingSecurity.symbol})」を完全に削除しますか？&#10;この銘柄に紐づく過去の価格データや取引履歴もすべて物理的に削除されます。この操作は取り消せません。`
            : ""
        }
        type="danger"
        confirmText={deletingSecurity?.is_active ? "無効化する" : "完全に削除する"}
        onConfirm={confirmDelete}
        onCancel={() => setIsDeleteOpen(false)}
      />

      <ConfirmDialog
        isOpen={isBulkDeleteOpen}
        title="複数銘柄の一括削除"
        message={`選択した ${selectedIds.length} 件の銘柄を一括削除しますか？&#10;有効な銘柄は無効化（論理削除）され、すでに無効な銘柄は完全に削除（物理削除）されます。物理削除された銘柄に関連するデータはすべて破棄されます。`}
        type="danger"
        confirmText="一括削除する"
        onConfirm={confirmBulkDelete}
        onCancel={() => setIsBulkDeleteOpen(false)}
      />

      {/* Title */}
      <div className="flex justify-between items-center">
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-bold tracking-tight">銘柄マスタ管理</h1>
          <p className="text-muted-foreground">取引やリバランスで利用する銘柄の基本情報を管理します。</p>
        </div>
      </div>

      {/* Filters (CRUD Search layout pattern) */}
      <div className="glass-panel p-5 rounded-2xl space-y-4">
        <div className="flex flex-wrap gap-4 items-end">
          {/* Text Search */}
          <div className="flex-1 min-w-[200px] space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground">検索キー (コード・名称)</label>
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                placeholder="7203.T, トヨタ..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all text-foreground placeholder:text-muted-foreground"
              />
            </div>
          </div>

          {/* Asset Class Filter */}
          <div className="w-[140px] space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground">資産クラス</label>
            <select
              value={assetClassFilter}
              onChange={e => setAssetClassFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all text-foreground"
            >
              <option value="all">すべて</option>
              <option value="stock">株式 (Stock)</option>
              <option value="bond">債券 (Bond)</option>
              <option value="fund">投信 (Fund)</option>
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

          {/* Currency Filter */}
          <div className="w-[120px] space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground">通貨</label>
            <select
              value={currencyFilter}
              onChange={e => setCurrencyFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all text-foreground"
            >
              <option value="all">すべて</option>
              <option value="JPY">JPY</option>
              <option value="USD">USD</option>
            </select>
          </div>

          {/* Active Status Filter */}
          <div className="w-[120px] space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground">状態</label>
            <select
              value={activeFilter}
              onChange={e => setActiveFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all text-foreground"
            >
              <option value="all">すべて</option>
              <option value="active">有効</option>
              <option value="inactive">無効</option>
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
              onClick={downloadCsv}
              className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold bg-secondary hover:bg-secondary/80 text-secondary-foreground rounded-lg transition-all"
              title="CSV形式でダウンロード"
            >
              <Download className="h-4 w-4" />
              <span>CSVダウンロード</span>
            </button>

            {/* Bulk Price Re-fetch */}
            <button
              onClick={triggerBulkPriceFetch}
              className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold bg-secondary hover:bg-secondary/80 text-secondary-foreground border border-border/40 rounded-lg transition-all cursor-pointer"
              title="有効な全株式銘柄の株価データを再取得"
            >
              <RefreshCw className="h-4 w-4" />
              <span>株価一括再取得</span>
            </button>

            {/* Bulk Delete */}
            <button
              onClick={triggerBulkDelete}
              disabled={selectedIds.length === 0}
              className={`flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${selectedIds.length > 0
                ? 'bg-destructive/15 hover:bg-destructive/20 border border-destructive/30 text-rose-600 dark:text-rose-400 cursor-pointer'
                : 'bg-muted text-muted-foreground border border-transparent cursor-not-allowed opacity-50'
                }`}
            >
              <Trash2 className="h-4 w-4" />
              <span>一括削除 ({selectedIds.length})</span>
            </button>

            {/* New Security Button */}
            <button
              onClick={openCreateDialog}
              className="flex items-center gap-1.5 px-4.5 py-1.5 text-xs font-bold gradient-bg rounded-lg hover:opacity-95 shadow-md transition-all text-white cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>新規登録</span>
            </button>
          </div>
        </div>
      </div>

      {/* Securities Table List */}
      <div className="glass-panel rounded-2xl overflow-hidden shadow-lg border border-border/30">
        {isLoading ? (
          <div className="h-96 flex flex-col items-center justify-center gap-3 text-muted-foreground">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <span>銘柄データをロード中...</span>
          </div>
        ) : error ? (
          <div className="h-96 flex flex-col items-center justify-center gap-3 text-rose-500">
            <AlertTriangle className="h-8 w-8 text-rose-500" />
            <span>APIサーバーからのデータの取得に失敗しました。</span>
          </div>
        ) : filteredSecurities.length === 0 ? (
          <div className="h-96 flex flex-col items-center justify-center gap-4 text-muted-foreground p-6 text-center">
            <Info className="h-10 w-10 text-muted-foreground/60" />
            <div>
              <p className="font-semibold text-lg">銘柄が見つかりません</p>
              <p className="text-sm">検索条件を変更するか、新しい銘柄を登録してください。</p>
            </div>
            <button
              onClick={openCreateDialog}
              className="px-4 py-2 text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/95 rounded-lg shadow-sm transition-all"
            >
              最初の銘柄を登録する
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-muted/30 border-b border-border/40 text-xs text-muted-foreground uppercase font-semibold">
                  <th className="px-4 py-3.5 w-[50px] text-center">
                    <input
                      type="checkbox"
                      checked={
                        paginatedSecurities.length > 0 &&
                        paginatedSecurities.every(s => selectedIds.includes(s.id))
                      }
                      onChange={() => toggleSelectAll(paginatedSecurities)}
                      className="rounded border-border focus:ring-primary h-4 w-4 bg-background"
                    />
                  </th>
                  <th className="px-5 py-3.5 font-semibold">コード</th>
                  <th className="px-5 py-3.5 font-semibold">銘柄名</th>
                  <th className="px-4 py-3.5 font-semibold text-center">資産クラス</th>
                  <th className="px-4 py-3.5 font-semibold">サブタイプ</th>
                  <th className="px-4 py-3.5 font-semibold text-center">エクスポージャ</th>
                  <th className="px-4 py-3.5 font-semibold text-center">投資対象国</th>
                  <th className="px-4 py-3.5 font-semibold text-center">通貨</th>
                  <th className="px-4 py-3.5 font-semibold text-center">価格単位</th>
                  <th className="px-4 py-3.5 font-semibold text-center">有効状態</th>
                  <th className="px-4 py-3.5 font-semibold text-center">取得状況</th>
                  <th className="px-5 py-3.5 text-right font-semibold">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30 bg-card/10">
                {paginatedSecurities.map((sec) => (
                  <tr key={sec.id} className="hover:bg-muted/20 transition-colors group">
                    {/* Bulk Selection Checkbox */}
                    <td className="px-4 py-3.5 text-center">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(sec.id)}
                        onChange={() => toggleSelectRow(sec.id)}
                        className="rounded border-border focus:ring-primary h-4 w-4 bg-background cursor-pointer"
                      />
                    </td>

                    {/* Symbol */}
                    <td className="px-5 py-3.5 font-mono font-bold tracking-tight text-foreground">
                      <Link to={`/securities/${sec.id}`} className="hover:text-primary hover:underline transition-colors">
                        {sec.symbol}
                      </Link>
                    </td>

                    {/* Name */}
                    <td className="px-5 py-3.5 max-w-[220px] truncate font-medium text-foreground">
                      <Link to={`/securities/${sec.id}`} className="hover:text-primary hover:underline transition-colors truncate block" title={sec.name}>
                        {sec.name}
                      </Link>
                      {sec.notes && (
                        <div className="text-[11px] text-muted-foreground truncate" title={sec.notes}>
                          {sec.notes}
                        </div>
                      )}
                    </td>

                    {/* Asset Class */}
                    <td className="px-4 py-3.5 text-center">
                      <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${sec.asset_class === 'stock' ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20' :
                        sec.asset_class === 'bond' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20' :
                          'bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/20'
                        }`}>
                        {sec.asset_class === 'stock' ? '株式' :
                          sec.asset_class === 'bond' ? '債券' : '投信'}
                      </span>
                    </td>

                    {/* Sub Type */}
                    <td className="px-4 py-3.5 text-muted-foreground capitalize font-mono text-xs">
                      {sec.sub_type || '-'}
                    </td>

                    {/* Exposure */}
                    <td className="px-4 py-3.5 text-center">
                      <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${sec.exposure === 'stock' ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20' :
                        sec.exposure === 'bond' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20' :
                          sec.exposure === 'reit' ? 'bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20' :
                            sec.exposure === 'gold' ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20' :
                              'bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/20'
                        }`}>
                        {sec.exposure === 'stock' ? '株式' :
                          sec.exposure === 'bond' ? '債券' :
                            sec.exposure === 'reit' ? 'REIT' :
                              sec.exposure === 'gold' ? '金 (Gold)' : '投信'}
                      </span>
                    </td>

                    {/* Market */}
                    <td className="px-4 py-3.5 text-center">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold ${sec.market === 'JP' ? 'bg-red-500/5 text-rose-600 border border-red-500/15' : 'bg-sky-500/5 text-sky-600 border border-sky-500/15'
                        }`}>
                        <span>{sec.market === 'JP' ? '日本' : '海外'}</span>
                      </span>
                    </td>

                    {/* Currency */}
                    <td className="px-4 py-3.5 text-center font-semibold font-mono text-xs text-muted-foreground">
                      {sec.currency}
                    </td>

                    {/* Price Unit */}
                    <td className="px-4 py-3.5 text-center font-mono text-xs text-muted-foreground">
                      {sec.price_unit ? sec.price_unit.toLocaleString() : '1'}
                    </td>

                    {/* Active Flag */}
                    <td className="px-4 py-3.5 text-center">
                      <span className={`inline-flex items-center gap-1 text-xs font-bold ${sec.is_active ? 'text-emerald-500' : 'text-muted-foreground'
                        }`}>
                        {sec.is_active ? (
                          <>
                            <Check className="h-3.5 w-3.5 stroke-[3]" />
                            <span>有効</span>
                          </>
                        ) : (
                          <span>無効</span>
                        )}
                      </span>
                    </td>

                    {/* Background Fetch Status */}
                    <td className="px-4 py-3.5 text-center text-xs">
                      <FetchStatus securityId={sec.id} isActive={sec.is_active} assetClass={sec.asset_class} />
                    </td>

                    {/* Actions */}
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex justify-end gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={() => openEditDialog(sec)}
                          className="p-1 hover:bg-muted text-muted-foreground hover:text-foreground rounded-lg transition-all"
                          title="編集"
                        >
                          <Edit2 className="h-3.8 w-3.8" />
                        </button>
                        <button
                          onClick={() => triggerDelete(sec)}
                          className="p-1 hover:bg-rose-500/10 text-muted-foreground hover:text-rose-500 rounded-lg transition-all"
                          title="削除"
                        >
                          <Trash className="h-3.8 w-3.8" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Row */}
        {!isLoading && filteredSecurities.length > 0 && (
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
                {getPageNumbers().map((p, idx) => {
                  if (p === '...') {
                    return (
                      <span key={`ellipsis-${idx}`} className="px-1.5 text-xs text-muted-foreground font-semibold">
                        ...
                      </span>
                    );
                  }
                  const pageNum = p as number;
                  return (
                    <button
                      key={`page-${pageNum}`}
                      onClick={() => setCurrentPage(pageNum)}
                      className={`h-7 w-7 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        currentPage === pageNum
                          ? 'bg-primary text-primary-foreground shadow-sm'
                          : 'bg-background hover:bg-muted text-muted-foreground border border-border/40'
                      }`}
                    >
                      {pageNum}
                    </button>
                  );
                })}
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

      {/* CREATE MODAL DIALOG */}
      {isCreateOpen && (
        <div className="fixed inset-0 bg-background/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="glass-panel max-w-lg w-full p-6 rounded-2xl space-y-5 shadow-2xl relative border border-border bg-card/95">
            <button
              onClick={() => setIsCreateOpen(false)}
              className="absolute top-4 right-4 p-1 hover:bg-muted rounded-full text-muted-foreground hover:text-foreground transition-all cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="space-y-1">
              <h2 className="text-xl font-bold text-foreground">新規銘柄の登録</h2>
              <p className="text-xs text-muted-foreground">新しい銘柄の属性とパラメータを入力してください。</p>
            </div>

            <form onSubmit={handleSubmitCreate} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                {/* Symbol */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">
                    銘柄コード <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="例: 7203.T, AAPL, VOO"
                    value={formSymbol}
                    onChange={e => setFormSymbol(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono"
                  />
                </div>

                {/* Market */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">投資対象国</label>
                  <select
                    value={formMarket}
                    onChange={e => handleMarketChange(e.target.value as 'JP' | 'foreign')}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground"
                  >
                    <option value="JP">日本</option>
                    <option value="foreign">海外</option>
                  </select>
                </div>
              </div>

              {/* Name */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-foreground">
                  銘柄名 <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="例: トヨタ自動車, Apple Inc."
                  value={formName}
                  onChange={e => setFormName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-medium"
                />
              </div>

              <div className="grid grid-cols-3 gap-4">
                {/* Asset Class */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">資産クラス</label>
                  <select
                    value={formAssetClass}
                    onChange={e => handleAssetClassChange(e.target.value as 'stock' | 'bond' | 'fund')}
                    className="w-full px-2 py-2 text-xs bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground"
                  >
                    <option value="stock">株式</option>
                    <option value="bond">債券</option>
                    <option value="fund">投信</option>
                  </select>
                </div>

                {/* Sub Type */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">
                    サブタイプ {formAssetClass !== 'stock' && <span className="text-muted-foreground font-normal">(株式のみ)</span>}
                  </label>
                  <select
                    value={formSubType}
                    disabled={formAssetClass !== 'stock'}
                    onChange={e => handleSubTypeChange(e.target.value)}
                    className="w-full px-2 py-2 text-xs bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <option value="-">-</option>
                    <option value="individual">個別株</option>
                    <option value="etf">ETF</option>
                    <option value="reit">REIT</option>
                  </select>
                </div>

                {/* Exposure */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">エクスポージャ</label>
                  <select
                    value={formExposure}
                    disabled={formAssetClass === 'bond'}
                    onChange={e => setFormExposure(e.target.value)}
                    className="w-full px-2 py-2 text-xs bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <option value="stock">株式</option>
                    <option value="bond">債券</option>
                    <option value="reit">REIT</option>
                    <option value="gold">金</option>
                    <option value="fund">投信・コモディティ</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                {/* Currency */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">取引通貨</label>
                  <select
                    value={formCurrency}
                    onChange={e => setFormCurrency(e.target.value as 'JPY' | 'USD')}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono"
                  >
                    <option value="JPY">JPY</option>
                    <option value="USD">USD</option>
                  </select>
                </div>

                {/* Price Unit */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">価格単位 (除数)</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={formPriceUnit}
                    onChange={e => setFormPriceUnit(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono font-medium"
                  />
                </div>

                {/* Is Active display */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">有効状態</label>
                  <div className="flex items-center h-[38px]">
                    <span className="text-sm text-foreground font-medium">有効</span>
                  </div>
                </div>
              </div>

              {/* Notes */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-foreground">メモ / 備考</label>
                <textarea
                  placeholder="アセットアロケーション用のタグやメモなど"
                  value={formNotes}
                  onChange={e => setFormNotes(e.target.value)}
                  rows={2}
                  className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground"
                />
              </div>

              {/* Actions */}
              <div className="flex justify-end gap-3 pt-3 border-t border-border/40">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2 text-xs font-semibold bg-secondary hover:bg-secondary/80 text-secondary-foreground rounded-lg transition-all cursor-pointer"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="px-5 py-2 text-xs font-bold gradient-bg text-white rounded-lg hover:opacity-95 shadow-md flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                >
                  {createMutation.isPending && <Loader2 className="h-4.5 w-4.5 animate-spin" />}
                  <span>登録する</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT MODAL DIALOG */}
      {isEditOpen && editingSecurity && (
        <div className="fixed inset-0 bg-background/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="glass-panel max-w-lg w-full p-6 rounded-2xl space-y-5 shadow-2xl relative border border-border bg-card/95">
            <button
              onClick={() => setIsEditOpen(false)}
              className="absolute top-4 right-4 p-1 hover:bg-muted rounded-full text-muted-foreground hover:text-foreground transition-all cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="space-y-1">
              <h2 className="text-xl font-bold text-foreground">銘柄属性の編集</h2>
              <p className="text-xs text-muted-foreground">「{editingSecurity.symbol}」の基本情報を変更します。</p>
            </div>

            <form onSubmit={handleSubmitEdit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                {/* Symbol (Disabled in edit typically, but enabled if needed) */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">銘柄コード</label>
                  <input
                    type="text"
                    disabled
                    value={formSymbol}
                    className="w-full px-3 py-2 text-sm bg-muted border border-border/60 rounded-xl text-muted-foreground font-mono cursor-not-allowed"
                  />
                </div>

                {/* Market */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">投資対象国</label>
                  <select
                    value={formMarket}
                    onChange={e => handleMarketChange(e.target.value as 'JP' | 'foreign')}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground"
                  >
                    <option value="JP">日本</option>
                    <option value="foreign">海外</option>
                  </select>
                </div>
              </div>

              {/* Name */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-foreground">
                  銘柄名 <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="例: トヨタ自動車, Apple Inc."
                  value={formName}
                  onChange={e => setFormName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-medium"
                />
              </div>

              <div className="grid grid-cols-3 gap-4">
                {/* Asset Class */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">資産クラス</label>
                  <select
                    value={formAssetClass}
                    onChange={e => handleAssetClassChange(e.target.value as 'stock' | 'bond' | 'fund')}
                    className="w-full px-2 py-2 text-xs bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground"
                  >
                    <option value="stock">株式</option>
                    <option value="bond">債券</option>
                    <option value="fund">投信</option>
                  </select>
                </div>

                {/* Sub Type */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">
                    サブタイプ {formAssetClass !== 'stock' && <span className="text-muted-foreground font-normal">(株式のみ)</span>}
                  </label>
                  <select
                    value={formSubType}
                    disabled={formAssetClass !== 'stock'}
                    onChange={e => handleSubTypeChange(e.target.value)}
                    className="w-full px-2 py-2 text-xs bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <option value="-">-</option>
                    <option value="individual">個別株</option>
                    <option value="etf">ETF</option>
                    <option value="reit">REIT</option>
                  </select>
                </div>

                {/* Exposure */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">エクスポージャ</label>
                  <select
                    value={formExposure}
                    onChange={e => setFormExposure(e.target.value)}
                    className="w-full px-2 py-2 text-xs bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-semibold"
                  >
                    <option value="stock">株式</option>
                    <option value="bond">債券</option>
                    <option value="reit">REIT</option>
                    <option value="gold">金</option>
                    <option value="fund">投信・コモディティ</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                {/* Currency */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">取引通貨</label>
                  <select
                    value={formCurrency}
                    onChange={e => setFormCurrency(e.target.value as 'JPY' | 'USD')}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono"
                  >
                    <option value="JPY">JPY</option>
                    <option value="USD">USD</option>
                  </select>
                </div>

                {/* Price Unit */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">価格単位 (除数)</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={formPriceUnit}
                    onChange={e => setFormPriceUnit(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono font-medium"
                  />
                </div>

                {/* Is Active toggle */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">有効状態</label>
                  <div className="flex items-center h-[38px]">
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formIsActive}
                        onChange={e => setFormIsActive(e.target.checked)}
                        className="rounded border-border focus:ring-primary h-4.5 w-4.5 bg-background"
                      />
                      <span className="text-sm text-foreground font-medium">
                        {formIsActive ? '有効' : '無効'}
                      </span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Notes */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-foreground">メモ / 備考</label>
                <textarea
                  placeholder="アセットアロケーション用のタグやメモなど"
                  value={formNotes}
                  onChange={e => setFormNotes(e.target.value)}
                  rows={2}
                  className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground"
                />
              </div>

              {/* Actions */}
              <div className="flex justify-end gap-3 pt-3 border-t border-border/40">
                <button
                  type="button"
                  onClick={() => setIsEditOpen(false)}
                  className="px-4 py-2 text-xs font-semibold bg-secondary hover:bg-secondary/80 text-secondary-foreground rounded-lg transition-all cursor-pointer"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  disabled={updateMutation.isPending}
                  className="px-5 py-2 text-xs font-bold gradient-bg text-white rounded-lg hover:opacity-95 shadow-md flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                >
                  {updateMutation.isPending && <Loader2 className="h-4.5 w-4.5 animate-spin" />}
                  <span>更新する</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
