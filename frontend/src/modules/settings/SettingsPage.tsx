import React from 'react';
import { useNotification } from '@/hooks/useNotification';
import { Toast } from '@/components/Toast';

import { TaxSettings } from './components/TaxSettings';
import { AccountSettings } from './components/AccountSettings';
import { ImportExportSettings } from './components/ImportExportSettings';
import { SystemSettings, BatchSettings } from './components/SystemSettings';

export const SettingsPage: React.FC = () => {
  // Notification Toast Hook
  const { notification, showNotification, clearNotification } = useNotification();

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

      {/* Header */}
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold tracking-tight">環境設定</h1>
        <p className="text-muted-foreground">税率の定義、価格取得スケジュール、CSV・SQLiteファイルの入出力を行います。</p>
      </div>

      {/* 価格・指標バッチ手動実行 */}
      <BatchSettings showNotification={showNotification} />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Tax Settings Panel */}
        <div className="md:col-span-2">
          <TaxSettings showNotification={showNotification} />
        </div>

        {/* API Key Config Panel */}
        <div>
          <SystemSettings showNotification={showNotification} />
        </div>
      </div>

      {/* CSV Price Import & Backup/Restore Sections */}
      <ImportExportSettings showNotification={showNotification} />

      {/* 口座マスタ管理 Panel */}
      <AccountSettings showNotification={showNotification} />
    </div>
  );
};
