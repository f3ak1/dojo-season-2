import { useState, useCallback } from 'react';
import type { ToastType } from '../components/Toast';

export interface NotificationState {
  message: string;
  type: ToastType;
}

export const useNotification = () => {
  const [notification, setNotification] = useState<NotificationState | null>(null);

  const showNotification = useCallback((type: ToastType, message: string) => {
    setNotification({ type, message });
  }, []);

  const clearNotification = useCallback(() => {
    setNotification(null);
  }, []);

  return {
    notification,
    showNotification,
    clearNotification,
  };
};
