import React from 'react';
import { AlertTriangle, Info, X } from 'lucide-react';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  type?: 'danger' | 'info' | 'warning';
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  message,
  confirmText = '実行',
  cancelText = 'キャンセル',
  type = 'info',
  onConfirm,
  onCancel,
}) => {
  React.useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  const getHeaderIcon = () => {
    switch (type) {
      case 'danger':
        return <AlertTriangle className="h-6 w-6 text-rose-500 shrink-0" />;
      case 'warning':
        return <AlertTriangle className="h-6 w-6 text-amber-500 shrink-0" />;
      case 'info':
      default:
        return <Info className="h-6 w-6 text-blue-500 shrink-0" />;
    }
  };

  const getConfirmButtonClass = () => {
    switch (type) {
      case 'danger':
        return 'bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-md shadow-rose-600/10';
      case 'warning':
        return 'bg-amber-600 hover:bg-amber-700 text-white font-bold shadow-md shadow-amber-600/10';
      case 'info':
      default:
        return 'gradient-bg text-white font-bold shadow-md shadow-primary/10';
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-fade-in" role="dialog" aria-modal="true">
      <div className="glass-panel w-full max-w-md rounded-3xl overflow-hidden shadow-2xl border border-border/40 animate-slide-in flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border/30">
          <div className="flex items-center gap-2">
            {getHeaderIcon()}
            <h3 className="text-lg font-bold text-foreground">{title}</h3>
          </div>
          <button
            onClick={onCancel}
            className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-all cursor-pointer"
            aria-label="閉じる"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6">
          <p className="text-sm text-foreground/80 leading-relaxed whitespace-pre-line">
            {message}
          </p>
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-3 px-6 py-4 bg-muted/20 border-t border-border/30">
          <button
            onClick={onCancel}
            className="px-4 py-2.5 text-xs font-bold bg-muted hover:bg-muted/80 text-foreground rounded-xl transition-all cursor-pointer"
          >
            {cancelText}
          </button>
          <button
            onClick={onConfirm}
            className={`px-5 py-2.5 text-xs rounded-xl transition-all cursor-pointer ${getConfirmButtonClass()}`}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
};
