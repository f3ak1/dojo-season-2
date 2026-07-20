import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import {
  Search,
  Plus,
  Trash2,
  Download,
  Upload,
  Edit2,
  Trash,
  Loader2,
  X,
  FileText
} from 'lucide-react';
import { useNotification } from '@/hooks/useNotification';
import { Toast } from '@/components/Toast';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { downloadBlobAsCsv } from '@/utils/csv';

interface Security {
  id: number;
  symbol: string;
  name: string;
  currency: 'JPY' | 'USD';
  asset_class: string;
  price_unit: number;
}

interface Tag {
  id: number;
  name: string;
}

interface Account {
  id: number;
  name: string;
  is_nisa: boolean;
  brokerage?: string;
  account_number?: string;
  notes?: string;
}

interface Transaction {
  id: number;
  security_id: number;
  trade_date: string;
  trade_type: 'buy' | 'sell';
  quantity: number;
  price: number;
  commission: number;
  fx_rate: number | null;
  account_id: number;
  account_type: string;
  account?: Account;
  notes: string | null;
  tags: Tag[];
}

export interface PaginatedResponse<T> {
  total: number;
  items: T[];
}

export const TransactionsPage: React.FC = () => {
  const queryClient = useQueryClient();

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [accountFilter, setAccountFilter] = useState('all');
  const [tagFilter, setTagFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Selected row IDs for bulk delete
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  // Dialog / Modal states
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [deletingTransaction, setDeletingTransaction] = useState<Transaction | null>(null);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);

interface ImportPreviewRow {
  row_num: number;
  security_id: number;
  trade_date: string;
  trade_type: 'buy' | 'sell';
  symbol: string;
  name: string;
  quantity: number;
  price: number;
  commission: number;
  fx_rate: number | null;
  currency: string;
  account_id: number;
  account_type: string;
  notes: string | null;
  tags: string;
}

interface EditableImportRow extends ImportPreviewRow {
  selectedAccountId: number;
  selectedTagIds: number[];
}

interface ImportPreviewError {
  row: number;
  message: string;
}

interface ImportPreviewData {
  valid_rows: ImportPreviewRow[];
  errors: ImportPreviewError[];
  duplicates: ImportPreviewRow[];
}

  // CSV Import State
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<ImportPreviewData | null>(null);
  const [previewRows, setPreviewRows] = useState<EditableImportRow[]>([]);
  const [isUploading, setIsUploading] = useState(false);

  // Notification Banner Hook
  const { notification, showNotification, clearNotification } = useNotification();

  // Confirm states
  const [confirmDeleteTag, setConfirmDeleteTag] = useState<{ id: number, name: string } | null>(null);

  // Form State
  const [formSecurityId, setFormSecurityId] = useState<number | ''>('');
  const [formTradeDate, setFormTradeDate] = useState(new Date().toISOString().split('T')[0]);
  const [formTradeType, setFormTradeType] = useState<'buy' | 'sell'>('buy');
  const [formQuantity, setFormQuantity] = useState('');
  const [formPrice, setFormPrice] = useState('');
  const [formCommission, setFormCommission] = useState('0');
  const [formFxRate, setFormFxRate] = useState('');
  const [formAccountId, setFormAccountId] = useState<number | ''>('');
  const [formSelectedTagIds, setFormSelectedTagIds] = useState<number[]>([]);
  const [formNewTagName, setFormNewTagName] = useState('');
  const [formNotes, setFormNotes] = useState('');

  // Custom select query state
  const [secQuery, setSecQuery] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Fetch Queries
  const { data: transactionsPage = { total: 0, items: [] }, isLoading: isTxsLoading } = useQuery<PaginatedResponse<Transaction>>({
    queryKey: [
      'transactions',
      {
        page: currentPage,
        pageSize,
        q: searchQuery,
        trade_type: typeFilter !== 'all' ? typeFilter : undefined,
        account_id: accountFilter !== 'all' ? Number(accountFilter) : undefined,
        tag_id: tagFilter === 'untagged' ? -1 : (tagFilter !== 'all' ? Number(tagFilter) : undefined),
        start_date: dateFrom || undefined,
        end_date: dateTo || undefined,
      }
    ],
    queryFn: () => {
      const params = new URLSearchParams();
      params.append('skip', String((currentPage - 1) * pageSize));
      params.append('limit', String(pageSize));
      if (searchQuery) params.append('q', searchQuery);
      if (typeFilter !== 'all') params.append('trade_type', typeFilter);
      if (accountFilter !== 'all') params.append('account_id', accountFilter);
      if (tagFilter !== 'all') params.append('tag_id', tagFilter === 'untagged' ? '-1' : tagFilter);
      if (dateFrom) params.append('start_date', dateFrom);
      if (dateTo) params.append('end_date', dateTo);

      return client.get<PaginatedResponse<Transaction>>(`transactions?${params.toString()}`);
    },
  });

  const transactions = transactionsPage?.items ?? [];
  const totalCount = transactionsPage?.total ?? 0;

  const { data: securitiesPage } = useQuery<{ total: number; items: Security[] }>({
    queryKey: ['securities-all'],
    queryFn: () => client.get<{ total: number; items: Security[] }>('securities?limit=1000'),
  });
  const securities = securitiesPage?.items ?? [];

  const { data: tags = [] } = useQuery<Tag[]>({
    queryKey: ['tags'],
    queryFn: () => client.get<Tag[]>('tags'),
  });

  const { data: accounts = [] } = useQuery<Account[]>({
    queryKey: ['accounts'],
    queryFn: () => client.get<Account[]>('accounts'),
  });

  // Selected Security details helper
  const selectedSecurity = securities.find(s => s.id === formSecurityId);

  // Create Transaction Mutation
  const createMutation = useMutation({
    mutationFn: (payload: Omit<Transaction, 'id' | 'account' | 'tags' | 'account_type'> & { tag_ids: number[] }) => client.post<Transaction>('transactions', payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['holdings'] });
      queryClient.invalidateQueries({ queryKey: ['portfolio-summary'] });
      queryClient.invalidateQueries({ queryKey: ['portfolio-history'] });
      setIsCreateOpen(false);
      showNotification('success', '取引を登録しました。');
      resetForm();
    },
    onError: (err: Error) => {
      showNotification('error', err?.message || '取引の登録に失敗しました。');
    }
  });

  // Update Transaction Mutation
  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: Omit<Transaction, 'id' | 'account' | 'tags' | 'account_type'> & { tag_ids: number[] } }) =>
      client.put<Transaction>(`transactions/${id}`, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['holdings'] });
      queryClient.invalidateQueries({ queryKey: ['portfolio-summary'] });
      queryClient.invalidateQueries({ queryKey: ['portfolio-history'] });
      setIsEditOpen(false);
      showNotification('success', '取引を更新しました。');
      resetForm();
    },
    onError: (err: Error) => {
      showNotification('error', err?.message || '取引の更新に失敗しました。');
    }
  });

  // Delete Transaction Mutation
  const deleteMutation = useMutation({
    mutationFn: (id: number) => client.delete(`transactions/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['holdings'] });
      queryClient.invalidateQueries({ queryKey: ['portfolio-summary'] });
      queryClient.invalidateQueries({ queryKey: ['portfolio-history'] });
      setSelectedIds(prev => prev.filter(id => id !== deletingTransaction?.id));
      setIsDeleteOpen(false);
      showNotification('success', '取引を削除しました。');
      setDeletingTransaction(null);
    },
    onError: (err: Error) => {
      showNotification('error', err?.message || '取引の削除に失敗しました。');
    }
  });

  // Bulk Delete Mutation
  const bulkDeleteMutation = useMutation({
    mutationFn: async (ids: number[]) => {
      const results = await Promise.allSettled(
        ids.map(id => client.delete(`transactions/${id}`).then(() => id))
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
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['holdings'] });
      queryClient.invalidateQueries({ queryKey: ['portfolio-summary'] });
      queryClient.invalidateQueries({ queryKey: ['portfolio-history'] });
      
      if (data.failedErrors.length > 0) {
        setSelectedIds(prev => prev.filter(id => !data.succeededIds.includes(id)));
        showNotification(
          'error',
          `${data.totalCount}件中、${data.failedErrors.length}件の取引削除に失敗しました（${data.succeededIds.length}件成功）。`
        );
      } else {
        showNotification('success', `選択した ${data.totalCount} 件の取引を削除しました。`);
        setSelectedIds([]);
      }
      setIsBulkDeleteOpen(false);
    },
    onError: (err: Error) => {
      showNotification('error', err?.message || '取引の一括削除に失敗しました。');
    }
  });

  // Create Tag Mutation
  const createTagMutation = useMutation({
    mutationFn: (tagName: string) => client.post<Tag>('tags', { name: tagName }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['tags'] });
      setFormSelectedTagIds(prev => [...prev, data.id]);
      setFormNewTagName('');
      showNotification('success', `タグ「${data.name}」を作成しました。`);
    },
    onError: (err: Error) => {
      showNotification('error', err?.message || 'タグの作成に失敗しました。');
    }
  });

  // Delete Tag Mutation
  const deleteTagMutation = useMutation({
    mutationFn: (tagId: number) => client.delete(`tags/${tagId}`),
    onSuccess: (_, tagId) => {
      queryClient.invalidateQueries({ queryKey: ['tags'] });
      setFormSelectedTagIds(prev => prev.filter(id => id !== tagId));
      showNotification('success', 'タグを削除しました。');
    },
    onError: (err: Error) => {
      showNotification('error', err?.message || 'タグの削除に失敗しました。');
    }
  });

  const handleDeleteTag = (tagId: number) => {
    deleteTagMutation.mutate(tagId);
  };



  const resetForm = () => {
    setFormSecurityId('');
    setFormTradeDate(new Date().toISOString().split('T')[0]);
    setFormTradeType('buy');
    setFormQuantity('');
    setFormPrice('');
    setFormCommission('0');
    setFormFxRate('');
    setFormAccountId(accounts[0]?.id || '');
    setFormSelectedTagIds([]);
    setFormNewTagName('');
    setFormNotes('');
    setEditingTransaction(null);
  };

  const openCreateDialog = () => {
    resetForm();
    setIsCreateOpen(true);
  };

  const openEditDialog = (tx: Transaction) => {
    setEditingTransaction(tx);
    setFormSecurityId(tx.security_id);
    setFormTradeDate(tx.trade_date);
    setFormTradeType(tx.trade_type);
    setFormQuantity(String(tx.quantity));
    setFormPrice(String(tx.price));
    setFormCommission(String(tx.commission));
    setFormFxRate(tx.fx_rate ? String(tx.fx_rate) : '');
    setFormAccountId(tx.account_id);
    setFormSelectedTagIds(tx.tags.map(t => t.id));
    setFormNotes(tx.notes || '');
    setIsEditOpen(true);
  };

  const handleCreateTransaction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formSecurityId || !formTradeDate || !formQuantity || !formPrice || !formAccountId) {
      showNotification('error', '必須項目が入力されていません。');
      return;
    }

    if (selectedSecurity?.currency === 'USD') {
      if (!formFxRate || isNaN(Number(formFxRate)) || Number(formFxRate) <= 0) {
        showNotification('error', 'USD銘柄の場合は適用為替レートを入力してください。');
        return;
      }
    }

    const payload = {
      security_id: Number(formSecurityId),
      trade_date: formTradeDate,
      trade_type: formTradeType,
      quantity: Number(formQuantity),
      price: Number(formPrice),
      commission: Number(formCommission || 0),
      fx_rate: selectedSecurity?.currency === 'USD' ? Number(formFxRate) : null,
      account_id: Number(formAccountId),
      tag_ids: formSelectedTagIds,
      notes: formNotes.trim() || null,
    };

    createMutation.mutate(payload);
  };

  const handleEditTransaction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTransaction) return;
    if (!formSecurityId || !formTradeDate || !formQuantity || !formPrice || !formAccountId) {
      showNotification('error', '必須項目が入力されていません。');
      return;
    }

    if (selectedSecurity?.currency === 'USD') {
      if (!formFxRate || isNaN(Number(formFxRate)) || Number(formFxRate) <= 0) {
        showNotification('error', 'USD銘柄の場合は適用為替レートを入力してください。');
        return;
      }
    }

    const payload = {
      security_id: Number(formSecurityId),
      trade_date: formTradeDate,
      trade_type: formTradeType,
      quantity: Number(formQuantity),
      price: Number(formPrice),
      commission: Number(formCommission || 0),
      fx_rate: selectedSecurity?.currency === 'USD' ? Number(formFxRate) : null,
      account_id: Number(formAccountId),
      tag_ids: formSelectedTagIds,
      notes: formNotes.trim() || null,
    };

    updateMutation.mutate({ id: editingTransaction.id, payload });
  };

  const handleAddNewTag = () => {
    if (!formNewTagName.trim()) return;
    // Check duplicates locally
    const exists = tags.find(t => t.name.toLowerCase() === formNewTagName.trim().toLowerCase());
    if (exists) {
      if (!formSelectedTagIds.includes(exists.id)) {
        setFormSelectedTagIds(prev => [...prev, exists.id]);
      }
      setFormNewTagName('');
      return;
    }
    createTagMutation.mutate(formNewTagName.trim());
  };

  const toggleFormTag = (tagId: number) => {
    setFormSelectedTagIds(prev =>
      prev.includes(tagId) ? prev.filter(id => id !== tagId) : [...prev, tagId]
    );
  };

  const triggerDelete = (tx: Transaction) => {
    setDeletingTransaction(tx);
    setIsDeleteOpen(true);
  };

  const confirmDelete = () => {
    if (deletingTransaction) {
      deleteMutation.mutate(deletingTransaction.id);
    }
  };

  const triggerBulkDelete = () => {
    if (selectedIds.length === 0) return;
    setIsBulkDeleteOpen(true);
  };

  const confirmBulkDelete = () => {
    bulkDeleteMutation.mutate(selectedIds);
  };

  const toggleSelectRow = (id: number) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = (filteredTxs: Transaction[]) => {
    const filteredIds = filteredTxs.map(t => t.id);
    const allSelected = filteredIds.every(id => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds(prev => prev.filter(id => !filteredIds.includes(id)));
    } else {
      setSelectedIds(prev => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  // CSV Import flow
  const handleUploadFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setImportFile(e.target.files[0]);
      setImportPreview(null);
    }
  };

  const handlePreviewImport = async () => {
    if (!importFile) return;
    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', importFile);

      const resData = await client.postForm<ImportPreviewData>('transactions/import/preview', formData);
      setImportPreview(resData);
      
      // Initialize editable preview rows for valid_rows (which are the non-imported ones)
      const rowsWithDefaults = resData.valid_rows.map(row => ({
        ...row,
        selectedAccountId: row.account_id || (accounts[0]?.id || 1),
        selectedTagIds: [] // initial empty tags
      }));
      setPreviewRows(rowsWithDefaults);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'インポートプレビューの生成に失敗しました。';
      showNotification('error', message);
    } finally {
      setIsUploading(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview || previewRows.length === 0) return;
    setIsUploading(true);
    try {
      // Build final payload with selected accounts and tags for the new transactions
      const finalRows = previewRows.map(row => {
        const selectedTagsStr = tags
          .filter(t => row.selectedTagIds.includes(t.id))
          .map(t => t.name)
          .join(',');

        return {
          security_id: row.security_id,
          trade_date: row.trade_date,
          trade_type: row.trade_type,
          quantity: row.quantity,
          price: row.price,
          commission: row.commission,
          fx_rate: row.fx_rate,
          account_id: row.selectedAccountId,
          tags: selectedTagsStr,
          notes: row.notes,
        };
      });

      const res = await client.post<{ status: string; imported_count: number }>('transactions/import/confirm', finalRows);
      showNotification('success', `${res.imported_count} 件の取引データをインポートしました。`);
      
      // Reset import state
      setIsImportOpen(false);
      setImportFile(null);
      setImportPreview(null);
      setPreviewRows([]);

      // Reset to first page to display the newly imported records
      setCurrentPage(1);
      
      // Synchronously invalidate all related queries to force immediate refetch
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['transactions'] }),
        queryClient.invalidateQueries({ queryKey: ['holdings'] }),
        queryClient.invalidateQueries({ queryKey: ['portfolio-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['portfolio-history'] })
      ]);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'インポートの実行に失敗しました。';
      showNotification('error', message);
    } finally {
      setIsUploading(false);
    }
  };

  const handleRowAccountChange = (index: number, accountId: number) => {
    setPreviewRows(prev =>
      prev.map((row, idx) => (idx === index ? { ...row, selectedAccountId: accountId } : row))
    );
  };

  const handleRowTagToggle = (index: number, tagId: number) => {
    setPreviewRows(prev =>
      prev.map((row, idx) => {
        if (idx === index) {
          const selectedTagIds = row.selectedTagIds.includes(tagId)
            ? row.selectedTagIds.filter(id => id !== tagId)
            : [...row.selectedTagIds, tagId];
          return { ...row, selectedTagIds };
        }
        return row;
      })
    );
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

  useEffect(() => {
    if (currentPage < totalPages) {
      const nextPage = currentPage + 1;
      const params = new URLSearchParams();
      params.append('skip', String((nextPage - 1) * pageSize));
      params.append('limit', String(pageSize));
      if (searchQuery) params.append('q', searchQuery);
      if (typeFilter !== 'all') params.append('trade_type', typeFilter);
      if (accountFilter !== 'all') params.append('account_id', accountFilter);
      if (tagFilter !== 'all') params.append('tag_id', tagFilter === 'untagged' ? '-1' : tagFilter);
      if (dateFrom) params.append('start_date', dateFrom);
      if (dateTo) params.append('end_date', dateTo);

      queryClient.prefetchQuery({
        queryKey: [
          'transactions',
          {
            page: nextPage,
            pageSize,
            q: searchQuery,
            trade_type: typeFilter !== 'all' ? typeFilter : undefined,
            account_id: accountFilter !== 'all' ? Number(accountFilter) : undefined,
            tag_id: tagFilter === 'untagged' ? -1 : (tagFilter !== 'all' ? Number(tagFilter) : undefined),
            start_date: dateFrom || undefined,
            end_date: dateTo || undefined,
          }
        ],
        queryFn: () => client.get<PaginatedResponse<Transaction>>(`transactions?${params.toString()}`),
      });
    }
  }, [currentPage, pageSize, searchQuery, typeFilter, accountFilter, tagFilter, dateFrom, dateTo, totalPages, queryClient]);

  // Server-side CSV Download
  const downloadCsv = async () => {
    const params = new URLSearchParams();
    params.append('format', 'csv');
    if (searchQuery) params.append('q', searchQuery);
    if (typeFilter !== 'all') params.append('trade_type', typeFilter);
    if (accountFilter !== 'all') params.append('account_id', accountFilter);
    if (tagFilter !== 'all') params.append('tag_id', tagFilter === 'untagged' ? '-1' : tagFilter);
    if (dateFrom) params.append('start_date', dateFrom);
    if (dateTo) params.append('end_date', dateTo);

    try {
      const blob = await client.get<Blob>(`transactions?${params.toString()}`);
      downloadBlobAsCsv(blob, `transactions_${new Date().toISOString().split('T')[0]}.csv`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'CSVのダウンロードに失敗しました。';
      showNotification('error', message);
    }
  };

  // Pagination UI indices
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + transactions.length, totalCount);
  const paginatedTransactions = transactions;
  const filteredTransactions = transactions;

  // Reset page when filter changes
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCurrentPage(1);
  }, [searchQuery, typeFilter, accountFilter, tagFilter, dateFrom, dateTo]);

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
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
        isOpen={confirmDeleteTag !== null}
        title="タグの削除"
        message={`タグ「${confirmDeleteTag?.name}」を削除しますか？`}
        type="danger"
        confirmText="削除"
        onConfirm={() => {
          if (confirmDeleteTag) {
            handleDeleteTag(confirmDeleteTag.id);
            setConfirmDeleteTag(null);
          }
        }}
        onCancel={() => setConfirmDeleteTag(null)}
      />

      <ConfirmDialog
        isOpen={isDeleteOpen && deletingTransaction !== null}
        title="取引データの削除"
        message="この取引データを削除しますか？&#10;削除された取引情報は復元できません。"
        type="danger"
        confirmText={deleteMutation.isPending ? "削除中..." : "削除する"}
        onConfirm={confirmDelete}
        onCancel={() => setIsDeleteOpen(false)}
      />

      <ConfirmDialog
        isOpen={isBulkDeleteOpen}
        title="一括取引削除"
        message={`選択した ${selectedIds.length} 件の取引データを一括削除しますか？&#10;一括削除された取引情報は復元できません。`}
        type="danger"
        confirmText={bulkDeleteMutation.isPending ? "削除中..." : "一括削除する"}
        onConfirm={confirmBulkDelete}
        onCancel={() => setIsBulkDeleteOpen(false)}
      />

      {/* Filter Options (CRUD Search Area Layout) */}
      <div className="glass-panel p-5 rounded-2xl space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 items-end">
          {/* Text Search */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground">銘柄名 / コード</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                placeholder="7203.T, VOO, トヨタ..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground placeholder:text-muted-foreground"
              />
            </div>
          </div>

          {/* Trade Type Filter */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground">取引種別</label>
            <select
              value={typeFilter}
              onChange={e => setTypeFilter(e.target.value)}
              className="w-full px-3 py-1.5 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground"
            >
              <option value="all">すべて</option>
              <option value="buy">買付 (Buy)</option>
              <option value="sell">売却 (Sell)</option>
            </select>
          </div>

          {/* Account Type Filter */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground">口座種別</label>
            <select
              value={accountFilter}
              onChange={e => setAccountFilter(e.target.value)}
              className="w-full px-3 py-1.5 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground"
            >
              <option value="all">すべて</option>
              {accounts.map(acc => (
                <option key={acc.id} value={String(acc.id)}>{acc.name}</option>
              ))}
            </select>
          </div>

          {/* Tag Filter */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground">タグ</label>
            <select
              value={tagFilter}
              onChange={e => setTagFilter(e.target.value)}
              className="w-full px-3 py-1.5 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground"
            >
              <option value="all">すべて</option>
              <option value="untagged">タグなし</option>
              {tags.map(t => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>

          {/* Date Period Filter */}
          <div className="sm:col-span-2 space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground">取引期間 (From ~ To)</label>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={dateFrom}
                onChange={e => setDateFrom(e.target.value)}
                className="w-full px-3 py-1.5 text-xs bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 text-foreground"
              />
              <span className="text-muted-foreground text-xs">~</span>
              <input
                type="date"
                value={dateTo}
                onChange={e => setDateTo(e.target.value)}
                className="w-full px-3 py-1.5 text-xs bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 text-foreground"
              />
            </div>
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
              disabled={filteredTransactions.length === 0}
              className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold bg-secondary hover:bg-secondary/80 text-secondary-foreground rounded-lg transition-all cursor-pointer disabled:opacity-50"
              title="取引履歴CSVダウンロード"
            >
              <Download className="h-4 w-4" />
              <span>CSVダウンロード</span>
            </button>

            {/* CSV Import */}
            <button
              onClick={() => setIsImportOpen(true)}
              className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold bg-secondary hover:bg-secondary/80 text-secondary-foreground rounded-lg transition-all cursor-pointer"
              title="CSV一括取り込み"
            >
              <Upload className="h-4 w-4" />
              <span>CSVインポート</span>
            </button>

            {/* Bulk Delete */}
            <button
              onClick={triggerBulkDelete}
              disabled={selectedIds.length === 0}
              className={`flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                selectedIds.length > 0
                  ? 'bg-destructive/15 hover:bg-destructive/20 border border-destructive/30 text-rose-600 dark:text-rose-400 cursor-pointer'
                  : 'bg-muted text-muted-foreground border border-transparent cursor-not-allowed opacity-50'
              }`}
            >
              <Trash2 className="h-4 w-4" />
              <span>一括削除 ({selectedIds.length})</span>
            </button>

            {/* New Transaction */}
            <button
              onClick={openCreateDialog}
              className="flex items-center gap-1.5 px-4.5 py-1.5 text-xs font-bold gradient-bg rounded-lg hover:opacity-95 shadow-md transition-all text-white cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>取引の登録</span>
            </button>
          </div>
        </div>
      </div>

      {/* Results Table list */}
      <div className="glass-panel rounded-2xl overflow-hidden shadow-lg border border-border/30">
        {isTxsLoading ? (
          <div className="h-96 flex flex-col items-center justify-center gap-3 text-muted-foreground">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <span>約定履歴をロード中...</span>
          </div>
        ) : filteredTransactions.length === 0 ? (
          <div className="h-96 flex flex-col items-center justify-center gap-4 text-muted-foreground p-6 text-center">
            <FileText className="h-10 w-10 text-muted-foreground/60" />
            <div>
              <p className="font-semibold text-lg">取引履歴が見つかりません</p>
              <p className="text-sm">検索条件を変更するか、手動登録・CSVインポートを実行してください。</p>
            </div>
            <button
              onClick={openCreateDialog}
              className="px-4 py-2 text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/95 rounded-lg shadow-sm transition-all"
            >
              最初の取引を登録する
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
                        paginatedTransactions.length > 0 &&
                        paginatedTransactions.every(tx => selectedIds.includes(tx.id))
                      }
                      onChange={() => toggleSelectAll(paginatedTransactions)}
                      className="rounded border-border focus:ring-primary h-4 w-4 bg-background"
                    />
                  </th>
                  <th className="px-5 py-3.5 font-semibold">取引日</th>
                  <th className="px-5 py-3.5 font-semibold">銘柄</th>
                  <th className="px-4 py-3.5 text-center font-semibold">種別</th>
                  <th className="px-4 py-3.5 text-center font-semibold">口座</th>
                  <th className="px-4 py-3.5 text-right font-semibold">数量</th>
                  <th className="px-4 py-3.5 text-right font-semibold">単価</th>
                  <th className="px-4 py-3.5 text-right font-semibold">約定金額</th>
                  <th className="px-4 py-3.5 text-right font-semibold">手数料</th>
                  <th className="px-4 py-3.5 text-center font-semibold">為替レート</th>
                  <th className="px-4 py-3.5 font-semibold">タグ</th>
                  <th className="px-5 py-3.5 text-right font-semibold">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30 bg-card/10">
                {paginatedTransactions.map((tx) => {
                  const sec = securities.find(s => s.id === tx.security_id);
                  return (
                    <tr key={tx.id} className="hover:bg-muted/20 transition-colors group">
                      {/* Checkbox */}
                      <td className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(tx.id)}
                          onChange={() => toggleSelectRow(tx.id)}
                          className="rounded border-border focus:ring-primary h-4 w-4 bg-background cursor-pointer"
                        />
                      </td>

                      {/* Trade Date */}
                      <td className="px-5 py-3.5 font-mono text-muted-foreground whitespace-nowrap">
                        {tx.trade_date}
                      </td>

                      {/* Security details */}
                      <td className="px-5 py-3.5 max-w-[200px] truncate font-medium text-foreground">
                        {sec ? (
                          <Link to={`/securities/${sec.id}`} className="hover:text-primary transition-colors block">
                            <div className="font-bold font-mono tracking-tight hover:underline">{sec.symbol}</div>
                            <div className="text-xs text-muted-foreground truncate hover:underline" title={sec.name}>{sec.name}</div>
                          </Link>
                        ) : (
                          <span className="text-muted-foreground">不明な銘柄</span>
                        )}
                      </td>

                      {/* Trade Type */}
                      <td className="px-4 py-3.5 text-center">
                        <span className={`inline-block px-2.5 py-0.5 rounded text-xs font-semibold ${
                          tx.trade_type === 'buy'
                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                            : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                        }`}>
                          {tx.trade_type === 'buy' ? '買付' : '売却'}
                        </span>
                      </td>

                      {/* Account Type */}
                      <td className="px-4 py-3.5 text-center text-xs font-medium text-foreground">
                        {tx.account?.name || tx.account_type}
                      </td>

                      {/* Quantity */}
                      <td className="px-4 py-3.5 text-right font-mono font-semibold text-foreground">
                        {new Intl.NumberFormat('ja-JP', { minimumFractionDigits: 0, maximumFractionDigits: 1 }).format(Number(tx.quantity))}
                      </td>

                      {/* Price */}
                      <td className="px-4 py-3.5 text-right font-mono font-semibold text-foreground">
                        {sec?.currency === 'USD' 
                          ? `$${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(tx.price))}` 
                          : `¥${new Intl.NumberFormat('ja-JP', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(tx.price))}`}
                      </td>

                      {/* Execution Amount */}
                      <td className="px-4 py-3.5 text-right font-mono font-semibold text-foreground">
                        {(() => {
                          const unit = (sec && (sec.asset_class === 'bond' || sec.asset_class === 'fund') && sec.price_unit) ? sec.price_unit : 1;
                          const execAmount = Number(tx.quantity) * (Number(tx.price) / unit);
                          return sec?.currency === 'USD'
                            ? `$${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(execAmount)}`
                            : `¥${new Intl.NumberFormat('ja-JP', { minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(Math.round(execAmount))}`;
                        })()}
                      </td>

                      {/* Commission */}
                      <td className="px-4 py-3.5 text-right font-mono text-xs text-muted-foreground">
                        {tx.commission > 0
                          ? (sec?.currency === 'USD' ? `$${tx.commission}` : `¥${tx.commission.toLocaleString()}`)
                          : '-'
                        }
                      </td>

                      {/* FX Rate */}
                      <td className="px-4 py-3.5 text-center font-mono text-xs text-muted-foreground">
                        {tx.fx_rate 
                          ? `¥${new Intl.NumberFormat('ja-JP', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(tx.fx_rate))}` 
                          : '-'}
                      </td>

                      {/* Tags */}
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1 max-w-[150px]">
                          {tx.tags.map(t => (
                            <span key={t.id} className="text-[10px] bg-muted px-1.5 py-0.5 rounded font-medium text-muted-foreground">
                              {t.name}
                            </span>
                          ))}
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="px-5 py-3.5 text-right">
                        <div className="flex justify-end gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={() => openEditDialog(tx)}
                            className="p-1 hover:bg-muted text-muted-foreground hover:text-foreground rounded-lg transition-all"
                            title="編集"
                          >
                            <Edit2 className="h-3.8 w-3.8" />
                          </button>
                          <button
                            onClick={() => triggerDelete(tx)}
                            className="p-1 hover:bg-rose-500/10 text-muted-foreground hover:text-rose-500 rounded-lg transition-all"
                            title="削除"
                          >
                            <Trash className="h-3.8 w-3.8" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Row */}
        {!isTxsLoading && filteredTransactions.length > 0 && (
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

      {/* CREATE TRANSACTION DIALOG */}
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
              <h2 className="text-xl font-bold text-foreground">新規取引の登録</h2>
              <p className="text-xs text-muted-foreground">売買約定データを手動で入力してください。</p>
            </div>

            <form onSubmit={handleCreateTransaction} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                {/* Security select */}
                <div className="space-y-1 col-span-2">
                  <label className="text-xs font-bold text-foreground block">
                    対象銘柄 <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                      className="w-full px-3 py-2 text-left text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground flex justify-between items-center cursor-pointer"
                    >
                      <span>
                        {selectedSecurity 
                          ? `${selectedSecurity.symbol} - ${selectedSecurity.name}` 
                          : "銘柄を選択してください"}
                      </span>
                      <span className="text-xs text-muted-foreground">▼</span>
                    </button>
                    
                    {isDropdownOpen && (
                      <div className="absolute z-50 w-full mt-1.5 p-2 bg-card border border-border rounded-xl shadow-2xl space-y-2 max-h-60 overflow-y-auto backdrop-blur-md">
                        <input
                          type="text"
                          placeholder="Tickerまたは名称で検索..."
                          value={secQuery}
                          onChange={e => setSecQuery(e.target.value)}
                          className="w-full px-3 py-1.5 text-xs bg-background border border-border/60 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary text-foreground"
                          autoFocus
                        />
                        <div className="space-y-1">
                          {securities.filter(s =>
                            s.symbol.toLowerCase().includes(secQuery.toLowerCase()) ||
                            s.name.toLowerCase().includes(secQuery.toLowerCase())
                          ).length === 0 ? (
                            <div className="text-xs text-muted-foreground p-2 text-center">該当する銘柄がありません</div>
                          ) : (
                            securities.filter(s =>
                              s.symbol.toLowerCase().includes(secQuery.toLowerCase()) ||
                              s.name.toLowerCase().includes(secQuery.toLowerCase())
                            ).map(s => (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() => {
                                  setFormSecurityId(s.id);
                                  setIsDropdownOpen(false);
                                  setSecQuery('');
                                }}
                                className={`w-full text-left px-3 py-2 text-xs rounded-lg hover:bg-primary/10 transition-colors flex justify-between items-center cursor-pointer ${
                                  formSecurityId === s.id ? 'bg-primary/10 text-primary font-bold' : 'text-foreground'
                                }`}
                              >
                                <span>{s.symbol} - {s.name}</span>
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                {/* Trade Date */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">
                    取引日 <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={formTradeDate}
                    onChange={e => setFormTradeDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground"
                  />
                </div>

                {/* Account Type */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">口座種別</label>
                  <select
                    value={formAccountId}
                    onChange={e => setFormAccountId(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground"
                  >
                    {accounts.map(acc => (
                      <option key={acc.id} value={acc.id}>{acc.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                {/* Trade Type */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">取引種別</label>
                  <select
                    value={formTradeType}
                    onChange={e => setFormTradeType(e.target.value as 'buy' | 'sell')}
                    className="w-full px-2 py-2 text-xs bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground"
                  >
                    <option value="buy">買付 (Buy)</option>
                    <option value="sell">売却 (Sell)</option>
                  </select>
                </div>

                {/* Quantity */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">
                    取引数量 <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    placeholder="口・株数"
                    value={formQuantity}
                    onChange={e => setFormQuantity(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono"
                  />
                </div>

                {/* Price */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">
                    約定単価 {selectedSecurity && <span className="text-[10px] text-muted-foreground font-mono">({selectedSecurity.currency})</span>} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    placeholder="単価"
                    value={formPrice}
                    onChange={e => setFormPrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                {/* Commission */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">取引手数料</label>
                  <input
                    type="number"
                    step="any"
                    value={formCommission}
                    onChange={e => setFormCommission(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono"
                  />
                </div>

                {/* FX Rate */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">
                    適用為替レート {selectedSecurity?.currency !== 'USD' && <span className="text-[10px] text-muted-foreground font-normal">(USDのみ)</span>}
                  </label>
                  <input
                    type="number"
                    step="any"
                    disabled={selectedSecurity?.currency !== 'USD'}
                    placeholder="例: 155.20"
                    value={formFxRate}
                    onChange={e => setFormFxRate(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              {/* Tags Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-foreground block">タグ</label>
                <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto p-2 bg-muted/40 rounded-xl border border-border/60">
                  {tags.map(t => (
                    <span
                      key={t.id}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold border transition-all ${
                        formSelectedTagIds.includes(t.id)
                          ? 'bg-primary/10 border-primary text-primary'
                          : 'bg-background border-border/80 text-muted-foreground'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleFormTag(t.id)}
                        className="hover:text-foreground cursor-pointer focus:outline-none"
                      >
                        {t.name}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteTag({ id: t.id, name: t.name });
                        }}
                        className="ml-1 text-muted-foreground/60 hover:text-destructive text-[10px] font-bold cursor-pointer transition-all hover:bg-destructive/10 px-0.5 rounded"
                        title="削除"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  {tags.length === 0 && <span className="text-[11px] text-muted-foreground p-1">タグがありません。</span>}
                </div>
                <div className="flex gap-2 items-center mt-1">
                  <input
                    type="text"
                    placeholder="新しいタグ名を入力..."
                    value={formNewTagName}
                    onChange={e => setFormNewTagName(e.target.value)}
                    className="flex-1 px-3 py-1.5 text-xs bg-background border border-border/60 rounded-xl focus:outline-none text-foreground"
                  />
                  <button
                    type="button"
                    onClick={handleAddNewTag}
                    className="px-3 py-1.5 text-xs bg-secondary hover:bg-secondary/80 rounded-lg font-bold text-secondary-foreground transition-all cursor-pointer"
                  >
                    作成
                  </button>
                </div>
              </div>

              {/* Notes */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-foreground">備考 / メモ</label>
                <textarea
                  placeholder="取引の備考欄"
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

      {/* EDIT TRANSACTION DIALOG */}
      {isEditOpen && editingTransaction && (
        <div className="fixed inset-0 bg-background/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="glass-panel max-w-lg w-full p-6 rounded-2xl space-y-5 shadow-2xl relative border border-border bg-card/95">
            <button
              onClick={() => setIsEditOpen(false)}
              className="absolute top-4 right-4 p-1 hover:bg-muted rounded-full text-muted-foreground hover:text-foreground transition-all cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="space-y-1">
              <h2 className="text-xl font-bold text-foreground">取引の編集</h2>
              <p className="text-xs text-muted-foreground">既存の約定データを修正します。</p>
            </div>

            <form onSubmit={handleEditTransaction} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                {/* Security select */}
                <div className="space-y-1 col-span-2">
                  <label className="text-xs font-bold text-foreground block">対象銘柄</label>
                  <select
                    disabled
                    value={formSecurityId}
                    className="w-full px-3 py-2 text-sm bg-muted border border-border/60 rounded-xl text-muted-foreground cursor-not-allowed"
                  >
                    {securities.map(s => (
                      <option key={s.id} value={s.id}>{s.symbol} - {s.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                {/* Trade Date */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">
                    取引日 <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={formTradeDate}
                    onChange={e => setFormTradeDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground"
                  />
                </div>

                {/* Account Type */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">口座種別</label>
                  <select
                    value={formAccountId}
                    onChange={e => setFormAccountId(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground"
                  >
                    {accounts.map(acc => (
                      <option key={acc.id} value={acc.id}>{acc.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                {/* Trade Type */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">取引種別</label>
                  <select
                    value={formTradeType}
                    onChange={e => setFormTradeType(e.target.value as 'buy' | 'sell')}
                    className="w-full px-2 py-2 text-xs bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground"
                  >
                    <option value="buy">買付 (Buy)</option>
                    <option value="sell">売却 (Sell)</option>
                  </select>
                </div>

                {/* Quantity */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">
                    取引数量 <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    placeholder="数量"
                    value={formQuantity}
                    onChange={e => setFormQuantity(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono"
                  />
                </div>

                {/* Price */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">
                    約定単価 {selectedSecurity && <span className="text-[10px] text-muted-foreground font-mono">({selectedSecurity.currency})</span>} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    placeholder="単価"
                    value={formPrice}
                    onChange={e => setFormPrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                {/* Commission */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">取引手数料</label>
                  <input
                    type="number"
                    step="any"
                    value={formCommission}
                    onChange={e => setFormCommission(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono"
                  />
                </div>

                {/* FX Rate */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">
                    適用為替レート {selectedSecurity?.currency !== 'USD' && <span className="text-[10px] text-muted-foreground font-normal">(USDのみ)</span>}
                  </label>
                  <input
                    type="number"
                    step="any"
                    disabled={selectedSecurity?.currency !== 'USD'}
                    value={formFxRate}
                    onChange={e => setFormFxRate(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              {/* Tags Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-foreground block">タグ</label>
                <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto p-2 bg-muted/40 rounded-xl border border-border/60">
                  {tags.map(t => (
                    <span
                      key={t.id}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold border transition-all ${
                        formSelectedTagIds.includes(t.id)
                          ? 'bg-primary/10 border-primary text-primary'
                          : 'bg-background border-border/80 text-muted-foreground'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleFormTag(t.id)}
                        className="hover:text-foreground cursor-pointer focus:outline-none"
                      >
                        {t.name}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteTag({ id: t.id, name: t.name });
                        }}
                        className="ml-1 text-muted-foreground/60 hover:text-destructive text-[10px] font-bold cursor-pointer transition-all hover:bg-destructive/10 px-0.5 rounded"
                        title="削除"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2 items-center mt-1">
                  <input
                    type="text"
                    placeholder="新しいタグ名を入力..."
                    value={formNewTagName}
                    onChange={e => setFormNewTagName(e.target.value)}
                    className="flex-1 px-3 py-1.5 text-xs bg-background border border-border/60 rounded-xl focus:outline-none text-foreground"
                  />
                  <button
                    type="button"
                    onClick={handleAddNewTag}
                    className="px-3 py-1.5 text-xs bg-secondary hover:bg-secondary/80 rounded-lg font-bold text-secondary-foreground transition-all cursor-pointer"
                  >
                    作成
                  </button>
                </div>
              </div>

              {/* Notes */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-foreground">備考 / メモ</label>
                <textarea
                  placeholder="取引の備考欄"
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


      {/* CSV IMPORT DIALOG */}
      {isImportOpen && (
        <div className="fixed inset-0 bg-background/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="glass-panel max-w-5xl w-full p-6 rounded-2xl space-y-5 shadow-2xl relative border border-border bg-card/95">
            <button
              onClick={() => {
                setIsImportOpen(false);
                setImportFile(null);
                setImportPreview(null);
                setPreviewRows([]);
              }}
              className="absolute top-4 right-4 p-1 hover:bg-muted rounded-full text-muted-foreground hover:text-foreground transition-all cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="space-y-1">
              <h2 className="text-xl font-bold text-foreground">取引履歴 CSV インポート (SBI証券)</h2>
              <p className="text-xs text-muted-foreground">SBI証券からダウンロードした円貨・外貨の取引履歴CSVを取り込みます。</p>
            </div>

            <div className="space-y-4">
              {/* File selection */}
              {!importPreview ? (
                <div className="space-y-4">
                  <div className="p-8 bg-muted/40 rounded-2xl border-2 border-dashed border-border/80 flex flex-col items-center justify-center gap-3">
                    <FileText className="h-10 w-10 text-muted-foreground/60" />
                    <div className="text-xs text-muted-foreground text-center space-y-1">
                      <p className="font-semibold text-foreground">円貨または外貨のCSVファイルを選択してください</p>
                      <p>SBI証券の「取引履歴（円貨）.csv」または「取引履歴（外貨）.csv」の形式に対応しています。</p>
                    </div>
                    <label className="px-4 py-2 bg-secondary text-secondary-foreground hover:bg-secondary/80 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm mt-2">
                      ファイルを選択
                      <input
                        type="file"
                        accept=".csv"
                        onChange={handleUploadFileChange}
                        className="hidden"
                      />
                    </label>
                    {importFile && (
                      <span className="text-xs text-primary font-bold mt-1">選択中のファイル: {importFile.name}</span>
                    )}
                  </div>

                  <div className="flex justify-end gap-3 pt-3 border-t border-border/40">
                    <button
                      type="button"
                      onClick={() => setIsImportOpen(false)}
                      className="px-4 py-2 text-xs font-semibold bg-secondary hover:bg-secondary/80 text-secondary-foreground rounded-lg transition-all cursor-pointer"
                    >
                      キャンセル
                    </button>
                    <button
                      type="button"
                      disabled={!importFile || isUploading}
                      onClick={handlePreviewImport}
                      className="px-5 py-2 text-xs font-bold gradient-bg text-white rounded-lg hover:opacity-95 shadow-md flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                    >
                      {isUploading && <Loader2 className="h-4.5 w-4.5 animate-spin" />}
                      <span>プレビューを表示</span>
                    </button>
                  </div>
                </div>
              ) : (
                /* Import Preview Display */
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 rounded-xl text-center">
                      <div className="text-lg font-bold">{previewRows.length} 件</div>
                      <div className="text-[10px] font-semibold">取り込み可能な新規取引</div>
                    </div>
                    <div className="p-3 bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 rounded-xl text-center">
                      <div className="text-lg font-bold">{importPreview.duplicates.length} 件</div>
                      <div className="text-[10px] font-semibold">重複（取り込み済みのため除外）</div>
                    </div>
                    <div className="p-3 bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 rounded-xl text-center">
                      <div className="text-lg font-bold">{importPreview.errors.length} 件</div>
                      <div className="text-[10px] font-semibold">エラー行 (除外)</div>
                    </div>
                  </div>

                  {/* Errors log */}
                  {importPreview.errors.length > 0 && (
                    <div className="p-3 bg-rose-500/5 border border-rose-500/10 text-rose-500 rounded-xl space-y-1.5 max-h-24 overflow-y-auto">
                      <div className="text-xs font-bold">⚠️ エラー詳細:</div>
                      {importPreview.errors.map((err) => (
                        <div key={`err-${err.row}`} className="text-[11px] font-mono">
                          行 {err.row}: {err.message}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* New transactions list for selection */}
                  {previewRows.length > 0 ? (
                    <div className="space-y-2">
                      <div className="text-xs font-bold text-foreground">新規取り込み対象取引（口座種別とタグを選択してください）:</div>
                      <div className="overflow-x-auto border border-border/40 rounded-xl max-h-80">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="bg-muted/40 border-b border-border/40 font-semibold text-muted-foreground">
                              <th className="p-2.5">行</th>
                              <th className="p-2.5">取引日</th>
                              <th className="p-2.5">銘柄</th>
                              <th className="p-2.5">区分</th>
                              <th className="p-2.5 text-right">数量</th>
                              <th className="p-2.5 text-right">単価</th>
                              <th className="p-2.5 text-right">手数料</th>
                              <th className="p-2.5">為替</th>
                              <th className="p-2.5 w-44">口座種別</th>
                              <th className="p-2.5 w-60">タグ</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/30">
                            {previewRows.map((row, idx) => (
                              <tr key={`row-${row.row_num}`} className="hover:bg-muted/20">
                                <td className="p-2.5 font-mono text-muted-foreground">{row.row_num}</td>
                                <td className="p-2.5 font-mono">{row.trade_date}</td>
                                <td className="p-2.5 font-semibold">
                                  <div className="truncate max-w-[150px]" title={row.name}>
                                    {row.symbol} <span className="text-[10px] font-normal text-muted-foreground block">{row.name}</span>
                                  </div>
                                </td>
                                <td className="p-2.5">
                                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                    row.trade_type === 'buy'
                                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                      : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                  }`}>
                                    {row.trade_type === 'buy' ? '買付' : '売却'}
                                  </span>
                                </td>
                                <td className="p-2.5 text-right font-mono">{row.quantity}</td>
                                <td className="p-2.5 text-right font-mono">
                                  {row.price} <span className="text-[9px] text-muted-foreground">{row.currency}</span>
                                </td>
                                <td className="p-2.5 text-right font-mono">{row.commission}</td>
                                <td className="p-2.5 font-mono">{row.fx_rate ?? '-'}</td>
                                <td className="p-2.5">
                                  <select
                                    value={row.selectedAccountId}
                                    onChange={(e) => handleRowAccountChange(idx, Number(e.target.value))}
                                    className="w-full px-2 py-1 text-[11px] bg-background border border-border/80 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary"
                                  >
                                    {accounts.map(acc => (
                                      <option key={acc.id} value={acc.id}>{acc.name}</option>
                                    ))}
                                  </select>
                                </td>
                                <td className="p-2.5">
                                  <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
                                    {tags.map(tag => {
                                      const isSelected = row.selectedTagIds.includes(tag.id);
                                      return (
                                        <button
                                          key={tag.id}
                                          type="button"
                                          onClick={() => handleRowTagToggle(idx, tag.id)}
                                          className={`px-1.5 py-0.5 text-[9px] rounded-md border font-semibold transition-all cursor-pointer ${
                                            isSelected
                                              ? 'bg-primary/20 border-primary text-primary-foreground'
                                              : 'bg-muted/60 border-transparent text-muted-foreground hover:bg-muted'
                                          }`}
                                        >
                                          {tag.name}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <div className="p-8 text-center text-muted-foreground text-xs bg-muted/20 border border-border/20 rounded-xl">
                      取り込み可能な新しい取引データはありません。（すべて重複判定により除外されました）
                    </div>
                  )}

                  <div className="flex justify-between items-center pt-3 border-t border-border/40">
                    <button
                      type="button"
                      onClick={() => {
                        setImportPreview(null);
                        setImportFile(null);
                        setPreviewRows([]);
                      }}
                      className="px-4 py-2 text-xs font-semibold bg-secondary hover:bg-secondary/80 text-secondary-foreground rounded-lg transition-all cursor-pointer"
                    >
                      戻る
                    </button>
                    <button
                      type="button"
                      disabled={isUploading || previewRows.length === 0}
                      onClick={handleConfirmImport}
                      className="px-5 py-2 text-xs font-bold gradient-bg text-white rounded-lg hover:opacity-95 shadow-md flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                    >
                      {isUploading && <Loader2 className="h-4.5 w-4.5 animate-spin" />}
                      <span>登録する</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
