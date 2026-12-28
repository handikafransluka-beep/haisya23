import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AcademicYear,
  AppNotification,
  AppUser,
  AssessmentScale,
  AttendanceRecord,
  AttendanceSession,
  AttendanceStatus,
  AuditLog,
  BaselineAssessment,
  CampusCode,
  ClassRoom,
  DailyReport,
  DatabasePayload,
  Domain,
  HafalanCategory,
  HafalanRecord,
  HafalanStatus,
  Indicator,
  IndividualDevelopmentPlan,
  LeaveRequest,
  LeaveRequestStatus,
  LeaveRequestType,
  LessonPlan,
  LessonPlanCampus,
  LessonPlanStatus,
  LessonPlanType,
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
  Student,
  Subdomain,
  SummaryColumnSnapshot,
  Teacher,
  UserRole,
} from '../src/types.ts';
import type { SessionContext } from './auth.ts';
import { mapProfileRow } from './auth.ts';
import {
  DEFAULT_PRINCIPAL_NAME,
  DEFAULT_SCHOOL_LOGO,
  loadIndicatorsCatalog,
} from './seedFromCsv.ts';
import { makeId } from './store.ts';
import { deletePrivateStorageRefs } from './supabase.ts';

// Helper to surface Supabase errors cleanly
export function assertDbOk<T>(
  label: string,
  res: { data: T; error: { message: string; code?: string } | null }
): T {
  if (res.error) {
    if (res.error.code === 'PGRST205' || res.error.code === '42P01') {
      throw new Error(
        `Tabel "${label}" belum tersedia di Supabase. Jalankan migrasi supabase/migrations/001_initial_schema_rls.sql di Supabase SQL Editor.`
      );
    }
    throw new Error(`Gagal mengakses tabel ${label}: ${res.error.message}`);
  }
  return res.data;
}

export function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    /could not find the table/i.test(error.message ?? '') ||
    /relation .* does not exist/i.test(error.message ?? '')
  );
}

export function mapAttendanceSession(r: Record<string, unknown>): AttendanceSession {
  return {
    id: String(r.id),
    classId: String(r.class_id ?? ''),
    semesterId: String(r.semester_id ?? ''),
    date: String(r.attendance_date ?? ''),
    status: String(r.status) === 'CONFIRMED' ? 'CONFIRMED' : 'OPEN',
    confirmedBy: r.confirmed_by ? String(r.confirmed_by) : null,
    confirmedByName: String(r.confirmed_by_name ?? ''),
    confirmedAt: r.confirmed_at ? String(r.confirmed_at) : null,
    totalStudents: Number(r.total_students ?? 0),
    presentCount: Number(r.present_count ?? 0),
    izinCount: Number(r.izin_count ?? 0),
    sakitCount: Number(r.sakit_count ?? 0),
    alpaCount: Number(r.alpa_count ?? 0),
    note: String(r.note ?? ''),
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? ''),
  };
}

export function mapAttendanceRecord(r: Record<string, unknown>): AttendanceRecord {
  const st = String(r.status ?? 'HADIR');
  const status: AttendanceStatus =
    st === 'IZIN' || st === 'SAKIT' || st === 'ALPA' ? st : 'HADIR';
  return {
    id: String(r.id),
    studentId: String(r.student_id ?? ''),
    classId: String(r.class_id ?? ''),
    semesterId: String(r.semester_id ?? ''),
    date: String(r.attendance_date ?? ''),
    status,
    checkInTime: String(r.check_in_time ?? ''),
    note: String(r.note ?? ''),
    source: String(r.source) === 'PARENT_PREINFO' ? 'PARENT_PREINFO' : 'TEACHER',
    confirmedBy: r.confirmed_by ? String(r.confirmed_by) : null,
    confirmedByName: String(r.confirmed_by_name ?? ''),
    confirmedAt: r.confirmed_at ? String(r.confirmed_at) : null,
    parentConfirmedBy: r.parent_confirmed_by ? String(r.parent_confirmed_by) : null,
    parentConfirmedByName: String(r.parent_confirmed_by_name ?? ''),
    parentConfirmedAt: r.parent_confirmed_at ? String(r.parent_confirmed_at) : null,
    parentNote: String(r.parent_note ?? ''),
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? ''),
  };
}

export function mapHafalanRecord(r: Record<string, unknown>): HafalanRecord {
  const cat = String(r.category ?? 'SURAH');
  const category: HafalanCategory =
    cat === 'DOA' || cat === 'HADITS' || cat === 'IQRA' ? cat : 'SURAH';
  const st = String(r.status ?? 'PROSES');
  const status: HafalanStatus =
    st === 'MULAI' || st === 'LANCAR' || st === 'MURAJAAH' ? st : 'PROSES';
  return {
    id: String(r.id),
    studentId: String(r.student_id ?? ''),
    classId: String(r.class_id ?? ''),
    semesterId: r.semester_id ? String(r.semester_id) : null,
    category,
    title: String(r.title ?? ''),
    targetRange: String(r.target_range ?? ''),
    status,
    recordedDate: String(r.recorded_date ?? ''),
    teacherNote: String(r.teacher_note ?? ''),
    recordedBy: r.recorded_by ? String(r.recorded_by) : null,
    recordedByName: String(r.recorded_by_name ?? ''),
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? ''),
  };
}

export function mapMutabaahLog(r: Record<string, unknown>): MutabaahLog {
  return {
    id: String(r.id),
    studentId: String(r.student_id ?? ''),
    classId: String(r.class_id ?? ''),
    semesterId: r.semester_id ? String(r.semester_id) : null,
    logDate: String(r.log_date ?? ''),
    prayerDone: Boolean(r.prayer_done),
    murajaahDone: Boolean(r.murajaah_done),
    adabDone: Boolean(r.adab_done),
    independenceDone: Boolean(r.independence_done),
    sleepOnTime: Boolean(r.sleep_on_time),
    note: String(r.note ?? ''),
    parentUserId: r.parent_user_id ? String(r.parent_user_id) : null,
    parentName: String(r.parent_name ?? ''),
    teacherSeenBy: r.teacher_seen_by ? String(r.teacher_seen_by) : null,
    teacherSeenAt: r.teacher_seen_at ? String(r.teacher_seen_at) : null,
    teacherComment: String(r.teacher_comment ?? ''),
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? ''),
  };
}

