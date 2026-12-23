import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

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
  specialNote?: string;
}

const FULL_NAME_TOKEN = '{{NAMA_LENGKAP}}';
const NICKNAME_TOKEN = '{{NAMA_PANGGILAN}}';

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
  // Also redact individual name parts (>= 3 chars) to prevent partial PII leaks in free-text notes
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
    .replaceAll(NICKNAME_TOKEN, safeNick);
}

export async function generateStudentNarrative(ctx: NarrativeContext): Promise<{
  narrative: string;
  homeRecommendation: string;
}> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error(
      'GEMINI_API_KEY belum dikonfigurasi pada environment variable server.'
    );
  }

  const systemInstruction = `Anda adalah pendidik profesional PAUD Islami di Haisya Pre School.
Tugas Anda menyusun narasi perkembangan semester individual dan rekomendasi stimulasi di rumah dalam Bahasa Indonesia yang hangat, positif, objektif, faktual, dan mudah dipahami orang tua.

ATURAN WAJIB:
1. HANYA gunakan data faktual yang diberikan. JANGAN mengarang observasi, aktivitas, atau prestasi yang tidak ada pada data.
2. JANGAN memberikan diagnosis medis atau psikologis.
3. JANGAN memberi label negatif pada anak. Gunakan bahasa yang membangun (strength-based & growth-oriented).
4. JANGAN hanya mengulang kode/label BB, MB, BSH, BSB, Maqbul, Jayyid, Jayyid Jiddan, atau Mumtaz secara mekanis. Terjemahkan menjadi narasi deskriptif yang mengalir dan manusiawi.
5. Pertahankan nuansa ramah islami yang sopan dan proporsional (seperti pembuka "Masyaa Allah" atau "Alhamdulillah" dan penutup doa singkat "Baarokallahu fiik" bila sesuai).
6. Panjang narasi 1–2 paragraf yang rapi (sekitar 90–140 kata). Panjang rekomendasi rumah 2–4 poin kalimat praktis yang langsung dapat dilakukan orang tua.
7. PENTING UNTUK PRIVASI: Gunakan persis token ${FULL_NAME_TOKEN} untuk nama lengkap dan ${NICKNAME_TOKEN} untuk nama panggilan. Jangan mengganti atau menghapus kurung kurawal token tersebut.`;

  const safeSpecialNote = ctx.specialNote
    ? redactNames(ctx.specialNote, ctx.studentName, ctx.nickname)
    : '(tidak ada)';

  const safeObservations = ctx.recentObservations.map((obs) =>
    redactNames(obs, ctx.studentName, ctx.nickname)
  );

  const prompt = `Susun narasi raport semester dan rekomendasi stimulasi di rumah berdasarkan DATA AKTUAL peserta didik berikut:

Nama Lengkap: ${FULL_NAME_TOKEN}
Nama Panggilan: ${NICKNAME_TOKEN}
Kelas: ${ctx.className}
Periode: ${ctx.semesterName}
Catatan Khusus Guru: ${safeSpecialNote}

Indikator yang Berkembang Sangat Baik / Kekuatan Utama:
${ctx.strengths.length ? ctx.strengths.map((s) => `- ${s}`).join('\n') : '- (belum ada catatan)'}

Indikator yang Berkembang Sesuai Harapan:
${ctx.developing.length ? ctx.developing.slice(0, 18).map((s) => `- ${s}`).join('\n') : '- (belum ada catatan)'}

Indikator yang Masih Membutuhkan Pendampingan / Stimulasi:
${ctx.needsSupport.length ? ctx.needsSupport.map((s) => `- ${s}`).join('\n') : '- (seluruh indikator teramati sudah berkembang baik)'}

Ringkasan Capaian Muatan Lokal BTQ (Skala Terpisah):
${ctx.btqSummary.length ? ctx.btqSummary.map((s) => `- ${s}`).join('\n') : '- (belum ada catatan BTQ)'}

Catatan Observasi Harian Terbaru:
${safeObservations.length ? safeObservations.map((s) => `- ${s}`).join('\n') : '- (belum ada observasi harian tambahan)'}`;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: prompt,
    system_instruction: systemInstruction,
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
    throw new Error('Model tidak menghasilkan teks narasi.');
  }
  const parsed = JSON.parse(text) as {
    narrative?: string;
    homeRecommendation?: string;
  };
  if (!parsed.narrative) {
    throw new Error('Format narasi dari server AI tidak lengkap.');
  }

  return {
    narrative: restoreNames(parsed.narrative.trim(), ctx.studentName, ctx.nickname),
    homeRecommendation: restoreNames(
      (parsed.homeRecommendation ?? '').trim(),
      ctx.studentName,
      ctx.nickname
    ),
  };
}
