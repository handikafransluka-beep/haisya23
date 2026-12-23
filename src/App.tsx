import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Layers,
  GraduationCap,
  BookOpen,
  ListChecks,
  ClipboardCheck,
  CalendarRange,
  BarChart3,
  FileText,
  Images,
  History,
  Target,
  MessageSquareHeart,
  PieChart,
  FileSpreadsheet,
  Shield,
  Settings,
  Menu,
  X,
  LogOut,
} from 'lucide-react';
import {
  apiRequest,
  setSessionToken,
  type WorkspaceData,
} from './lib/api';
import { NAV_ITEMS, ROLE_LABELS } from './lib/constants';
import type { AppUser, UserRole } from './types';
import { AuthGate } from './components/AuthGate';
import { PublicPortal } from './components/PublicPortal';
import { Banner, SafeLogo } from './components/ui';
import { DashboardView } from './components/DashboardView';
import {
  ClassesView,
  CurriculumView,
  IndicatorsView,
  StudentsView,
  TeachersView,
} from './components/MasterDataViews';
import {
  DailyReportsView,
  MonthlyReportsView,
  WeeklyReportsView,
} from './components/ReportsViews';
import { SemesterReportView } from './components/SemesterReportView';
import {
  IdpView,
  ParentPortalView,
  PortfolioView,
  TimelineView,
} from './components/GrowthPortalViews';
import {
  AnalyticsView,
  ExcelView,
  SettingsView,
  UsersView,
} from './components/SystemViews';

interface BootstrapStatus {
  hasAdmin: boolean;
  schoolName: string;
  schoolTagline: string;
  logoUrl: string;
  studentCount: number;
  indicatorCount: number;
}

const NAV_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  students: Users,
  classes: Layers,
  teachers: GraduationCap,
  curriculum: BookOpen,
  indicators: ListChecks,
  daily: ClipboardCheck,
  weekly: CalendarRange,
  monthly: BarChart3,
  semester: FileText,
  portfolio: Images,
  timeline: History,
  idp: Target,
  'parent-portal': MessageSquareHeart,
  analytics: PieChart,
  excel: FileSpreadsheet,
  users: Shield,
  settings: Settings,
};

