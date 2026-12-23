import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import 'dotenv/config';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import type {
  AssessmentScaleType,
  DatabasePayload,
  ReportWorkflowStatus,
  UserRole,
} from './src/types.ts';
import {
  hashPassword,
  requireAuth,
  requireRoles,
  sanitizeUser,
  signSessionToken,
  verifyPassword,
  type AuthedRequest,
  type StoredAuthUser,
} from './server/auth.ts';
import {
  appendAuditLog,
  getAuthUsers,
  getDb,
  makeId,
  resolveUploadPath,
  saveAuthUsers,
  saveBase64Image,
  saveDb,
} from './server/store.ts';
import { generateStudentNarrative } from './server/gemini.ts';
import { generatePostgresMigrationSql } from './server/postgresSchemaSql.ts';
import { normalizeBtqValue, normalizeGeneralValue } from './server/seedFromCsv.ts';
import { checkSupabaseStatus, syncWorkspaceToSupabase } from './server/supabase.ts';

const PORT = 3000;
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '8mb' }));

// Security headers (no X-Frame-Options because AI Studio runs in an iframe)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Helper: Determine which student IDs a caller is permitted to view
function getAccessibleStudentIds(db: DatabasePayload, req: AuthedRequest): Set<string> | null {
  const role = req.auth?.activeRole;
  if (!role) return new Set();
  if (role === 'SUPER_ADMIN' || role === 'KEPALA_SEKOLAH') return null; // null means ALL

  if (role === 'ORANG_TUA') {
    const allowed = new Set<string>();
    const parentId = req.auth?.parentId;
    if (parentId) {
      const parent = db.parents.find((p) => p.id === parentId);
      if (parent) parent.studentIds.forEach((id) => allowed.add(id));
      db.students
        .filter((s) => s.parentId === parentId)
        .forEach((s) => allowed.add(s.id));
    }
    return allowed;
  }

  if (role === 'GURU_KELAS' || role === 'GURU_PENDAMPING') {
    const teacherId = req.auth?.teacherId;
    if (!teacherId) return null; // Preview/unlinked teacher sees all classes until assigned
    const teacher = db.teachers.find((t) => t.id === teacherId);
    if (!teacher || teacher.assignedClassIds.length === 0) return null;
    const allowedClasses = new Set(teacher.assignedClassIds);
    return new Set(
      db.students.filter((s) => allowedClasses.has(s.classId)).map((s) => s.id)
    );
  }
  return new Set();
}

function canAccessStudent(db: DatabasePayload, req: AuthedRequest, studentId: string): boolean {
  const allowed = getAccessibleStudentIds(db, req);
  if (allowed === null) return true;
  return allowed.has(studentId);
}

// =========================================================================
// PUBLIC AUTH & BOOTSTRAP ENDPOINTS
// =========================================================================
app.get('/api/auth/bootstrap-status', (_req, res) => {
  const users = getAuthUsers();
  const db = getDb();
  const hasAdmin = users.some((u) => u.role === 'SUPER_ADMIN' && u.isActive);
  res.json({
    hasAdmin,
    schoolName: db.school.name,
    schoolTagline: db.school.tagline,
    logoUrl: db.school.logoUrl,
    studentCount: db.students.length,
    indicatorCount: db.indicators.length,
  });
});

const setupAdminSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  password: z.string().min(6).max(128),
});

app.post('/api/auth/setup-admin', (req, res) => {
  const users = getAuthUsers();
  if (users.some((u) => u.role === 'SUPER_ADMIN' && u.isActive)) {
    res.status(409).json({
      error: 'Akun Super Admin sudah terdaftar. Silakan masuk menggunakan email dan kata sandi Anda.',
    });
    return;
  }
  const parsed = setupAdminSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Data pendaftaran admin tidak valid (minimal kata sandi 6 karakter).' });
    return;
  }
  const now = new Date().toISOString();
  const adminUser: StoredAuthUser = {
    id: makeId('usr'),
    email: parsed.data.email.toLowerCase(),
    fullName: parsed.data.fullName,
    role: 'SUPER_ADMIN',
    teacherId: null,
    parentId: null,
    isActive: true,
    passwordHash: hashPassword(parsed.data.password),
    createdAt: now,
    updatedAt: now,
  };
  users.push(adminUser);
  saveAuthUsers(users);

  const db = getDb();
  appendAuditLog(db, {
    actorId: adminUser.id,
    actorName: adminUser.fullName,
    actorRole: 'SUPER_ADMIN',
    action: 'SETUP_SUPER_ADMIN',
    entityType: 'USER',
    entityId: adminUser.id,
    summary: `Akun Super Admin pertama dibuat untuk ${adminUser.email}.`,
  });
  saveDb(db);

  const safe = sanitizeUser(adminUser);
  const token = signSessionToken(safe, 'SUPER_ADMIN');
  res.status(201).json({ token, user: safe, activeRole: 'SUPER_ADMIN' });
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1).optional(),
  email: z.string().trim().min(1).optional(),
  username: z.string().trim().min(1).optional(),
  password: z.string().min(1),
});

app.post('/api/auth/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  const rawIdentifier = (
    parsed.success
      ? parsed.data.identifier || parsed.data.username || parsed.data.email || ''
      : ''
  )
    .trim()
    .toLowerCase();
  if (!parsed.success || !rawIdentifier) {
    res.status(400).json({ error: 'Username/email dan kata sandi wajib diisi.' });
    return;
  }
  const users = getAuthUsers();
  const user = users.find((u) => {
    if (!u.isActive) return false;
    const matchEmail = u.email.toLowerCase() === rawIdentifier;
    const matchUsername = Boolean(u.username && u.username.toLowerCase() === rawIdentifier);
    return matchEmail || matchUsername;
  });
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    res.status(401).json({ error: 'Username/email atau kata sandi tidak sesuai.' });
    return;
  }
  const safe = sanitizeUser(user);
  const token = signSessionToken(safe, safe.role);
  res.json({ token, user: safe, activeRole: safe.role });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const users = getAuthUsers();
  const user = users.find((u) => u.id === req.auth?.userId && u.isActive);
  if (!user) {
    res.status(401).json({ error: 'Akun tidak ditemukan atau sudah dinonaktifkan.' });
    return;
  }
  res.json({
    user: sanitizeUser(user),
    activeRole: req.auth?.activeRole ?? user.role,
  });
});

// Super Admin can switch active view role in-session to audit permissions for all 5 roles
const switchRoleSchema = z.object({
  role: z.enum(['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING', 'ORANG_TUA']),
});

app.post('/api/auth/switch-role', requireAuth, (req: AuthedRequest, res) => {
  if (req.auth?.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Hanya Super Admin yang dapat melakukan simulasi peran.' });
    return;
  }
  const parsed = switchRoleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Peran tidak valid.' });
    return;
  }
  const users = getAuthUsers();
  const user = users.find((u) => u.id === req.auth?.userId);
  if (!user) {
    res.status(404).json({ error: 'Akun tidak ditemukan.' });
    return;
  }
  const db = getDb();
  // If previewing ORANG_TUA without a linked parentId, bind temporarily to first parent or first student for preview
  const safe = sanitizeUser(user);
  let previewParentId = safe.parentId;
  if (parsed.data.role === 'ORANG_TUA' && !previewParentId) {
    previewParentId = db.parents[0]?.id ?? null;
  }
  const token = signSessionToken({ ...safe, parentId: previewParentId }, parsed.data.role);
  res.json({ token, user: safe, activeRole: parsed.data.role });
});

// =========================================================================
// SAFE FILE SERVING (UPLOADED PORTFOLIO / PHOTOS)
// =========================================================================
app.get('/api/uploads/:fileName', (req, res) => {
  const resolved = resolveUploadPath(String(req.params.fileName));
  if (!resolved) {
    res.status(404).json({ error: 'File tidak ditemukan.' });
    return;
  }
  res.sendFile(resolved);
});

