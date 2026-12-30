import { GoogleGenAI } from '@google/genai';

export interface NarrativeContext {
  studentName: string;
  nickname: string;
  className: string;
  semesterName: string;
  strengths: string[];
  developing: string[];
  needsSupport: string[];
  btqSummary: string[];
  recentObservations: string[];
  hafalanSummary?: string[];
  dailyHighlights?: string[];
  specialNote?: string;
}

export class GeminiApiError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = 'GeminiApiError';
    this.statusCode = statusCode;
  }
}

const FULL_NAME_TOKEN = '{{NAMA_LENGKAP}}';
const NICKNAME_TOKEN = '{{NAMA_PANGGILAN}}';

let cachedClient: GoogleGenAI | null = null;
let cachedKeyFingerprint = '';

function getConfiguredApiKey(): string {
  const raw = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!raw || raw === 'MY_GEMINI_API_KEY') {
    throw new GeminiApiError(
      'GEMINI_API_KEY belum dikonfigurasi pada environment server. Silakan atur melalui Settings > Secrets.',
      503
    );
  }
  return raw;
}

function getAiClient(): GoogleGenAI {
  const apiKey = getConfiguredApiKey();
  const fingerprint = `${apiKey.length}:${apiKey.slice(-6)}`;
  if (cachedClient && cachedKeyFingerprint === fingerprint) {
    return cachedClient;
  }
  cachedClient = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  cachedKeyFingerprint = fingerprint;
  return cachedClient;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function redactNames(text: string, fullName: string, nickname: string): string {
  let result = text;
  const trimmedFull = fullName.trim();
  const trimmedNick = nickname.trim();

  if (trimmedFull.length >= 2) {
    result = result.replace(
      new RegExp(escapeRegExp(trimmedFull), 'gi'),
      FULL_NAME_TOKEN
    );
  }
  if (trimmedNick.length >= 2) {
    result = result.replace(
      new RegExp(`\\b${escapeRegExp(trimmedNick)}\\b`, 'gi'),
      NICKNAME_TOKEN
    );
  }
  // Redact individual name parts (>= 3 chars) to prevent partial PII leaks in free-text notes
  const parts = trimmedFull
    .split(/\s+/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 3);
  for (const part of parts) {
    result = result.replace(
      new RegExp(`\\b${escapeRegExp(part)}\\b`, 'gi'),
      NICKNAME_TOKEN
    );
  }
  return result;
}

function restoreNames(text: string, fullName: string, nickname: string): string {
  const safeNick = nickname.trim() || fullName.trim().split(/\s+/)[0] || fullName.trim();
  const safeFull = fullName.trim() || safeNick;
  return text
    .replaceAll(FULL_NAME_TOKEN, safeFull)
    .replaceAll(NICKNAME_TOKEN, safeNick)
    .replace(/\{\{\s*nama[_\s-]*lengkap\s*\}\}/gi, safeFull)
    .replace(/\{\{\s*nama[_\s-]*panggilan\s*\}\}/gi, safeNick);
}

function extractJsonObject(raw: string): {
  narrative?: string;
  homeRecommendation?: string;
} {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned) as { narrative?: string; homeRecommendation?: string };
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as {
        narrative?: string;
        homeRecommendation?: string;
      };
    }
    throw new GeminiApiError('Format respons layanan AI tidak dapat dibaca.', 502);
  }
}

function mapGeminiError(err: unknown): GeminiApiError {
  if (err instanceof GeminiApiError) return err;
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');
  const upper = rawMessage.toUpperCase();

  if (
    upper.includes('API_KEY_INVALID') ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('403') ||
    upper.includes('UNAUTHENTICATED')
  ) {
    return new GeminiApiError(
      'Kunci layanan AI tidak valid atau tidak memiliki izin. Silakan periksa GEMINI_API_KEY pada panel Settings > Secrets.',
      403
    );
  }
  if (upper.includes('RESOURCE_EXHAUSTED') || upper.includes('429')) {
    return new GeminiApiError(
      'Kuota layanan AI sedang penuh. Tunggu beberapa saat lalu coba lagi, atau tingkatkan kuota kunci pada panel Settings > Secrets.',
      429
    );
  }
  if (upper.includes('NOT_FOUND') || upper.includes('404')) {
    return new GeminiApiError(
      'Model layanan AI tidak ditemukan. Hubungi administrator sistem.',
      502
    );
  }
  if (upper.includes('TIMEOUT') || upper.includes('ABORT') || upper.includes('DEADLINE')) {
    return new GeminiApiError(
      'Layanan AI terlalu lama merespons. Silakan tekan Susun Narasi AI kembali.',
      504
    );
  }
  return new GeminiApiError(
    rawMessage || 'Gagal menyusun narasi dari layanan AI.',
    502
  );
}