export default function App() {
  const [boot, setBoot] = useState<BootstrapStatus | null>(null);
  const [bootError, setBootError] = useState('');
  const [user, setUser] = useState<AppUser | null>(null);
  const [activeRole, setActiveRole] = useState<UserRole>('SUPER_ADMIN');
  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [workspaceError, setWorkspaceError] = useState('');

  const [activeView, setActiveView] = useState('dashboard');
  const [selectedStudentId, setSelectedStudentId] = useState<string | undefined>(undefined);
  const [activeSemesterId, setActiveSemesterId] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [portalMode, setPortalMode] = useState<'public' | 'internal'>(() =>
    typeof window !== 'undefined' && window.location.pathname.startsWith('/internal')
      ? 'internal'
      : 'public'
  );

  const navigatePortal = useCallback((mode: 'public' | 'internal') => {
    setPortalMode(mode);
    const targetPath = mode === 'internal' ? '/internal' : '/';
    if (typeof window !== 'undefined' && window.location.pathname !== targetPath) {
      window.history.pushState({ portalMode: mode }, '', targetPath);
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setPortalMode(
        window.location.pathname.startsWith('/internal') ? 'internal' : 'public'
      );
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const loadBootstrap = useCallback(async () => {
    try {
      const status = await apiRequest<BootstrapStatus>('/api/auth/bootstrap-status');
      setBoot(status);
      setBootError('');
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'Gagal menghubungi server.');
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  const loadWorkspace = useCallback(async () => {
    setLoadingWorkspace(true);
    setWorkspaceError('');
    try {
      const ws = await apiRequest<WorkspaceData>('/api/workspace');
      setWorkspace(ws);
      setActiveRole(ws.activeRole);
      setActiveSemesterId((prev) => {
        if (prev && ws.semesters.some((s) => s.id === prev)) return prev;
        return ws.semesters.find((s) => s.isActive)?.id ?? ws.semesters[0]?.id ?? '';
      });
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'Gagal memuat data.');
    } finally {
      setLoadingWorkspace(false);
    }
  }, []);

  const handleAuthenticated = async (authedUser: AppUser, role: UserRole) => {
    setUser(authedUser);
    setActiveRole(role);
    setActiveView('dashboard');
    navigatePortal('internal');
    await loadWorkspace();
  };

  const handleSwitchRole = async (newRole: UserRole) => {
    try {
      const res = await apiRequest<{
        token: string;
        user: AppUser;
        activeRole: UserRole;
      }>('/api/auth/switch-role', {
        method: 'POST',
        body: JSON.stringify({ role: newRole }),
      });
      setSessionToken(res.token);
      setActiveRole(res.activeRole);
      await loadWorkspace();
      const allowed = NAV_ITEMS.filter((item) => item.roles.includes(res.activeRole));
      if (!allowed.some((i) => i.id === activeView)) {
        setActiveView('dashboard');
      }
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'Gagal beralih peran.');
    }
  };

  const handleLogout = async () => {
    setSessionToken(null);
    setUser(null);
    setWorkspace(null);
    setActiveView('dashboard');
    await loadBootstrap();
  };

  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => item.roles.includes(activeRole)),
    [activeRole]
  );

  const groupedNav = useMemo(() => {
    const groups = new Map<string, typeof visibleNavItems>();
    for (const item of visibleNavItems) {
      const list = groups.get(item.group) ?? [];
      list.push(item);
      groups.set(item.group, list);
    }
    return Array.from(groups.entries());
  }, [visibleNavItems]);

  const navigateTo = (view: string, studentId?: string) => {
    if (studentId) setSelectedStudentId(studentId);
    setActiveView(view);
    setMobileMenuOpen(false);
  };

  if (bootError) {
    return (
      <div className="min-h-screen bg-[#F6F1E5] flex items-center justify-center p-6">
        <div className="max-w-md w-full">
          <Banner type="error" message={bootError} />
        </div>
      </div>
    );
  }

  if (!boot) {
    return (
      <div className="min-h-screen bg-[#F6F1E5] bg-nusantara-ivory flex items-center justify-center text-sm text-[#55635B]">
        Memuat sistem Haisya Report...
      </div>
    );
  }

  if (!user) {
    if (portalMode === 'public') {
      return (
        <PublicPortal
          schoolName={boot.schoolName}
          schoolTagline={boot.schoolTagline}
          logoUrl={boot.logoUrl}
          studentCount={boot.studentCount}
          indicatorCount={boot.indicatorCount}
          onEnterInternal={() => navigatePortal('internal')}
        />
      );
    }
    return (
      <AuthGate
        hasAdmin={boot.hasAdmin}
        schoolName={boot.schoolName}
        schoolTagline={boot.schoolTagline}
        logoUrl={boot.logoUrl}
        studentCount={boot.studentCount}
        indicatorCount={boot.indicatorCount}
        onAuthenticated={handleAuthenticated}
        onBackToPublic={() => navigatePortal('public')}
      />
    );
  }

  const currentNav = NAV_ITEMS.find((i) => i.id === activeView);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0B2920] bg-nusantara-dark text-[#E6EFEA]">
      <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="bg-white rounded-xl p-1 shrink-0 border border-[#C5A568]/30">
            <SafeLogo
              src={workspace?.school.logoUrl ?? boot.logoUrl}
              alt={workspace?.school.name ?? boot.schoolName}
              className="w-8 h-8 object-contain"
            />
          </div>
          <div className="min-w-0">
            <div className="font-display text-sm font-semibold text-white truncate">
              {workspace?.school.name ?? boot.schoolName}
            </div>
            <div className="text-[11px] text-[#DFCFA8] truncate">
              {ROLE_LABELS[activeRole]}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1 text-white/80 hover:text-white cursor-pointer"
          aria-label="Tutup menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {groupedNav.map(([group, items]) => (
          <div key={group}>
            <div className="px-3 mb-1.5 text-[11px] font-medium text-[#A9BCAf]">
              {group}
            </div>
            <ul className="space-y-0.5">
              {items.map((item) => {
                const Icon = NAV_ICON_MAP[item.id] ?? FileText;
                const active = activeView === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => navigateTo(item.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] transition-colors cursor-pointer text-left ${
                        active
                          ? 'bg-[#267451] text-white font-medium shadow-[inset_0_0_0_1px_rgba(197,165,104,0.35)]'
                          : 'text-[#D6E3DB] hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#E8D5A8]' : 'opacity-85'}`} />
                      <span className="truncate">{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="p-4 border-t border-white/10 space-y-3">
        <div className="text-[11px] font-display italic text-[#DFCFA8]/90 leading-snug">
          Growing with Faith, Knowledge &amp; Akhlaq.
        </div>
        <div className="pt-2.5 border-t border-white/10 text-xs min-w-0">
          <div className="font-medium text-white truncate">{user.fullName}</div>
          <div className="text-[11px] text-[#B8CEC3] truncate">{user.email}</div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Keluar</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F6F1E5] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 sticky top-0 h-screen no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-[#0B2920]/45 no-print"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-[272px] h-full"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (Clean, single-row, non-cluttered) */}
        <header className="sticky top-0 z-30 h-14 bg-[#FFFFFF]/95 backdrop-blur-xs border-b border-[#DFD6C3] px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg text-[#123D30] hover:bg-[#EFE9DC] cursor-pointer"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs sm:text-sm text-[#647068] truncate">
              <span className="hidden sm:inline">{workspace?.school.name ?? boot.schoolName} / </span>
              <strong className="text-[#123D30] font-semibold">
                {currentNav?.label ?? 'Dashboard'}
              </strong>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {workspace && workspace.semesters.length > 0 && (
              <select
                value={activeSemesterId}
                onChange={(e) => setActiveSemesterId(e.target.value)}
                className="hidden sm:block rounded-lg border border-[#D4CBB7] bg-[#FBF8F1] px-2.5 py-1.5 text-xs text-[#1E2B25] focus:outline-none focus:border-[#123D30]"
              >
                {workspace.semesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}

            {user.role === 'SUPER_ADMIN' && (
              <select
                value={activeRole}
                onChange={(e) => handleSwitchRole(e.target.value as UserRole)}
                className="rounded-lg border border-[#C5A568] bg-[#F7F1E2] px-2.5 py-1.5 text-xs font-medium text-[#123D30] focus:outline-none"
                title="Simulasi tampilan peran (khusus Super Admin)"
              >
                <option value="SUPER_ADMIN">Peran: Super Admin</option>
                <option value="KEPALA_SEKOLAH">Peran: Kepala Sekolah</option>
                <option value="GURU_KELAS">Peran: Guru Kelas</option>
                <option value="GURU_PENDAMPING">Peran: Guru Pendamping</option>
                <option value="ORANG_TUA">Peran: Orang Tua</option>
              </select>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1380px] w-full mx-auto">
          {workspaceError && (
            <div className="mb-5">
              <Banner
                type="error"
                message={workspaceError}
                onDismiss={() => setWorkspaceError('')}
              />
            </div>
          )}

          {loadingWorkspace && !workspace ? (
            <div className="py-20 text-center text-sm text-[#5B6860]">
              Menyiapkan data akademik...
            </div>
          ) : workspace ? (
            <>
              {activeView === 'dashboard' && (
                <DashboardView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onNavigate={navigateTo}
                />
              )}
              {activeView === 'students' && (
                <StudentsView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                  onOpenStudentReport={(id) => navigateTo('semester', id)}
                />
              )}
              {activeView === 'classes' && (
                <ClassesView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'teachers' && (
                <TeachersView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'curriculum' && (
                <CurriculumView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'indicators' && (
                <IndicatorsView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'daily' && (
                <DailyReportsView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'weekly' && (
                <WeeklyReportsView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'monthly' && (
                <MonthlyReportsView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'semester' && (
                <SemesterReportView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  initialStudentId={selectedStudentId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'portfolio' && (
                <PortfolioView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'timeline' && (
                <TimelineView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'idp' && (
                <IdpView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'parent-portal' && (
                <ParentPortalView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  initialStudentId={selectedStudentId}
                  onRefresh={loadWorkspace}
                  onOpenReport={(id) => navigateTo('semester', id)}
                />
              )}
              {activeView === 'analytics' && (
                <AnalyticsView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'excel' && (
                <ExcelView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'users' && (
                <UsersView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'settings' && (
                <SettingsView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
            </>
          ) : null}
        </main>
      </div>
    </div>
  );
}