// =========================================================================
// BOOTSTRAP FULL WORKSPACE DATA (ROLE-SCOPED!)
// =========================================================================
app.get('/api/workspace', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const role = req.auth!.activeRole;
  const allowedIds = getAccessibleStudentIds(db, req);

  const filterByStudent = <T extends { studentId: string }>(items: T[]): T[] => {
    if (allowedIds === null) return items;
    return items.filter((item) => allowedIds.has(item.studentId));
  };

  // For parents, only expose published semester reports (or acknowledged ones)
  const semesterReports = filterByStudent(db.semesterReports).filter((r) => {
    if (role === 'ORANG_TUA') {
      return r.status === 'PUBLISHED' || r.status === 'APPROVED';
    }
    return true;
  });

  const users =
    role === 'SUPER_ADMIN' || role === 'KEPALA_SEKOLAH'
      ? getAuthUsers().map(sanitizeUser)
      : [];

  res.json({
    meta: db.meta,
    school: db.school,
    academicYears: db.academicYears,
    semesters: db.semesters,
    classes: db.classes,
    teachers: db.teachers,
    parents:
      role === 'ORANG_TUA'
        ? db.parents.filter((p) => p.id === req.auth?.parentId)
        : db.parents,
    students:
      allowedIds === null
        ? db.students
        : db.students.filter((s) => allowedIds.has(s.id)),
    domains: db.domains,
    subdomains: db.subdomains,
    indicators: db.indicators,
    assessmentScales: db.assessmentScales,
    baselineAssessments: filterByStudent(db.baselineAssessments),
    summarySnapshots: filterByStudent(db.summarySnapshots),
    dailyReports: filterByStudent(db.dailyReports),
    observations: filterByStudent(db.observations),
    weeklyReports: filterByStudent(db.weeklyReports),
    monthlyReports: filterByStudent(db.monthlyReports),
    semesterReports,
    portfolios: filterByStudent(db.portfolios),
    developmentPlans: filterByStudent(db.developmentPlans),
    parentFeedback: filterByStudent(db.parentFeedback),
    notifications: db.notifications.filter((n) => {
      if (n.targetUserId && n.targetUserId === req.auth?.userId) return true;
      if (n.targetRole && n.targetRole === role) return true;
      if (role === 'SUPER_ADMIN' || role === 'KEPALA_SEKOLAH') return true;
      if (n.studentId && allowedIds?.has(n.studentId)) return true;
      return false;
    }),
    auditLogs:
      role === 'SUPER_ADMIN' || role === 'KEPALA_SEKOLAH'
        ? db.auditLogs.slice(0, 120)
        : [],
    users,
    activeRole: role,
  });
});

// =========================================================================
// SCHOOL, ACADEMIC YEAR & SEMESTER SETTINGS
// =========================================================================
const schoolUpdateSchema = z.object({
  name: z.string().trim().min(2).max(160),
  tagline: z.string().trim().max(200).optional().default(''),
  address: z.string().trim().max(400).optional().default(''),
  phone: z.string().trim().max(60).optional().default(''),
  email: z.string().trim().max(160).optional().default(''),
  principalName: z.string().trim().max(160).optional().default(''),
  npsn: z.string().trim().max(40).optional().default(''),
  institutionIdentity: z.string().trim().max(200).optional().default(''),
  logoDataUrl: z.string().optional(),
});

app.put(
  '/api/school',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  (req: AuthedRequest, res) => {
    const parsed = schoolUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data identitas lembaga tidak valid.' });
      return;
    }
    const db = getDb();
    let logoUrl = db.school.logoUrl;
    if (parsed.data.logoDataUrl) {
      try {
        const saved = saveBase64Image(parsed.data.logoDataUrl, 'logo-sekolah');
        logoUrl = saved.fileUrl;
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan logo.' });
        return;
      }
    }
    db.school = {
      ...db.school,
      name: parsed.data.name,
      tagline: parsed.data.tagline,
      address: parsed.data.address,
      phone: parsed.data.phone,
      email: parsed.data.email,
      principalName: parsed.data.principalName,
      npsn: parsed.data.npsn,
      institutionIdentity: parsed.data.institutionIdentity,
      logoUrl,
      updatedAt: new Date().toISOString(),
    };
    appendAuditLog(db, {
      actorId: req.auth!.userId,
      actorName: req.auth!.fullName,
      actorRole: req.auth!.activeRole,
      action: 'UPDATE_SCHOOL',
      entityType: 'SCHOOL',
      entityId: db.school.id,
      summary: `Identitas lembaga diperbarui (${db.school.name}).`,
    });
    saveDb(db);
    res.json(db.school);
  }
);

app.post(
  '/api/semesters',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  (req: AuthedRequest, res) => {
    const schema = z.object({
      academicYearName: z.string().trim().min(4).max(30),
      semesterName: z.string().trim().min(2).max(60),
      code: z.enum(['GANJIL', 'GENAP']),
      periodLabel: z.string().trim().max(100),
      reportDate: z.string().trim().max(30),
      setActive: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data tahun ajaran / semester tidak valid.' });
      return;
    }
    const db = getDb();
    const now = new Date().toISOString();
    let ay = db.academicYears.find((y) => y.name === parsed.data.academicYearName);
    if (!ay) {
      ay = {
        id: makeId('ay'),
        name: parsed.data.academicYearName,
        isActive: Boolean(parsed.data.setActive),
        startDate: '',
        endDate: '',
        createdAt: now,
      };
      if (parsed.data.setActive) {
        db.academicYears.forEach((y) => (y.isActive = false));
      }
      db.academicYears.push(ay);
    } else if (parsed.data.setActive) {
      db.academicYears.forEach((y) => (y.isActive = y.id === ay!.id));
    }

    if (parsed.data.setActive) {
      db.semesters.forEach((s) => {
        s.isActive = false;
        s.status = 'ARSIP';
      });
    }
    const sem = {
      id: makeId('sem'),
      academicYearId: ay.id,
      name: parsed.data.semesterName,
      code: parsed.data.code,
      periodLabel: parsed.data.periodLabel,
      isActive: Boolean(parsed.data.setActive),
      status: parsed.data.setActive ? ('AKTIF' as const) : ('ARSIP' as const),
      reportDate: parsed.data.reportDate,
      createdAt: now,
    };
    db.semesters.push(sem);
    appendAuditLog(db, {
      actorId: req.auth!.userId,
      actorName: req.auth!.fullName,
      actorRole: req.auth!.activeRole,
      action: 'CREATE_SEMESTER',
      entityType: 'SEMESTER',
      entityId: sem.id,
      summary: `Semester ditambahkan: ${ay.name} - ${sem.name}.`,
    });
    saveDb(db);
    res.status(201).json({ academicYear: ay, semester: sem });
  }
);

// =========================================================================
// USERS & RBAC MANAGEMENT (SUPER ADMIN)
// =========================================================================
const createUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  password: z.string().min(6).max(128),
  role: z.enum(['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING', 'ORANG_TUA']),
  teacherId: z.string().nullable().optional(),
  studentIds: z.array(z.string()).optional(),
  phone: z.string().trim().max(40).optional(),
});

app.post(
  '/api/users',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  (req: AuthedRequest, res) => {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data pengguna tidak valid (kata sandi minimal 6 karakter).' });
      return;
    }
    const users = getAuthUsers();
    if (users.some((u) => u.email.toLowerCase() === parsed.data.email.toLowerCase())) {
      res.status(409).json({ error: 'Email sudah terdaftar di sistem.' });
      return;
    }
    const db = getDb();
    const now = new Date().toISOString();
    let parentId: string | null = null;
    if (parsed.data.role === 'ORANG_TUA') {
      parentId = makeId('par');
      const stuIds = parsed.data.studentIds ?? [];
      db.parents.push({
        id: parentId,
        fullName: parsed.data.fullName,
        phone: parsed.data.phone ?? '',
        email: parsed.data.email.toLowerCase(),
        address: '',
        studentIds: stuIds,
        createdAt: now,
        updatedAt: now,
      });
      stuIds.forEach((sid) => {
        const stu = db.students.find((s) => s.id === sid);
        if (stu) {
          stu.parentId = parentId;
          if (!stu.parentName) stu.parentName = parsed.data.fullName;
        }
      });
    }

    const user: StoredAuthUser = {
      id: makeId('usr'),
      email: parsed.data.email.toLowerCase(),
      fullName: parsed.data.fullName,
      role: parsed.data.role as UserRole,
      teacherId: parsed.data.teacherId ?? null,
      parentId,
      isActive: true,
      passwordHash: hashPassword(parsed.data.password),
      createdAt: now,
      updatedAt: now,
    };
    users.push(user);
    saveAuthUsers(users);
    appendAuditLog(db, {
      actorId: req.auth!.userId,
      actorName: req.auth!.fullName,
      actorRole: req.auth!.activeRole,
      action: 'CREATE_USER',
      entityType: 'USER',
      entityId: user.id,
      summary: `Pengguna baru ditambahkan: ${user.fullName} (${user.role}).`,
    });
    saveDb(db);
    res.status(201).json(sanitizeUser(user));
  }
);

