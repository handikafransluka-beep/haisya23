import React, { useEffect, useState } from 'react';
import { Check, CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import {
  BTQ_SCALE_ORDER,
  GENERAL_SCALE_ORDER,
  SCALE_STYLE_MAP,
} from '../lib/constants';
import type { AssessmentScaleType } from '../types';

interface AssessmentOptionCardsProps {
  scaleType: AssessmentScaleType;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Optional external reset key (e.g. indicatorId or studentId) to clear check feedback */
  resetKey?: string;
  /** Compact spacing for inline cards inside tables/modals */
  compact?: boolean;
  /** Optional helper label for the "Periksa Jawaban" section */
  helperNote?: string;
}

const SCALE_DESCRIPTIONS: Record<string, string> = {
  BB: 'Belum Berkembang — membutuhkan bimbingan penuh',
  MB: 'Mulai Berkembang — mulai mencoba dengan arahan',
  BSH: 'Berkembang Sesuai Harapan — konsisten sesuai usia',
  BSB: 'Berkembang Sangat Baik — mandiri dan menonjol',
  MAQBUL: 'Cukup — perlu latihan dan pengulangan rutin',
  JAYYID: 'Baik — mulai lancar dengan sedikit arahan',
  'J. JIDDAN': 'Sangat Baik — lancar dan konsisten',
  MUMTAZ: 'Istimewa — sangat fasih dan mandiri',
};

function isExpectedAchievement(scaleType: AssessmentScaleType, code: string): boolean {
  if (scaleType === 'BTQ') {
    return code === 'J. JIDDAN' || code === 'MUMTAZ';
  }
  return code === 'BSH' || code === 'BSB';
}

export function AssessmentOptionCards({
  scaleType,
  value,
  onChange,
  disabled = false,
  resetKey,
  compact = false,
  helperNote,
}: AssessmentOptionCardsProps) {
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    setChecked(false);
  }, [scaleType, resetKey]);

  const options = scaleType === 'BTQ' ? BTQ_SCALE_ORDER : GENERAL_SCALE_ORDER;
  const selectedIsPositive = value ? isExpectedAchievement(scaleType, value) : false;

  const handleSelect = (opt: string) => {
    if (disabled) return;
    setChecked(false);
    onChange(opt);
  };

  const handleCheck = () => {
    if (!value) return;
    setChecked(true);
  };

  return (
    <div className="space-y-3">
      <div
        role="radiogroup"
        aria-label={
          scaleType === 'BTQ'
            ? 'Pilihan skala penilaian BTQ'
            : 'Pilihan skala penilaian Umum'
        }
        className={`grid gap-2.5 ${
          compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'
        }`}
      >
        {options.map((opt) => {
          const isSelected = value === opt;
          const isCorrectOption = isExpectedAchievement(scaleType, opt);
          const meta = SCALE_STYLE_MAP[opt];
          const displayLabel = meta?.label ?? opt;
          const shortDesc = SCALE_DESCRIPTIONS[opt] ?? '';

          let cardClass =
            'border-[#DFD6C3] bg-white text-[#1E2B25] hover:border-[#B9B09A] hover:bg-[#FAF7F0]';
          let badgeClass = 'border-[#C9C0AA] bg-white text-transparent';
          let stateIcon: React.ReactNode = null;

          if (checked) {
            if (isSelected && isCorrectOption) {
              cardClass =
                'border-[#15803D] bg-[#ECFDF3] text-[#14532D] ring-1 ring-[#15803D]/25';
              stateIcon = (
                <CheckCircle2
                  className="w-5 h-5 text-[#15803D] shrink-0"
                  aria-hidden="true"
                />
              );
            } else if (isSelected && !isCorrectOption) {
              cardClass =
                'border-[#DC2626] bg-[#FEF2F2] text-[#7F1D1D] ring-1 ring-[#DC2626]/25';
              stateIcon = (
                <XCircle
                  className="w-5 h-5 text-[#DC2626] shrink-0"
                  aria-hidden="true"
                />
              );
            } else if (!isSelected && isCorrectOption) {
              cardClass =
                'border-[#15803D]/60 bg-[#F0FDF4] text-[#166534]';
              stateIcon = (
                <CheckCircle2
                  className="w-5 h-5 text-[#15803D] shrink-0"
                  aria-hidden="true"
                />
              );
            } else {
              cardClass =
                'border-[#DC2626]/45 bg-[#FEF2F2]/60 text-[#991B1B]/85';
              stateIcon = (
                <XCircle
                  className="w-5 h-5 text-[#DC2626]/80 shrink-0"
                  aria-hidden="true"
                />
              );
            }
          } else if (isSelected) {
            cardClass =
              'border-[#123D30] bg-[#EEF5F1] text-[#123D30] ring-1 ring-[#123D30]/20';
            badgeClass = 'border-[#123D30] bg-[#123D30] text-white';
          }

          return (
            <button
              key={opt}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={disabled}
              onClick={() => handleSelect(opt)}
              className={`w-full text-left rounded-xl border transition-all duration-150 flex items-center justify-between gap-3 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#123D30] ${
                compact ? 'px-3.5 py-3 min-h-[52px]' : 'px-4 py-3.5 min-h-[58px]'
              } ${cardClass}`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="font-mono text-xs font-semibold tracking-wide">
                    {opt}
                  </span>
                  <span className="text-xs font-medium opacity-90">
                    {displayLabel}
                  </span>
                </div>
                {!compact && shortDesc && (
                  <p className="mt-0.5 text-[11px] opacity-75 leading-snug">
                    {shortDesc.split(' — ')[1] ?? shortDesc}
                  </p>
                )}
              </div>

              {checked ? (
                stateIcon
              ) : (
                <span
                  aria-hidden="true"
                  className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${badgeClass}`}
                >
                  {isSelected && <Check className="w-3 h-3 stroke-[2.75]" />}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Action Button Row */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-0.5">
        <button
          type="button"
          disabled={disabled || !value}
          onClick={handleCheck}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#123D30] text-white text-xs sm:text-sm font-medium hover:bg-[#0B2920] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed min-h-[42px]"
        >
          <CheckCircle2 className="w-4 h-4 text-[#C5A568]" />
          <span>Periksa Jawaban</span>
        </button>

        {checked && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setChecked(false)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-[#D4CBB7] bg-white text-[#45534B] text-xs font-medium hover:bg-[#F6F1E5] transition-colors cursor-pointer min-h-[42px]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Ubah Pilihan</span>
          </button>
        )}
      </div>

      {checked && (
        <div
          role="status"
          className={`rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed flex items-start gap-2.5 ${
            selectedIsPositive
              ? 'bg-[#ECFDF3] border-[#86EFAC] text-[#14532D]'
              : 'bg-[#FEF2F2] border-[#FCA5A5] text-[#7F1D1D]'
          }`}
        >
          {selectedIsPositive ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#15803D]" />
          ) : (
            <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
          )}
          <div>
            <div className="font-semibold">
              {selectedIsPositive
                ? `Pilihan ${value} memenuhi kriteria capaian harapan.`
                : `Pilihan ${value} belum memenuhi kriteria harapan (perlu pendampingan).`}
            </div>
            <div className="mt-0.5 opacity-85 text-[11px]">
              {helperNote ??
                'Indikator hijau/merah hanya untuk pemeriksaan internal guru; raport cetak orang tua tetap menampilkan skala deskriptif PAUD yang santun.'}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
