import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '@/api/client';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip
} from 'recharts';
import {
  Plus,
  Download,
  Edit2,
  Trash,
  Loader2,
  X,
  AlertTriangle,
  Gift,
  CheckSquare,
  Square,
  Search,
  RefreshCw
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
  market: 'JP' | 'US';
  asset_class: string;
  price_unit?: number;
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

interface Dividend {
  id: number;
  security_id: number;
  ex_date: string;
  payment_date: string | null;
  amount_per_share: number;
  quantity: number;
  fx_rate: number | null;
  account_id: number;
  account_type: string;
  account?: Account;
  is_received: boolean;
  notes: string | null;
  jp_tax_rate: number;
  us_withholding_rate: number | null;
  amount_after_tax_local: number;
  amount_after_tax_jpy: number;
  tags: Tag[];
}

interface DividendSummary {
  annual: Record<string, number>;
  monthly: Record<string, number>;
}

interface AppSetting {
  key: string;
  value: string;
}

export const DividendsPage: React.FC = () => {
  const queryClient = useQueryClient();

  // Filters State
  const [searchQuery, setSearchQuery] = useState('');
  const [accountFilter, setAccountFilter] = useState('all');
  const [receivedFilter, setReceivedFilter] = useState('unreceived'); // all / received / unreceived
  const [tagFilter, setTagFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 6);
    return d.toISOString().split('T')[0];
  });
  const [dateTo, setDateTo] = useState('');

  // Dialog / Modal State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editingDividend, setEditingDividend] = useState<Dividend | null>(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [deletingDividend, setDeletingDividend] = useState<Dividend | null>(null);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);

  // Bulk deletion selection state
  const [selectedIds, setSelectedIds] = useState<number[]>([]);



  // Custom select query state
  const [secQuery, setSecQuery] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);

  // Summary selection state (show confirmed only vs all)
  const [summaryOnlyReceived, setSummaryOnlyReceived] = useState<boolean | null>(null); // null means all

  // Notification Banner Hook
  const { notification, showNotification, clearNotification } = useNotification();

  // Confirm states
  const [confirmDeleteTag, setConfirmDeleteTag] = useState<{ id: number, name: string } | null>(null);

  // Form State
  const [formSecurityId, setFormSecurityId] = useState<number | ''>('');
  const [formExDate, setFormExDate] = useState(new Date().toISOString().split('T')[0]);
  const [formPaymentDate, setFormPaymentDate] = useState('');
  const [formAmountPerShare, setFormAmountPerShare] = useState('');
  const [formQuantity, setFormQuantity] = useState('');
  const [formFxRate, setFormFxRate] = useState('');
  const [formAccountId, setFormAccountId] = useState<number | ''>('');
  const [formIsReceived, setFormIsReceived] = useState(false);
  const [formSelectedTagIds, setFormSelectedTagIds] = useState<number[]>([]);
  const [formNewTagName, setFormNewTagName] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formAmountAfterTaxLocal, setFormAmountAfterTaxLocal] = useState('');
  const [formAmountAfterTaxJpy, setFormAmountAfterTaxJpy] = useState('');

  // Tax override / preview fields (estimated on client-side)
  const [estimatedJpTax, setEstimatedJpTax] = useState(0.20315);
  const [estimatedUsTax, setEstimatedUsTax] = useState(0.10);
  const [estimatedNetLocal, setEstimatedNetLocal] = useState(0);
  const [estimatedNetJpy, setEstimatedNetJpy] = useState(0);

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  interface PaginatedResponse<T> {
    total: number;
    items: T[];
  }

  // Queries
  const { data: dividendsPage = { total: 0, items: [] }, isLoading: isDivsLoading } = useQuery<PaginatedResponse<Dividend>>({
    queryKey: [
      'dividends',
      {
        page: currentPage,
        pageSize,
        q: searchQuery,
        account_id: accountFilter !== 'all' ? Number(accountFilter) : undefined,
        is_received: receivedFilter === 'received' ? true : receivedFilter === 'unreceived' ? false : undefined,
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
      if (accountFilter !== 'all') params.append('account_id', accountFilter);
      if (receivedFilter === 'received') params.append('is_received', 'true');
      if (receivedFilter === 'unreceived') params.append('is_received', 'false');
      if (tagFilter !== 'all') params.append('tag_id', tagFilter === 'untagged' ? '-1' : tagFilter);
      if (dateFrom) params.append('start_date', dateFrom);
      if (dateTo) params.append('end_date', dateTo);

      return client.get<PaginatedResponse<Dividend>>(`dividends?${params.toString()}`);
    },
  });

  const dividends = dividendsPage?.items ?? [];
  const totalCount = dividendsPage?.total ?? 0;

  const { data: securitiesPage } = useQuery<{ total: number; items: Security[] }>({
    queryKey: ['securities-all'],
    queryFn: () => client.get<{ total: number; items: Security[] }>('securities?limit=1000'),
  });
  const securities = securitiesPage?.items ?? [];

  const { data: tags = [] } = useQuery<Tag[]>({
    queryKey: ['tags'],
    queryFn: () => client.get<Tag[]>('tags'),
  });

  const { data: settings = [] } = useQuery<AppSetting[]>({
    queryKey: ['settings'],
    queryFn: () => client.get<AppSetting[]>('settings'),
  });

  const { data: accounts = [] } = useQuery<Account[]>({
    queryKey: ['accounts'],
    queryFn: () => client.get<Account[]>('accounts'),
  });

  // Query summary based on filter
  const { data: summaryData } = useQuery<DividendSummary>({
    queryKey: ['dividends-summary', summaryOnlyReceived],
    queryFn: () => {
      const q = summaryOnlyReceived !== null ? `?is_received=${summaryOnlyReceived}` : '';
      return client.get<DividendSummary>(`dividends/summary${q}`);
    },
  });

  // Mutations
  const createMutation = useMutation({
    mutationFn: (payload: Omit<Dividend, 'id' | 'account' | 'tags' | 'account_type' | 'jp_tax_rate' | 'us_withholding_rate' | 'amount_after_tax_local' | 'amount_after_tax_jpy'> & { tag_ids: number[]; amount_after_tax_local: number | null; amount_after_tax_jpy: number | null }) => client.post<Dividend>('dividends', payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dividends'] });
      queryClient.invalidateQueries({ queryKey: ['dividends-summary'] });
      setIsCreateOpen(false);
      showNotification('success', '配当記録を登録しました。');
      resetForm();
    },
    onError: (err: Error) => {
      showNotification('error', err?.message || '配当記録の登録に失敗しました。');
    }
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: Omit<Dividend, 'id' | 'account' | 'tags' | 'account_type' | 'jp_tax_rate' | 'us_withholding_rate' | 'amount_after_tax_local' | 'amount_after_tax_jpy'> & { tag_ids: number[]; amount_after_tax_local: number | null; amount_after_tax_jpy: number | null } }) =>
      client.put<Dividend>(`dividends/${id}`, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dividends'] });
      queryClient.invalidateQueries({ queryKey: ['dividends-summary'] });
      setIsEditOpen(false);
      showNotification('success', '配当記録を更新しました。');
      resetForm();
    },
    onError: (err: Error) => {
      showNotification('error', err?.message || '配当記録の更新に失敗しました。');
    }
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => client.delete(`dividends/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dividends'] });
      queryClient.invalidateQueries({ queryKey: ['dividends-summary'] });
      setIsDeleteOpen(false);
      showNotification('success', '配当記録を削除しました。');
      setSelectedIds(prev => prev.filter(id => id !== deletingDividend?.id));
      setDeletingDividend(null);
    },
    onError: (err: Error) => {
      showNotification('error', err?.message || '配当記録の削除に失敗しました。');
    }
  });

  // Bulk Delete Mutation
  const bulkDeleteMutation = useMutation({
    mutationFn: async (ids: number[]) => {
      const results = await Promise.allSettled(
        ids.map(id => client.delete(`dividends/${id}`).then(() => id))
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
      queryClient.invalidateQueries({ queryKey: ['dividends'] });
      queryClient.invalidateQueries({ queryKey: ['dividends-summary'] });
      
      if (data.failedErrors.length > 0) {
        setSelectedIds(prev => prev.filter(id => !data.succeededIds.includes(id)));
        showNotification(
          'error',
          `${data.totalCount}件中、${data.failedErrors.length}件の配当記録削除に失敗しました（${data.succeededIds.length}件成功）。`
        );
      } else {
        showNotification('success', `選択した ${data.totalCount} 件の配当記録を削除しました。`);
        setSelectedIds([]);
      }
      setIsBulkDeleteOpen(false);
    },
    onError: (err: Error) => {
      showNotification('error', err?.message || '配当記録の一括削除に失敗しました。');
    }
  });

  // Toggle Received inline patch
  const toggleReceivedMutation = useMutation({
    mutationFn: ({ id, isReceived }: { id: number; isReceived: boolean }) =>
      client.patch<Dividend>(`dividends/${id}/received?is_received=${isReceived}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dividends'] });
      queryClient.invalidateQueries({ queryKey: ['dividends-summary'] });
      showNotification('success', '受取状態を更新しました。');
    },
    onError: (err: Error) => {
      showNotification('error', err?.message || '受取状態の更新に失敗しました。');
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



  const selectedSecurity = securities.find(s => s.id === formSecurityId);

  // Determine Labels based on Asset Class
  const quantityLabel = selectedSecurity
    ? selectedSecurity.asset_class === 'stock'
      ? '株数'
      : selectedSecurity.asset_class === 'fund'
      ? '口数'
      : selectedSecurity.asset_class === 'bond'
      ? '額面'
      : '数量'
    : '配当数量';

  const amountLabel = selectedSecurity
    ? selectedSecurity.asset_class === 'fund'
      ? '10,000口当たり分配金'
      : selectedSecurity.asset_class === 'bond'
      ? '利金 (100円当たり)'
      : '1株配当金'
    : '1株配当金';

  const amountPlaceholder = selectedSecurity
    ? selectedSecurity.asset_class === 'fund'
      ? '分配金(10,000口当たり)'
      : selectedSecurity.asset_class === 'bond'
      ? '利金(100円当たり)'
      : '1株あたり金額'
    : '1株あたり金額';

  const dialogTitlePrefix = selectedSecurity
    ? selectedSecurity.asset_class === 'fund'
      ? '分配金'
      : selectedSecurity.asset_class === 'bond'
      ? '利金'
      : '配当金'
    : '配当金';

  // Extract Tax Settings
  useEffect(() => {
    if (settings && settings.length > 0) {
      const jpTax = settings.find(s => s.key === 'jp_dividend_tax_rate');
      const usTax = settings.find(s => s.key === 'us_withholding_tax_rate');
      if (jpTax) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setEstimatedJpTax(parseFloat(jpTax.value));
      }
      if (usTax) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setEstimatedUsTax(parseFloat(usTax.value));
      }
    }
  }, [settings]);

  // Recalculate on-the-fly estimated after-tax amounts in UI Form
  useEffect(() => {
    const qty = parseFloat(formQuantity) || 0;
    const amount = parseFloat(formAmountPerShare) || 0;
    const rate = parseFloat(formFxRate) || 1.0;

    const isNisa = accounts.find(a => a.id === formAccountId)?.is_nisa || false;
    const jpTaxRate = isNisa ? 0 : estimatedJpTax;
    const usTaxRate = selectedSecurity?.market === 'US' ? estimatedUsTax : 0;

    const divisor = selectedSecurity?.price_unit || 1;
    let localNet: number;
    let jpyNet: number;

    if (selectedSecurity?.currency === 'JPY') {
      localNet = (qty * amount / divisor) * (1 - jpTaxRate);
      localNet = Math.ceil(localNet);
      jpyNet = localNet;
    } else { // USD
      const afterUsTax = (qty * amount / divisor) * (1 - usTaxRate);
      localNet = afterUsTax * (1 - jpTaxRate);
      jpyNet = localNet * rate;
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEstimatedNetLocal(localNet);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEstimatedNetJpy(jpyNet);
  }, [formQuantity, formAmountPerShare, formFxRate, formAccountId, accounts, selectedSecurity, estimatedJpTax, estimatedUsTax]);

  const resetForm = () => {
    setFormSecurityId('');
    setFormExDate(new Date().toISOString().split('T')[0]);
    setFormPaymentDate('');
    setFormAmountPerShare('');
    setFormQuantity('');
    setFormFxRate('');
    setFormAccountId(accounts[0]?.id || '');
    setFormIsReceived(false);
    setFormSelectedTagIds([]);
    setFormNewTagName('');
    setFormNotes('');
    setFormAmountAfterTaxLocal('');
    setFormAmountAfterTaxJpy('');
    setEditingDividend(null);
  };

  const openCreateDialog = () => {
    resetForm();
    setIsCreateOpen(true);
  };

  const openEditDialog = (div: Dividend) => {
    setEditingDividend(div);
    setFormSecurityId(div.security_id);
    setFormExDate(div.ex_date);
    setFormPaymentDate(div.payment_date || '');
    setFormAmountPerShare(String(div.amount_per_share));
    setFormQuantity(String(div.quantity));
    setFormFxRate(div.fx_rate ? String(div.fx_rate) : '');
    setFormAccountId(div.account_id);
    setFormIsReceived(div.is_received);
    setFormSelectedTagIds(div.tags.map(t => t.id));
    setFormAmountAfterTaxLocal(div.amount_after_tax_local ? String(div.amount_after_tax_local) : '');
    setFormAmountAfterTaxJpy(div.amount_after_tax_jpy ? String(div.amount_after_tax_jpy) : '');
    setFormNotes(div.notes || '');
    setIsEditOpen(true);
  };

  const handlePaymentDateChange = async (date: string) => {
    setFormPaymentDate(date);
    if (!date) return;
    if (selectedSecurity?.currency === 'USD') {
      try {
        const res = await client.get<{ rate: number }>(`rates/usd_jpy?date=${date}`);
        if (res && typeof res.rate === 'number') {
          setFormFxRate(String(res.rate));
          if (formAmountAfterTaxLocal) {
            const localVal = parseFloat(formAmountAfterTaxLocal);
            if (!isNaN(localVal)) {
              setFormAmountAfterTaxJpy(String(Math.round(localVal * res.rate)));
            }
          }
        }
      } catch (err) {
        console.error('Failed to fetch USD/JPY rate:', err);
      }
    }
  };

  const handleFxRateChange = (rateStr: string) => {
    setFormFxRate(rateStr);
    if (formAmountAfterTaxLocal && rateStr) {
      const localVal = parseFloat(formAmountAfterTaxLocal);
      const rateVal = parseFloat(rateStr);
      if (!isNaN(localVal) && !isNaN(rateVal)) {
        setFormAmountAfterTaxJpy(String(Math.round(localVal * rateVal)));
      }
    }
  };

  const handleAmountAfterTaxLocalChange = (valStr: string) => {
    setFormAmountAfterTaxLocal(valStr);
    if (!valStr) {
      setFormAmountAfterTaxJpy('');
      return;
    }
    const val = parseFloat(valStr);
    if (isNaN(val)) return;

    if (selectedSecurity?.currency === 'JPY') {
      setFormAmountAfterTaxJpy(String(Math.ceil(val)));
    } else if (selectedSecurity?.currency === 'USD') {
      if (formFxRate) {
        const rate = parseFloat(formFxRate);
        if (!isNaN(rate)) {
          setFormAmountAfterTaxJpy(String(Math.round(val * rate)));
        }
      }
    }
  };

  const recalculateJpyAmount = () => {
    if (!formAmountAfterTaxLocal || selectedSecurity?.currency !== 'USD') return;
    const localVal = parseFloat(formAmountAfterTaxLocal);
    const rateVal = parseFloat(formFxRate || '0');
    if (!isNaN(localVal) && !isNaN(rateVal) && rateVal > 0) {
      setFormAmountAfterTaxJpy(String(Math.round(localVal * rateVal)));
    }
  };

  const handleCreateDividend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formSecurityId || !formExDate || !formAmountPerShare || !formQuantity || !formAccountId) {
      showNotification('error', '必須項目が入力されていません。');
      return;
    }

    const payload = {
      security_id: Number(formSecurityId),
      ex_date: formExDate,
      payment_date: formPaymentDate || null,
      amount_per_share: Number(formAmountPerShare),
      quantity: Number(formQuantity),
      fx_rate: selectedSecurity?.currency === 'USD' ? Number(formFxRate || 1.0) : null,
      account_id: Number(formAccountId),
      is_received: formIsReceived,
      tag_ids: formSelectedTagIds,
      notes: formNotes.trim() || null,
      amount_after_tax_local: formAmountAfterTaxLocal ? Number(formAmountAfterTaxLocal) : null,
      amount_after_tax_jpy: formAmountAfterTaxJpy ? Number(formAmountAfterTaxJpy) : null,
    };

    createMutation.mutate(payload);
  };

  const handleEditDividend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDividend) return;
    if (!formSecurityId || !formExDate || !formAmountPerShare || !formQuantity || !formAccountId) {
      showNotification('error', '必須項目が入力されていません。');
      return;
    }

    const payload = {
      security_id: Number(formSecurityId),
      ex_date: formExDate,
      payment_date: formPaymentDate || null,
      amount_per_share: Number(formAmountPerShare),
      quantity: Number(formQuantity),
      fx_rate: selectedSecurity?.currency === 'USD' ? Number(formFxRate || 1.0) : null,
      account_id: Number(formAccountId),
      is_received: formIsReceived,
      tag_ids: formSelectedTagIds,
      notes: formNotes.trim() || null,
      amount_after_tax_local: formAmountAfterTaxLocal ? Number(formAmountAfterTaxLocal) : null,
      amount_after_tax_jpy: formAmountAfterTaxJpy ? Number(formAmountAfterTaxJpy) : null,
    };

    updateMutation.mutate({ id: editingDividend.id, payload });
  };

  const handleAddNewTag = () => {
    if (!formNewTagName.trim()) return;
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

  const triggerDelete = (div: Dividend) => {
    setDeletingDividend(div);
    setIsDeleteOpen(true);
  };

  const confirmDelete = () => {
    if (deletingDividend) {
      deleteMutation.mutate(deletingDividend.id);
    }
  };

  const toggleReceivedInline = (id: number, currentVal: boolean) => {
    toggleReceivedMutation.mutate({ id, isReceived: !currentVal });
  };

  // Prefetch next page
  const totalPages = Math.ceil(totalCount / pageSize) || 1;
  useEffect(() => {
    if (currentPage < totalPages) {
      const nextPage = currentPage + 1;
      const params = new URLSearchParams();
      params.append('skip', String((nextPage - 1) * pageSize));
      params.append('limit', String(pageSize));
      if (searchQuery) params.append('q', searchQuery);
      if (accountFilter !== 'all') params.append('account_id', accountFilter);
      if (receivedFilter === 'received') params.append('is_received', 'true');
      if (receivedFilter === 'unreceived') params.append('is_received', 'false');
      if (tagFilter !== 'all') params.append('tag_id', tagFilter === 'untagged' ? '-1' : tagFilter);
      if (dateFrom) params.append('start_date', dateFrom);
      if (dateTo) params.append('end_date', dateTo);

      queryClient.prefetchQuery({
        queryKey: [
          'dividends',
          {
            page: nextPage,
            pageSize,
            q: searchQuery,
            account_id: accountFilter !== 'all' ? Number(accountFilter) : undefined,
            is_received: receivedFilter === 'received' ? true : receivedFilter === 'unreceived' ? false : undefined,
            tag_id: tagFilter === 'untagged' ? -1 : (tagFilter !== 'all' ? Number(tagFilter) : undefined),
            start_date: dateFrom || undefined,
            end_date: dateTo || undefined,
          }
        ],
        queryFn: () => client.get<PaginatedResponse<Dividend>>(`dividends?${params.toString()}`),
      });
    }
  }, [currentPage, pageSize, searchQuery, accountFilter, receivedFilter, tagFilter, dateFrom, dateTo, totalPages, queryClient]);

  // Server-side CSV Download
  const downloadCsv = async () => {
    const params = new URLSearchParams();
    params.append('format', 'csv');
    if (searchQuery) params.append('q', searchQuery);
    if (accountFilter !== 'all') params.append('account_id', accountFilter);
    if (receivedFilter === 'received') params.append('is_received', 'true');
    if (receivedFilter === 'unreceived') params.append('is_received', 'false');
    if (tagFilter !== 'all') params.append('tag_id', tagFilter === 'untagged' ? '-1' : tagFilter);
    if (dateFrom) params.append('start_date', dateFrom);
    if (dateTo) params.append('end_date', dateTo);

    try {
      const blob = await client.get<Blob>(`dividends?${params.toString()}`);
      downloadBlobAsCsv(blob, `dividends_${new Date().toISOString().split('T')[0]}.csv`);
    } catch {
      showNotification('error', 'CSVのダウンロードに失敗しました。');
    }
  };



  // Prepare Chart Data
  const monthlyChartData = summaryData?.monthly
    ? Object.entries(summaryData.monthly)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-12) // Show last 12 months
      .map(([key, value]) => ({
        month: key.substring(5) + '月',
        amount: value,
      }))
    : [];

  const formatJPY = (val: number) => {
    return new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'JPY', maximumFractionDigits: 0 }).format(val);
  };

  const formatLocal = (val: number, currency: 'JPY' | 'USD') => {
    if (currency === 'USD') {
      return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }).format(val);
    }
    return formatJPY(val);
  };

  // Pagination logic
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + dividends.length, totalCount);
  const paginatedDividends = dividends;
  const filteredDividends = dividends;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCurrentPage(1);
  }, [searchQuery, accountFilter, receivedFilter, tagFilter, dateFrom, dateTo]);

  return (
    <div className="space-y-6">
      {/* Toast Banner */}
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
        isOpen={isDeleteOpen && deletingDividend !== null}
        title="配当金の削除"
        message="選択された配当受領記録を削除しますか？&#10;この操作は配当の年間集計データから即時反映され、削除されます。取り消しはできません。"
        type="danger"
        confirmText={deleteMutation.isPending ? "削除中..." : "削除する"}
        onConfirm={confirmDelete}
        onCancel={() => setIsDeleteOpen(false)}
      />

      {/* Monthly Chart & Aggregate Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Monthly Received Bar Chart */}
        <div className="glass-panel p-6 rounded-2xl lg:col-span-2 space-y-4 shadow-sm">
          <div className="flex justify-between items-center border-b border-border/30 pb-3">
            <div className="flex items-center gap-2">
              <Gift className="h-5 w-5 text-primary" />
              <h2 className="text-base font-bold text-foreground">インカム推移（確定日） (直近12ヶ月)</h2>
            </div>
            <div className="flex gap-1 bg-muted/60 p-0.5 rounded-lg border border-border/40 text-xs font-semibold">
              <button
                onClick={() => setSummaryOnlyReceived(null)}
                className={`px-3 py-1 rounded-md transition-all cursor-pointer ${summaryOnlyReceived === null ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
              >
                全配当予定
              </button>
              <button
                onClick={() => setSummaryOnlyReceived(true)}
                className={`px-3 py-1 rounded-md transition-all cursor-pointer ${summaryOnlyReceived === true ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
              >
                受取済のみ
              </button>
            </div>
          </div>

          <div className="h-56 w-full">
            {monthlyChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-muted-foreground text-xs font-medium">
                集計できる配当実績がありません。
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyChartData} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                  <XAxis dataKey="month" stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} />
                  <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} axisLine={false} tickFormatter={(val) => `¥${val.toLocaleString()}`} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'rgba(30, 41, 59, 0.9)',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      borderRadius: '12px',
                    }}
                    labelStyle={{ color: '#94a3b8', fontSize: '11px' }}
                    itemStyle={{ color: '#fff', fontSize: '12px', fontWeight: 'bold' }}
                    formatter={(value: unknown) => [formatJPY(Number(value)), '受領額']}
                  />
                  <Bar dataKey="amount" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Annual Summary Card */}
        <div className="glass-panel p-6 rounded-2xl space-y-4 shadow-sm flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-border/30 pb-3">
              <CheckSquare className="h-5 w-5 text-primary" />
              <h3 className="font-bold text-foreground text-base">年間配当の集計</h3>
            </div>
            <div className="space-y-4 max-h-40 overflow-y-auto">
              {summaryData?.annual && Object.keys(summaryData.annual).length > 0 ? (
                Object.entries(summaryData.annual)
                  .sort((a, b) => b[0].localeCompare(a[0]))
                  .map(([year, amt]) => (
                    <div key={year} className="flex justify-between items-center">
                      <span className="text-sm font-semibold text-foreground">{year} 年</span>
                      <span className="font-mono font-bold text-foreground text-base">{formatJPY(amt)}</span>
                    </div>
                  ))
              ) : (
                <div className="text-xs text-muted-foreground py-4 text-center">年間データなし</div>
              )}
            </div>
          </div>
          <div className="text-[11px] text-muted-foreground leading-normal border-t border-border/30 pt-3">
            ※ 上記集計は全て税引後の手取り受取額ベースです。為替レートが登録されている外貨建て配当は円換算して合算されます。
          </div>
        </div>
      </div>

      {/* Search & Filters (CRUD Search Layout Pattern) */}
      <div className="glass-panel p-5 rounded-2xl space-y-4 shadow-sm">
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

          {/* Account Filter */}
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

          {/* Received Status Filter */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground">受取状況</label>
            <select
              value={receivedFilter}
              onChange={e => setReceivedFilter(e.target.value)}
              className="w-full px-3 py-1.5 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground"
            >
              <option value="all">すべて</option>
              <option value="received">受領済 (Confirmed)</option>
              <option value="unreceived">未受領 (Pending)</option>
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

          {/* Ex-date range */}
          <div className="sm:col-span-2 space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground">権利確定日 (From ~ To)</label>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={dateFrom}
                onChange={e => setDateFrom(e.target.value)}
                className="w-full px-3 py-1.5 text-xs bg-background border border-border/60 rounded-xl focus:outline-none text-foreground"
              />
              <span className="text-muted-foreground text-xs">~</span>
              <input
                type="date"
                value={dateTo}
                onChange={e => setDateTo(e.target.value)}
                className="w-full px-3 py-1.5 text-xs bg-background border border-border/60 rounded-xl focus:outline-none text-foreground"
              />
            </div>
          </div>

          {/* Clear Filters */}
          <div className="sm:col-span-2 flex justify-end">
            <button
              onClick={() => {
                setSearchQuery('');
                setAccountFilter('all');
                setReceivedFilter('all');
                setTagFilter('all');
                setDateFrom('');
                setDateTo('');
              }}
              className="px-4 py-1.5 text-xs font-semibold bg-secondary hover:bg-secondary/80 text-secondary-foreground rounded-xl transition-all cursor-pointer flex items-center gap-1.5 h-[38px] mt-auto"
            >
              <X className="h-4 w-4" />
              <span>検索条件をクリア</span>
            </button>
          </div>
        </div>

        {/* Actions Row */}
        <div className="flex justify-between items-center pt-2 border-t border-border/30">
          <div className="text-xs text-muted-foreground font-mono">
            検索結果: {totalCount} 件
          </div>
          <div className="flex items-center gap-3">
            {/* CSV Download */}
            <button
              onClick={downloadCsv}
              disabled={filteredDividends.length === 0}
              className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold bg-secondary hover:bg-secondary/80 text-secondary-foreground rounded-lg transition-all cursor-pointer disabled:opacity-50"
              title="配当履歴CSVダウンロード"
            >
              <Download className="h-4 w-4" />
              <span>CSVダウンロード</span>
            </button>

            {/* Bulk Delete */}
            <button
              onClick={() => setIsBulkDeleteOpen(true)}
              disabled={selectedIds.length === 0}
              className={`flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${selectedIds.length > 0
                  ? 'bg-destructive/15 hover:bg-destructive/20 border border-destructive/30 text-rose-600 dark:text-rose-400 cursor-pointer'
                  : 'bg-muted text-muted-foreground border border-transparent cursor-not-allowed opacity-50'
                }`}
              title="選択した配当記録を一括削除"
            >
              <Trash className="h-4 w-4" />
              <span>一括削除 ({selectedIds.length})</span>
            </button>

            {/* New Dividend Button */}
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

      {/* Dividends Results Table */}
      <div className="glass-panel rounded-2xl overflow-hidden shadow-lg border border-border/30">
        {isDivsLoading ? (
          <div className="h-96 flex flex-col items-center justify-center gap-3 text-muted-foreground">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <span>配当履歴をロード中...</span>
          </div>
        ) : filteredDividends.length === 0 ? (
          <div className="h-96 flex flex-col items-center justify-center gap-4 text-muted-foreground p-6 text-center">
            <Gift className="h-10 w-10 text-muted-foreground/60" />
            <div>
              <p className="font-semibold text-lg">配当履歴データが見つかりません</p>
              <p className="text-sm">検索条件を変更するか、手動で新しい配当実績を登録してください。</p>
            </div>
            <button
              onClick={openCreateDialog}
              className="px-4 py-2 text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/95 rounded-lg shadow-sm transition-all"
            >
              最初の配当データを記録する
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
                      checked={paginatedDividends.length > 0 && paginatedDividends.every(d => selectedIds.includes(d.id))}
                      onChange={(e) => {
                        const pageIds = paginatedDividends.map(d => d.id);
                        if (e.target.checked) {
                          setSelectedIds(prev => Array.from(new Set([...prev, ...pageIds])));
                        } else {
                          setSelectedIds(prev => prev.filter(id => !pageIds.includes(id)));
                        }
                      }}
                      className="rounded border-border text-primary focus:ring-primary/30 h-4 w-4 cursor-pointer"
                    />
                  </th>
                  <th className="px-5 py-3.5 font-semibold">確定日</th>
                  <th className="px-5 py-3.5 font-semibold">支払日</th>
                  <th className="px-5 py-3.5 font-semibold">銘柄</th>
                  <th className="px-4 py-3.5 text-center font-semibold">口座</th>
                  <th className="px-4 py-3.5 text-right font-semibold">1株配当</th>
                  <th className="px-4 py-3.5 text-right font-semibold">保有数量</th>
                  <th className="px-4 py-3.5 text-right font-semibold">手取り額 (現地)</th>
                  <th className="px-4 py-3.5 text-right font-semibold">手取り額 (JPY)</th>
                  <th className="px-4 py-3.5 text-center font-semibold">受取</th>
                  <th className="px-4 py-3.5 text-center font-semibold">為替レート</th>
                  <th className="px-4 py-3.5 font-semibold">タグ</th>
                  <th className="px-5 py-3.5 text-right font-semibold">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30 bg-card/10">
                {paginatedDividends.map((div) => {
                  const sec = securities.find(s => s.id === div.security_id);
                  return (
                    <tr
                      key={div.id}
                      className={`hover:bg-muted/20 transition-colors group ${!div.is_received ? 'bg-muted/10 opacity-70' : ''
                        }`}
                    >
                      {/* Bulk Selection Checkbox */}
                      <td className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(div.id)}
                          onChange={() => {
                            setSelectedIds(prev =>
                              prev.includes(div.id) ? prev.filter(id => id !== div.id) : [...prev, div.id]
                            );
                          }}
                          className="rounded border-border text-primary focus:ring-primary/30 h-4 w-4 cursor-pointer"
                        />
                      </td>

                      {/* Ex-date */}
                      <td className="px-5 py-3.5 font-mono text-muted-foreground whitespace-nowrap">
                        {div.ex_date}
                      </td>

                      {/* Payment-date */}
                      <td className="px-5 py-3.5 font-mono text-muted-foreground whitespace-nowrap">
                        {div.payment_date || '-'}
                      </td>

                      {/* Security */}
                      <td className="px-5 py-3.5 font-medium text-foreground">
                        {sec ? (
                          <Link to={`/securities/${sec.id}`} className="hover:text-primary transition-colors block">
                            <div className="font-bold font-mono tracking-tight hover:underline">{sec.symbol}</div>
                            <div className="text-xs text-muted-foreground truncate max-w-[120px] hover:underline" title={sec.name}>{sec.name}</div>
                          </Link>
                        ) : (
                          <span className="text-muted-foreground">不明な銘柄</span>
                        )}
                      </td>

                      {/* Account */}
                      <td className="px-4 py-3.5 text-center text-xs font-semibold text-foreground">
                        {div.account?.name || div.account_type}
                      </td>

                      {/* DPS */}
                      <td className="px-4 py-3.5 text-right font-mono font-semibold text-foreground">
                        {sec?.currency === 'USD'
                          ? `$${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(div.amount_per_share))}`
                          : `¥${new Intl.NumberFormat('ja-JP', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(div.amount_per_share))}`}
                      </td>

                      {/* Quantity */}
                      <td className="px-4 py-3.5 text-right font-mono font-semibold text-foreground">
                        {new Intl.NumberFormat('ja-JP', { minimumFractionDigits: 0, maximumFractionDigits: 1 }).format(Number(div.quantity))}
                      </td>

                      {/* Local Net */}
                      <td className="px-4 py-3.5 text-right font-mono font-semibold text-foreground">
                        {formatLocal(div.amount_after_tax_local, sec?.currency || 'JPY')}
                      </td>

                      {/* Jpy Net */}
                      <td className="px-4 py-3.5 text-right font-mono font-bold text-foreground">
                        {formatJPY(div.amount_after_tax_jpy)}
                      </td>

                      {/* Received Checkbox Toggle */}
                      <td className="px-4 py-3.5 text-center">
                        <button
                          type="button"
                          onClick={() => toggleReceivedInline(div.id, div.is_received)}
                          className="text-primary hover:scale-105 transition-transform inline-block cursor-pointer"
                        >
                          {div.is_received ? (
                            <CheckSquare className="h-5 w-5 text-emerald-500 stroke-[2.5]" />
                          ) : (
                            <Square className="h-5 w-5 text-muted-foreground" />
                          )}
                        </button>
                      </td>

                      {/* Fx Rate */}
                      <td className="px-4 py-3.5 text-center font-mono text-xs text-muted-foreground">
                        {div.fx_rate
                          ? `¥${new Intl.NumberFormat('ja-JP', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(div.fx_rate))}`
                          : '-'}
                      </td>

                      {/* Tags */}
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1 max-w-[100px]">
                          {div.tags.map(t => (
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
                            onClick={() => openEditDialog(div)}
                            className="p-1 hover:bg-muted text-muted-foreground hover:text-foreground rounded-lg transition-all cursor-pointer"
                            title="編集"
                          >
                            <Edit2 className="h-3.8 w-3.8" />
                          </button>
                          <button
                            onClick={() => triggerDelete(div)}
                            className="p-1 hover:bg-rose-500/10 text-muted-foreground hover:text-rose-500 rounded-lg transition-all cursor-pointer"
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
        {!isDivsLoading && filteredDividends.length > 0 && (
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

      {/* CREATE DIVIDEND DIALOG */}
      {isCreateOpen && (
        <div className="fixed inset-0 bg-background/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="glass-panel max-w-lg w-full p-6 rounded-2xl space-y-4 shadow-2xl relative border border-border bg-card/95">
            <button
              onClick={() => setIsCreateOpen(false)}
              className="absolute top-4 right-4 p-1 hover:bg-muted rounded-full text-muted-foreground hover:text-foreground transition-all cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="space-y-1">
              <h2 className="text-xl font-bold text-foreground">新規{dialogTitlePrefix}の登録</h2>
              <p className="text-xs text-muted-foreground">受取{dialogTitlePrefix}の明細を入力してください。</p>
            </div>

            <form onSubmit={handleCreateDividend} className="space-y-4">
              <div className="space-y-1">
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
                              className={`w-full text-left px-3 py-2 text-xs rounded-lg hover:bg-primary/10 transition-colors flex justify-between items-center cursor-pointer ${formSecurityId === s.id ? 'bg-primary/10 text-primary font-bold' : 'text-foreground'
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

              <div className="grid grid-cols-2 gap-4">
                {/* Ex Date */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">
                    権利確定日 <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={formExDate}
                    onChange={e => setFormExDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground"
                  />
                </div>

                {/* Payment Date */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">支払日</label>
                  <input
                    type="date"
                    value={formPaymentDate}
                    onChange={e => handlePaymentDateChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                {/* Account Type */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">口座種別</label>
                  <select
                    value={formAccountId}
                    onChange={e => setFormAccountId(Number(e.target.value))}
                    className="w-full px-2 py-2 text-xs bg-background border border-border/60 rounded-xl focus:outline-none text-foreground"
                  >
                    {accounts.map(acc => (
                      <option key={acc.id} value={acc.id}>{acc.name}</option>
                    ))}
                  </select>
                </div>

                {/* Quantity */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">
                    {quantityLabel} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    placeholder={`${quantityLabel}を入力`}
                    value={formQuantity}
                    onChange={e => setFormQuantity(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono"
                  />
                </div>

                {/* Amount Per Share */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">
                    {amountLabel} {selectedSecurity && <span className="text-[10px] font-mono">({selectedSecurity.currency})</span>} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    placeholder={amountPlaceholder}
                    value={formAmountPerShare}
                    onChange={e => setFormAmountPerShare(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                {/* FX Rate */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">
                    為替レート {selectedSecurity?.currency !== 'USD' && <span className="text-[10px] text-muted-foreground font-normal">(USDのみ)</span>}
                  </label>
                  <input
                    type="number"
                    step="any"
                    disabled={selectedSecurity?.currency !== 'USD'}
                    placeholder="例: 155.20"
                    value={formFxRate}
                    onChange={e => handleFxRateChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                </div>

                {/* Received confirmation */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">受取状況</label>
                  <div className="flex items-center h-[38px]">
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formIsReceived}
                        onChange={e => setFormIsReceived(e.target.checked)}
                        className="rounded border-border focus:ring-primary h-4.5 w-4.5 bg-background"
                      />
                      <span className="text-sm text-foreground font-medium">受領済にする</span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Real-time estimation box */}
              {(parseFloat(formQuantity) > 0 && parseFloat(formAmountPerShare) > 0) && (
                <div className="p-3.5 bg-primary/5 rounded-xl border border-primary/10 space-y-2">
                  <div className="text-xs font-semibold text-primary">💰 税引後手取り予測額 (シミュレーション)</div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-muted-foreground">税率設定:</span>{' '}
                      <span className="font-semibold text-foreground font-mono">
                        {accounts.find(a => a.id === formAccountId)?.is_nisa ? 'NISA非課税 (0%)' : `日本国内: ${(estimatedJpTax * 100).toFixed(3)}%`}
                        {selectedSecurity?.market === 'US' && !accounts.find(a => a.id === formAccountId)?.is_nisa && ` + 米国源泉: ${(estimatedUsTax * 100).toFixed(1)}%`}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-muted-foreground">手取り額 (現地):</span>{' '}
                      <span className="font-mono font-bold text-foreground">
                        {formatLocal(estimatedNetLocal, selectedSecurity?.currency || 'JPY')}
                      </span>
                    </div>
                    {selectedSecurity?.currency === 'USD' && (
                      <div className="col-span-2 text-right border-t border-border/20 pt-1.5">
                        <span className="text-muted-foreground">手取り額 (JPY相当):</span>{' '}
                        <span className="font-mono font-extrabold text-primary text-sm">
                          {formatJPY(estimatedNetJpy)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Optional override tax fields */}
              <div className="grid grid-cols-2 gap-4 border border-dashed border-border/60 p-3 rounded-xl bg-muted/10">
                <div className="col-span-2 text-xs font-semibold text-foreground">
                  ⚙️ 税引後受取額の調整 (任意)
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-foreground font-medium">
                    税引後額 (現地) {selectedSecurity?.currency !== 'USD' && <span className="text-[9px] text-muted-foreground font-normal">(JPY建てと同じ)</span>}
                  </label>
                  <input
                    type="number"
                    step="any"
                    placeholder="未入力時は自動計算"
                    value={formAmountAfterTaxLocal}
                    onChange={e => handleAmountAfterTaxLocalChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <label className="text-[11px] font-bold text-foreground font-medium">
                      税引後額 (JPY)
                    </label>
                    {formAmountAfterTaxLocal && selectedSecurity?.currency === 'USD' && (
                      <button
                        type="button"
                        onClick={recalculateJpyAmount}
                        title="為替レートから再計算"
                        className="text-primary hover:text-primary/80 transition-colors p-0.5 cursor-pointer focus:outline-none"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    step="any"
                    placeholder="未入力時は自動計算"
                    value={formAmountAfterTaxJpy}
                    onChange={e => setFormAmountAfterTaxJpy(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono"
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
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold border transition-all ${formSelectedTagIds.includes(t.id)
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
                  placeholder="配当情報のメモなど"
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

      {/* EDIT DIVIDEND DIALOG */}
      {isEditOpen && editingDividend && (
        <div className="fixed inset-0 bg-background/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="glass-panel max-w-lg w-full p-6 rounded-2xl space-y-4 shadow-2xl relative border border-border bg-card/95">
            <button
              onClick={() => setIsEditOpen(false)}
              className="absolute top-4 right-4 p-1 hover:bg-muted rounded-full text-muted-foreground hover:text-foreground transition-all cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="space-y-1">
              <h2 className="text-xl font-bold text-foreground">{dialogTitlePrefix}情報の編集</h2>
              <p className="text-xs text-muted-foreground">既存の{dialogTitlePrefix}履歴を修正します。</p>
            </div>

            <form onSubmit={handleEditDividend} className="space-y-4">
              <div className="space-y-1">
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

              <div className="grid grid-cols-2 gap-4">
                {/* Ex Date */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">
                    権利確定日 <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={formExDate}
                    onChange={e => setFormExDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground"
                  />
                </div>

                {/* Payment Date */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">支払日</label>
                  <input
                    type="date"
                    value={formPaymentDate}
                    onChange={e => handlePaymentDateChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                {/* Account Type */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">口座種別</label>
                  <select
                    value={formAccountId}
                    onChange={e => setFormAccountId(Number(e.target.value))}
                    className="w-full px-2 py-2 text-xs bg-background border border-border/60 rounded-xl focus:outline-none text-foreground"
                  >
                    {accounts.map(acc => (
                      <option key={acc.id} value={acc.id}>{acc.name}</option>
                    ))}
                  </select>
                </div>

                {/* Quantity */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">
                    {quantityLabel} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    placeholder={`${quantityLabel}を入力`}
                    value={formQuantity}
                    onChange={e => setFormQuantity(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono"
                  />
                </div>

                {/* Amount Per Share */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">
                    {amountLabel} {selectedSecurity && <span className="text-[10px] font-mono">({selectedSecurity.currency})</span>} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    placeholder={amountPlaceholder}
                    value={formAmountPerShare}
                    onChange={e => setFormAmountPerShare(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                {/* FX Rate */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">
                    為替レート {selectedSecurity?.currency !== 'USD' && <span className="text-[10px] text-muted-foreground font-normal">(USDのみ)</span>}
                  </label>
                  <input
                    type="number"
                    step="any"
                    disabled={selectedSecurity?.currency !== 'USD'}
                    value={formFxRate}
                    onChange={e => handleFxRateChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                </div>

                {/* Received confirmation */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">受取状況</label>
                  <div className="flex items-center h-[38px]">
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formIsReceived}
                        onChange={e => setFormIsReceived(e.target.checked)}
                        className="rounded border-border focus:ring-primary h-4.5 w-4.5 bg-background"
                      />
                      <span className="text-sm text-foreground font-medium">受領済にする</span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Real-time estimation box */}
              {(parseFloat(formQuantity) > 0 && parseFloat(formAmountPerShare) > 0) && (
                <div className="p-3.5 bg-primary/5 rounded-xl border border-primary/10 space-y-2">
                  <div className="text-xs font-semibold text-primary">💰 税引後手取り予測額 (シミュレーション)</div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-muted-foreground">税率設定:</span>{' '}
                      <span className="font-semibold text-foreground font-mono">
                        {accounts.find(a => a.id === formAccountId)?.is_nisa ? 'NISA非課税 (0%)' : `日本国内: ${(estimatedJpTax * 100).toFixed(3)}%`}
                        {selectedSecurity?.market === 'US' && !accounts.find(a => a.id === formAccountId)?.is_nisa && ` + 米国源泉: ${(estimatedUsTax * 100).toFixed(1)}%`}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-muted-foreground">手取り額 (現地):</span>{' '}
                      <span className="font-mono font-bold text-foreground">
                        {formatLocal(estimatedNetLocal, selectedSecurity?.currency || 'JPY')}
                      </span>
                    </div>
                    {selectedSecurity?.currency === 'USD' && (
                      <div className="col-span-2 text-right border-t border-border/20 pt-1.5">
                        <span className="text-muted-foreground">手取り額 (JPY相当):</span>{' '}
                        <span className="font-mono font-extrabold text-primary text-sm">
                          {formatJPY(estimatedNetJpy)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Optional override tax fields */}
              <div className="grid grid-cols-2 gap-4 border border-dashed border-border/60 p-3 rounded-xl bg-muted/10">
                <div className="col-span-2 text-xs font-semibold text-foreground">
                  ⚙️ 税引後受取額の調整 (任意)
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-foreground font-medium">
                    税引後額 (現地) {selectedSecurity?.currency !== 'USD' && <span className="text-[9px] text-muted-foreground font-normal">(JPY建てと同じ)</span>}
                  </label>
                  <input
                    type="number"
                    step="any"
                    placeholder="未入力時は自動計算"
                    value={formAmountAfterTaxLocal}
                    onChange={e => handleAmountAfterTaxLocalChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <label className="text-[11px] font-bold text-foreground font-medium">
                      税引後額 (JPY)
                    </label>
                    {formAmountAfterTaxLocal && selectedSecurity?.currency === 'USD' && (
                      <button
                        type="button"
                        onClick={recalculateJpyAmount}
                        title="為替レートから再計算"
                        className="text-primary hover:text-primary/80 transition-colors p-0.5 cursor-pointer focus:outline-none"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    step="any"
                    placeholder="未入力時は自動計算"
                    value={formAmountAfterTaxJpy}
                    onChange={e => setFormAmountAfterTaxJpy(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground font-mono"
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
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold border transition-all ${formSelectedTagIds.includes(t.id)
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
                  placeholder="配当のメモ欄"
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

      {/* SINGLE DELETE CONFIRMATION DIALOG REMOVED - REPLACED BY ConfirmDialog AT TOP OF RENDER */}

      {/* BULK DELETE CONFIRMATION DIALOG */}
      {isBulkDeleteOpen && (
        <div className="fixed inset-0 bg-background/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="glass-panel max-sm:w-full max-w-sm p-6 rounded-2xl space-y-5 shadow-2xl border border-border bg-card/95">
            <div className="flex items-center gap-3 text-rose-500">
              <AlertTriangle className="h-6 w-6 shrink-0 animate-bounce" />
              <h3 className="text-lg font-bold">警告: 配当金の一括削除</h3>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">
              選択した <span className="font-semibold text-rose-500">{selectedIds.length} 件</span> の配当記録を一括削除しますか？<br />
              削除されたデータは元に戻せません。
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setIsBulkDeleteOpen(false)}
                className="px-4 py-2 text-xs font-semibold bg-secondary hover:bg-secondary/80 text-secondary-foreground rounded-lg transition-all cursor-pointer"
              >
                キャンセル
              </button>
              <button
                onClick={() => bulkDeleteMutation.mutate(selectedIds)}
                disabled={bulkDeleteMutation.isPending}
                className="px-5 py-2 text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white rounded-lg flex items-center gap-1.5 shadow-md transition-all cursor-pointer"
              >
                {bulkDeleteMutation.isPending && <Loader2 className="h-4.5 w-4.5 animate-spin" />}
                <span>一括削除する</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