app.put(
  '/api/users/:id/toggle',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  (req: AuthedRequest, res) => {
    const users = getAuthUsers();
    const target = users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    if (target.id === req.auth!.userId) {
      res.status(400).json({ error: 'Anda tidak dapat menonaktifkan akun Anda sendiri.' });
      return;
    }
    target.isActive = !target.isActive;
    target.updatedAt = new Date().toISOString();
    saveAuthUsers(users);
    res.json(sanitizeUser(target));
  }
);

// =========================================================================
// CLASSES CRUD
// =========================================================================
const classSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phase: z.string().trim().max(60).default('Fondasi'),
  academicYearId: z.string().min(1),
  homeroomTeacherId: z.string().nullable().optional(),
  assistantTeacherIds: z.array(z.string()).optional().default([]),
  ageGroup: z.string().trim().max(40).optional().default(''),
  description: z.string().trim().max(400).optional().default(''),
  isActive: z.boolean().optional().default(true),
});

app.post(
  '/api/classes',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH'),
  (req: AuthedRequest, res) => {
    const parsed = classSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data kelas tidak valid.' });
      return;
    }
    const db = getDb();
    const now = new Date().toISOString();
    const cls = {
      id: makeId('cls'),
      ...parsed.data,
      homeroomTeacherId: parsed.data.homeroomTeacherId ?? null,
      createdAt: now,
      updatedAt: now,
    };
    db.classes.push(cls);
    appendAuditLog(db, {
      actorId: req.auth!.userId,
      actorName: req.auth!.fullName,
      actorRole: req.auth!.activeRole,
      action: 'CREATE_CLASS',
      entityType: 'CLASS',
      entityId: cls.id,
      summary: `Kelas baru dibuat: ${cls.name}.`,
    });
    saveDb(db);
    res.status(201).json(cls);
  }
);

app.put(
  '/api/classes/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH'),
  (req: AuthedRequest, res) => {
    const parsed = classSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data kelas tidak valid.' });
      return;
    }
    const db = getDb();
    const idx = db.classes.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Kelas tidak ditemukan.' });
      return;
    }
    db.classes[idx] = {
      ...db.classes[idx],
      ...parsed.data,
      homeroomTeacherId: parsed.data.homeroomTeacherId ?? null,
      updatedAt: new Date().toISOString(),
    };
    saveDb(db);
    res.json(db.classes[idx]);
  }
);

// =========================================================================
// TEACHERS CRUD
// =========================================================================
const teacherSchema = z.object({
  employeeCode: z.string().trim().max(40).optional().default(''),
  fullName: z.string().trim().min(2).max(140),
  identityNumber: z.string().trim().max(60).optional().default(''),
  position: z.string().trim().max(100).optional().default('Guru Kelas'),
  phone: z.string().trim().max(40).optional().default(''),
  email: z.string().trim().max(140).optional().default(''),
  assignedClassIds: z.array(z.string()).optional().default([]),
  isActive: z.boolean().optional().default(true),
  photoDataUrl: z.string().optional(),
});

app.post(
  '/api/teachers',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH'),
  (req: AuthedRequest, res) => {
    const parsed = teacherSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data guru tidak valid.' });
      return;
    }
    const db = getDb();
    let photoUrl: string | undefined;
    if (parsed.data.photoDataUrl) {
      try {
        photoUrl = saveBase64Image(parsed.data.photoDataUrl, 'guru').fileUrl;
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal unggah foto.' });
        return;
      }
    }
    const now = new Date().toISOString();
    const { photoDataUrl: _ignored, ...rest } = parsed.data;
    const teacher = {
      id: makeId('tch'),
      ...rest,
      photoUrl,
      createdAt: now,
      updatedAt: now,
    };
    db.teachers.push(teacher);
    appendAuditLog(db, {
      actorId: req.auth!.userId,
      actorName: req.auth!.fullName,
      actorRole: req.auth!.activeRole,
      action: 'CREATE_TEACHER',
      entityType: 'TEACHER',
      entityId: teacher.id,
      summary: `Data guru ditambahkan: ${teacher.fullName}.`,
    });
    saveDb(db);
    res.status(201).json(teacher);
  }
);

app.put(
  '/api/teachers/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH'),
  (req: AuthedRequest, res) => {
    const parsed = teacherSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data guru tidak valid.' });
      return;
    }
    const db = getDb();
    const idx = db.teachers.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Data guru tidak ditemukan.' });
      return;
    }
    let photoUrl = db.teachers[idx].photoUrl;
    if (parsed.data.photoDataUrl) {
      try {
        photoUrl = saveBase64Image(parsed.data.photoDataUrl, 'guru').fileUrl;
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal unggah foto.' });
        return;
      }
    }
    const { photoDataUrl: _ignored, ...rest } = parsed.data;
    db.teachers[idx] = {
      ...db.teachers[idx],
      ...rest,
      photoUrl,
      updatedAt: new Date().toISOString(),
    };
    saveDb(db);
    res.json(db.teachers[idx]);
  }
);

// =========================================================================
// STUDENTS CRUD
// =========================================================================
const studentSchema = z.object({
  studentNumber: z.string().trim().max(50).optional().default(''),
  fullName: z.string().trim().min(2).max(160),
  nickname: z.string().trim().max(60).optional().default(''),
  birthPlace: z.string().trim().max(100).optional().default(''),
  birthDate: z.string().trim().max(30).optional().default(''),
  gender: z.enum(['L', 'P', '']).optional().default(''),
  parentName: z.string().trim().max(140).optional().default(''),
  parentPhone: z.string().trim().max(50).optional().default(''),
  address: z.string().trim().max(400).optional().default(''),
  classId: z.string().min(1),
  status: z.enum(['AKTIF', 'LULUS', 'PINDAH', 'CUTI']).optional().default('AKTIF'),
  specialNote: z.string().trim().max(400).optional().default(''),
  photoDataUrl: z.string().optional(),
});

app.post(
  '/api/students',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'),
  (req: AuthedRequest, res) => {
    const parsed = studentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data peserta didik tidak valid.' });
      return;
    }
    const db = getDb();
    let photoUrl: string | undefined;
    if (parsed.data.photoDataUrl) {
      try {
        photoUrl = saveBase64Image(parsed.data.photoDataUrl, 'siswa').fileUrl;
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal unggah foto.' });
        return;
      }
    }
    const now = new Date().toISOString();
    const { photoDataUrl: _ignored, ...rest } = parsed.data;
    const classOrderNo = db.students.filter((s) => s.classId === rest.classId).length + 1;
    const student = {
      id: makeId('stu'),
      ...rest,
      studentNumber:
        rest.studentNumber ||
        `HYS-${new Date().getFullYear()}-${String(db.students.length + 1).padStart(3, '0')}`,
      nickname: rest.nickname || rest.fullName.split(' ')[0] || rest.fullName,
      classOrderNo,
      photoUrl,
      parentId: null,
      createdAt: now,
      updatedAt: now,
    };
    db.students.push(student);

    // Initialize draft semester report for active semester
    const activeSem = db.semesters.find((s) => s.isActive) ?? db.semesters[0];
    if (activeSem) {
      db.semesterReports.push({
        id: makeId('rep'),
        studentId: student.id,
        classId: student.classId,
        semesterId: activeSem.id,
        version: 1,
        status: 'DRAFT',
        narrative: '',
        sourceNarrativeOriginal: '',
        homeRecommendation: '',
        teacherId: null,
        principalApprovedBy: null,
        principalApprovedAt: null,
        publishedAt: null,
        parentAcknowledgedAt: null,
        parentAcknowledgedBy: null,
        domainNotes: {},
        domainRecommendations: {},
        approvalHistory: [],
        archivedVersions: [],
        createdAt: now,
        updatedAt: now,
      });
    }

    appendAuditLog(db, {
      actorId: req.auth!.userId,
      actorName: req.auth!.fullName,
      actorRole: req.auth!.activeRole,
      action: 'CREATE_STUDENT',
      entityType: 'STUDENT',
      entityId: student.id,
      summary: `Peserta didik ditambahkan: ${student.fullName}.`,
    });
    saveDb(db);
    res.status(201).json(student);
  }
);

