import type {
  AcademicYear,
  AppNotification,
  AppUser,
  AssessmentScale,
  AuditLog,
  BaselineAssessment,
  ClassRoom,
  Domain,
  DailyReport,
  Indicator,
  IndividualDevelopmentPlan,
  MonthlyReport,
  Observation,
  ParentFeedback,
  ParentProfile,
  PortfolioItem,
  School,
  Semester,
  SemesterReport,
  Student,
  Subdomain,
  SummaryColumnSnapshot,
  Teacher,
  UserRole,
  WeeklyReport,
} from '../types';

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
  observations: Observation[];
  weeklyReports: WeeklyReport[];
  monthlyReports: MonthlyReport[];
  semesterReports: SemesterReport[];
  portfolios: PortfolioItem[];
  developmentPlans: IndividualDevelopmentPlan[];
  parentFeedback: ParentFeedback[];
  notifications: AppNotification[];
  auditLogs: AuditLog[];
  users: AppUser[];
  activeRole: UserRole;
}

// Bearer token is stored strictly in JS memory (never localStorage/sessionStorage)
let sessionToken: string | null = null;

export function setSessionToken(token: string | null): void {
  sessionToken = token;
}

export function getSessionToken(): string | null {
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
  if (sessionToken) {
    headers.set('Authorization', `Bearer ${sessionToken}`);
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
  if (sessionToken) headers.set('Authorization', `Bearer ${sessionToken}`);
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
