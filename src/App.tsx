import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  CalendarCheck2,
  BookOpen,
  BookHeart,
  FileText,
  MessageSquareHeart,
  Settings,
  Menu,
  X,
  LogOut,
  KeyRound,
  UserPlus,
  Wallet,
} from 'lucide-react';
import {
  apiRequest,
  setPreviewRoleHeader,
  setSessionToken,
  type WorkspaceData,
} from './lib/api';
import { supabaseClient } from './lib/supabase';
import { DEFAULT_PRINCIPAL_NAME, NAV_ITEMS, ROLE_LABELS } from './lib/constants';
import type { AppUser, UserRole } from './types';
import { PublicPortal } from './components/PublicPortal';
import { Banner, Button, Field, Modal, SafeLogo, inputCls } from './components/ui';

// Lazy-load AuthGate and all internal workspace modules so public portal visitors
// never download admin tables, forms, reports, or Recharts bundles.
const AuthGate = lazy(() =>
  import('./components/AuthGate').then((m) => ({ default: m.AuthGate }))
);
const DashboardView = lazy(() =>
  import('./components/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const SpmbAdminView = lazy(() =>
  import('./components/SpmbAdminView').then((m) => ({ default: m.SpmbAdminView }))
);
const StudentsView = lazy(() =>
  import('./components/MasterDataViews').then((m) => ({ default: m.StudentsView }))
);
const ClassesView = lazy(() =>
  import('./components/MasterDataViews').then((m) => ({ default: m.ClassesView }))
);
const TeachersView = lazy(() =>
  import('./components/MasterDataViews').then((m) => ({ default: m.TeachersView }))
);
const CurriculumView = lazy(() =>
  import('./components/MasterDataViews').then((m) => ({ default: m.CurriculumView }))
);
const IndicatorsView = lazy(() =>
  import('./components/MasterDataViews').then((m) => ({ default: m.IndicatorsView }))
);
const AttendanceView = lazy(() =>
  import('./components/AttendanceView').then((m) => ({ default: m.AttendanceView }))
);
const DailyReportsView = lazy(() =>
  import('./components/ReportsViews').then((m) => ({ default: m.DailyReportsView }))
);
const WeeklyReportsView = lazy(() =>
  import('./components/ReportsViews').then((m) => ({ default: m.WeeklyReportsView }))
);
const MonthlyReportsView = lazy(() =>
  import('./components/ReportsViews').then((m) => ({ default: m.MonthlyReportsView }))
);
const SemesterReportView = lazy(() =>
  import('./components/SemesterReportView').then((m) => ({ default: m.SemesterReportView }))
);
const PortfolioView = lazy(() =>
  import('./components/GrowthPortalViews').then((m) => ({ default: m.PortfolioView }))
);
const TimelineView = lazy(() =>
  import('./components/GrowthPortalViews').then((m) => ({ default: m.TimelineView }))
);
const IdpView = lazy(() =>
  import('./components/GrowthPortalViews').then((m) => ({ default: m.IdpView }))
);
const LessonPlansView = lazy(() =>
  import('./components/LessonPlansView').then((m) => ({ default: m.LessonPlansView }))
);
const TeacherParentHubView = lazy(() =>
  import('./components/TeacherParentHubView').then((m) => ({ default: m.TeacherParentHubView }))
);
const ParentHomeView = lazy(() =>
  import('./components/ParentHomeView').then((m) => ({ default: m.ParentHomeView }))
);
const AnalyticsView = lazy(() =>
  import('./components/SystemViews').then((m) => ({ default: m.AnalyticsView }))
);
const ExcelView = lazy(() =>
  import('./components/SystemViews').then((m) => ({ default: m.ExcelView }))
);
const UsersView = lazy(() =>
  import('./components/SystemViews').then((m) => ({ default: m.UsersView }))
);
const SettingsView = lazy(() =>
  import('./components/SystemViews').then((m) => ({ default: m.SettingsView }))
);
const SppView = lazy(() =>
  import('./components/SppView').then((m) => ({ default: m.SppView }))
);

const INTERNAL_TITLE = 'Portal Internal — Haisya Pre School';

const DEFAULT_BOOT: BootstrapStatus = {
  hasAdmin: true,
  schoolName: 'Haisya Pre School',
  schoolTagline: 'Aku Siap Masuk Sekolah',
  principalName: DEFAULT_PRINCIPAL_NAME,
  logoUrl: '/images/logo-haisya-sm.webp',
  studentCount: 27,
  indicatorCount: 93,
};

function ViewFallback() {
  return (
    <div className="py-16 text-center text-sm text-[#5B6860]">
      Memuat halaman...
    </div>
  );
}

interface BootstrapStatus {
  hasAdmin: boolean;
  schoolName: string;
  schoolTagline: string;
  principalName?: string;
  logoUrl: string;
  studentCount: number;
  indicatorCount: number;
  supabaseReady?: boolean;
  setupConfigured?: boolean;
  configWarning?: string;
}

const NAV_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  beranda: LayoutDashboard,
  spmb: UserPlus,
  'murid-kelas': Users,
  presensi: CalendarCheck2,
  pembelajaran: BookOpen,
  'hafalan-adab': BookHeart,
  raport: FileText,
  spp: Wallet,
  komunikasi: MessageSquareHeart,
  pengaturan: Settings,
};