export function mapLeaveRequest(r: Record<string, unknown>): LeaveRequest {
  const lt = String(r.leave_type ?? 'IZIN');
  const leaveType: LeaveRequestType = lt === 'SAKIT' ? 'SAKIT' : 'IZIN';
  const st = String(r.status ?? 'MENUNGGU');
  const status: LeaveRequestStatus =
    st === 'DITERIMA' || st === 'DITOLAK' ? st : 'MENUNGGU';
  return {
    id: String(r.id),
    studentId: String(r.student_id ?? ''),
    classId: String(r.class_id ?? ''),
    semesterId: r.semester_id ? String(r.semester_id) : null,
    leaveType,
    startDate: String(r.start_date ?? ''),
    endDate: String(r.end_date ?? ''),
    reason: String(r.reason ?? ''),
    status,
    submittedBy: r.submitted_by ? String(r.submitted_by) : null,
    submittedByName: String(r.submitted_by_name ?? ''),
    reviewedBy: r.reviewed_by ? String(r.reviewed_by) : null,
    reviewedByName: String(r.reviewed_by_name ?? ''),
    reviewedAt: r.reviewed_at ? String(r.reviewed_at) : null,
    reviewNote: String(r.review_note ?? ''),
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? ''),
  };
}

export function mapParentMessage(r: Record<string, unknown>): ParentMessage {
  const rawRole = String(r.sender_role ?? 'ORANG_TUA');
  const validRoles: UserRole[] = [
    'SUPER_ADMIN',
    'KEPALA_SEKOLAH',
    'ADMIN_SPMB',
    'BENDAHARA',
    'GURU_KELAS',
    'GURU_PENDAMPING',
    'ORANG_TUA',
  ];
  const senderRole: UserRole = validRoles.includes(rawRole as UserRole)
    ? (rawRole as UserRole)
    : 'ORANG_TUA';
  return {
    id: String(r.id),
    studentId: String(r.student_id ?? ''),
    classId: String(r.class_id ?? ''),
    senderUserId: r.sender_user_id ? String(r.sender_user_id) : null,
    senderName: String(r.sender_name ?? ''),
    senderRole,
    body: String(r.body ?? ''),
    isReadByTeacher: Boolean(r.is_read_by_teacher),
    isReadByParent: Boolean(r.is_read_by_parent),
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? ''),
  };
}

export function normalizeCampus(val: unknown): CampusCode {
  return String(val ?? '').toUpperCase() === 'CABANG_DUTA_BINTARO'
    ? 'CABANG_DUTA_BINTARO'
    : 'PUSAT';
}

export function mapLessonPlan(r: Record<string, unknown>): LessonPlan {
  const rawType = String(r.plan_type ?? 'TEMA').toUpperCase();
  const planType: LessonPlanType = rawType === 'RPPH' ? 'RPPH' : 'TEMA';
  const rawStatus = String(r.status ?? 'DRAFT').toUpperCase();
  const status: LessonPlanStatus =
    rawStatus === 'SIAP' || rawStatus === 'SELESAI' ? rawStatus : 'DRAFT';
  const rawCampus = String(r.campus ?? 'SEMUA').toUpperCase();
  const campus: LessonPlanCampus =
    rawCampus === 'PUSAT' || rawCampus === 'CABANG_DUTA_BINTARO' ? rawCampus : 'SEMUA';
  return {
    id: String(r.id),
    semesterId: String(r.semester_id ?? ''),
    classId: r.class_id ? String(r.class_id) : null,
    campus,
    planType,
    title: String(r.title ?? ''),
    theme: String(r.theme ?? ''),
    subTheme: String(r.sub_theme ?? ''),
    weekNumber: typeof r.week_number === 'number' ? r.week_number : null,
    planDate: r.plan_date ? String(r.plan_date) : null,
    ageGroup: String(r.age_group ?? ''),
    adabFocus: String(r.adab_focus ?? ''),
    hafalanFocus: String(r.hafalan_focus ?? ''),
    objectives: String(r.objectives ?? ''),
    materials: String(r.materials ?? ''),
    openingActivity: String(r.opening_activity ?? ''),
    coreActivity: String(r.core_activity ?? ''),
    closingActivity: String(r.closing_activity ?? ''),
    assessmentPlan: String(r.assessment_plan ?? ''),
    status,
    createdBy: r.created_by ? String(r.created_by) : null,
    createdByName: String(r.created_by_name ?? ''),
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? ''),
  };
}

// Row mappers (snake_case -> camelCase)
export function mapSchool(r: Record<string, unknown>): School {
  return {
    id: String(r.id),
    name: String(r.name ?? 'Haisya Pre School'),
    tagline: String(r.tagline ?? ''),
    logoUrl: String(r.logo_url ?? DEFAULT_SCHOOL_LOGO),
    address: String(r.address ?? ''),
    phone: String(r.phone ?? ''),
    email: String(r.email ?? ''),
    principalName: String(r.principal_name ?? '').trim() || DEFAULT_PRINCIPAL_NAME,
    npsn: String(r.npsn ?? ''),
    institutionIdentity: String(r.institution_identity ?? ''),
    updatedAt: String(r.updated_at ?? ''),
  };
}

