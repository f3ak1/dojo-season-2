import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '@/store/useStore';
import { ApiError } from '@/api/client';
import { Lock } from 'lucide-react';

export const LoginPage: React.FC = () => {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const setApiKey = useStore((state) => state.setApiKey);
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const response = await fetch('/api/auth/verify', {
        headers: { 'X-API-Key': password },
      });

      if (!response.ok) {
        throw new ApiError(response.status, 'パスワードが正しくありません。');
      }

      setApiKey(password);
      navigate('/portfolio', { replace: true });
    } catch {
      setError('パスワードが正しくありません。');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background text-foreground">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm glass-panel rounded-2xl p-8 space-y-6 border border-border/40"
      >
        <div className="flex flex-col items-center gap-3">
          <span className="h-12 w-12 rounded-xl bg-gradient-to-tr from-violet-600 to-blue-600 flex items-center justify-center text-white">
            <Lock className="h-6 w-6" />
          </span>
          <h1 className="text-xl font-semibold gradient-text">Asset Navigator</h1>
          <p className="text-sm text-muted-foreground">続けるにはパスワードを入力してください</p>
        </div>

        <div className="space-y-2">
          <label htmlFor="password" className="text-sm text-muted-foreground">
            パスワード
          </label>
          <input
            id="password"
            type="password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-xl border border-border/40 bg-muted px-4 py-3 text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            placeholder="••••••••"
          />
        </div>

        {error && <p className="text-sm text-red-500">{error}</p>}

        <button
          type="submit"
          disabled={isSubmitting || !password}
          className="w-full rounded-xl bg-primary text-primary-foreground py-3 font-medium shadow-md shadow-primary/20 transition-all duration-200 disabled:opacity-50"
        >
          {isSubmitting ? '確認中...' : 'ログイン'}
        </button>
      </form>
    </div>
  );
};
