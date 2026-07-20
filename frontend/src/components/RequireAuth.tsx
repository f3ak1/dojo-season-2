import React from 'react';
import { Navigate } from 'react-router-dom';
import { useStore } from '@/store/useStore';

interface RequireAuthProps {
  children: React.ReactNode;
}

export const RequireAuth: React.FC<RequireAuthProps> = ({ children }) => {
  const apiKey = useStore((state) => state.apiKey);

  if (!apiKey) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
};
