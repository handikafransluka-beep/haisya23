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

export async function generateStudentNarrative(ctx: NarrativeContext): Promise<{
  narrative: string;
  homeRecommendation: string;
}> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error(
      'GEMINI_API_KEY belum dikonfigurasi pada Secrets server. Silakan periksa panel Settings > Secrets.'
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
6. Panjang narasi 1–2 paragraf yang rapi (sekitar 90–140 kata). Panjang rekomendasi rumah 2–4 poin kalimat praktis yang langsung dapat dilakukan orang tua.`;

  const prompt = `Susun narasi raport semester dan rekomendasi stimulasi di rumah berdasarkan DATA AKTUAL peserta didik berikut:

Nama Lengkap: ${ctx.studentName}
Nama Panggilan: ${ctx.nickname}
Kelas: ${ctx.className}
Periode: ${ctx.semesterName}
Catatan Khusus Guru: ${ctx.specialNote || '(tidak ada)'}

Indikator yang Berkembang Sangat Baik / Kekuatan Utama:
${ctx.strengths.length ? ctx.strengths.map((s) => `- ${s}`).join('\n') : '- (belum ada catatan)'}

Indikator yang Berkembang Sesuai Harapan:
${ctx.developing.length ? ctx.developing.slice(0, 18).map((s) => `- ${s}`).join('\n') : '- (belum ada catatan)'}

Indikator yang Masih Membutuhkan Pendampingan / Stimulasi:
${ctx.needsSupport.length ? ctx.needsSupport.map((s) => `- ${s}`).join('\n') : '- (seluruh indikator teramati sudah berkembang baik)'}

Ringkasan Capaian Muatan Lokal BTQ (Skala Terpisah):
${ctx.btqSummary.length ? ctx.btqSummary.map((s) => `- ${s}`).join('\n') : '- (belum ada catatan BTQ)'}

Catatan Observasi Harian Terbaru:
${ctx.recentObservations.length ? ctx.recentObservations.map((s) => `- ${s}`).join('\n') : '- (belum ada observasi harian tambahan)'}`;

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
              'Narasi perkembangan semester individual dalam Bahasa Indonesia yang hangat, objektif, dan faktual.',
          },
          homeRecommendation: {
            type: 'string',
            description:
              'Rekomendasi kegiatan stimulasi praktis di rumah yang selaras dengan kebutuhan pendampingan anak.',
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
    narrative: parsed.narrative.trim(),
    homeRecommendation: (parsed.homeRecommendation ?? '').trim(),
  };
}