export function mapAcademicYear(r: Record<string, unknown>): AcademicYear {
  return {
    id: String(r.id),
    name: String(r.name),
    isActive: Boolean(r.is_active),
    startDate: String(r.start_date ?? ''),
    endDate: String(r.end_date ?? ''),
    createdAt: String(r.created_at ?? ''),
  };
}

export function mapSemester(r: Record<string, unknown>): Semester {
  return {
    id: String(r.id),
    academicYearId: String(r.academic_year_id),
    name: String(r.name),
    code: (r.code === 'GENAP' ? 'GENAP' : 'GANJIL'),
    periodLabel: String(r.period_label ?? ''),
    isActive: Boolean(r.is_active),
    status: (r.status === 'ARSIP' ? 'ARSIP' : 'AKTIF'),
    reportDate: String(r.report_date ?? ''),
    createdAt: String(r.created_at ?? ''),
  };
}

export function mapStudent(r: Record<string, unknown>): Student {
  const rawStatus = String(r.status ?? 'AKTIF').toUpperCase();
  return {
    id: String(r.id),
    studentNumber: String(r.student_number ?? ''),
    classOrderNo: Number(r.class_order_no ?? 1) || 1,
    fullName: String(r.full_name ?? ''),
    nickname: String(r.nickname ?? ''),
    photoUrl: r.photo_url ? String(r.photo_url) : undefined,
    birthPlace: String(r.birth_place ?? ''),
    birthDate: String(r.birth_date ?? ''),
    gender: (r.gender === 'L' || r.gender === 'P' ? r.gender : ''),
    parentName: String(r.parent_name ?? ''),
    parentPhone: String(r.parent_phone ?? ''),
    parentId: r.parent_id ? String(r.parent_id) : null,
    address: String(r.address ?? ''),
    classId: String(r.class_id ?? ''),
    campus: normalizeCampus(r.campus),
    status: (['AKTIF', 'LULUS', 'PINDAH', 'CUTI'].includes(rawStatus)
      ? (rawStatus as Student['status'])
      : 'AKTIF'),
    specialNote: String(r.special_note ?? ''),
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? ''),
  };
}

export function mapDomain(r: Record<string, unknown>): Domain {
  return {
    id: String(r.id),
    code: String(r.code),
    name: String(r.name),
    scaleType: r.scale_type === 'BTQ' ? 'BTQ' : 'UMUM',
    sortOrder: Number(r.sort_order ?? 0),
    description: String(r.description ?? ''),
    isActive: Boolean(r.is_active ?? true),
  };
}

export function mapSubdomain(r: Record<string, unknown>): Subdomain {
  return {
    id: String(r.id),
    domainId: String(r.domain_id),
    code: String(r.code),
    name: String(r.name),
    sortOrder: Number(r.sort_order ?? 0),
    isActive: Boolean(r.is_active ?? true),
  };
}

export function mapIndicator(r: Record<string, unknown>): Indicator {
  return {
    id: String(r.id),
    domainId: String(r.domain_id),
    subdomainId: String(r.subdomain_id),
    code: String(r.code),
    originalHeader: String(r.original_header),
    summaryColumnHeader: r.summary_column_header ? String(r.summary_column_header) : null,
    summaryColumnIndex:
      typeof r.summary_column_index === 'number' ? r.summary_column_index : null,
    sourceColumnIndex: Number(r.source_column_index ?? 0),
    title: String(r.title),
    learningObjective: String(r.learning_objective ?? ''),
    successCriteria: String(r.success_criteria ?? ''),
    scaleType: r.scale_type === 'BTQ' ? 'BTQ' : 'UMUM',
    sortOrder: Number(r.sort_order ?? 0),
    isActive: Boolean(r.is_active ?? true),
  };
}

export function mapScale(r: Record<string, unknown>): AssessmentScale {
  return {
    id: String(r.id),
    scaleType: r.scale_type === 'BTQ' ? 'BTQ' : 'UMUM',
    code: String(r.code),
    label: String(r.label),
    description: String(r.description ?? ''),
    rank: Number(r.rank ?? 0),
    colorHex: String(r.color_hex ?? '#123D30'),
    bgHex: String(r.bg_hex ?? '#D5E8DE'),
  };
}

export function mapBaseline(r: Record<string, unknown>): BaselineAssessment {
  return {
    id: String(r.id),
    studentId: String(r.student_id),
    semesterId: String(r.semester_id),
    indicatorId: String(r.indicator_id),
    rawValue: String(r.raw_value ?? ''),
    normalizedValue: String(r.normalized_value ?? ''),
    scaleType: r.scale_type === 'BTQ' ? 'BTQ' : 'UMUM',
    rawBtqValue: r.raw_btq_value ? String(r.raw_btq_value) : undefined,
    rawSummaryValue: r.raw_summary_value ? String(r.raw_summary_value) : undefined,
    warningFlag: r.warning_flag ? String(r.warning_flag) : undefined,
    updatedAt: String(r.updated_at ?? ''),
  };
}

export function mapSnapshot(r: Record<string, unknown>): SummaryColumnSnapshot {
  return {
    id: String(r.id),
    studentId: String(r.student_id),
    semesterId: String(r.semester_id),
    columnIndex: Number(r.column_index ?? 0),
    columnHeader: String(r.column_header ?? ''),
    rawValue: String(r.raw_value ?? ''),
  };
}

export function mapDailyReport(r: Record<string, unknown>): DailyReport {
  return {
    id: String(r.id),
    date: String(r.report_date ?? ''),
    studentId: String(r.student_id),
    classId: String(r.class_id ?? ''),
    teacherId: String(r.teacher_id ?? ''),
    semesterId: String(r.semester_id),
    attendance: (['HADIR', 'IZIN', 'SAKIT', 'ALPA'].includes(String(r.attendance))
      ? (r.attendance as DailyReport['attendance'])
      : 'HADIR'),
    condition: String(r.condition ?? ''),
    learningActivity: String(r.learning_activity ?? ''),
    worshipActivity: String(r.worship_activity ?? ''),
    socialInteraction: String(r.social_interaction ?? ''),
    independence: String(r.independence ?? ''),
    mealStatus: String(r.meal_status ?? ''),
    restStatus: String(r.rest_status ?? ''),
    behavior: String(r.behavior ?? ''),
    teacherNotes: String(r.teacher_notes ?? ''),
    status: r.status === 'DRAFT' ? 'DRAFT' : 'SAVED',
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? ''),
  };
}