app.put(
  '/api/students/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'),
  (req: AuthedRequest, res) => {
    const parsed = studentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data peserta didik tidak valid.' });
      return;
    }
    const db = getDb();
    const idx = db.students.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Peserta didik tidak ditemukan.' });
      return;
    }
    let photoUrl = db.students[idx].photoUrl;
    if (parsed.data.photoDataUrl) {
      try {
        photoUrl = saveBase64Image(parsed.data.photoDataUrl, 'siswa').fileUrl;
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal unggah foto.' });
        return;
      }
    }
    const { photoDataUrl: _ignored, ...rest } = parsed.data;
    db.students[idx] = {
      ...db.students[idx],
      ...rest,
      photoUrl,
      updatedAt: new Date().toISOString(),
    };
    appendAuditLog(db, {
      actorId: req.auth!.userId,
      actorName: req.auth!.fullName,
      actorRole: req.auth!.activeRole,
      action: 'UPDATE_STUDENT',
      entityType: 'STUDENT',
      entityId: db.students[idx].id,
      summary: `Data peserta didik diperbarui: ${db.students[idx].fullName}.`,
    });
    saveDb(db);
    res.json(db.students[idx]);
  }
);

// =========================================================================
// INDICATORS & CURRICULUM CRUD (SUPER ADMIN)
// =========================================================================
const indicatorSchema = z.object({
  domainId: z.string().min(1),
  subdomainId: z.string().min(1),
  code: z.string().trim().min(2).max(20),
  title: z.string().trim().min(3).max(240),
  learningObjective: z.string().trim().max(400).optional().default(''),
  successCriteria: z.string().trim().max(400).optional().default(''),
  scaleType: z.enum(['UMUM', 'BTQ']),
  isActive: z.boolean().optional().default(true),
});

app.put(
  '/api/indicators/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  (req: AuthedRequest, res) => {
    const parsed = indicatorSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data indikator tidak valid.' });
      return;
    }
    const db = getDb();
    const idx = db.indicators.findIndex((i) => i.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Indikator tidak ditemukan.' });
      return;
    }
    db.indicators[idx] = {
      ...db.indicators[idx],
      ...parsed.data,
    };
    appendAuditLog(db, {
      actorId: req.auth!.userId,
      actorName: req.auth!.fullName,
      actorRole: req.auth!.activeRole,
      action: 'UPDATE_INDICATOR',
      entityType: 'INDICATOR',
      entityId: db.indicators[idx].id,
      summary: `Indikator diperbarui: ${db.indicators[idx].code} — ${db.indicators[idx].title}.`,
    });
    saveDb(db);
    res.json(db.indicators[idx]);
  }
);

app.post(
  '/api/indicators',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  (req: AuthedRequest, res) => {
    const parsed = indicatorSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data indikator baru tidak valid.' });
      return;
    }
    const db = getDb();
    const indicator = {
      id: makeId('ind'),
      ...parsed.data,
      originalHeader: parsed.data.title.toUpperCase(),
      sourceColumnIndex: 999,
      sortOrder: db.indicators.length + 1,
    };
    db.indicators.push(indicator);
    saveDb(db);
    res.status(201).json(indicator);
  }
);

// Update single baseline assessment cell (for teacher direct grading in Master Matrix)
app.put(
  '/api/baseline-assessments',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'),
  (req: AuthedRequest, res) => {
    const schema = z.object({
      studentId: z.string().min(1),
      semesterId: z.string().min(1),
      indicatorId: z.string().min(1),
      value: z.string().trim().max(40),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input penilaian tidak valid.' });
      return;
    }
    const db = getDb();
    const indicator = db.indicators.find((i) => i.id === parsed.data.indicatorId);
    if (!indicator) {
      res.status(404).json({ error: 'Indikator tidak ditemukan.' });
      return;
    }
    const scaleType: AssessmentScaleType = indicator.scaleType;
    const norm =
      scaleType === 'BTQ'
        ? normalizeBtqValue(parsed.data.value)
        : normalizeGeneralValue(parsed.data.value);
    if (norm.warningFlag && parsed.data.value !== '') {
      res.status(400).json({
        error: `Nilai harus sesuai skala ${scaleType === 'BTQ' ? 'BTQ (MAQBUL, JAYYID, J. JIDDAN, MUMTAZ)' : 'Umum (BB, MB, BSH, BSB)'}.`,
      });
      return;
    }

    const now = new Date().toISOString();
    const existing = db.baselineAssessments.find(
      (b) =>
        b.studentId === parsed.data.studentId &&
        b.semesterId === parsed.data.semesterId &&
        b.indicatorId === parsed.data.indicatorId
    );
    if (existing) {
      existing.rawValue = norm.normalized;
      existing.normalizedValue = norm.normalized;
      if (scaleType === 'BTQ') existing.rawBtqValue = norm.normalized;
      existing.warningFlag = undefined;
      existing.updatedAt = now;
      saveDb(db);
      res.json(existing);
    } else {
      const created = {
        id: makeId('base'),
        studentId: parsed.data.studentId,
        semesterId: parsed.data.semesterId,
        indicatorId: parsed.data.indicatorId,
        rawValue: norm.normalized,
        normalizedValue: norm.normalized,
        scaleType,
        rawBtqValue: scaleType === 'BTQ' ? norm.normalized : undefined,
        updatedAt: now,
      };
      db.baselineAssessments.push(created);
      saveDb(db);
      res.status(201).json(created);
    }
  }
);

// =========================================================================
// DAILY REPORTS & INDICATOR OBSERVATIONS (SINGLE SOURCE OF TRUTH)
// =========================================================================
const dailyReportSchema = z.object({
  id: z.string().optional(),
  date: z.string().min(8),
  studentId: z.string().min(1),
  classId: z.string().min(1),
  semesterId: z.string().min(1),
  attendance: z.enum(['HADIR', 'IZIN', 'SAKIT', 'ALPA']),
  condition: z.string().max(300).optional().default(''),
  learningActivity: z.string().max(1200).optional().default(''),
  worshipActivity: z.string().max(800).optional().default(''),
  socialInteraction: z.string().max(800).optional().default(''),
  independence: z.string().max(800).optional().default(''),
  mealStatus: z.string().max(400).optional().default(''),
  restStatus: z.string().max(400).optional().default(''),
  behavior: z.string().max(800).optional().default(''),
  teacherNotes: z.string().max(1200).optional().default(''),
  status: z.enum(['DRAFT', 'SAVED']).optional().default('SAVED'),
});

app.post(
  '/api/daily-reports',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'),
  (req: AuthedRequest, res) => {
    const parsed = dailyReportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data laporan harian belum lengkap.' });
      return;
    }
    const db = getDb();
    const now = new Date().toISOString();
    if (parsed.data.id) {
      const idx = db.dailyReports.findIndex((r) => r.id === parsed.data.id);
      if (idx !== -1) {
        db.dailyReports[idx] = {
          ...db.dailyReports[idx],
          ...parsed.data,
          updatedAt: now,
        };
        saveDb(db);
        res.json(db.dailyReports[idx]);
        return;
      }
    }
    const report = {
      ...parsed.data,
      id: makeId('dly'),
      teacherId: req.auth!.teacherId ?? req.auth!.userId,
      createdAt: now,
      updatedAt: now,
    };
    db.dailyReports.unshift(report);
    appendAuditLog(db, {
      actorId: req.auth!.userId,
      actorName: req.auth!.fullName,
      actorRole: req.auth!.activeRole,
      action: 'CREATE_DAILY_REPORT',
      entityType: 'DAILY_REPORT',
      entityId: report.id,
      summary: `Laporan harian dicatat untuk siswa ${report.studentId} tanggal ${report.date}.`,
    });
    saveDb(db);
    res.status(201).json(report);
  }
);

