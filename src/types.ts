export type UserRole =
  | 'SUPER_ADMIN'
  | 'KEPALA_SEKOLAH'
  | 'ADMIN_SPMB'
  | 'BENDAHARA'
  | 'GURU_KELAS'
  | 'GURU_PENDAMPING'
  | 'ORANG_TUA';

export type GeneralScaleCode = 'BB' | 'MB' | 'BSH' | 'BSB';
export type BtqScaleCode = 'MAQBUL' | 'JAYYID' | 'J. JIDDAN' | 'MUMTAZ';
export type AssessmentScaleType = 'UMUM' | 'BTQ';

export type ReportWorkflowStatus =
  | 'DRAFT'
  | 'REVIEW_GURU'
  | 'REVIEW_KEPSEK'
  | 'APPROVED'
  | 'PUBLISHED';

export interface School {
  id: string;
  name: string;
  tagline: string;
  logoUrl: string;
  address: string;
  phone: string;
  email: string;
  principalName: string;
  npsn: string;
  institutionIdentity: string;
  updatedAt: string;
}

export interface AcademicYear {
  id: string;
  name: string;
  isActive: boolean;
  startDate: string;
  endDate: string;
  createdAt: string;
}

export interface Semester {
  id: string;
  academicYearId: string;
  name: string;
  code: 'GANJIL' | 'GENAP';
  periodLabel: string;
  isActive: boolean;
  status: 'AKTIF' | 'ARSIP';
  reportDate: string;
  createdAt: string;
}