function isTransientError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toUpperCase();
  return (
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('INTERNAL') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('OVERLOADED') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ETIMEDOUT')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function generateStudentNarrative(ctx: NarrativeContext): Promise<{
  narrative: string;
  homeRecommendation: string;
}> {
  const ai = getAiClient();

  const systemInstruction = `Anda adalah pendidik profesional PAUD Islami di Haisya Pre School.
Tugas Anda menyusun narasi perkembangan semester individual dan rekomendasi stimulasi di rumah dalam Bahasa Indonesia yang hangat, positif, objektif, faktual, dan mudah dipahami orang tua.

ATURAN WAJIB:
1. HANYA gunakan data faktual yang diberikan. JANGAN mengarang observasi, hafalan, aktivitas, atau prestasi yang tidak ada pada data.
2. JANGAN memberikan diagnosis medis atau psikologis.
3. JANGAN memberi label negatif pada anak. Gunakan bahasa yang membangun (strength-based & growth-oriented).
4. JANGAN hanya mengulang kode/label BB, MB, BSH, BSB, Maqbul, Jayyid, Jayyid Jiddan, atau Mumtaz secara mekanis. Terjemahkan menjadi narasi deskriptif yang mengalir dan manusiawi.
5. Pertahankan nuansa ramah islami yang sopan dan proporsional (seperti pembuka "Masyaa Allah" atau "Alhamdulillah" dan penutup doa singkat "Baarokallahu fiik" bila sesuai).
6. Panjang narasi 1–2 paragraf rapi (sekitar 90–140 kata). Panjang rekomendasi rumah 2–4 poin kalimat praktis yang langsung dapat dilakukan orang tua (pisahkan per baris dengan tanda "- ").
7. PENTING UNTUK PRIVASI: Gunakan persis token ${FULL_NAME_TOKEN} untuk nama lengkap dan ${NICKNAME_TOKEN} untuk nama panggilan. Jangan mengganti, menerjemahkan, atau menghapus kurung kurawal token tersebut.`;

  const safeSpecialNote = ctx.specialNote
    ? redactNames(ctx.specialNote, ctx.studentName, ctx.nickname)
    : '(tidak ada)';

  const safeObservations = ctx.recentObservations.map((obs) =>
    redactNames(obs, ctx.studentName, ctx.nickname)
  );
  const safeHafalan = (ctx.hafalanSummary ?? []).map((item) =>
    redactNames(item, ctx.studentName, ctx.nickname)
  );
  const safeDaily = (ctx.dailyHighlights ?? []).map((item) =>
    redactNames(item, ctx.studentName, ctx.nickname)
  );

  const prompt = `Susun narasi raport semester dan rekomendasi stimulasi di rumah berdasarkan DATA AKTUAL peserta didik berikut:

Nama Lengkap: ${FULL_NAME_TOKEN}
Nama Panggilan: ${NICKNAME_TOKEN}
Kelas: ${ctx.className || '-'}
Periode: ${ctx.semesterName || '-'}
Catatan Khusus Guru: ${safeSpecialNote}

Indikator yang Berkembang Sangat Baik / Kekuatan Utama:
${ctx.strengths.length ? ctx.strengths.map((s) => `- ${s}`).join('\n') : '- (belum ada catatan)'}

Indikator yang Berkembang Sesuai Harapan:
${ctx.developing.length ? ctx.developing.slice(0, 18).map((s) => `- ${s}`).join('\n') : '- (belum ada catatan)'}

Indikator yang Masih Membutuhkan Pendampingan / Stimulasi:
${ctx.needsSupport.length ? ctx.needsSupport.map((s) => `- ${s}`).join('\n') : '- (seluruh indikator teramati sudah berkembang baik)'}

Ringkasan Capaian Muatan Lokal BTQ (Skala Terpisah):
${ctx.btqSummary.length ? ctx.btqSummary.map((s) => `- ${s}`).join('\n') : '- (belum ada catatan BTQ)'}

Ringkasan Hafalan (Surah, Doa, Hadits, Iqra):
${safeHafalan.length ? safeHafalan.map((s) => `- ${s}`).join('\n') : '- (belum ada catatan hafalan tambahan)'}

Catatan Observasi Harian Terbaru:
${safeObservations.length ? safeObservations.map((s) => `- ${s}`).join('\n') : '- (belum ada observasi harian tambahan)'}

Cuplikan Cerita Harian Guru:
${safeDaily.length ? safeDaily.map((s) => `- ${s}`).join('\n') : '- (belum ada cerita harian tambahan)'}`;

  let lastErr: unknown;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              narrative: {
                type: 'string',
                description:
                  'Narasi perkembangan semester individual dalam Bahasa Indonesia yang hangat, objektif, dan faktual, tetap menggunakan token placeholder nama.',
              },
              homeRecommendation: {
                type: 'string',
                description:
                  'Rekomendasi kegiatan stimulasi praktis di rumah yang selaras dengan kebutuhan pendampingan anak, tetap menggunakan token placeholder nama.',
              },
            },
            required: ['narrative', 'homeRecommendation'],
          },
        },
      });

      const text = interaction.output_text?.trim();
      if (!text) {
        throw new GeminiApiError('Model tidak menghasilkan teks narasi.', 502);
      }

      const parsed = extractJsonObject(text);
      const rawNarrative = (parsed.narrative ?? '').trim();
      if (!rawNarrative) {
        throw new GeminiApiError('Format narasi dari layanan AI tidak lengkap.', 502);
      }

      return {
        narrative: restoreNames(rawNarrative, ctx.studentName, ctx.nickname),
        homeRecommendation: restoreNames(
          (parsed.homeRecommendation ?? '').trim(),
          ctx.studentName,
          ctx.nickname
        ),
      };
    } catch (err) {
      lastErr = err;
      if (attempt < 2 && isTransientError(err)) {
        await sleep(700 * attempt);
        continue;
      }
      throw mapGeminiError(err);
    }
  }

  throw mapGeminiError(lastErr);
}