const observationSchema = z.object({
  dailyReportId: z.string().nullable().optional(),
  studentId: z.string().min(1),
  classId: z.string().min(1),
  semesterId: z.string().min(1),
  indicatorId: z.string().min(1),
  observedAt: z.string().min(8),
  activity: z.string().trim().min(2).max(400),
  observedBehavior: z.string().trim().min(3).max(1200),
  assessmentValue: z.string().trim().min(2).max(30),
  followUp: z.string().trim().max(600).optional().default(''),
  photoDataUrl: z.string().optional(),
});

app.post(
  '/api/observations',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'),
  (req: AuthedRequest, res) => {
    const parsed = observationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data observasi indikator belum lengkap.' });
      return;
    }
    const db = getDb();
    const indicator = db.indicators.find((i) => i.id === parsed.data.indicatorId);
    if (!indicator) {
      res.status(404).json({ error: 'Indikator tidak ditemukan.' });
      return;
    }
    const scaleCheck =
      indicator.scaleType === 'BTQ'
        ? normalizeBtqValue(parsed.data.assessmentValue)
        : normalizeGeneralValue(parsed.data.assessmentValue);
    if (scaleCheck.warningFlag) {
      res.status(400).json({
        error: `Nilai harus sesuai skala ${indicator.scaleType === 'BTQ' ? 'BTQ' : 'Umum'}.`,
      });
      return;
    }

    const evidenceIds: string[] = [];
    const now = new Date().toISOString();
    if (parsed.data.photoDataUrl) {
      try {
        const saved = saveBase64Image(parsed.data.photoDataUrl, 'obs');
        const portId = makeId('prt');
        db.portfolios.unshift({
          id: portId,
          studentId: parsed.data.studentId,
          classId: parsed.data.classId,
          semesterId: parsed.data.semesterId,
          date: parsed.data.observedAt.slice(0, 10),
          category: 'Kegiatan pembelajaran',
          title: parsed.data.activity,
          description: parsed.data.observedBehavior,
          fileUrl: saved.fileUrl,
          fileMimeType: saved.mimeType,
          fileName: saved.fileName,
          indicatorId: indicator.id,
          uploadedBy: req.auth!.userId,
          uploadedByName: req.auth!.fullName,
          createdAt: now,
        });
        evidenceIds.push(portId);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal unggah bukti.' });
        return;
      }
    }

    const { photoDataUrl: _ignored, ...rest } = parsed.data;
    const obs = {
      id: makeId('obs'),
      ...rest,
      dailyReportId: rest.dailyReportId ?? null,
      assessmentValue: scaleCheck.normalized,
      scaleType: indicator.scaleType,
      teacherId: req.auth!.teacherId ?? req.auth!.userId,
      teacherName: req.auth!.fullName,
      evidenceIds,
      createdAt: now,
      updatedAt: now,
    };
    db.observations.unshift(obs);

    // Sync latest observation value into baseline assessment so Weekly/Monthly/Semester never duplicate records
    const base = db.baselineAssessments.find(
      (b) =>
        b.studentId === obs.studentId &&
        b.semesterId === obs.semesterId &&
        b.indicatorId === obs.indicatorId
    );
    if (base) {
      base.normalizedValue = scaleCheck.normalized;
      base.rawValue = scaleCheck.normalized;
      if (indicator.scaleType === 'BTQ') base.rawBtqValue = scaleCheck.normalized;
      base.updatedAt = now;
    } else {
      db.baselineAssessments.push({
        id: makeId('base'),
        studentId: obs.studentId,
        semesterId: obs.semesterId,
        indicatorId: obs.indicatorId,
        rawValue: scaleCheck.normalized,
        normalizedValue: scaleCheck.normalized,
        scaleType: indicator.scaleType,
        rawBtqValue: indicator.scaleType === 'BTQ' ? scaleCheck.normalized : undefined,
        updatedAt: now,
      });
    }

    saveDb(db);
    res.status(201).json(obs);
  }
);