export interface AppUser {
  id: string;
  username?: string;
  email: string;
  fullName: string;
  role: UserRole;
  teacherId?: string | null;
  parentId?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Teacher {
  id: string;
  employeeCode: string;
  fullName: string;
  photoUrl?: string;
  identityNumber: string;
  position: string;
  phone: string;
  email: string;
  assignedClassIds: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ParentProfile {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  address: string;
  studentIds: string[];
  createdAt: string;
  updatedAt: string;
}

export type CampusCode = 'PUSAT' | 'CABANG_DUTA_BINTARO';

export interface ClassRoom {
  id: string;
  name: string;
  phase: string;
  campus: CampusCode;
  academicYearId: string;
  homeroomTeacherId?: string | null;
  assistantTeacherIds: string[];
  ageGroup: string;
  description: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Student {
  id: string;
  studentNumber: string;
  classOrderNo: number;
  fullName: string;
  nickname: string;
  photoUrl?: string;
  birthPlace: string;
  birthDate: string;
  gender: 'L' | 'P' | '';
  parentName: string;
  parentPhone: string;
  parentId?: string | null;
  address: string;
  classId: string;
  campus: CampusCode;
  status: 'AKTIF' | 'LULUS' | 'PINDAH' | 'CUTI';
  specialNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface Domain {
  id: string;
  code: string;
  name: string;
  scaleType: AssessmentScaleType;
  sortOrder: number;
  description: string;
  isActive: boolean;
}

export interface Subdomain {
  id: string;
  domainId: string;
  code: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
}

export interface Indicator {
  id: string;
  domainId: string;
  subdomainId: string;
  code: string;
  originalHeader: string;
  summaryColumnHeader?: string | null;
  summaryColumnIndex?: number | null;
  sourceColumnIndex: number;
  title: string;
  learningObjective: string;
  successCriteria: string;
  scaleType: AssessmentScaleType;
  sortOrder: number;
  isActive: boolean;
}

export interface AssessmentScale {
  id: string;
  scaleType: AssessmentScaleType;
  code: string;
  label: string;
  description: string;
  rank: number;
  colorHex: string;
  bgHex: string;
}

export interface BaselineAssessment {
  id: string;
  studentId: string;
  semesterId: string;
  indicatorId: string;
  rawValue: string;
  normalizedValue: string;
  scaleType: AssessmentScaleType;
  rawBtqValue?: string;
  rawSummaryValue?: string;
  warningFlag?: string;
  updatedAt: string;
}

export interface SummaryColumnSnapshot {
  id: string;
  studentId: string;
  semesterId: string;
  columnIndex: number;
  columnHeader: string;
  rawValue: string;
}

export interface DailyReport {
  id: string;
  date: string;
  studentId: string;
  classId: string;
  teacherId: string;
  semesterId: string;
  attendance: 'HADIR' | 'IZIN' | 'SAKIT' | 'ALPA';
  condition: string;
  learningActivity: string;
  worshipActivity: string;
  socialInteraction: string;
  independence: string;
  mealStatus: string;
  restStatus: string;
  behavior: string;
  teacherNotes: string;
  status: 'DRAFT' | 'SAVED';
  createdAt: string;
  updatedAt: string;
}

export type AttendanceStatus = 'HADIR' | 'IZIN' | 'SAKIT' | 'ALPA';

export interface AttendanceSession {
  id: string;
  classId: string;
  semesterId: string;
  date: string;
  status: 'OPEN' | 'CONFIRMED';
  confirmedBy?: string | null;
  confirmedByName: string;
  confirmedAt?: string | null;
  totalStudents: number;
  presentCount: number;
  izinCount: number;
  sakitCount: number;
  alpaCount: number;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  classId: string;
  semesterId: string;
  date: string;
  status: AttendanceStatus;
  checkInTime: string;
  note: string;
  source: 'TEACHER' | 'PARENT_PREINFO';
  confirmedBy?: string | null;
  confirmedByName: string;
  confirmedAt?: string | null;
  parentConfirmedBy?: string | null;
  parentConfirmedByName: string;
  parentConfirmedAt?: string | null;
  parentNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface Observation {
  id: string;
  dailyReportId?: string | null;
  studentId: string;
  classId: string;
  semesterId: string;
  indicatorId: string;
  observedAt: string;
  activity: string;
  observedBehavior: string;
  assessmentValue: string;
  scaleType: AssessmentScaleType;
  teacherId: string;
  teacherName: string;
  followUp: string;
  evidenceIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface WeeklyReport {
  id: string;
  studentId: string;
  classId: string;
  semesterId: string;
  weekStart: string;
  weekEnd: string;
  weekLabel: string;
  activitySummary: string;
  positiveBehavior: string;
  challenges: string;
  teacherNotes: string;
  nextWeekRecommendation: string;
  principalReviewNotes: string;
  status: 'DRAFT' | 'SUBMITTED' | 'REVIEWED';
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface MonthlyReport {
  id: string;
  studentId: string;
  classId: string;
  semesterId: string;
  month: number;
  year: number;
  periodLabel: string;
  keyAchievements: string;
  focusAreas: string;
  teacherEvaluation: string;
  homeStimulationRecommendation: string;
  nextLearningPlan: string;
  status: 'DRAFT' | 'SUBMITTED' | 'REVIEWED';
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SemesterReport {
  id: string;
  studentId: string;
  classId: string;
  semesterId: string;
  version: number;
  status: ReportWorkflowStatus;
  narrative: string;
  sourceNarrativeOriginal: string;
  homeRecommendation: string;
  teacherId?: string | null;
  principalApprovedBy?: string | null;
  principalApprovedAt?: string | null;
  publishedAt?: string | null;
  parentAcknowledgedAt?: string | null;
  parentAcknowledgedBy?: string | null;
  domainNotes: Record<string, string>;
  domainRecommendations: Record<string, string>;
  approvalHistory: {
    id: string;
    fromStatus: ReportWorkflowStatus | 'NEW';
    toStatus: ReportWorkflowStatus;
    actorId: string;
    actorName: string;
    actorRole: UserRole;
    note: string;
    timestamp: string;
  }[];
  archivedVersions: {
    version: number;
    publishedAt: string;
    narrative: string;
    homeRecommendation: string;
    status: ReportWorkflowStatus;
  }[];
  createdAt: string;
  updatedAt: string;
}

export interface PortfolioItem {
  id: string;
  studentId: string;
  classId: string;
  semesterId: string;
  date: string;
  category:
    | 'Kegiatan pembelajaran'
    | 'Kegiatan ibadah'
    | 'Aktivitas motorik'
    | 'Aktivitas seni'
    | 'Hasil karya'
    | 'Aktivitas sosial'
    | 'Kemandirian'
    | 'Kegiatan luar kelas';
  title: string;
  description: string;
  fileUrl: string;
  fileMimeType: string;
  fileName: string;
  indicatorId?: string | null;
  uploadedBy: string;
  uploadedByName: string;
  createdAt: string;
}

export interface IndividualDevelopmentPlan {
  id: string;
  studentId: string;
  semesterId: string;
  strengths: string;
  priorityIndicatorIds: string[];
  stimulationGoal: string;
  recommendedActivities: string;
  periodStart: string;
  periodEnd: string;
  responsibleTeacherId: string;
  evaluationResult: string;
  status: 'AKTIF' | 'TERCAPAI' | 'PERLU_LANJUTAN';
  createdAt: string;
  updatedAt: string;
}

export interface ParentFeedback {
  id: string;
  studentId: string;
  semesterReportId?: string | null;
  parentUserId: string;
  parentName: string;
  message: string;
  teacherReply?: string | null;
  repliedByName?: string | null;
  repliedAt?: string | null;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  targetRole?: UserRole | null;
  targetUserId?: string | null;
  studentId?: string | null;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  timestamp: string;
}

export interface DatabasePayload {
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
  lessonPlans?: LessonPlan[];
  lessonPlansReady?: boolean;
  notifications: AppNotification[];
  auditLogs: AuditLog[];
}

export interface NavItem {
  id: string;
  label: string;
  group?: string;
  roles: UserRole[];
}

export type SpmbStatus =
  | 'MENUNGGU'
  | 'TERVERIFIKASI'
  | 'OBSERVASI'
  | 'DITERIMA'
  | 'CADANGAN'
  | 'DITOLAK'
  | 'SUDAH_JADI_MURID';

export type SpmbCampus = 'PUSAT' | 'CABANG_DUTA_BINTARO';
export type SpmbPaymentStatus = 'BELUM_BAYAR' | 'MENUNGGU_CEK' | 'LUNAS';
export type SpmbDocType = 'kk' | 'akta' | 'payment';

export interface SpmbDocumentMeta {
  fileName: string;
  mimeType: string;
  uploaded: boolean;
  signedUrl?: string | null;
}

export interface SpmbRegistration {
  id: string;
  registrationCode: string;
  status: SpmbStatus;
  childFullName: string;
  childNickname: string;
  childGender: 'L' | 'P';
  childBirthPlace: string;
  childBirthDate: string;
  campus: SpmbCampus;
  programLevel: string;
  specialNote: string;
  guardianName: string;
  guardianRelation: 'Ayah' | 'Ibu' | 'Wali';
  guardianPhone: string;
  guardianEmail: string;
  address: string;
  documents: {
    kk: SpmbDocumentMeta;
    akta: SpmbDocumentMeta;
    payment: SpmbDocumentMeta;
  };
  paymentStatus: SpmbPaymentStatus;
  observationDate: string;
  observationSlot: string;
  observationNote: string;
  consentAccepted: boolean;
  consentAcceptedAt: string;
  adminNote: string;
  publicStatusNote: string;
  convertedStudentId: string | null;
  convertedAt: string | null;
  convertedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SpmbPublicStatusResult {
  registrationCode: string;
  status: SpmbStatus;
  childLabel: string;
  campus: SpmbCampus;
  programLevel: string;
  paymentStatus: SpmbPaymentStatus;
  observationDate: string;
  observationSlot: string;
  publicStatusNote: string;
  createdAt: string;
  updatedAt: string;
}

export type HafalanCategory = 'SURAH' | 'DOA' | 'HADITS' | 'IQRA';
export type HafalanStatus = 'MULAI' | 'PROSES' | 'LANCAR' | 'MURAJAAH';

export interface HafalanRecord {
  id: string;
  studentId: string;
  classId: string;
  semesterId?: string | null;
  category: HafalanCategory;
  title: string;
  targetRange: string;
  status: HafalanStatus;
  recordedDate: string;
  teacherNote: string;
  recordedBy?: string | null;
  recordedByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface MutabaahLog {
  id: string;
  studentId: string;
  classId: string;
  semesterId?: string | null;
  logDate: string;
  prayerDone: boolean;
  murajaahDone: boolean;
  adabDone: boolean;
  independenceDone: boolean;
  sleepOnTime: boolean;
  note: string;
  parentUserId?: string | null;
  parentName: string;
  teacherSeenBy?: string | null;
  teacherSeenAt?: string | null;
  teacherComment: string;
  createdAt: string;
  updatedAt: string;
}

export type LeaveRequestType = 'SAKIT' | 'IZIN';
export type LeaveRequestStatus = 'MENUNGGU' | 'DITERIMA' | 'DITOLAK';

export interface LeaveRequest {
  id: string;
  studentId: string;
  classId: string;
  semesterId?: string | null;
  leaveType: LeaveRequestType;
  startDate: string;
  endDate: string;
  reason: string;
  status: LeaveRequestStatus;
  submittedBy?: string | null;
  submittedByName: string;
  reviewedBy?: string | null;
  reviewedByName: string;
  reviewedAt?: string | null;
  reviewNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface ParentMessage {
  id: string;
  studentId: string;
  classId: string;
  senderUserId?: string | null;
  senderName: string;
  senderRole: UserRole;
  body: string;
  isReadByTeacher: boolean;
  isReadByParent: boolean;
  createdAt: string;
  updatedAt: string;
}

export type LessonPlanType = 'TEMA' | 'RPPH';
export type LessonPlanStatus = 'DRAFT' | 'SIAP' | 'SELESAI';
export type LessonPlanCampus = 'SEMUA' | CampusCode;

export interface LessonPlan {
  id: string;
  semesterId: string;
  classId?: string | null;
  campus: LessonPlanCampus;
  planType: LessonPlanType;
  title: string;
  theme: string;
  subTheme: string;
  weekNumber?: number | null;
  planDate?: string | null;
  ageGroup: string;
  adabFocus: string;
  hafalanFocus: string;
  objectives: string;
  materials: string;
  openingActivity: string;
  coreActivity: string;
  closingActivity: string;
  assessmentPlan: string;
  status: LessonPlanStatus;
  createdBy?: string | null;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface SpmbSummaryStats {
  tableReady: boolean;
  newCount: number;
  totalCount: number;
  observationCount: number;
  acceptedCount: number;
  byCampus: {
    PUSAT: { newCount: number; totalCount: number };
    CABANG_DUTA_BINTARO: { newCount: number; totalCount: number };
  };
}

export type SppFeeCategory =
  | 'SPP_BULANAN'
  | 'UANG_GEDUNG'
  | 'KEGIATAN'
  | 'SERAGAM'
  | 'BUKU'
  | 'LAINNYA';

export type SppBillingCycle = 'BULANAN' | 'SEKALI' | 'SEMESTER';

export type SppInvoiceStatus =
  | 'BELUM_BAYAR'
  | 'MENUNGGU_VERIFIKASI'
  | 'LUNAS'
  | 'DITOLAK'
  | 'DIBATALKAN';

export interface SppFeeType {
  id: string;
  name: string;
  category: SppFeeCategory;
  campus: LessonPlanCampus;
  amount: number;
  billingCycle: SppBillingCycle;
  description: string;
  isActive: boolean;
  createdBy?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SppInvoice {
  id: string;
  invoiceNumber: string;
  studentId: string;
  classId: string;
  campus: CampusCode;
  semesterId?: string | null;
  feeTypeId?: string | null;
  feeTypeName: string;
  billingMonth: number;
  billingYear: number;
  amount: number;
  dueDate: string;
  status: SppInvoiceStatus;
  paymentMethod: string;
  paymentDate?: string | null;
  hasProof: boolean;
  proofFileName: string;
  proofMimeType: string;
  proofUploadedAt?: string | null;
  proofNote: string;
  verifiedBy?: string | null;
  verifiedByName: string;
  verifiedAt?: string | null;
  verificationNote: string;
  createdBy?: string | null;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface SppStatusLog {
  id: string;
  invoiceId: string;
  studentId: string;
  action: string;
  previousStatus: string;
  newStatus: string;
  note: string;
  actorId?: string | null;
  actorName: string;
  actorRole: string;
  createdAt: string;
}

export interface SppSummaryStats {
  tableReady: boolean;
  pendingVerificationCount: number;
  unpaidCount: number;
  overdueCount: number;
  paidCount: number;
  totalBilledAmount: number;
  totalPaidAmount: number;
  totalArrearsAmount: number;
}

