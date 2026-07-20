import React from 'react';
import { Routes, Route, Link, useLocation } from 'react-router-dom';
import { HoldingsPage } from './HoldingsPage';
import { SecuritiesPage } from './SecuritiesPage';
import { TransactionsPage } from './TransactionsPage';
import { DividendsPage } from './DividendsPage';
import { CorporateActionsPage } from './CorporateActionsPage';
import { IndicesPage } from './IndicesPage';
import { Briefcase, FileText, Gift, LineChart, Shield, GitMerge } from 'lucide-react';

export const PortfolioPage: React.FC = () => {
  const location = useLocation();

  const tabs = [
    { name: '保有状況', path: '/portfolio', icon: Briefcase },
    { name: '取引管理', path: '/portfolio/transactions', icon: FileText },
    { name: 'インカム管理', path: '/portfolio/dividends', icon: Gift },
    { name: 'コーポレートアクション', path: '/portfolio/corporate-actions', icon: GitMerge },
    { name: '指標・為替', path: '/portfolio/indices', icon: LineChart },
    { name: '銘柄マスタ', path: '/portfolio/securities', icon: Shield },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold tracking-tight">ポートフォリオ管理</h1>
        <p className="text-muted-foreground">保有しているアセット、約定データ、受取配当金を統合管理します。</p>
      </div>

      {/* Tab Navigation */}
      <div className="flex border-b border-border/40 space-x-2 overflow-x-auto pb-px">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = location.pathname === tab.path || 
            (tab.path === '/portfolio' && (location.pathname === '/portfolio/' || location.pathname === '/portfolio'));

          return (
            <Link
              key={tab.path}
              to={tab.path}
              className={`flex items-center gap-2 px-5 py-3 border-b-2 font-medium text-sm transition-all duration-200 whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'border-primary text-primary font-bold bg-primary/5 rounded-t-xl'
                  : 'border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40 rounded-t-xl'
              }`}
            >
              <Icon className="h-4.5 w-4.5" />
              <span>{tab.name}</span>
            </Link>
          );
        })}
      </div>

      {/* Router Views */}
      <div className="pt-2 animate-fade-in">
        <Routes>
          <Route path="/" element={<HoldingsPage />} />
          <Route path="/securities" element={<SecuritiesPage />} />
          <Route path="/transactions" element={<TransactionsPage />} />
          <Route path="/dividends" element={<DividendsPage />} />
          <Route path="/corporate-actions" element={<CorporateActionsPage />} />
          <Route path="/indices" element={<IndicesPage />} />
        </Routes>
      </div>
    </div>
  );
};