// =========================================================================
// WEEKLY & MONTHLY REPORTS
// =========================================================================
app.post(
  '/api/weekly-reports',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'),
  (req: AuthedRequest, res) => {
    const schema = z.object({
      id: z.string().optional(),
      studentId: z.string().min(1),
      classId: z.string().min(1),
      semesterId: z.string().min(1),
      weekStart: z.string().min(8),
      weekEnd: z.string().min(8),
      weekLabel: z.string().trim().min(2).max(100),
      activitySummary: z.string().max(1500).default(''),
      positiveBehavior: z.string().max(1000).default(''),
      challenges: z.string().max(1000).default(''),
      teacherNotes: z.string().max(1200).default(''),
      nextWeekRecommendation: z.string().max(1200).default(''),
      principalReviewNotes: z.string().max(1000).optional().default(''),
      status: z.enum(['DRAFT', 'SUBMITTED', 'REVIEWED']).optional().default('DRAFT'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data laporan mingguan tidak valid.' });
      return;
    }
    const db = getDb();
    const now = new Date().toISOString();
    if (parsed.data.id) {
      const idx = db.weeklyReports.findIndex((r) => r.id === parsed.data.id);
      if (idx !== -1) {
        db.weeklyReports[idx] = { ...db.weeklyReports[idx], ...parsed.data, updatedAt: now };
        saveDb(db);
        res.json(db.weeklyReports[idx]);
        return;
      }
    }
    const rec = {
      ...parsed.data,
      id: makeId('wkl'),
      createdBy: req.auth!.fullName,
      createdAt: now,
      updatedAt: now,
    };
    db.weeklyReports.unshift(rec);
    saveDb(db);
    res.status(201).json(rec);
  }
);

app.post(
  '/api/monthly-reports',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'),
  (req: AuthedRequest, res) => {
    const schema = z.object({
      id: z.string().optional(),
      studentId: z.string().min(1),
      classId: z.string().min(1),
      semesterId: z.string().min(1),
      month: z.number().int().min(1).max(12),
      year: z.number().int().min(2020).max(2100),
      periodLabel: z.string().trim().min(2).max(100),
      keyAchievements: z.string().max(1500).default(''),
      focusAreas: z.string().max(1200).default(''),
      teacherEvaluation: z.string().max(1500).default(''),
      homeStimulationRecommendation: z.string().max(1200).default(''),
      nextLearningPlan: z.string().max(1200).default(''),
      status: z.enum(['DRAFT', 'SUBMITTED', 'REVIEWED']).optional().default('DRAFT'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data laporan bulanan tidak valid.' });
      return;
    }
    const db = getDb();
    const now = new Date().toISOString();
    if (parsed.data.id) {
      const idx = db.monthlyReports.findIndex((r) => r.id === parsed.data.id);
      if (idx !== -1) {
        db.monthlyReports[idx] = { ...db.monthlyReports[idx], ...parsed.data, updatedAt: now };
        saveDb(db);
        res.json(db.monthlyReports[idx]);
        return;
      }
    }
    const rec = {
      ...parsed.data,
      id: makeId('mth'),
      createdBy: req.auth!.fullName,
      createdAt: now,
      updatedAt: now,
    };
    db.monthlyReports.unshift(rec);
    saveDb(db);
    res.status(201).json(rec);
  }
);

// =========================================================================
// SEMESTER REPORT WORKFLOW (DRAFT -> REVIEW_GURU -> REVIEW_KEPSEK -> APPROVED -> PUBLISHED)
// =========================================================================
app.put(
  '/api/semester-reports/:studentId',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'),
  (req: AuthedRequest, res) => {
    const schema = z.object({
      semesterId: z.string().min(1),
      narrative: z.string().max(4000).optional(),
      homeRecommendation: z.string().max(2000).optional(),
      domainNotes: z.record(z.string(), z.string()).optional(),
      domainRecommendations: z.record(z.string(), z.string()).optional(),
      transitionTo: z
        .enum(['DRAFT', 'REVIEW_GURU', 'REVIEW_KEPSEK', 'APPROVED', 'PUBLISHED'])
        .optional(),
      note: z.string().max(400).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data pembaruan raport tidak valid.' });
      return;
    }
    const db = getDb();
    const student = db.students.find((s) => s.id === req.params.studentId);
    if (!student) {
      res.status(404).json({ error: 'Peserta didik tidak ditemukan.' });
      return;
    }
    const now = new Date().toISOString();
    let report = db.semesterReports.find(
      (r) => r.studentId === student.id && r.semesterId === parsed.data.semesterId
    );
    if (!report) {
      report = {
        id: makeId('rep'),
        studentId: student.id,
        classId: student.classId,
        semesterId: parsed.data.semesterId,
        version: 1,
        status: 'DRAFT',
        narrative: '',
        sourceNarrativeOriginal: '',
        homeRecommendation: '',
        teacherId: req.auth!.teacherId ?? null,
        principalApprovedBy: null,
        principalApprovedAt: null,
        publishedAt: null,
        parentAcknowledgedAt: null,
        parentAcknowledgedBy: null,
        domainNotes: {},
        domainRecommendations: {},
        approvalHistory: [],
        archivedVersions: [],
        createdAt: now,
        updatedAt: now,
      };
      db.semesterReports.push(report);
    }

    if (parsed.data.narrative !== undefined) report.narrative = parsed.data.narrative;
    if (parsed.data.homeRecommendation !== undefined)
      report.homeRecommendation = parsed.data.homeRecommendation;
    if (parsed.data.domainNotes) {
      report.domainNotes = { ...report.domainNotes, ...parsed.data.domainNotes };
    }
    if (parsed.data.domainRecommendations) {
      report.domainRecommendations = {
        ...report.domainRecommendations,
        ...parsed.data.domainRecommendations,
      };
    }

    if (parsed.data.transitionTo && parsed.data.transitionTo !== report.status) {
      const target: ReportWorkflowStatus = parsed.data.transitionTo;
      if (
        (target === 'APPROVED' || target === 'PUBLISHED') &&
        req.auth!.activeRole !== 'SUPER_ADMIN' &&
        req.auth!.activeRole !== 'KEPALA_SEKOLAH'
      ) {
        res.status(403).json({
          error: 'Hanya Kepala Sekolah atau Super Admin yang dapat mengesahkan dan menerbitkan raport.',
        });
        return;
      }
      const prevStatus = report.status;
      report.status = target;
      if (target === 'APPROVED') {
        report.principalApprovedBy = req.auth!.fullName;
        report.principalApprovedAt = now;
      }
      if (target === 'PUBLISHED') {
        if (!report.principalApprovedAt) {
          report.principalApprovedBy = req.auth!.fullName;
          report.principalApprovedAt = now;
        }
        report.publishedAt = now;
        report.archivedVersions.push({
          version: report.version,
          publishedAt: now,
          narrative: report.narrative,
          homeRecommendation: report.homeRecommendation,
          status: 'PUBLISHED',
        });
        report.version += 1;
        db.notifications.unshift({
          id: makeId('ntf'),
          targetRole: 'ORANG_TUA',
          studentId: student.id,
          title: 'Raport Semester Diterbitkan',
          message: `Raport semester untuk ${student.fullName} telah diterbitkan dan siap diunduh.`,
          isRead: false,
          createdAt: now,
        });
      }
      report.approvalHistory.unshift({
        id: makeId('hist'),
        fromStatus: prevStatus,
        toStatus: target,
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        note: parsed.data.note || `Status diubah dari ${prevStatus} ke ${target}.`,
        timestamp: now,
      });
      appendAuditLog(db, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: `REPORT_STATUS_${target}`,
        entityType: 'SEMESTER_REPORT',
        entityId: report.id,
        summary: `Raport ${student.fullName}: ${prevStatus} → ${target}.`,
      });
    }

    report.updatedAt = now;
    saveDb(db);
    res.json(report);
  }
);

app.post(
  '/api/semester-reports/:id/acknowledge',
  requireAuth,
  (req: AuthedRequest, res) => {
    const db = getDb();
    const report = db.semesterReports.find((r) => r.id === req.params.id);
    if (!report) {
      res.status(404).json({ error: 'Raport tidak ditemukan.' });
      return;
    }
    if (!canAccessStudent(db, req, report.studentId)) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }
    report.parentAcknowledgedAt = new Date().toISOString();
    report.parentAcknowledgedBy = req.auth!.fullName;
    saveDb(db);
    res.json(report);
  }
);

// =========================================================================
// AI-ASSISTED NARRATIVE GENERATOR (SERVER-SIDE GEMINI INTERACTIONS API)
// =========================================================================
app.post(
  '/api/ai/generate-narrative',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'),
  async (req: AuthedRequest, res) => {
    const schema = z.object({
      studentId: z.string().min(1),
      semesterId: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Pilih peserta didik dan semester terlebih dahulu.' });
      return;
    }
    const db = getDb();
    const student = db.students.find((s) => s.id === parsed.data.studentId);
    if (!student) {
      res.status(404).json({ error: 'Peserta didik tidak ditemukan.' });
      return;
    }
    const cls = db.classes.find((c) => c.id === student.classId);
    const sem = db.semesters.find((s) => s.id === parsed.data.semesterId);

    const strengths: string[] = [];
    const developing: string[] = [];
    const needsSupport: string[] = [];
    const btqSummary: string[] = [];

    for (const ind of db.indicators) {
      const base = db.baselineAssessments.find(
        (b) =>
          b.studentId === student.id &&
          b.semesterId === parsed.data.semesterId &&
          b.indicatorId === ind.id
      );
      if (!base || !base.normalizedValue) continue;
      if (ind.scaleType === 'BTQ') {
        btqSummary.push(`${ind.title}: ${base.normalizedValue}`);
        if (base.normalizedValue === 'MAQBUL') {
          needsSupport.push(`BTQ — ${ind.title}`);
        }
      } else {
        if (base.normalizedValue === 'BSB') strengths.push(ind.title);
        else if (base.normalizedValue === 'BSH') developing.push(ind.title);
        else if (base.normalizedValue === 'MB' || base.normalizedValue === 'BB') {
          needsSupport.push(`${ind.title} (${base.normalizedValue})`);
        }
      }
    }

    const recentObservations = db.observations
      .filter((o) => o.studentId === student.id)
      .slice(0, 8)
      .map((o) => `${o.observedAt.slice(0, 10)}: ${o.activity} — ${o.observedBehavior} (${o.assessmentValue})`);

    try {
      const result = await generateStudentNarrative({
        studentName: student.fullName,
        nickname: student.nickname,
        className: cls?.name ?? '',
        semesterName: sem?.name ?? '',
        strengths: strengths.slice(0, 20),
        developing: developing.slice(0, 15),
        needsSupport: needsSupport.slice(0, 15),
        btqSummary,
        recentObservations,
        specialNote: student.specialNote,
      });
      res.json(result);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Gagal menyusun narasi dari layanan AI.';
      res.status(502).json({ error: message });
    }
  }
);

// =========================================================================
// PORTFOLIO, IDP & PARENT FEEDBACK
// =========================================================================
app.post(
  '/api/portfolios',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS', 'GURU_PENDAMPING'),
  (req: AuthedRequest, res) => {
    const schema = z.object({
      studentId: z.string().min(1),
      semesterId: z.string().min(1),
      date: z.string().min(8),
      category: z.enum([
        'Kegiatan pembelajaran',
        'Kegiatan ibadah',
        'Aktivitas motorik',
        'Aktivitas seni',
        'Hasil karya',
        'Aktivitas sosial',
        'Kemandirian',
        'Kegiatan luar kelas',
      ]),
      title: z.string().trim().min(2).max(160),
      description: z.string().trim().max(1000).default(''),
      indicatorId: z.string().nullable().optional(),
      photoDataUrl: z.string().min(20),
      fileName: z.string().max(120).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data portofolio atau file gambar belum lengkap.' });
      return;
    }
    const db = getDb();
    const student = db.students.find((s) => s.id === parsed.data.studentId);
    if (!student) {
      res.status(404).json({ error: 'Peserta didik tidak ditemukan.' });
      return;
    }
    let saved;
    try {
      saved = saveBase64Image(parsed.data.photoDataUrl, parsed.data.fileName ?? 'karya');
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal unggah file.' });
      return;
    }
    const item = {
      id: makeId('prt'),
      studentId: student.id,
      classId: student.classId,
      semesterId: parsed.data.semesterId,
      date: parsed.data.date,
      category: parsed.data.category,
      title: parsed.data.title,
      description: parsed.data.description,
      fileUrl: saved.fileUrl,
      fileMimeType: saved.mimeType,
      fileName: saved.fileName,
      indicatorId: parsed.data.indicatorId ?? null,
      uploadedBy: req.auth!.userId,
      uploadedByName: req.auth!.fullName,
      createdAt: new Date().toISOString(),
    };
    db.portfolios.unshift(item);
    saveDb(db);
    res.status(201).json(item);
  }
);

app.post(
  '/api/development-plans',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'),
  (req: AuthedRequest, res) => {
    const schema = z.object({
      id: z.string().optional(),
      studentId: z.string().min(1),
      semesterId: z.string().min(1),
      strengths: z.string().max(1000).default(''),
      priorityIndicatorIds: z.array(z.string()).default([]),
      stimulationGoal: z.string().trim().min(3).max(1000),
      recommendedActivities: z.string().max(1500).default(''),
      periodStart: z.string().max(30).default(''),
      periodEnd: z.string().max(30).default(''),
      responsibleTeacherId: z.string().max(80).default(''),
      evaluationResult: z.string().max(1200).default(''),
      status: z.enum(['AKTIF', 'TERCAPAI', 'PERLU_LANJUTAN']).default('AKTIF'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data rencana stimulasi individual belum valid.' });
      return;
    }
    const db = getDb();
    const now = new Date().toISOString();
    if (parsed.data.id) {
      const idx = db.developmentPlans.findIndex((p) => p.id === parsed.data.id);
      if (idx !== -1) {
        db.developmentPlans[idx] = { ...db.developmentPlans[idx], ...parsed.data, updatedAt: now };
        saveDb(db);
        res.json(db.developmentPlans[idx]);
        return;
      }
    }
    const plan = {
      ...parsed.data,
      id: makeId('idp'),
      createdAt: now,
      updatedAt: now,
    };
    db.developmentPlans.unshift(plan);
    saveDb(db);
    res.status(201).json(plan);
  }
);

app.post('/api/parent-feedback', requireAuth, (req: AuthedRequest, res) => {
  const schema = z.object({
    studentId: z.string().min(1),
    semesterReportId: z.string().nullable().optional(),
    message: z.string().trim().min(2).max(1500),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Tanggapan tidak boleh kosong.' });
    return;
  }
  const db = getDb();
  if (!canAccessStudent(db, req, parsed.data.studentId)) {
    res.status(403).json({ error: 'Anda hanya dapat mengirim tanggapan untuk anak Anda sendiri.' });
    return;
  }
  const feedback = {
    id: makeId('fb'),
    studentId: parsed.data.studentId,
    semesterReportId: parsed.data.semesterReportId ?? null,
    parentUserId: req.auth!.userId,
    parentName: req.auth!.fullName,
    message: parsed.data.message,
    teacherReply: null,
    repliedByName: null,
    repliedAt: null,
    createdAt: new Date().toISOString(),
  };
  db.parentFeedback.unshift(feedback);
  saveDb(db);
  res.status(201).json(feedback);
});

app.put(
  '/api/parent-feedback/:id/reply',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'),
  (req: AuthedRequest, res) => {
    const schema = z.object({ reply: z.string().trim().min(2).max(1500) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Balasan guru tidak boleh kosong.' });
      return;
    }
    const db = getDb();
    const fb = db.parentFeedback.find((f) => f.id === req.params.id);
    if (!fb) {
      res.status(404).json({ error: 'Pesan tidak ditemukan.' });
      return;
    }
    fb.teacherReply = parsed.data.reply;
    fb.repliedByName = req.auth!.fullName;
    fb.repliedAt = new Date().toISOString();
    saveDb(db);
    res.json(fb);
  }
);

// =========================================================================
// EXCEL IMPORT VALIDATION + COMMIT & EXPORT (ALL / AUTO SHEETS)
// =========================================================================
app.post(
  '/api/excel/validate',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'),
  (req: AuthedRequest, res) => {
    const { base64File } = req.body as { base64File?: string };
    if (!base64File) {
      res.status(400).json({ error: 'File Excel atau CSV tidak ditemukan.' });
      return;
    }
    try {
      const cleanBase64 = base64File.includes(',') ? base64File.split(',')[1] : base64File;
      const buf = Buffer.from(cleanBase64, 'base64');
      const wb = XLSX.read(buf, { type: 'buffer' });
      const sheetName =
        wb.SheetNames.find((n) => n.toUpperCase() === 'ALL') ?? wb.SheetNames[0];
      if (!sheetName) {
        res.status(400).json({ error: 'Workbook tidak memiliki worksheet.' });
        return;
      }
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName], {
        defval: '',
      });
      const db = getDb();
      const warnings: string[] = [];
      const errors: string[] = [];
      const previewRows: {
        name: string;
        status: 'BARU' | 'PERBARUI';
        validCount: number;
        warningCount: number;
      }[] = [];

      rows.forEach((row, idx) => {
        const name = String(row['Nama'] ?? row['nama'] ?? '').trim();
        if (!name) {
          errors.push(`Baris ${idx + 2}: kolom "Nama" kosong.`);
          return;
        }
        const exists = db.students.some(
          (s) => s.fullName.toLowerCase() === name.toLowerCase()
        );
        let validCount = 0;
        let warningCount = 0;
        for (const ind of db.indicators) {
          const val = row[ind.originalHeader];
          if (val === undefined || String(val).trim() === '') continue;
          const strVal = String(val).trim();
          const check =
            ind.scaleType === 'BTQ'
              ? normalizeBtqValue(strVal)
              : normalizeGeneralValue(strVal);
          if (check.warningFlag) {
            warningCount++;
            if (warnings.length < 30) {
              warnings.push(`${name} · ${ind.code}: ${check.warningFlag}`);
            }
          } else {
            validCount++;
          }
        }
        previewRows.push({
          name,
          status: exists ? 'PERBARUI' : 'BARU',
          validCount,
          warningCount,
        });
      });

      res.json({
        sheetNames: wb.SheetNames,
        selectedSheet: sheetName,
        totalRows: rows.length,
        errors,
        warnings,
        previewRows: previewRows.slice(0, 50),
      });
    } catch {
      res.status(400).json({ error: 'Gagal membaca file Excel/CSV. Pastikan format valid.' });
    }
  }
);

app.post(
  '/api/excel/import',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH'),
  (req: AuthedRequest, res) => {
    const { base64File, semesterId, defaultClassId } = req.body as {
      base64File?: string;
      semesterId?: string;
      defaultClassId?: string;
    };
    if (!base64File) {
      res.status(400).json({ error: 'File Excel atau CSV wajib dipilih.' });
      return;
    }
    try {
      const cleanBase64 = base64File.includes(',') ? base64File.split(',')[1] : base64File;
      const buf = Buffer.from(cleanBase64, 'base64');
      const wb = XLSX.read(buf, { type: 'buffer' });
      const sheetName =
        wb.SheetNames.find((n) => n.toUpperCase() === 'ALL') ?? wb.SheetNames[0];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName], {
        defval: '',
      });
      const db = getDb();
      const targetSem = semesterId || db.semesters.find((s) => s.isActive)?.id || db.semesters[0]?.id;
      const targetClass = defaultClassId || db.classes[0]?.id;
      if (!targetSem || !targetClass) {
        res.status(400).json({ error: 'Semester dan kelas tujuan belum tersedia.' });
        return;
      }

      const now = new Date().toISOString();
      let createdStudents = 0;
      let updatedCells = 0;

      for (const row of rows) {
        const name = String(row['Nama'] ?? row['nama'] ?? '').trim();
        if (!name) continue;
        let stu = db.students.find((s) => s.fullName.toLowerCase() === name.toLowerCase());
        if (!stu) {
          createdStudents++;
          stu = {
            id: makeId('stu'),
            studentNumber: `HYS-${new Date().getFullYear()}-${String(db.students.length + 1).padStart(3, '0')}`,
            classOrderNo: db.students.filter((s) => s.classId === targetClass).length + 1,
            fullName: name,
            nickname: name.split(' ')[0] ?? name,
            birthPlace: '',
            birthDate: '',
            gender: '',
            parentName: '',
            parentPhone: '',
            parentId: null,
            address: '',
            classId: targetClass,
            status: 'AKTIF',
            specialNote: String(row['Catatan'] ?? '').trim(),
            createdAt: now,
            updatedAt: now,
          };
          db.students.push(stu);
        }

        for (const ind of db.indicators) {
          const rawCell = String(row[ind.originalHeader] ?? '').trim();
          const sumCell = ind.summaryColumnHeader
            ? String(row[ind.summaryColumnHeader] ?? '').trim()
            : '';
          if (!rawCell && !sumCell) continue;
          const candidate =
            ind.scaleType === 'BTQ'
              ? ind.sourceColumnIndex === 113
                ? rawCell
                : sumCell || rawCell
              : rawCell;
          const check =
            ind.scaleType === 'BTQ'
              ? normalizeBtqValue(candidate)
              : normalizeGeneralValue(candidate);
          const existing = db.baselineAssessments.find(
            (b) => b.studentId === stu!.id && b.semesterId === targetSem && b.indicatorId === ind.id
          );
          if (existing) {
            existing.rawValue = rawCell || existing.rawValue;
            existing.normalizedValue = check.normalized;
            if (ind.scaleType === 'BTQ') existing.rawBtqValue = check.normalized;
            existing.warningFlag = check.warningFlag;
            existing.updatedAt = now;
          } else {
            db.baselineAssessments.push({
              id: makeId('base'),
              studentId: stu.id,
              semesterId: targetSem,
              indicatorId: ind.id,
              rawValue: rawCell,
              normalizedValue: check.normalized,
              scaleType: ind.scaleType,
              rawBtqValue: ind.scaleType === 'BTQ' ? check.normalized : undefined,
              warningFlag: check.warningFlag,
              updatedAt: now,
            });
          }
          updatedCells++;
        }

        const narr = String(row['REKOMENDASI GURU 01'] ?? '').trim();
        if (narr) {
          const rep = db.semesterReports.find(
            (r) => r.studentId === stu!.id && r.semesterId === targetSem
          );
          if (rep) {
            rep.narrative = narr;
            rep.updatedAt = now;
          } else {
            db.semesterReports.push({
              id: makeId('rep'),
              studentId: stu.id,
              classId: stu.classId,
              semesterId: targetSem,
              version: 1,
              status: 'REVIEW_GURU',
              narrative: narr,
              sourceNarrativeOriginal: narr,
              homeRecommendation: '',
              teacherId: null,
              principalApprovedBy: null,
              principalApprovedAt: null,
              publishedAt: null,
              parentAcknowledgedAt: null,
              parentAcknowledgedBy: null,
              domainNotes: {},
              domainRecommendations: {},
              approvalHistory: [],
              archivedVersions: [],
              createdAt: now,
              updatedAt: now,
            });
          }
        }
      }

      appendAuditLog(db, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: 'IMPORT_EXCEL',
        entityType: 'EXCEL',
        entityId: sheetName,
        summary: `Impor Excel (${sheetName}): ${createdStudents} siswa baru, ${updatedCells} sel penilaian diperbarui.`,
      });
      saveDb(db);
      res.json({ createdStudents, updatedCells, sheetName });
    } catch {
      res.status(400).json({ error: 'Gagal memproses impor Excel.' });
    }
  }
);

app.get(
  '/api/excel/export',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH', 'GURU_KELAS'),
  (req: AuthedRequest, res) => {
    const db = getDb();
    const semesterId =
      String(req.query.semesterId ?? '') ||
      db.semesters.find((s) => s.isActive)?.id ||
      db.semesters[0]?.id;

    // Sheet ALL — Master matrix preserving exact indicator headers
    const allRows = db.students.map((stu) => {
      const cls = db.classes.find((c) => c.id === stu.classId);
      const record: Record<string, string | number> = {
        No: stu.classOrderNo,
        Nama: stu.fullName,
        Kelas: cls?.name ?? '',
        Catatan: stu.specialNote,
      };
      for (const ind of db.indicators) {
        const base = db.baselineAssessments.find(
          (b) =>
            b.studentId === stu.id &&
            b.semesterId === semesterId &&
            b.indicatorId === ind.id
        );
        record[ind.originalHeader] = base?.normalizedValue ?? '';
      }
      const rep = db.semesterReports.find(
        (r) => r.studentId === stu.id && r.semesterId === semesterId
      );
      record['REKOMENDASI GURU 01'] = rep?.narrative ?? '';
      return record;
    });

    // Sheet AUTO — Individual structured summary
    const autoRows: Record<string, string>[] = [];
    for (const stu of db.students) {
      const cls = db.classes.find((c) => c.id === stu.classId);
      for (const ind of db.indicators) {
        const dom = db.domains.find((d) => d.id === ind.domainId);
        const sub = db.subdomains.find((s) => s.id === ind.subdomainId);
        const base = db.baselineAssessments.find(
          (b) =>
            b.studentId === stu.id &&
            b.semesterId === semesterId &&
            b.indicatorId === ind.id
        );
        autoRows.push({
          NIS: stu.studentNumber,
          Nama: stu.fullName,
          Kelas: cls?.name ?? '',
          Domain: `${dom?.code ?? ''}. ${dom?.name ?? ''}`,
          Subdomain: sub?.name ?? '',
          Kode_Indikator: ind.code,
          Indikator: ind.title,
          Jenis_Skala: ind.scaleType,
          Nilai: base?.normalizedValue ?? '',
        });
      }
    }

    const wb = XLSX.utils.book_new();
    const wsAll = XLSX.utils.json_to_sheet(allRows);
    const wsAuto = XLSX.utils.json_to_sheet(autoRows);
    XLSX.utils.book_append_sheet(wb, wsAll, 'ALL');
    XLSX.utils.book_append_sheet(wb, wsAuto, 'AUTO');
    const outBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="Master_WebApp_Raport_Haisya.xlsx"'
    );
    res.send(outBuf);
  }
);

// Export PostgreSQL / Supabase Migration SQL Schema
app.get(
  '/api/export/sql-schema',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  (_req, res) => {
    const sql = generatePostgresMigrationSql();
    res.setHeader('Content-Type', 'text/sql; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="haisya_postgresql_supabase_migration.sql"'
    );
    res.send(sql);
  }
);

// Live Supabase connection & schema readiness check
app.get(
  '/api/supabase/status',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'KEPALA_SEKOLAH'),
  async (_req, res) => {
    try {
      const status = await checkSupabaseStatus();
      res.json(status);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal memeriksa koneksi Supabase.',
      });
    }
  }
);

// Push/sync local database into live Supabase PostgreSQL tables
app.post(
  '/api/supabase/sync',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const db = getDb();
      const result = await syncWorkspaceToSupabase(db);
      appendAuditLog(db, {
        actorId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorRole: req.auth!.activeRole,
        action: 'SYNC_SUPABASE',
        entityType: 'DATABASE',
        entityId: 'supabase',
        summary: `Sinkronisasi ke Supabase berhasil (${result.syncedCounts.students ?? 0} siswa, ${result.syncedCounts.indicators ?? 0} indikator, ${result.syncedCounts.baseline_assessments ?? 0} nilai).`,
      });
      saveDb(db);
      res.json(result);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gagal menyinkronkan data ke Supabase.',
      });
    }
  }
);

// =========================================================================
// VITE DEV MIDDLEWARE / PRODUCTION STATIC HOSTING
// =========================================================================
async function startServer() {
  // Initialize seeded database lazily once
  getDb();

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const idx = path.join(distDir, 'index.html');
      if (fs.existsSync(idx)) res.sendFile(idx);
      else res.status(404).send('Build output not found.');
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Haisya Report server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server boot failed:', err);
  process.exit(1);
});
