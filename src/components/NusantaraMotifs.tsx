import React from 'react';

export const BRAND_POSITIONING = 'Islamic Education & Character Development';
export const BRAND_STATEMENT =
  'Mendidik dengan Iman. Bertumbuh dengan Ilmu. Berkarakter dengan Akhlak.';
export const BRAND_TAGLINE = 'Growing with Faith, Knowledge & Akhlaq.';

export const NUSANTARA_IMAGES = {
  campusHero: '/src/assets/images/nusantara_campus_hero_1798016329487.jpg',
  authEditorial: '/src/assets/images/nusantara_auth_editorial_1798016330265.jpg',
  characterBanner: '/src/assets/images/nusantara_character_banner_1798016330779.jpg',
  geometricTile: '/src/assets/images/nusantara_geometric_tile_1798016331876.jpg',
  portalIbadahBtq: '/src/assets/images/portal_ibadah_btq_1798020404792.jpg',
  portalMontessoriIlmu: '/src/assets/images/portal_montessori_ilmu_1798020406002.jpg',
  portalPracticalLife: '/src/assets/images/portal_practical_life_1798020407018.jpg',
  portalOutdoorMotorik: '/src/assets/images/portal_outdoor_motorik_1798020406389.jpg',
  portalSeniNusantara: '/src/assets/images/portal_seni_nusantara_1798020408062.jpg',
} as const;

export const ISLAMIC_EDUCATION_PILLARS = [
  {
    number: '01',
    title: 'Tauhid',
    description: 'Fondasi keimanan dan pengenalan kepada Allah SWT.',
  },
  {
    number: '02',
    title: 'Ilmu',
    description: 'Pengembangan pengetahuan, kecerdasan, kreativitas, dan rasa ingin tahu.',
  },
  {
    number: '03',
    title: 'Adab & Akhlak',
    description: 'Pembiasaan perilaku baik, kejujuran, kesantunan, dan keteladanan.',
  },
  {
    number: '04',
    title: 'Amanah',
    description: 'Kemandirian, tanggung jawab, disiplin, dan kepedulian.',
  },
  {
    number: '05',
    title: 'Rahmah',
    description: 'Kasih sayang, empati, persaudaraan, dan kepedulian terhadap sesama.',
  },
] as const;

/** Crisp 8-pointed Rub el Hizb geometric star emblem (non-pulsing, architectural ornament). */
export function GeometricStarMark({
  className = 'w-4 h-4',
  stroke = '#C5A568',
}: {
  className?: string;
  stroke?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect x="5" y="5" width="14" height="14" stroke={stroke} strokeWidth="1.25" />
      <rect
        x="5"
        y="5"
        width="14"
        height="14"
        transform="rotate(45 12 12)"
        stroke={stroke}
        strokeWidth="1.25"
      />
      <circle cx="12" cy="12" r="2.25" fill={stroke} fillOpacity="0.85" />
    </svg>
  );
}

/** Restrained horizontal hairline divider with centered geometric star mark. */
export function NusantaraDivider({
  tone = 'gold',
  className = '',
}: {
  tone?: 'gold' | 'emerald' | 'light';
  className?: string;
}) {
  const lineCls =
    tone === 'light'
      ? 'bg-white/25'
      : tone === 'emerald'
      ? 'bg-[#123D30]/20'
      : 'bg-[#C5A568]/50';
  const stroke =
    tone === 'light' ? '#C5A568' : tone === 'emerald' ? '#123D30' : '#C5A568';
  return (
    <div className={`flex items-center gap-3 ${className}`} aria-hidden="true">
      <div className={`h-px flex-1 ${lineCls}`} />
      <GeometricStarMark className="w-3.5 h-3.5 shrink-0" stroke={stroke} />
      <div className={`h-px flex-1 ${lineCls}`} />
    </div>
  );
}

/** Subtle architectural corner ornament for A4 Semester Raport Cover Page. */
export function CoverCornerOrnament({
  position,
}: {
  position: 'tl' | 'tr' | 'bl' | 'br';
}) {
  const posClasses = {
    tl: 'top-4 left-4',
    tr: 'top-4 right-4 rotate-90',
    bl: 'bottom-4 left-4 -rotate-90',
    br: 'bottom-4 right-4 rotate-180',
  };
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className={`w-10 h-10 absolute pointer-events-none ${posClasses[position]}`}
    >
      <path d="M1 39V1H39" stroke="#C5A568" strokeWidth="1.25" />
      <path d="M7 27V7H27" stroke="#123D30" strokeWidth="0.9" strokeOpacity="0.55" />
      <rect
        x="4"
        y="4"
        width="6"
        height="6"
        transform="rotate(45 7 7)"
        fill="#FFFFFF"
        stroke="#C5A568"
        strokeWidth="1"
      />
    </svg>
  );
}

/** Dignified 5-pillar Islamic Education Philosophy band (preserves all 7 Excel domains intact). */
export function FivePillarsStrip() {
  const [imgFailed, setImgFailed] = React.useState(false);
  return (
    <section className="card-surface overflow-hidden">
      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-4 relative min-h-[200px] bg-[#123D30] overflow-hidden">
          {!imgFailed && (
            <img
              src={NUSANTARA_IMAGES.characterBanner}
              alt="Simbol filosofi pendidikan Islam Nusantara"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B2920]/90 via-[#123D30]/55 to-[#123D30]/20 p-6 flex flex-col justify-end">
            <div className="text-[11px] font-medium text-[#E8D5A8] tracking-wide">
              {BRAND_POSITIONING}
            </div>
            <h2 className="mt-1.5 font-display text-lg font-semibold text-white leading-snug">
              Lima Pilar Pendidikan Islam
            </h2>
            <p className="mt-1 text-xs text-[#DCE6DF] leading-relaxed">
              Landasan nilai yang mendampingi tujuh domain penilaian akademik Haisya Pre School.
            </p>
          </div>
        </div>

        <div className="lg:col-span-8 p-6 sm:p-7 flex flex-col justify-between bg-white">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-5">
            {ISLAMIC_EDUCATION_PILLARS.map((pillar) => (
              <div
                key={pillar.number}
                className="flex flex-col pt-3 border-t border-[#DFD6C3]"
              >
                <span className="font-mono text-[11px] font-semibold text-[#A68649] tabular-nums">
                  {pillar.number}.
                </span>
                <h3 className="mt-1 font-display text-[15px] font-semibold text-[#123D30]">
                  {pillar.title}
                </h3>
                <p className="mt-1.5 text-xs text-[#55635B] leading-relaxed">
                  {pillar.description}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-6 pt-4 border-t border-[#ECE5D4] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <span className="font-display italic text-[#123D30]">
              &ldquo;{BRAND_STATEMENT}&rdquo;
            </span>
            <span className="text-[#7A6F5A] whitespace-nowrap">
              {BRAND_TAGLINE}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