export function mapObservation(r: Record<string, unknown>): Observation {
  return {
    id: String(r.id),
    dailyReportId: r.daily_report_id ? String(r.daily_report_id) : null,
    studentId: String(r.student_id),
    classId: String(r.class_id ?? ''),
    semesterId: String(r.semester_id),
    indicatorId: String(r.indicator_id),
    observedAt: String(r.observed_at ?? ''),
    activity: String(r.activity ?? ''),
    observedBehavior: String(r.observed_behavior ?? ''),
    assessmentValue: String(r.assessment_value ?? ''),
    scaleType: r.scale_type === 'BTQ' ? 'BTQ' : 'UMUM',
    teacherId: String(r.teacher_id ?? ''),
    teacherName: String(r.teacher_name ?? ''),
    followUp: String(r.follow_up ?? ''),
    evidenceIds: Array.isArray(r.evidence_ids) ? (r.evidence_ids as string[]) : [],
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? ''),
  };
}

export function mapWeeklyReport(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    studentId: String(r.student_id),
    classId: String(r.class_id ?? ''),
    semesterId: String(r.semester_id),
    weekStart: String(r.week_start ?? ''),
    weekEnd: String(r.week_end ?? ''),
    weekLabel: String(r.week_label ?? ''),
    activitySummary: String(r.activity_summary ?? ''),
    positiveBehavior: String(r.positive_behavior ?? ''),
    challenges: String(r.challenges ?? ''),
    teacherNotes: String(r.teacher_notes ?? ''),
    nextWeekRecommendation: String(r.next_week_recommendation ?? ''),
    principalReviewNotes: String(r.principal_review_notes ?? ''),
    status: (['DRAFT', 'SUBMITTED', 'REVIEWED'].includes(String(r.status))
      ? (r.status as 'DRAFT' | 'SUBMITTED' | 'REVIEWED')
      : 'DRAFT'),
    createdBy: String(r.created_by ?? ''),
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? ''),
  };
}

export function mapMonthlyReport(r: Record<string, unknown>): MonthlyReport {
  return {
    id: String(r.id),
    studentId: String(r.student_id),
    classId: String(r.class_id ?? ''),
    semesterId: String(r.semester_id),
    month: Number(r.month ?? 1),
    year: Number(r.year ?? 2025),
    periodLabel: String(r.period_label ?? ''),
    keyAchievements: String(r.key_achievements ?? ''),
    focusAreas: String(r.focus_areas ?? ''),
    teacherEvaluation: String(r.teacher_evaluation ?? ''),
    homeStimulationRecommendation: String(r.home_stimulation_recommendation ?? ''),
    nextLearningPlan: String(r.next_learning_plan ?? ''),
    status: (['DRAFT', 'SUBMITTED', 'REVIEWED'].includes(String(r.status))
      ? (r.status as MonthlyReport['status'])
      : 'DRAFT'),
    createdBy: String(r.created_by ?? ''),
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? ''),
  };
}

export function mapSemesterReport(r: Record<string, unknown>): SemesterReport {
  return {
    id: String(r.id),
    studentId: String(r.student_id),
    classId: String(r.class_id ?? ''),
    semesterId: String(r.semester_id),
    version: Number(r.version ?? 1),
    status: (['DRAFT', 'REVIEW_GURU', 'REVIEW_KEPSEK', 'APPROVED', 'PUBLISHED'].includes(
      String(r.status)
    )
      ? (r.status as SemesterReport['status'])
      : 'DRAFT'),
    narrative: String(r.narrative ?? ''),
    sourceNarrativeOriginal: String(r.source_narrative_original ?? ''),
    homeRecommendation: String(r.home_recommendation ?? ''),
    teacherId: r.teacher_id ? String(r.teacher_id) : null,
    principalApprovedBy: r.principal_approved_by ? String(r.principal_approved_by) : null,
    principalApprovedAt: r.principal_approved_at ? String(r.principal_approved_at) : null,
    publishedAt: r.published_at ? String(r.published_at) : null,
    parentAcknowledgedAt: r.parent_acknowledged_at ? String(r.parent_acknowledged_at) : null,
    parentAcknowledgedBy: r.parent_acknowledged_by ? String(r.parent_acknowledged_by) : null,
    domainNotes:
      r.domain_notes && typeof r.domain_notes === 'object'
        ? (r.domain_notes as Record<string, string>)
        : {},
    domainRecommendations:
      r.domain_recommendations && typeof r.domain_recommendations === 'object'
        ? (r.domain_recommendations as Record<string, string>)
        : {},
    approvalHistory: Array.isArray(r.approval_history)
      ? (r.approval_history as SemesterReport['approvalHistory'])
      : [],
    archivedVersions: Array.isArray(r.archived_versions)
      ? (r.archived_versions as SemesterReport['archivedVersions'])
      : [],
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? ''),
  };
}

export function mapPortfolio(r: Record<string, unknown>): PortfolioItem {
  return {
    id: String(r.id),
    studentId: String(r.student_id),
    classId: String(r.class_id ?? ''),
    semesterId: String(r.semester_id),
    date: String(r.activity_date ?? ''),
    category: String(r.category ?? 'Kegiatan pembelajaran') as PortfolioItem['category'],
    title: String(r.title ?? ''),
    description: String(r.description ?? ''),
    fileUrl: String(r.file_url ?? ''),
    fileMimeType: String(r.file_mime_type ?? ''),
    fileName: String(r.file_name ?? ''),
    indicatorId: r.indicator_id ? String(r.indicator_id) : null,
    uploadedBy: String(r.uploaded_by ?? ''),
    uploadedByName: String(r.uploaded_by_name ?? ''),
    createdAt: String(r.created_at ?? ''),
  };
}

