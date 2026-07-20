import React, { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { client } from '@/api/client';
import { Database, X } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';

export interface Account {
  id: number;
  name: string;
  is_nisa: boolean;
  brokerage?: string;
  account_number?: string;
  notes?: string;
  created_at: string;
}

interface AccountSettingsProps {
  showNotification: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const AccountSettings: React.FC<AccountSettingsProps> = ({ showNotification }) => {
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [accountForm, setAccountForm] = useState({
    name: '',
    is_nisa: false,
    brokerage: '',
    account_number: '',
    notes: '',
  });

  React.useEffect(() => {
    if (!isAccountModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsAccountModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isAccountModalOpen]);

  const { data: accounts = [], refetch: refetchAccounts } = useQuery<Account[]>({
    queryKey: ['accounts'],
    queryFn: () => client.get<Account[]>('accounts'),
  });

  const createAccountMutation = useMutation({
    mutationFn: (newAcc: Omit<Account, 'id' | 'created_at'>) => client.post<Account>('accounts', newAcc),
    onSuccess: () => {
      refetchAccounts();
      setIsAccountModalOpen(false);
      showNotification('success', '口座を作成しました。');
    },
    onError: (err: Error) => {
      showNotification('error', err?.message || '口座の作成に失敗しました。');
    }
  });

  const updateAccountMutation = useMutation({
    mutationFn: ({ id, data }: { id: number, data: Partial<Account> }) => client.put<Account>(`accounts/${id}`, data),
    onSuccess: () => {
      refetchAccounts();
      setIsAccountModalOpen(false);
      showNotification('success', '口座情報を更新しました。');
    },
    onError: (err: Error) => {
      showNotification('error', err?.message || '口座情報の更新に失敗しました。');
    }
  });

  const deleteAccountMutation = useMutation({
    mutationFn: (id: number) => client.delete<{ status: string; message: string }>(`accounts/${id}`),
    onSuccess: (res) => {
      refetchAccounts();
      showNotification('success', res.message || '口座を削除しました。');
    },
    onError: (err: Error) => {
      showNotification('error', err?.message || '口座の削除に失敗しました。取引データ等に紐づいている可能性があります。');
    }
  });

  const handleOpenCreateAccount = () => {
    setEditingAccount(null);
    setAccountForm({
      name: '',
      is_nisa: false,
      brokerage: '',
      account_number: '',
      notes: '',
    });
    setIsAccountModalOpen(true);
  };

  const handleOpenEditAccount = (acc: Account) => {
    setEditingAccount(acc);
    setAccountForm({
      name: acc.name,
      is_nisa: acc.is_nisa,
      brokerage: acc.brokerage || '',
      account_number: acc.account_number || '',
      notes: acc.notes || '',
    });
    setIsAccountModalOpen(true);
  };

  const handleSaveAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountForm.name.trim()) {
      showNotification('error', '口座名は必須項目です。');
      return;
    }
    const payload = {
      name: accountForm.name,
      is_nisa: accountForm.is_nisa,
      brokerage: accountForm.brokerage || undefined,
      account_number: accountForm.account_number || undefined,
      notes: accountForm.notes || undefined,
    };
    if (editingAccount) {
      updateAccountMutation.mutate({ id: editingAccount.id, data: payload });
    } else {
      createAccountMutation.mutate(payload);
    }
  };

  const handleDeleteAccount = (id: number) => {
    setConfirmDeleteId(id);
  };

  return (
    <div className="glass-panel p-6 rounded-2xl space-y-4">
      {/* Confirmation Dialogs */}
      <ConfirmDialog
        isOpen={confirmDeleteId !== null}
        title="口座の削除"
        message="この口座を削除してよろしいですか？"
        type="danger"
        confirmText="削除"
        onConfirm={() => {
          if (confirmDeleteId !== null) {
            deleteAccountMutation.mutate(confirmDeleteId);
            setConfirmDeleteId(null);
          }
        }}
        onCancel={() => setConfirmDeleteId(null)}
      />

      <div className="flex items-center justify-between border-b border-border/30 pb-3">
        <div className="flex items-center gap-2">
          <Database className="h-5 w-5 text-primary" />
          <h2 className="text-xl font-semibold">口座マスタ管理</h2>
        </div>
        <button
          onClick={handleOpenCreateAccount}
          className="px-4 py-2 text-xs font-bold bg-primary hover:bg-primary/95 text-primary-foreground rounded-xl transition-all cursor-pointer shadow-md shadow-primary/10"
        >
          新規口座追加
        </button>
      </div>

      <div className="border border-border/30 rounded-xl overflow-hidden">
        <table className="w-full text-xs text-left">
          <thead className="bg-muted/40 font-bold border-b border-border/30">
            <tr>
              <th className="px-4 py-3">口座名</th>
              <th className="px-4 py-3 text-center">NISA区分</th>
              <th className="px-4 py-3">証券会社</th>
              <th className="px-4 py-3">口座番号</th>
              <th className="px-4 py-3">備考</th>
              <th className="px-4 py-3 text-right">操作</th>
            </tr>
          </thead>
          <tbody>
            {accounts.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground font-semibold">
                  登録されている口座はありません。
                </td>
              </tr>
            ) : (
              accounts.map((acc) => (
                <tr key={acc.id} className="border-b border-border/20 last:border-0 hover:bg-muted/10">
                  <td className="px-4 py-3 font-bold text-foreground">{acc.name}</td>
                  <td className="px-4 py-3 text-center">
                    {acc.is_nisa ? (
                      <span className="px-2 py-0.5 text-[10px] font-black bg-purple-500/10 border border-purple-500/20 text-purple-600 dark:text-purple-400 rounded-md">
                        NISA
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 text-[10px] font-bold bg-muted text-muted-foreground border border-border/30 rounded-md">
                        課税
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground font-medium">{acc.brokerage || '-'}</td>
                  <td className="px-4 py-3 text-muted-foreground font-mono">{acc.account_number || '-'}</td>
                  <td className="px-4 py-3 text-muted-foreground max-w-[200px] truncate" title={acc.notes}>
                    {acc.notes || '-'}
                  </td>
                  <td className="px-4 py-3 text-right space-x-2">
                    <button
                      onClick={() => handleOpenEditAccount(acc)}
                      className="px-2.5 py-1.5 text-[11px] font-bold bg-muted hover:bg-muted/80 text-foreground rounded-lg transition-all cursor-pointer"
                    >
                      編集
                    </button>
                    <button
                      onClick={() => handleDeleteAccount(acc.id)}
                      className="px-2.5 py-1.5 text-[11px] font-bold bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/20 rounded-lg transition-all cursor-pointer"
                    >
                      削除
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Account Modal */}
      {isAccountModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in" role="dialog" aria-modal="true">
          <div className="glass-panel w-full max-w-md rounded-3xl overflow-hidden shadow-2xl flex flex-col border border-border/40 animate-slide-in">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-border/30">
              <h3 className="text-lg font-bold text-foreground">
                {editingAccount ? '口座情報を編集' : '新規口座を追加'}
              </h3>
              <button
                onClick={() => setIsAccountModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-all cursor-pointer"
                aria-label="閉じる"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAccount}>
              {/* Modal Content */}
              <div className="p-6 space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-foreground block">口座名 (必須)</label>
                  <input
                    type="text"
                    required
                    placeholder="例: SBI特定口座"
                    value={accountForm.name}
                    onChange={(e) => setAccountForm({ ...accountForm, name: e.target.value })}
                    className="w-full px-3 py-2 bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground text-sm font-semibold"
                  />
                </div>

                <div className="flex items-center justify-between p-3 bg-muted/30 border border-border/20 rounded-xl">
                  <span className="text-xs font-bold text-foreground">NISA口座として登録する</span>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={accountForm.is_nisa}
                      onChange={(e) => setAccountForm({ ...accountForm, is_nisa: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-muted-foreground/30 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary"></div>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-foreground block">証券会社名 (任意)</label>
                    <input
                      type="text"
                      placeholder="例: SBI証券"
                      value={accountForm.brokerage}
                      onChange={(e) => setAccountForm({ ...accountForm, brokerage: e.target.value })}
                      className="w-full px-3 py-2 bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground text-sm font-medium"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-foreground block">口座番号 (任意)</label>
                    <input
                      type="text"
                      placeholder="例: 123456"
                      value={accountForm.account_number}
                      onChange={(e) => setAccountForm({ ...accountForm, account_number: e.target.value })}
                      className="w-full px-3 py-2 bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground text-sm font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-foreground block">備考 (任意)</label>
                  <textarea
                    placeholder="口座に関するメモ"
                    rows={3}
                    value={accountForm.notes}
                    onChange={(e) => setAccountForm({ ...accountForm, notes: e.target.value })}
                    className="w-full px-3 py-2 bg-background border border-border/60 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary text-foreground text-sm font-medium resize-none"
                  />
                </div>
              </div>

              {/* Modal Footer */}
              <div className="flex justify-end gap-3 px-6 py-4 bg-muted/20 border-t border-border/30">
                <button
                  type="button"
                  onClick={() => setIsAccountModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold bg-muted hover:bg-muted/80 text-foreground rounded-xl transition-all cursor-pointer"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-xs font-bold gradient-bg text-white rounded-xl hover:opacity-95 shadow-md shadow-primary/10 transition-all cursor-pointer"
                >
                  {editingAccount ? '保存' : '作成'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