interface SubTabItem {
  id: string;
  label: string;
  roles?: UserRole[];
}

const SUB_TABS: Record<string, SubTabItem[]> = {
  'murid-kelas': [
    { id: 'students', label: 'Murid' },
    { id: 'classes', label: 'Kelas', roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'] },
    { id: 'teachers', label: 'Guru & Pendamping', roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH'] },
  ],
  pembelajaran: [
    { id: 'lesson-plans', label: 'Tema & RPPH' },
    { id: 'daily', label: 'Laporan Harian' },
    { id: 'weekly', label: 'Mingguan' },
    { id: 'monthly', label: 'Bulanan', roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'] },
    { id: 'portfolio', label: 'Portofolio' },
    { id: 'curriculum', label: 'Kurikulum', roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'] },
    { id: 'indicators', label: 'Indikator', roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'] },
    { id: 'timeline', label: 'Timeline', roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'] },
    { id: 'idp', label: 'Rencana IDP', roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'] },
  ],
  raport: [
    { id: 'semester', label: 'Raport Semester' },
    { id: 'analytics', label: 'Analitik Sekolah', roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH'] },
    { id: 'excel', label: 'Impor / Ekspor Excel', roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'] },
  ],
  pengaturan: [
    { id: 'settings', label: 'Profil & Akademik', roles: ['SUPER_ADMIN', 'KEPALA_SEKOLAH'] },
    { id: 'users', label: 'Pengguna & Peran', roles: ['SUPER_ADMIN'] },
  ],
};

const ROUTE_ALIAS_MAP: Record<string, { menu: string; sub?: string }> = {
  dashboard: { menu: 'beranda' },
  beranda: { menu: 'beranda' },
  'spmb-admin': { menu: 'spmb' },
  spmb: { menu: 'spmb' },
  'murid-kelas': { menu: 'murid-kelas', sub: 'students' },
  students: { menu: 'murid-kelas', sub: 'students' },
  classes: { menu: 'murid-kelas', sub: 'classes' },
  teachers: { menu: 'murid-kelas', sub: 'teachers' },
  presensi: { menu: 'presensi' },
  attendance: { menu: 'presensi' },
  pembelajaran: { menu: 'pembelajaran', sub: 'lesson-plans' },
  'lesson-plans': { menu: 'pembelajaran', sub: 'lesson-plans' },
  daily: { menu: 'pembelajaran', sub: 'daily' },
  weekly: { menu: 'pembelajaran', sub: 'weekly' },
  monthly: { menu: 'pembelajaran', sub: 'monthly' },
  portfolio: { menu: 'pembelajaran', sub: 'portfolio' },
  curriculum: { menu: 'pembelajaran', sub: 'curriculum' },
  indicators: { menu: 'pembelajaran', sub: 'indicators' },
  timeline: { menu: 'pembelajaran', sub: 'timeline' },
  idp: { menu: 'pembelajaran', sub: 'idp' },
  'hafalan-adab': { menu: 'hafalan-adab' },
  'parent-portal': { menu: 'hafalan-adab' },
  raport: { menu: 'raport', sub: 'semester' },
  semester: { menu: 'raport', sub: 'semester' },
  analytics: { menu: 'raport', sub: 'analytics' },
  excel: { menu: 'raport', sub: 'excel' },
  spp: { menu: 'spp' },
  keuangan: { menu: 'spp' },
  komunikasi: { menu: 'komunikasi' },
  pengaturan: { menu: 'pengaturan', sub: 'settings' },
  settings: { menu: 'pengaturan', sub: 'settings' },
  users: { menu: 'pengaturan', sub: 'users' },
};

export default function App() {
  const [boot, setBoot] = useState<BootstrapStatus>(DEFAULT_BOOT);
  const [bootError, setBootError] = useState('');
  const [user, setUser] = useState<AppUser | null>(null);
  const [activeRole, setActiveRole] = useState<UserRole>('SUPER_ADMIN');
  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [workspaceError, setWorkspaceError] = useState('');

  const [activeView, setActiveView] = useState('beranda');
  const [activeSubTab, setActiveSubTab] = useState<Record<string, string>>({
    'murid-kelas': 'students',
    pembelajaran: 'lesson-plans',
    raport: 'semester',
    pengaturan: 'settings',
  });
  const [selectedStudentId, setSelectedStudentId] = useState<string | undefined>(undefined);
  const [activeSemesterId, setActiveSemesterId] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [restoringSession, setRestoringSession] = useState(true);
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [pwdMessage, setPwdMessage] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);
  const [pwdSaving, setPwdSaving] = useState(false);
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
    if (typeof document === 'undefined') return;
    if (portalMode === 'internal' || user) {
      document.title = INTERNAL_TITLE;
      const robots = document.querySelector('meta[name="robots"]');
      if (robots) robots.setAttribute('content', 'noindex, nofollow');
    }
  }, [portalMode, user]);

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

  useEffect(() => {
    let active = true;
    const restoreSession = async () => {
      if (!supabaseClient) {
        if (active) setRestoringSession(false);
        return;
      }
      try {
        const { data } = await supabaseClient.auth.getSession();
        if (data.session?.access_token && active) {
          setSessionToken(data.session.access_token);
          const me = await apiRequest<{ user: AppUser; activeRole: UserRole }>(
            '/api/auth/me'
          );
          if (!active) return;
          setUser(me.user);
          setActiveRole(me.activeRole);
          setPortalMode('internal');
          await loadWorkspace();
        }
      } catch {
        setSessionToken(null);
        setPreviewRoleHeader(null);
        await supabaseClient.auth.signOut().catch(() => {});
      } finally {
        if (active) setRestoringSession(false);
      }
    };
    restoreSession();

    const sub = supabaseClient?.auth.onAuthStateChange((_event, session) => {
      setSessionToken(session?.access_token ?? null);
      if (!session) {
        setPreviewRoleHeader(null);
      }
    });

    return () => {
      active = false;
      sub?.data.subscription.unsubscribe();
    };
  }, [loadWorkspace]);

  const handleAuthenticated = async (authedUser: AppUser, role: UserRole) => {
    setPreviewRoleHeader(null);
    setUser(authedUser);
    setActiveRole(role);
    setActiveView('beranda');
    navigatePortal('internal');
    await loadWorkspace();
  };

  const handleSwitchRole = async (newRole: UserRole) => {
    try {
      const res = await apiRequest<{
        user: AppUser;
        activeRole: UserRole;
      }>('/api/auth/switch-role', {
        method: 'POST',
        body: JSON.stringify({ role: newRole }),
      });
      setPreviewRoleHeader(res.activeRole === res.user.role ? null : res.activeRole);
      setActiveRole(res.activeRole);
      await loadWorkspace();
      const allowed = NAV_ITEMS.filter((item) => item.roles.includes(res.activeRole));
      if (!allowed.some((i) => i.id === activeView)) {
        setActiveView('beranda');
      }
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'Gagal beralih peran.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMessage(null);
    if (newPassword.length < 10) {
      setPwdMessage({ type: 'error', msg: 'Kata sandi baru minimal 10 karakter.' });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwdMessage({ type: 'error', msg: 'Konfirmasi kata sandi baru tidak cocok.' });
      return;
    }
    setPwdSaving(true);
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setPwdMessage({ type: 'success', msg: 'Kata sandi berhasil diperbarui.' });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err) {
      setPwdMessage({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Gagal memperbarui kata sandi.',
      });
    } finally {
      setPwdSaving(false);
    }
  };

  const handleLogout = async () => {
    if (supabaseClient) {
      await supabaseClient.auth.signOut().catch(() => {});
    }
    setSessionToken(null);
    setPreviewRoleHeader(null);
    setUser(null);
    setWorkspace(null);
    setActiveView('beranda');
    await loadBootstrap();
  };

  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => item.roles.includes(activeRole)),
    [activeRole]
  );

  const navigateTo = (view: string, studentId?: string) => {
    if (studentId) setSelectedStudentId(studentId);
    const mapped = ROUTE_ALIAS_MAP[view];
    if (mapped) {
      setActiveView(mapped.menu);
      if (mapped.sub) {
        setActiveSubTab((prev) => ({ ...prev, [mapped.menu]: mapped.sub! }));
      }
    } else {
      setActiveView(view);
    }
    setMobileMenuOpen(false);
  };

  const getAllowedSubTabs = (menuId: string): SubTabItem[] => {
    const raw = SUB_TABS[menuId] ?? [];
    return raw.filter((t) => !t.roles || t.roles.includes(activeRole));
  };

  const currentSubTabs = getAllowedSubTabs(activeView);
  const currentSubId =
    currentSubTabs.length > 0
      ? currentSubTabs.some((t) => t.id === activeSubTab[activeView])
        ? activeSubTab[activeView]
        : currentSubTabs[0].id
      : '';

  if (bootError && portalMode === 'internal') {
    return (
      <div className="min-h-screen bg-[#F6F1E5] flex items-center justify-center p-6">
        <div className="max-w-md w-full">
          <Banner type="error" message={bootError} />
        </div>
      </div>
    );
  }

  // Only show loading screen when opening /internal while verifying an existing session.
  // The public portal renders immediately (0ms wait) for instant UX & search engine crawling.
  if (portalMode === 'internal' && restoringSession) {
    return (
      <div className="min-h-screen bg-[#F6F1E5] bg-nusantara-ivory flex items-center justify-center text-sm text-[#55635B]">
        Memuat portal internal...
      </div>
    );
  }

  if (!user) {
    if (portalMode === 'public') {
      return (
        <PublicPortal
          schoolName={boot.schoolName}
          schoolTagline={boot.schoolTagline}
          principalName={boot.principalName}
          logoUrl="/images/logo-haisya-sm.webp"
          studentCount={boot.studentCount}
          indicatorCount={boot.indicatorCount}
          onEnterInternal={() => navigatePortal('internal')}
        />
      );
    }
    return (
      <Suspense fallback={<ViewFallback />}>
        <AuthGate
          hasAdmin={boot.hasAdmin}
          schoolName={boot.schoolName}
          schoolTagline={boot.schoolTagline}
          logoUrl={boot.logoUrl}
          studentCount={boot.studentCount}
          indicatorCount={boot.indicatorCount}
          configWarning={boot.configWarning}
          onAuthenticated={handleAuthenticated}
          onBackToPublic={() => navigatePortal('public')}
        />
      </Suspense>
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

      <nav className="flex-1 overflow-y-auto overscroll-contain px-3 py-4 space-y-5">
        {workspace && workspace.semesters.length > 0 && (
          <div className="sm:hidden px-1 pb-3 border-b border-white/10">
            <label className="block px-2 mb-1.5 text-[11px] font-medium text-[#A9BCAF]">
              Semester Aktif
            </label>
            <select
              value={activeSemesterId}
              onChange={(e) => {
                setActiveSemesterId(e.target.value);
                setMobileMenuOpen(false);
              }}
              className="w-full rounded-lg border border-white/20 bg-white/10 px-2.5 py-2 text-xs text-white focus:outline-none focus:border-[#C5A568]"
            >
              {workspace.semesters.map((s) => (
                <option key={s.id} value={s.id} className="text-[#1E2B25] bg-white">
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <ul className="space-y-1">
          {visibleNavItems.map((item) => {
            const Icon = NAV_ICON_MAP[item.id] ?? FileText;
            const active = activeView === item.id;
            const spmbNewCount =
              item.id === 'spmb' && workspace?.spmbSummary?.tableReady
                ? workspace.spmbSummary.newCount
                : 0;
            const sppPendingCount =
              item.id === 'spp' &&
              workspace?.sppSummary?.tableReady &&
              activeRole !== 'ORANG_TUA'
                ? workspace.sppSummary.pendingVerificationCount
                : 0;
            const badgeCount = spmbNewCount || sppPendingCount;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-[13.5px] transition-colors cursor-pointer text-left ${
                    active
                      ? 'bg-[#267451] text-white font-medium shadow-[inset_0_0_0_1px_rgba(197,165,104,0.35)]'
                      : 'text-[#D6E3DB] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#E8D5A8]' : 'opacity-85'}`} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {badgeCount > 0 && (
                    <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#FFC915] text-[#0F2A33] text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                      {badgeCount}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="p-4 border-t border-white/10 space-y-3">
        <div className="text-[11px] font-display italic text-[#DFCFA8]/90 leading-snug">
          Growing with Faith, Knowledge &amp; Akhlaq.
        </div>
        <div className="text-[11px] text-[#B8CEC3] leading-snug">
          Kepala Sekolah:{' '}
          <span className="font-medium text-white">
            {workspace?.school.principalName || boot.principalName || DEFAULT_PRINCIPAL_NAME}
          </span>
        </div>
        <div className="pt-2.5 border-t border-white/10 text-xs min-w-0">
          <div className="font-medium text-white truncate">{user.fullName}</div>
          <div className="text-[11px] text-[#B8CEC3] truncate">{user.email}</div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setPwdMessage(null);
              setPwdModalOpen(true);
            }}
            className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Ganti Sandi</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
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
            className="w-[272px] max-w-[85vw] h-[100dvh]"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-x-clip">
        {/* Top Bar (Clean, single-row, non-cluttered) */}
        <header className="sticky top-0 z-30 h-14 bg-[#FFFFFF]/95 backdrop-blur-xs border-b border-[#DFD6C3] px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 no-print">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-1 rounded-lg text-[#123D30] hover:bg-[#EFE9DC] cursor-pointer shrink-0"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs sm:text-sm text-[#647068] truncate">
              <span className="hidden sm:inline">{workspace?.school.name ?? boot.schoolName} / </span>
              <strong className="text-[#123D30] font-semibold">
                {currentNav?.label ?? 'Beranda'}
              </strong>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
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
                className="rounded-lg border border-[#C5A568] bg-[#F7F1E2] px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-medium text-[#123D30] focus:outline-none max-w-[145px] sm:max-w-none truncate"
                title="Simulasi tampilan peran (khusus Super Admin)"
              >
                <option value="SUPER_ADMIN">Peran: Super Admin</option>
                <option value="KEPALA_SEKOLAH">Peran: Kepala Sekolah</option>
                <option value="ADMIN_SPMB">Peran: Admin SPMB</option>
                <option value="BENDAHARA">Peran: Bendahara</option>
                <option value="GURU_KELAS">Peran: Guru Kelas</option>
                <option value="GURU_PENDAMPING">Peran: Guru Pendamping</option>
                <option value="ORANG_TUA">Peran: Orang Tua</option>
              </select>
            )}
          </div>
        </header>

        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 max-w-[1380px] w-full mx-auto min-w-0">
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
            <Suspense fallback={<ViewFallback />}>
              {currentSubTabs.length > 1 && (
                <div className="mb-5 flex flex-wrap gap-1.5 pb-3 border-b border-[#DFD6C3] no-print">
                  {currentSubTabs.map((sub) => {
                    const active = sub.id === currentSubId;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() =>
                          setActiveSubTab((prev) => ({ ...prev, [activeView]: sub.id }))
                        }
                        className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[#123D30] text-white border-[#123D30]'
                            : 'bg-white text-[#4B5850] border-[#DFD6C3] hover:bg-[#FAF8F3]'
                        }`}
                      >
                        {sub.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {activeView === 'beranda' && (
                <DashboardView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onNavigate={navigateTo}
                  onRefresh={loadWorkspace}
                />
              )}

              {activeView === 'spmb' && (
                <SpmbAdminView
                  data={workspace}
                  onRefreshWorkspace={loadWorkspace}
                  onOpenStudentReport={(id) => navigateTo('raport', id)}
                />
              )}

              {activeView === 'murid-kelas' && currentSubId === 'students' && (
                <StudentsView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                  onOpenStudentReport={(id) => navigateTo('raport', id)}
                />
              )}
              {activeView === 'murid-kelas' && currentSubId === 'classes' && (
                <ClassesView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'murid-kelas' && currentSubId === 'teachers' && (
                <TeachersView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}

              {activeView === 'presensi' && (
                <AttendanceView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}

              {activeView === 'pembelajaran' && currentSubId === 'lesson-plans' && (
                <LessonPlansView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'pembelajaran' && currentSubId === 'daily' && (
                <DailyReportsView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                  onOpenAttendance={() => navigateTo('presensi')}
                />
              )}
              {activeView === 'pembelajaran' && currentSubId === 'weekly' && (
                <WeeklyReportsView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'pembelajaran' && currentSubId === 'monthly' && (
                <MonthlyReportsView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'pembelajaran' && currentSubId === 'portfolio' && (
                <PortfolioView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'pembelajaran' && currentSubId === 'curriculum' && (
                <CurriculumView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'pembelajaran' && currentSubId === 'indicators' && (
                <IndicatorsView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'pembelajaran' && currentSubId === 'timeline' && (
                <TimelineView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'pembelajaran' && currentSubId === 'idp' && (
                <IdpView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}

              {activeView === 'hafalan-adab' &&
                (workspace.activeRole === 'ORANG_TUA' ? (
                  <ParentHomeView
                    data={workspace}
                    activeSemesterId={activeSemesterId}
                    initialStudentId={selectedStudentId}
                    onRefresh={loadWorkspace}
                    onOpenReport={(id) => navigateTo('raport', id)}
                    onOpenSpp={(id) => navigateTo('spp', id)}
                  />
                ) : (
                  <TeacherParentHubView
                    data={workspace}
                    activeSemesterId={activeSemesterId}
                    initialStudentId={selectedStudentId}
                    mode="hafalan-adab"
                    onRefresh={loadWorkspace}
                    onOpenReport={(id) => navigateTo('raport', id)}
                  />
                ))}

              {activeView === 'raport' && currentSubId === 'semester' && (
                <SemesterReportView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  initialStudentId={selectedStudentId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'raport' && currentSubId === 'analytics' && (
                <AnalyticsView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'raport' && currentSubId === 'excel' && (
                <ExcelView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}

              {activeView === 'spp' && (
                <SppView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  initialStudentId={selectedStudentId}
                  onRefresh={loadWorkspace}
                />
              )}

              {activeView === 'komunikasi' &&
                (workspace.activeRole === 'ORANG_TUA' ? (
                  <ParentHomeView
                    data={workspace}
                    activeSemesterId={activeSemesterId}
                    initialStudentId={selectedStudentId}
                    onRefresh={loadWorkspace}
                    onOpenReport={(id) => navigateTo('raport', id)}
                    onOpenSpp={(id) => navigateTo('spp', id)}
                  />
                ) : (
                  <TeacherParentHubView
                    data={workspace}
                    activeSemesterId={activeSemesterId}
                    initialStudentId={selectedStudentId}
                    mode="komunikasi"
                    onRefresh={loadWorkspace}
                    onOpenReport={(id) => navigateTo('raport', id)}
                  />
                ))}

              {activeView === 'pengaturan' && currentSubId === 'settings' && (
                <SettingsView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
              {activeView === 'pengaturan' && currentSubId === 'users' && (
                <UsersView
                  data={workspace}
                  activeSemesterId={activeSemesterId}
                  onRefresh={loadWorkspace}
                />
              )}
            </Suspense>
          ) : null}
        </main>
      </div>

      <Modal
        open={pwdModalOpen}
        title="Ganti Kata Sandi Akun"
        subtitle="Gunakan kata sandi kuat minimal 10 karakter."
        onClose={() => setPwdModalOpen(false)}
      >
        <form onSubmit={handleChangePassword} className="space-y-4">
          {pwdMessage && (
            <Banner
              type={pwdMessage.type}
              message={pwdMessage.msg}
              onDismiss={() => setPwdMessage(null)}
            />
          )}
          <Field label="Kata Sandi Saat Ini" required>
            <input
              type="password"
              required
              className={inputCls}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </Field>
          <Field label="Kata Sandi Baru" required hint="Minimal 10 karakter.">
            <input
              type="password"
              required
              minLength={10}
              className={inputCls}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </Field>
          <Field label="Konfirmasi Kata Sandi Baru" required>
            <input
              type="password"
              required
              minLength={10}
              className={inputCls}
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#F2EBDC]">
            <Button
              variant="secondary"
              type="button"
              onClick={() => setPwdModalOpen(false)}
            >
              Tutup
            </Button>
            <Button type="submit" disabled={pwdSaving}>
              {pwdSaving ? 'Menyimpan...' : 'Perbarui Sandi'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
