import type {
  AssessmentScale,
  Domain,
  Indicator,
  Subdomain,
} from '../src/types.ts';
import indicatorsBundle from './indicators.json' with { type: 'json' };

const VALID_GENERAL = new Set(['BB', 'MB', 'BSH', 'BSB']);
const VALID_BTQ = new Set(['MAQBUL', 'JAYYID', 'J. JIDDAN', 'MUMTAZ']);

export interface IndicatorsCatalog {
  version: number;
  note: string;
  domains: Domain[];
  subdomains: Subdomain[];
  assessmentScales: AssessmentScale[];
  indicators: Indicator[];
}

export function loadIndicatorsCatalog(): IndicatorsCatalog {
  const bundle = indicatorsBundle as IndicatorsCatalog;
  return {
    version: bundle.version ?? 1,
    note: bundle.note ?? '',
    domains: bundle.domains ?? [],
    subdomains: bundle.subdomains ?? [],
    assessmentScales: bundle.assessmentScales ?? [],
    indicators: bundle.indicators ?? [],
  };
}

export function normalizeGeneralValue(raw: string): {
  normalized: string;
  warningFlag?: string;
} {
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, ' ');
  if (!cleaned) return { normalized: '' };
  if (VALID_GENERAL.has(cleaned)) return { normalized: cleaned };
  const match = cleaned.match(/^([VX])\s+(BB|MB|BSH|BSB)$/);
  if (match) {
    return {
      normalized: match[2],
      warningFlag: `Nilai asli memuat prefiks "${match[1]}" (${raw.trim()})`,
    };
  }
  return {
    normalized: cleaned,
    warningFlag: `Nilai di luar skala umum baku: "${raw.trim()}"`,
  };
}

export function normalizeBtqValue(raw: string): {
  normalized: string;
  warningFlag?: string;
} {
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, ' ');
  if (!cleaned) return { normalized: '' };
  if (cleaned === 'JAYYID JIDDAN') return { normalized: 'J. JIDDAN' };
  if (VALID_BTQ.has(cleaned)) return { normalized: cleaned };
  return {
    normalized: cleaned,
    warningFlag: `Nilai di luar skala BTQ baku: "${raw.trim()}"`,
  };
}

export const DEFAULT_SCHOOL_LOGO = '/assets/aistudio/KOP_HAISYApng_edbe720f.png';
export const DEFAULT_PRINCIPAL_NAME = 'Cynthia Dwi P. Amd.';

