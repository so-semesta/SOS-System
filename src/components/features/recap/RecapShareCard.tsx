import React from 'react';
import { Recap2026Data } from '../../../services/recap2026Service';
import { LOGO_BASE64 } from '../../../lib/constants';

interface RecapShareCardProps {
  data: Recap2026Data;
  cardRef?: React.RefObject<HTMLDivElement | null>;
}

/**
 * High-contrast, exportable 2026 Wrapped Poster Card designed for both on-screen
 * summary viewing and crisp PNG export via `html-to-image`.
 */
export function RecapShareCard({ data, cardRef }: RecapShareCardProps) {
  const isPersonal = data.kind === 'PERSONAL';

  return (
    <div
      ref={cardRef}
      style={{
        background:
          'radial-gradient(circle at 12% 14%, #10b981 0%, transparent 42%), radial-gradient(circle at 88% 82%, #6366f1 0%, transparent 46%), linear-gradient(145deg, #07111a 0%, #0d1926 52%, #111827 100%)',
      }}
      className="relative w-full max-w-[440px] mx-auto overflow-hidden rounded-3xl p-7 text-white shadow-2xl border border-white/15 select-none"
    >
      {/* Subtle geometric soundwave rings inspired by Spotify Wrapped */}
      <svg
        viewBox="0 0 400 400"
        className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 opacity-[0.14]"
        aria-hidden="true"
      >
        <circle cx="200" cy="200" r="180" fill="none" stroke="#34d399" strokeWidth="1.5" />
        <circle cx="200" cy="200" r="140" fill="none" stroke="#a7f3d0" strokeWidth="1.5" />
        <circle cx="200" cy="200" r="100" fill="none" stroke="#ffffff" strokeWidth="1.5" />
        <circle cx="200" cy="200" r="60" fill="none" stroke="#818cf8" strokeWidth="1.5" />
      </svg>

      {/* Header */}
      <div className="relative flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 p-1.5 backdrop-blur-sm">
            <img src={LOGO_BASE64} alt="SOS Logo" className="h-full w-full object-contain" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold tracking-wider text-emerald-300">
              Semesta Olympiad Squad
            </div>
            <div className="text-[11px] text-white/65 truncate">
              {isPersonal
                ? data.viewerRole === 'PARENT'
                  ? 'Laporan Apresiasi Orang Tua'
                  : 'Personal Recap'
                : data.scopeLabel}
            </div>
          </div>
        </div>
        <div className="text-2xl font-black tracking-tighter text-white tabular-nums shrink-0">
          2026
        </div>
      </div>

      {/* Identity & Persona */}
      <div className="relative mt-7">
        <div className="text-xs font-medium text-white/65">
          {isPersonal
            ? `${data.grade !== '-' ? `Kelas ${data.grade}` : 'Siswa SOS'} · ${data.osnField}`
            : `${data.totalStudents} Siswa Terdaftar · ${data.totalCompetitions} Lomba`}
        </div>
        <h3 className="mt-1.5 text-2xl font-extrabold leading-tight tracking-tight text-white break-words">
          {isPersonal ? data.studentName : 'SOS 2026 in Review'}
        </h3>

        <div className="mt-4 pt-4 border-t border-white/15">
          <div className="text-[11px] font-medium text-emerald-300">
            {isPersonal ? 'Persona Belajar 2026' : 'Karakter Tahun Ini'}
          </div>
          <div className="mt-0.5 text-xl font-bold tracking-tight text-amber-300">
            {data.persona.title}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-white/75">
            {data.persona.tagline}
          </p>
        </div>
      </div>

      {/* Core 4-metric grid */}
      <div className="relative mt-6 grid grid-cols-2 gap-x-5 gap-y-4 pt-5 border-t border-white/15">
        <div>
          <div className="text-[11px] text-white/60">Total Jam Belajar</div>
          <div className="mt-0.5 text-3xl font-black tracking-tight text-white tabular-nums">
            {data.totalHours.toLocaleString('id-ID')}
          </div>
          <div className="text-[11px] text-emerald-300 tabular-nums">
            {data.totalSessions.toLocaleString('id-ID')} sesi guidance
          </div>
        </div>

        <div>
          <div className="text-[11px] text-white/60">Soal Dikerjakan</div>
          <div className="mt-0.5 text-3xl font-black tracking-tight text-white tabular-nums">
            {data.totalQuestions.toLocaleString('id-ID')}
          </div>
          <div className="text-[11px] text-sky-300 tabular-nums">
            {data.totalPages.toLocaleString('id-ID')} hal. ringkasan
          </div>
        </div>

        <div>
          <div className="text-[11px] text-white/60">
            {isPersonal ? 'Lomba Disetujui' : 'Registrasi Disetujui'}
          </div>
          <div className="mt-0.5 text-3xl font-black tracking-tight text-white tabular-nums">
            {data.approvedRegistrations.toLocaleString('id-ID')}
          </div>
          <div className="text-[11px] text-indigo-300 tabular-nums">
            dari {data.totalRegistrations.toLocaleString('id-ID')} pengajuan
          </div>
        </div>

        <div>
          <div className="text-[11px] text-white/60">Poin Resmi 2026</div>
          <div className="mt-0.5 text-3xl font-black tracking-tight text-amber-300 tabular-nums">
            {data.totalPoints.toLocaleString('id-ID')}
          </div>
          <div className="text-[11px] text-amber-200/90 tabular-nums">
            {data.totalMedalsWon} medali / HM
          </div>
        </div>
      </div>

      {/* Highlights strip */}
      <div className="relative mt-6 pt-4 border-t border-white/15 space-y-2 text-xs">
        {isPersonal ? (
          <>
            <div className="flex items-center justify-between gap-3">
              <span className="text-white/60 shrink-0">Topik Utama</span>
              <span className="font-semibold text-white text-right truncate">
                {data.topTopic || 'Belum ada catatan'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-white/60 shrink-0">Bulan Puncak</span>
              <span className="font-semibold text-white text-right">
                {data.peakMonth ? `${data.peakMonth.fullLabel} (${data.peakMonth.hours} jam)` : '-'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-white/60 shrink-0">Streak Terpanjang</span>
              <span className="font-semibold text-emerald-300 tabular-nums">
                {data.longestStreak} hari berturut-turut
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-white/60 shrink-0">Peringkat SOS</span>
              <span className="font-semibold text-amber-300 tabular-nums">
                {data.leaderboardRank
                  ? `#${data.leaderboardRank} dari ${data.leaderboardTotal} siswa`
                  : 'Terus berjuang!'}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3">
              <span className="text-white/60 shrink-0">Bidang Terunggul</span>
              <span className="font-semibold text-white text-right truncate">
                {data.topFields[0]?.field || '-'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-white/60 shrink-0">Bulan Tersibuk</span>
              <span className="font-semibold text-white text-right">
                {data.busiestMonth ? data.busiestMonth.fullLabel : '-'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-white/60 shrink-0">Siswa Poin Tertinggi</span>
              <span className="font-semibold text-amber-300 text-right truncate">
                {data.topAchievers[0]?.name || '-'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-white/60 shrink-0">Rincian Medali</span>
              <span className="font-semibold text-emerald-300 tabular-nums text-right">
                {data.medals.gold}E · {data.medals.silver}P · {data.medals.bronze}Pr · {data.medals.hm}HM
              </span>
            </div>
          </>
        )}
      </div>

      {/* Footer */}
      <div className="relative mt-6 flex items-center justify-between pt-3 border-t border-white/10 text-[11px] text-white/55">
        <span>Sampai jumpa di musim 2027</span>
        <span className="font-semibold text-white/80">SMA–SMP Semesta</span>
      </div>
    </div>
  );
}