export function mapIdp(r: Record<string, unknown>): IndividualDevelopmentPlan {
  return {
    id: String(r.id),
    studentId: String(r.student_id),
    semesterId: String(r.semester_id),
    strengths: String(r.strengths ?? ''),
    priorityIndicatorIds: Array.isArray(r.priority_indicator_ids)
      ? (r.priority_indicator_ids as string[])
      : [],
    stimulationGoal: String(r.stimulation_goal ?? ''),
    recommendedActivities: String(r.recommended_activities ?? ''),
    periodStart: String(r.period_start ?? ''),
    periodEnd: String(r.period_end ?? ''),
    responsibleTeacherId: String(r.responsible_teacher_id ?? ''),
    evaluationResult: String(r.evaluation_result ?? ''),
    status: (['AKTIF', 'TERCAPAI', 'PERLU_LANJUTAN'].includes(String(r.status))
      ? (r.status as IndividualDevelopmentPlan['status'])
      : 'AKTIF'),
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? ''),
  };
}

export function mapParentFeedback(r: Record<string, unknown>): ParentFeedback {
  return {
    id: String(r.id),
    studentId: String(r.student_id),
    semesterReportId: r.semester_report_id ? String(r.semester_report_id) : null,
    parentUserId: String(r.parent_user_id ?? ''),
    parentName: String(r.parent_name ?? ''),
    message: String(r.message ?? ''),
    teacherReply: r.teacher_reply ? String(r.teacher_reply) : null,
    repliedByName: r.replied_by_name ? String(r.replied_by_name) : null,
    repliedAt: r.replied_at ? String(r.replied_at) : null,
    createdAt: String(r.created_at ?? ''),
  };
}

export function mapNotification(r: Record<string, unknown>): AppNotification {
  return {
    id: String(r.id),
    targetRole: r.target_role ? (String(r.target_role) as UserRole) : null,
    targetUserId: r.target_user_id ? String(r.target_user_id) : null,
    studentId: r.student_id ? String(r.student_id) : null,
    title: String(r.title ?? ''),
    message: String(r.message ?? ''),
    isRead: Boolean(r.is_read),
    createdAt: String(r.created_at ?? ''),
  };
}

export function mapAuditLog(r: Record<string, unknown>): AuditLog {
  return {
    id: String(r.id),
    actorId: String(r.actor_id ?? ''),
    actorName: String(r.actor_name ?? ''),
    actorRole: (String(r.actor_role ?? 'SUPER_ADMIN') as UserRole),
    action: String(r.action ?? ''),
    entityType: String(r.entity_type ?? ''),
    entityId: String(r.entity_id ?? ''),
    summary: String(r.summary ?? ''),
    timestamp: String(r.created_at ?? ''),
  };
}

// =========================================================================
// SEED MASTER NON-PII CURRICULUM CATALOG (ZERO STUDENTS!)
// =========================================================================
export async function ensureMasterCatalogSeeded(admin: SupabaseClient): Promise<void> {
  const catalog = loadIndicatorsCatalog();

  const schoolCheck = await admin.from('schools').select('id, principal_name').limit(1);
  if (schoolCheck.error) return; // Table not migrated yet
  if (!schoolCheck.data || schoolCheck.data.length === 0) {
    await admin.from('schools').upsert({
      id: 'school-haisya',
      name: 'Haisya Pre School',
      tagline: 'Aku Siap Masuk Sekolah',
      logo_url: DEFAULT_SCHOOL_LOGO,
      address:
        'Jl. Patriot No.104, RT.005/RW.002, Sudimara Pinang, Kec. Pinang, Kota Tangerang, Banten 15145.',
      phone: '0896-3682-9238',
      email: '',
      principal_name: DEFAULT_PRINCIPAL_NAME,
      npsn: '',
      institution_identity: 'Lembaga Pendidikan Anak Usia Dini',
    });
  } else if (!String(schoolCheck.data[0].principal_name ?? '').trim()) {
    await admin
      .from('schools')
      .update({ principal_name: DEFAULT_PRINCIPAL_NAME })
      .eq('id', String(schoolCheck.data[0].id));
  }

  const ayCheck = await admin.from('academic_years').select('id').limit(1);
  if (!ayCheck.error && (!ayCheck.data || ayCheck.data.length === 0)) {
    await admin.from('academic_years').upsert({
      id: 'ay-2025-2026',
      school_id: 'school-haisya',
      name: '2025/2026',
      is_active: true,
      start_date: '2025-07-14',
      end_date: '2026-06-20',
    });
  }

  const semCheck = await admin.from('semesters').select('id').limit(1);
  if (!semCheck.error && (!semCheck.data || semCheck.data.length === 0)) {
    await admin.from('semesters').upsert({
      id: 'sem-2025-ganjil',
      academic_year_id: 'ay-2025-2026',
      name: 'Semester 1 (Ganjil)',
      code: 'GANJIL',
      period_label: 'Juli – Desember 2025',
      is_active: true,
      status: 'AKTIF',
      report_date: '2025-12-20',
    });
  }

  const scaleCheck = await admin.from('assessment_scales').select('id').limit(1);
  if (!scaleCheck.error && (!scaleCheck.data || scaleCheck.data.length === 0)) {
    await admin.from('assessment_scales').upsert(
      catalog.assessmentScales.map((s) => ({
        id: s.id,
        scale_type: s.scaleType,
        code: s.code,
        label: s.label,
        description: s.description,
        rank: s.rank,
        color_hex: s.colorHex,
        bg_hex: s.bgHex,
      }))
    );
  }

  const domCheck = await admin.from('domains').select('id').limit(1);
  if (!domCheck.error && (!domCheck.data || domCheck.data.length === 0)) {
    await admin.from('domains').upsert(
      catalog.domains.map((d) => ({
        id: d.id,
        code: d.code,
        name: d.name,
        scale_type: d.scaleType,
        sort_order: d.sortOrder,
        description: d.description,
        is_active: d.isActive,
      }))
    );
  }

  const subCheck = await admin.from('subdomains').select('id').limit(1);
  if (!subCheck.error && (!subCheck.data || subCheck.data.length === 0)) {
    await admin.from('subdomains').upsert(
      catalog.subdomains.map((s) => ({
        id: s.id,
        domain_id: s.domainId,
        code: s.code,
        name: s.name,
        sort_order: s.sortOrder,
        is_active: s.isActive,
      }))
    );
  }

  const indCheck = await admin.from('indicators').select('id').limit(1);
  if (!indCheck.error && (!indCheck.data || indCheck.data.length === 0)) {
    await admin.from('indicators').upsert(
      catalog.indicators.map((i) => ({
        id: i.id,
        domain_id: i.domainId,
        subdomain_id: i.subdomainId,
        code: i.code,
        original_header: i.originalHeader,
        summary_column_header: i.summaryColumnHeader ?? null,
        summary_column_index: i.summaryColumnIndex ?? null,
        source_column_index: i.sourceColumnIndex,
        title: i.title,
        learning_objective: i.learningObjective,
        success_criteria: i.successCriteria,
        scale_type: i.scaleType,
        sort_order: i.sortOrder,
        is_active: i.isActive,
      }))
    );
  }
}

