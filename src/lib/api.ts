import type {
  AcademicYear,
  AppNotification,
  AppUser,
  AssessmentScale,
  AttendanceRecord,
  AttendanceSession,
  AuditLog,
  BaselineAssessment,
  ClassRoom,
  Domain,
  DailyReport,
  HafalanRecord,
  Indicator,
  IndividualDevelopmentPlan,
  LeaveRequest,
  LessonPlan,
  MonthlyReport,
  MutabaahLog,
  Observation,
  ParentFeedback,
  ParentMessage,
  ParentProfile,
  PortfolioItem,
  School,
  Semester,
  SemesterReport,
  SpmbSummaryStats,
  SppFeeType,
  SppInvoice,
  SppStatusLog,
  SppSummaryStats,
  Student,
  Subdomain,
  SummaryColumnSnapshot,
  Teacher,
  UserRole,
  WeeklyReport,
} from '../types';
import { supabaseClient } from './supabase';

export interface WorkspaceData {
  meta: {
    schemaVersion: number;
    seededFromCsv: boolean;
    seededAt: string;
    lastUpdated: string;
  };
  school: School;
  academicYears: AcademicYear[];
  semesters: Semester[];
  classes: ClassRoom[];
  teachers: Teacher[];
  parents: ParentProfile[];
  students: Student[];
  domains: Domain[];
  subdomains: Subdomain[];
  indicators: Indicator[];
  assessmentScales: AssessmentScale[];
  baselineAssessments: BaselineAssessment[];
  summarySnapshots: SummaryColumnSnapshot[];
  dailyReports: DailyReport[];
  attendanceSessions: AttendanceSession[];
  attendanceRecords: AttendanceRecord[];
  attendanceTablesReady?: boolean;
  observations: Observation[];
  weeklyReports: WeeklyReport[];
  monthlyReports: MonthlyReport[];
  semesterReports: SemesterReport[];
  portfolios: PortfolioItem[];
  developmentPlans: IndividualDevelopmentPlan[];
  parentFeedback: ParentFeedback[];
  hafalanRecords: HafalanRecord[];
  mutabaahLogs: MutabaahLog[];
  leaveRequests: LeaveRequest[];
  parentMessages: ParentMessage[];
  parentHubTablesReady?: boolean;
  lessonPlans: LessonPlan[];
  lessonPlansReady?: boolean;
  spmbSummary?: SpmbSummaryStats | null;
  sppTablesReady?: boolean;
  sppFeeTypes?: SppFeeType[];
  sppInvoices?: SppInvoice[];
  sppStatusLogs?: SppStatusLog[];
  sppSummary?: SppSummaryStats | null;
  notifications: AppNotification[];
  auditLogs: AuditLog[];
  users: AppUser[];
  activeRole: UserRole;
}

let sessionToken: string | null = null;
let previewRoleHeader: UserRole | null = null;

export function setSessionToken(token: string | null): void {
  sessionToken = token;
}

export function getSessionToken(): string | null {
  return sessionToken;
}

export function setPreviewRoleHeader(role: UserRole | null): void {
  previewRoleHeader = role;
}

async function resolveAccessToken(): Promise<string | null> {
  if (supabaseClient) {
    const { data } = await supabaseClient.auth.getSession();
    if (data.session?.access_token) {
      sessionToken = data.session.access_token;
      return data.session.access_token;
    }
  }
  return sessionToken;
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  const token = await resolveAccessToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (previewRoleHeader) {
    headers.set('X-Active-Role', previewRoleHeader);
  }
  const response = await fetch(url, { ...options, headers });
  if (!response.ok) {
    let message = `Permintaan gagal (${response.status})`;
    try {
      const errJson = (await response.json()) as { error?: string };
      if (errJson.error) message = errJson.error;
    } catch {
      // ignore non-JSON error
    }
    throw new Error(message);
  }
  return (await response.json()) as T;
}

export async function downloadAuthenticatedFile(
  url: string,
  filename: string
): Promise<void> {
  const headers = new Headers();
  const token = await resolveAccessToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (previewRoleHeader) headers.set('X-Active-Role', previewRoleHeader);
  const response = await fetch(url, { headers });
  if (!response.ok) {
    let message = `Gagal mengunduh file (${response.status})`;
    try {
      const errJson = (await response.json()) as { error?: string };
      if (errJson.error) message = errJson.error;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Gagal membaca file.'));
    reader.readAsDataURL(file);
  });
}
