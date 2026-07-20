import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useStore } from '@/store/useStore';
import { client } from '@/api/client';
import {
  Briefcase,
  Settings as SettingsIcon,
  Sun,
  Moon,
  LogOut
} from 'lucide-react';

interface LayoutProps {
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({ children }) => {
  const { theme, toggleTheme, setApiKey } = useStore();
  const location = useLocation();
  const navigate = useNavigate();
  const isPortfolio = location.pathname.startsWith('/portfolio');

  const handleLogout = () => {
    setApiKey('');
    navigate('/login', { replace: true });
  };
  const [backendVersion, setBackendVersion] = useState<string>('');

  useEffect(() => {
    client.get<{ version: string }>('version')
      .then(res => setBackendVersion(res.version))
      .catch(err => console.error('Failed to fetch backend version:', err));
  }, []);

  useEffect(() => {
    // Initialize dark/light theme classes on mount
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  const navItems = [
    { name: 'ポートフォリオ', path: '/portfolio', icon: Briefcase },
    { name: '設定', path: '/settings', icon: SettingsIcon },
  ];

  return (
    <div className="flex min-h-screen text-foreground transition-colors duration-300">
      {/* Sidebar navigation */}
      <aside className="w-64 glass-panel border-r border-border/40 flex flex-col justify-between p-4 sticky top-0 h-screen z-10">
        <div>
          {/* Logo / Branding */}
          <div className="flex items-center gap-3 px-3 py-4 mb-6">
            <span className="h-8 w-8 rounded-lg bg-gradient-to-tr from-violet-600 to-blue-600 flex items-center justify-center text-white font-bold text-lg">
              A
            </span>
            <span className="font-semibold text-lg tracking-wider gradient-text font-sans">
              Asset Navigator
            </span>
          </div>

          {/* Nav Links */}
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = 
                item.path === '/' 
                  ? location.pathname === '/' 
                  : location.pathname.startsWith(item.path);

              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 ${
                    isActive 
                      ? 'bg-primary text-primary-foreground shadow-md shadow-primary/20 font-medium' 
                      : 'hover:bg-muted text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span>{item.name}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Theme Toggle & Footer */}
        <div className="space-y-4">
          <button
            onClick={toggleTheme}
            className="flex items-center justify-between w-full px-4 py-3 rounded-xl hover:bg-muted text-muted-foreground hover:text-foreground transition-all duration-200"
            aria-label="Toggle Theme"
          >
            <div className="flex items-center gap-3">
              {theme === 'dark' ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
              <span>{theme === 'dark' ? 'ダークモード' : 'ライトモード'}</span>
            </div>
            <span className="text-xs uppercase bg-border px-2 py-0.5 rounded text-foreground font-mono">
              {theme}
            </span>
          </button>

          <button
            onClick={handleLogout}
            className="flex items-center gap-3 w-full px-4 py-3 rounded-xl hover:bg-muted text-muted-foreground hover:text-foreground transition-all duration-200"
          >
            <LogOut className="h-5 w-5" />
            <span>ログアウト</span>
          </button>

          <div className="px-4 text-xs text-muted-foreground/60 font-mono space-y-0.5">
            <div>FE: v{import.meta.env.VITE_APP_VERSION || '1.0.0'}</div>
            <div>BE: v{backendVersion || 'loading...'}</div>
            <div className="text-[10px] opacity-75">© 2026</div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 p-8 overflow-y-auto">
        <div className={`${isPortfolio ? 'max-w-[1400px]' : 'max-w-6xl'} mx-auto space-y-6`}>
          {children}
        </div>
      </main>
    </div>
  );
};
