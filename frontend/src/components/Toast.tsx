import React, { useEffect } from 'react';
import { Check, AlertTriangle, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info';

interface ToastProps {
  message: string;
  type: ToastType;
  onClose: () => void;
  duration?: number;
}

export const Toast: React.FC<ToastProps> = ({ message, type, onClose, duration = 4000 }) => {
  useEffect(() => {
    const timer = setTimeout(() => {
      onClose();
    }, duration);
    return () => clearTimeout(timer);
  }, [onClose, duration]);

  const getStyle = () => {
    switch (type) {
      case 'success':
        return 'bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-400';
      case 'error':
        return 'bg-rose-500/15 border-rose-500/30 text-rose-600 dark:text-rose-400';
      case 'info':
      default:
        return 'bg-blue-500/15 border-blue-500/30 text-blue-600 dark:text-blue-400';
    }
  };

  const getIcon = () => {
    switch (type) {
      case 'success':
        return <Check className="h-5 w-5 shrink-0" />;
      case 'error':
        return <AlertTriangle className="h-5 w-5 shrink-0" />;
      case 'info':
      default:
        return <Info className="h-5 w-5 shrink-0" />;
    }
  };

  return (
    <div className={`fixed top-4 right-4 z-50 p-4 rounded-xl shadow-2xl flex items-center gap-3 animate-bounce max-w-sm border backdrop-blur-md transition-all ${getStyle()}`}>
      {getIcon()}
      <div className="text-sm font-medium flex-1">{message}</div>
      <button
        onClick={onClose}
        className="p-1 hover:bg-black/5 dark:hover:bg-white/5 rounded-lg transition-all cursor-pointer"
      >
        <X className="h-4 w-4 shrink-0" />
      </button>
    </div>
  );
};