export async function appendAuditLogDb(
  admin: SupabaseClient,
  params: {
    actorId: string;
    actorName: string;
    actorRole: UserRole;
    action: string;
    entityType: string;
    entityId: string;
    summary: string;
  }
): Promise<void> {
  await admin.from('audit_logs').insert({
    id: makeId('aud'),
    actor_id: params.actorId,
    actor_name: params.actorName,
    actor_role: params.actorRole,
    action: params.action,
    entity_type: params.entityType,
    entity_id: params.entityId,
    summary: params.summary,
  });
}

// Fetch all rows from a table safely (pagination in chunks of 1000 for large assessment tables)
async function fetchAllRows(
  admin: SupabaseClient,
  table: string,
  orderBy?: { col: string; ascending: boolean }
): Promise<Record<string, unknown>[]> {
  const all: Record<string, unknown>[] = [];
  const pageSize = 1000;
  let from = 0;
  while (true) {
    let query = admin.from(table).select('*').range(from, from + pageSize - 1);
    if (orderBy) {
      query = query.order(orderBy.col, { ascending: orderBy.ascending });
    }
    const res = await query;
    const rows = assertDbOk(table, res) as Record<string, unknown>[];
    all.push(...rows);
    if (rows.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

async function fetchOptionalRows(
  admin: SupabaseClient,
  table: string,
  orderBy?: { col: string; ascending: boolean }
): Promise<{ ready: boolean; rows: Record<string, unknown>[] }> {
  const all: Record<string, unknown>[] = [];
  const pageSize = 1000;
  let from = 0;
  while (true) {
    let query = admin.from(table).select('*').range(from, from + pageSize - 1);
    if (orderBy) {
      query = query.order(orderBy.col, { ascending: orderBy.ascending });
    }
    const res = await query;
    if (res.error) {
      if (isMissingTableError(res.error)) {
        return { ready: false, rows: [] };
      }
      throw new Error(`Gagal mengakses tabel ${table}: ${res.error.message}`);
    }
    const rows = (res.data ?? []) as Record<string, unknown>[];
    all.push(...rows);
    if (rows.length < pageSize) break;
    from += pageSize;
  }
  return { ready: true, rows: all };
}

export async function loadFullDatabase(
  admin: SupabaseClient
): Promise<{ db: DatabasePayload; users: AppUser[] }> {
  await ensureMasterCatalogSeeded(admin);

  const [
    schoolsRows,
    ayRows,
    semRows,
    classesRows,
    classTeacherRows,
    teachersRows,
    parentsRows,
    studentsRows,
    domainsRows,
    subdomainsRows,
    indicatorsRows,
    scalesRows,
    baselineRows,
    snapshotRows,
    dailyRows,
    attSessionsRes,
    attRecordsRes,
    obsRows,
    weeklyRows,
    monthlyRows,
    semRepRows,
    portfolioRows,
    idpRows,
    feedbackRows,
    hafalanRes,
    mutabaahRes,
    leaveRes,
    parentMsgRes,
    lessonPlansRes,
    notifRows,
    auditRows,
    profileRows,
  ] = await Promise.all([
    fetchAllRows(admin, 'schools'),
    fetchAllRows(admin, 'academic_years', { col: 'created_at', ascending: true }),
    fetchAllRows(admin, 'semesters', { col: 'created_at', ascending: true }),
    fetchAllRows(admin, 'classes', { col: 'created_at', ascending: true }),
    fetchAllRows(admin, 'class_teachers'),
    fetchAllRows(admin, 'teachers', { col: 'created_at', ascending: true }),
    fetchAllRows(admin, 'parents', { col: 'created_at', ascending: true }),
    fetchAllRows(admin, 'students', { col: 'class_order_no', ascending: true }),
    fetchAllRows(admin, 'domains', { col: 'sort_order', ascending: true }),
    fetchAllRows(admin, 'subdomains', { col: 'sort_order', ascending: true }),
    fetchAllRows(admin, 'indicators', { col: 'sort_order', ascending: true }),
    fetchAllRows(admin, 'assessment_scales', { col: 'rank', ascending: true }),
    fetchAllRows(admin, 'baseline_assessments'),
    fetchAllRows(admin, 'summary_column_snapshots'),
    fetchAllRows(admin, 'daily_reports', { col: 'report_date', ascending: false }),
    fetchOptionalRows(admin, 'daily_attendance_sessions', { col: 'attendance_date', ascending: false }),
    fetchOptionalRows(admin, 'daily_attendance', { col: 'attendance_date', ascending: false }),
    fetchAllRows(admin, 'observations', { col: 'observed_at', ascending: false }),
    fetchAllRows(admin, 'weekly_reports', { col: 'week_start', ascending: false }),
    fetchAllRows(admin, 'monthly_reports', { col: 'year', ascending: false }),
    fetchAllRows(admin, 'semester_reports'),
    fetchAllRows(admin, 'portfolios', { col: 'activity_date', ascending: false }),
    fetchAllRows(admin, 'individual_development_plans', { col: 'created_at', ascending: false }),
    fetchAllRows(admin, 'parent_feedback', { col: 'created_at', ascending: false }),
    fetchOptionalRows(admin, 'student_hafalan', { col: 'recorded_date', ascending: false }),
    fetchOptionalRows(admin, 'student_mutabaah', { col: 'log_date', ascending: false }),
    fetchOptionalRows(admin, 'student_leave_requests', { col: 'created_at', ascending: false }),
    fetchOptionalRows(admin, 'parent_messages', { col: 'created_at', ascending: true }),
    fetchOptionalRows(admin, 'lesson_plans', { col: 'created_at', ascending: false }),
    fetchAllRows(admin, 'notifications', { col: 'created_at', ascending: false }),
    fetchAllRows(admin, 'audit_logs', { col: 'created_at', ascending: false }),
    fetchAllRows(admin, 'profiles', { col: 'created_at', ascending: true }),
  ]);

  const students = studentsRows.map(mapStudent);

  // Build teacher<->class mappings
  const teacherAssignedClasses = new Map<string, Set<string>>();
  const classAssistants = new Map<string, Set<string>>();
  for (const row of classTeacherRows) {
    const cid = String(row.class_id);
    const tid = String(row.teacher_id);
    if (!teacherAssignedClasses.has(tid)) teacherAssignedClasses.set(tid, new Set());
    teacherAssignedClasses.get(tid)!.add(cid);
    if (row.assignment_role === 'PENDAMPING') {
      if (!classAssistants.has(cid)) classAssistants.set(cid, new Set());
      classAssistants.get(cid)!.add(tid);
    }
  }
  for (const row of classesRows) {
    const cid = String(row.id);
    const htid = row.homeroom_teacher_id ? String(row.homeroom_teacher_id) : null;
    if (htid) {
      if (!teacherAssignedClasses.has(htid)) teacherAssignedClasses.set(htid, new Set());
      teacherAssignedClasses.get(htid)!.add(cid);
    }
  }

  const classes: ClassRoom[] = classesRows.map((r) => {
    const id = String(r.id);
    return {
      id,
      name: String(r.name),
      phase: String(r.phase ?? 'Fondasi'),
      campus: normalizeCampus(r.campus),
      academicYearId: String(r.academic_year_id),
      homeroomTeacherId: r.homeroom_teacher_id ? String(r.homeroom_teacher_id) : null,
      assistantTeacherIds: Array.from(classAssistants.get(id) ?? []),
      ageGroup: String(r.age_group ?? ''),
      description: String(r.description ?? ''),
      isActive: Boolean(r.is_active ?? true),
      createdAt: String(r.created_at ?? ''),
      updatedAt: String(r.updated_at ?? ''),
    };
  });

  const teachers: Teacher[] = teachersRows.map((r) => {
    const id = String(r.id);
    return {
      id,
      employeeCode: String(r.employee_code ?? ''),
      fullName: String(r.full_name),
      photoUrl: r.photo_url ? String(r.photo_url) : undefined,
      identityNumber: String(r.identity_number ?? ''),
      position: String(r.position ?? ''),
      phone: String(r.phone ?? ''),
      email: String(r.email ?? ''),
      assignedClassIds: Array.from(teacherAssignedClasses.get(id) ?? []),
      isActive: Boolean(r.is_active ?? true),
      createdAt: String(r.created_at ?? ''),
      updatedAt: String(r.updated_at ?? ''),
    };
  });

  const parentChildren = new Map<string, string[]>();
  for (const s of students) {
    if (s.parentId) {
      const list = parentChildren.get(s.parentId) ?? [];
      list.push(s.id);
      parentChildren.set(s.parentId, list);
    }
  }

  const parents: ParentProfile[] = parentsRows.map((r) => {
    const id = String(r.id);
    return {
      id,
      fullName: String(r.full_name),
      phone: String(r.phone ?? ''),
      email: String(r.email ?? ''),
      address: String(r.address ?? ''),
      studentIds: parentChildren.get(id) ?? [],
      createdAt: String(r.created_at ?? ''),
      updatedAt: String(r.updated_at ?? ''),
    };
  });

  const school: School = schoolsRows[0]
    ? mapSchool(schoolsRows[0])
    : {
        id: 'school-haisya',
        name: 'Haisya Pre School',
        tagline: 'Aku Siap Masuk Sekolah',
        logoUrl: DEFAULT_SCHOOL_LOGO,
        address: '',
        phone: '',
        email: '',
        principalName: DEFAULT_PRINCIPAL_NAME,
        npsn: '',
        institutionIdentity: 'Lembaga Pendidikan Anak Usia Dini',
        updatedAt: new Date().toISOString(),
      };

  const now = new Date().toISOString();
  const db: DatabasePayload = {
    meta: {
      schemaVersion: 2,
      seededFromCsv: false,
      seededAt: now,
      lastUpdated: now,
    },
    school,
    academicYears: ayRows.map(mapAcademicYear),
    semesters: semRows.map(mapSemester),
    classes,
    teachers,
    parents,
    students,
    domains: domainsRows.map(mapDomain),
    subdomains: subdomainsRows.map(mapSubdomain),
    indicators: indicatorsRows.map(mapIndicator),
    assessmentScales: scalesRows.map(mapScale),
    baselineAssessments: baselineRows.map(mapBaseline),
    summarySnapshots: snapshotRows.map(mapSnapshot),
    dailyReports: dailyRows.map(mapDailyReport),
    attendanceSessions: attSessionsRes.rows.map(mapAttendanceSession),
    attendanceRecords: attRecordsRes.rows.map(mapAttendanceRecord),
    attendanceTablesReady: attSessionsRes.ready && attRecordsRes.ready,
    observations: obsRows.map(mapObservation),
    weeklyReports: weeklyRows.map(mapWeeklyReport),
    monthlyReports: monthlyRows.map(mapMonthlyReport),
    semesterReports: semRepRows.map(mapSemesterReport),
    portfolios: portfolioRows.map(mapPortfolio),
    developmentPlans: idpRows.map(mapIdp),
    parentFeedback: feedbackRows.map(mapParentFeedback),
    hafalanRecords: hafalanRes.rows.map(mapHafalanRecord),
    mutabaahLogs: mutabaahRes.rows.map(mapMutabaahLog),
    leaveRequests: leaveRes.rows.map(mapLeaveRequest),
    parentMessages: parentMsgRes.rows.map(mapParentMessage),
    parentHubTablesReady:
      hafalanRes.ready && mutabaahRes.ready && leaveRes.ready && parentMsgRes.ready,
    lessonPlans: lessonPlansRes.rows.map(mapLessonPlan),
    lessonPlansReady: lessonPlansRes.ready,
    notifications: notifRows.map(mapNotification),
    auditLogs: auditRows.slice(0, 120).map(mapAuditLog),
  };

  const users = profileRows.map((row) =>
    mapProfileRow(row as unknown as Parameters<typeof mapProfileRow>[0])
  );

  return { db, users };
}

// =========================================================================
// STRICT FAIL-CLOSED ACCESS CONTROL HELPERS
// =========================================================================
export function getAccessibleClassIds(
  db: DatabasePayload,
  auth: SessionContext
): Set<string> | null {
  if (auth.activeRole === 'SUPER_ADMIN' || auth.activeRole === 'KEPALA_SEKOLAH') {
    return null; // All classes
  }
  if (auth.activeRole === 'GURU_KELAS' || auth.activeRole === 'GURU_PENDAMPING') {
    // STRICT: teacher without teacherId or without assigned classes sees ZERO classes
    if (!auth.teacherId) return new Set();
    const allowed = new Set<string>();
    const teacher = db.teachers.find((t) => t.id === auth.teacherId);
    if (teacher) {
      for (const cid of teacher.assignedClassIds) allowed.add(cid);
    }
    for (const c of db.classes) {
      if (
        c.homeroomTeacherId === auth.teacherId ||
        c.assistantTeacherIds.includes(auth.teacherId)
      ) {
        allowed.add(c.id);
      }
    }
    return allowed;
  }
  return new Set();
}

export function getAccessibleStudentIds(
  db: DatabasePayload,
  auth: SessionContext
): Set<string> | null {
  if (auth.activeRole === 'SUPER_ADMIN' || auth.activeRole === 'KEPALA_SEKOLAH') {
    return null; // All students
  }

  if (auth.activeRole === 'ORANG_TUA') {
    const allowed = new Set<string>();
    if (auth.parentId) {
      db.students
        .filter((s) => s.parentId === auth.parentId)
        .forEach((s) => allowed.add(s.id));
    }
    return allowed;
  }

  if (auth.activeRole === 'GURU_KELAS' || auth.activeRole === 'GURU_PENDAMPING') {
    const allowedClasses = getAccessibleClassIds(db, auth);
    if (!allowedClasses || allowedClasses.size === 0) {
      // STRICT: zero students!
      return new Set();
    }
    return new Set(
      db.students.filter((s) => allowedClasses.has(s.classId)).map((s) => s.id)
    );
  }

  return new Set();
}

export function canAccessClass(
  db: DatabasePayload,
  auth: SessionContext,
  classId: string
): boolean {
  if (!classId) return false;
  const allowedClasses = getAccessibleClassIds(db, auth);
  if (allowedClasses === null) return true;
  return allowedClasses.has(classId);
}

export function canAccessStudent(
  db: DatabasePayload,
  auth: SessionContext,
  studentId: string
): boolean {
  if (!studentId) return false;
  const allowed = getAccessibleStudentIds(db, auth);
  if (allowed === null) return true;
  return allowed.has(studentId);
}

// Cascade delete student + clean up private Storage objects (Super Admin only)
export async function deleteStudentAndAssets(
  admin: SupabaseClient,
  studentId: string
): Promise<{ studentName: string; deletedFiles: number }> {
  const stuRes = await admin
    .from('students')
    .select('id, full_name, photo_url')
    .eq('id', studentId)
    .maybeSingle();
  if (stuRes.error || !stuRes.data) {
    throw new Error('Peserta didik tidak ditemukan.');
  }

  const portRes = await admin
    .from('portfolios')
    .select('file_url')
    .eq('student_id', studentId);

  const refs: Array<string | null | undefined> = [
    stuRes.data.photo_url ? String(stuRes.data.photo_url) : null,
  ];
  if (!portRes.error && portRes.data) {
    for (const p of portRes.data) {
      if (p.file_url) refs.push(String(p.file_url));
    }
  }
  await deletePrivateStorageRefs(refs);

  const delRes = await admin.from('students').delete().eq('id', studentId);
  assertDbOk('students', delRes);

  return {
    studentName: String(stuRes.data.full_name),
    deletedFiles: refs.filter(Boolean).length,
  };
}
