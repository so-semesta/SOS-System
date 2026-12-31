import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { toPng } from 'html-to-image';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Printer,
  RotateCcw,
  Trophy,
  BookOpen,
  Flame,
  CalendarDays,
  Award,
  Users,
  BarChart3,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import { UserRole, isAdminRole, isParentRole } from '../types/auth';
import { CurationColor } from '../types';
import {
  OrganizationRecap2026,
  PersonalRecap2026,
  RECAP_YEAR,
  Recap2026Data,
  RecapAudienceScope,
  loadOrganizationRecap2026,
  loadPersonalRecap2026,
} from '../services/recap2026Service';
import { RecapShareCard } from '../components/features/recap/RecapShareCard';
import { Button } from '../components/ui/button';
import { LOGO_BASE64 } from '../lib/constants';

const SLIDE_DURATION_MS = 6500;

interface SlideTheme {
  background: string;
  accentText: string;
  ringColor: string;
  barColor: string;
}

const SLIDE_THEMES: SlideTheme[] = [
  {
    background:
      'radial-gradient(circle at 18% 18%, rgba(16,185,129,0.55) 0%, transparent 45%), radial-gradient(circle at 82% 85%, rgba(99,102,241,0.5) 0%, transparent 50%), linear-gradient(155deg, #06131c 0%, #091d26 55%, #0f172a 100%)',
    accentText: 'text-emerald-300',
    ringColor: '#34d399',
    barColor: 'bg-emerald-400',
  },
  {
    background:
      'radial-gradient(circle at 85% 20%, rgba(245,158,11,0.52) 0%, transparent 48%), radial-gradient(circle at 15% 85%, rgba(234,88,12,0.45) 0%, transparent 48%), linear-gradient(160deg, #1b1106 0%, #2b1808 55%, #111827 100%)',
    accentText: 'text-amber-300',
    ringColor: '#fbbf24',
    barColor: 'bg-amber-400',
  },
  {
    background:
      'radial-gradient(circle at 20% 80%, rgba(14,165,233,0.55) 0%, transparent 48%), radial-gradient(circle at 82% 18%, rgba(99,102,241,0.48) 0%, transparent 46%), linear-gradient(160deg, #061224 0%, #0b2240 55%, #0f172a 100%)',
    accentText: 'text-sky-300',
    ringColor: '#38bdf8',
    barColor: 'bg-sky-400',
  },
  {
    background:
      'radial-gradient(circle at 75% 75%, rgba(244,63,94,0.5) 0%, transparent 48%), radial-gradient(circle at 20% 22%, rgba(168,85,247,0.5) 0%, transparent 48%), linear-gradient(160deg, #1c0818 0%, #2a0f26 55%, #111827 100%)',
    accentText: 'text-rose-300',
    ringColor: '#fb7185',
    barColor: 'bg-rose-400',
  },
  {
    background:
      'radial-gradient(circle at 50% 18%, rgba(16,185,129,0.5) 0%, transparent 46%), radial-gradient(circle at 80% 82%, rgba(20,184,166,0.48) 0%, transparent 45%), linear-gradient(155deg, #041b17 0%, #082f28 55%, #0f172a 100%)',
    accentText: 'text-teal-300',
    ringColor: '#2dd4bf',
    barColor: 'bg-teal-400',
  },
  {
    background:
      'radial-gradient(circle at 22% 25%, rgba(99,102,241,0.55) 0%, transparent 46%), radial-gradient(circle at 80% 78%, rgba(139,92,246,0.55) 0%, transparent 46%), linear-gradient(155deg, #0d0b29 0%, #1a1540 55%, #0f172a 100%)',
    accentText: 'text-violet-300',
    ringColor: '#a78bfa',
    barColor: 'bg-violet-400',
  },
  {
    background:
      'radial-gradient(circle at 80% 24%, rgba(250,204,21,0.48) 0%, transparent 44%), radial-gradient(circle at 18% 76%, rgba(16,185,129,0.48) 0%, transparent 48%), linear-gradient(155deg, #161407 0%, #102418 55%, #0f172a 100%)',
    accentText: 'text-yellow-300',
    ringColor: '#fde047',
    barColor: 'bg-yellow-300',
  },
  {
    background:
      'radial-gradient(circle at 15% 15%, rgba(16,185,129,0.4) 0%, transparent 45%), radial-gradient(circle at 85% 85%, rgba(99,102,241,0.4) 0%, transparent 45%), linear-gradient(160deg, #060b12 0%, #0d1624 55%, #0a0f1a 100%)',
    accentText: 'text-emerald-300',
    ringColor: '#34d399',
    barColor: 'bg-emerald-400',
  },
];

function curationLabel(color?: CurationColor): string {
  switch (color) {
    case CurationColor.GOLD:
      return 'Gold';
    case CurationColor.GREEN:
      return 'Hijau';
    case CurationColor.YELLOW:
      return 'Kuning';
    case CurationColor.ORANGE:
      return 'Oranye';
    case CurationColor.RED:
      return 'Merah';
    default:
      return 'Umum';
  }
}

export function Recap2026() {
  const { currentUser, userProfile, userRole } = useAuth();

  const isAdminViewer = isAdminRole(userRole);
  const isParentViewer = isParentRole(userRole);
  const isScopeLocked = userRole === UserRole.ADMIN_SOS || userRole === UserRole.ADMIN_STUDENT;

  const initialScope: RecapAudienceScope =
    userRole === UserRole.ADMIN_SOS
      ? 'SOS'
      : userRole === UserRole.ADMIN_STUDENT
        ? 'STUDENT'
        : 'ALL';

  const [scope, setScope] = useState<RecapAudienceScope>(initialScope);
  const [data, setData] = useState<Recap2026Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'STORY' | 'SUMMARY'>('STORY');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [progress, setProgress] = useState(0);
  const [downloadingPng, setDownloadingPng] = useState(false);

  const shareCardRef = useRef<HTMLDivElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  const totalSlides = 8;

  const fetchRecap = useCallback(async () => {
    if (!currentUser || !userRole) return;
    setLoading(true);
    setErrorMsg(null);

    try {
      if (isAdminViewer) {
        const result = await loadOrganizationRecap2026(scope);
        setData(result);
      } else if (isParentViewer) {
        const linkedStudentId = userProfile?.linkedStudentIds?.[0];
        if (!linkedStudentId) {
          setData(null);
          setErrorMsg('Akun Orang Tua belum tertaut dengan data siswa mana pun.');
          return;
        }
        const result = await loadPersonalRecap2026({
          studentId: linkedStudentId,
          viewerRole: 'PARENT',
          fallbackStudentName: userProfile?.linkedStudentNames?.[0],
          parentName: userProfile?.name,
        });
        setData(result);
      } else {
        const result = await loadPersonalRecap2026({
          studentId: currentUser.uid,
          viewerRole: 'STUDENT',
          fallbackStudentName: userProfile?.name || currentUser.displayName || undefined,
        });
        setData(result);
      }
      setSlideIndex(0);
      setProgress(0);
      setIsPlaying(true);
    } catch (err: any) {
      console.error('Failed to load Recap 2026:', err);
      setErrorMsg(err?.message || 'Gagal memuat data Recap 2026. Silakan coba lagi.');
    } finally {
      setLoading(false);
    }
  }, [currentUser, isAdminViewer, isParentViewer, scope, userProfile, userRole]);

  useEffect(() => {
    fetchRecap();
  }, [fetchRecap]);

  // Auto-advance progress bar for Story Mode
  useEffect(() => {
    if (viewMode !== 'STORY' || !isPlaying || loading || !data) return;
    if (slideIndex >= totalSlides - 1) return;

    const tickMs = 50;
    const step = (tickMs / SLIDE_DURATION_MS) * 100;

    const interval = window.setInterval(() => {
      setProgress((prev) => {
        if (prev + step >= 100) {
          setSlideIndex((curr) => (curr < totalSlides - 1 ? curr + 1 : curr));
          return 0;
        }
        return prev + step;
      });
    }, tickMs);

    return () => window.clearInterval(interval);
  }, [data, isPlaying, loading, slideIndex, totalSlides, viewMode]);

  const goToSlide = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(totalSlides - 1, idx));
      setSlideIndex(clamped);
      setProgress(0);
    },
    [totalSlides]
  );

  const handleNext = useCallback(() => {
    if (slideIndex < totalSlides - 1) {
      goToSlide(slideIndex + 1);
    } else {
      setIsPlaying(false);
      setProgress(100);
    }
  }, [goToSlide, slideIndex, totalSlides]);

  const handlePrev = useCallback(() => {
    if (slideIndex > 0) {
      goToSlide(slideIndex - 1);
    } else {
      setProgress(0);
    }
  }, [goToSlide, slideIndex]);

  const handleReplay = () => {
    setViewMode('STORY');
    setSlideIndex(0);
    setProgress(0);
    setIsPlaying(true);
  };

  // Keyboard navigation
  useEffect(() => {
    if (viewMode !== 'STORY') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNext, handlePrev, isFullscreen, viewMode]);

  const handleDownloadPng = async () => {
    if (!shareCardRef.current) {
      toast.error('Kartu ringkasan belum siap diunduh');
      return;
    }
    setDownloadingPng(true);
    try {
      const dataUrl = await toPng(shareCardRef.current, {
        cacheBust: true,
        pixelRatio: 2,
      });
      const link = document.createElement('a');
      const filenameBase =
        data?.kind === 'PERSONAL'
          ? `SOS-Recap-2026-${data.studentName.replace(/[^a-zA-Z0-9]+/g, '-')}`
          : `SOS-Recap-2026-${scope}`;
      link.download = `${filenameBase}.png`;
      link.href = dataUrl;
      link.click();
      toast.success('Kartu Recap 2026 berhasil diunduh!');
    } catch (err) {
      console.error('Failed to export PNG:', err);
      toast.error('Gagal mengunduh gambar kartu. Anda bisa gunakan fitur Cetak / Simpan PDF.');
    } finally {
      setDownloadingPng(false);
    }
  };

  const handlePrint = () => {
    if (viewMode !== 'SUMMARY') {
      setViewMode('SUMMARY');
      setTimeout(() => window.print(), 250);
    } else {
      window.print();
    }
  };

  const currentTheme = SLIDE_THEMES[slideIndex % SLIDE_THEMES.length];

  const slideLabels = useMemo(() => {
    if (!data) return [];
    if (data.kind === 'PERSONAL') {
      return [
        'Pembuka',
        'Jam Belajar',
        'Latihan',
        'Konsistensi',
        'Lomba',
        'Peringkat',
        'Persona',
        'Kartu',
      ];
    }
    return [
      'Pembuka',
      'Komunitas',
      'Medali',
      'Belajar',
      'Bidang OSN',
      'Hall of Fame',
      'Top Lomba',
      'Kartu',
    ];
  }, [data]);

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto py-8 space-y-5">
        <div className="h-8 w-56 rounded-lg bg-muted animate-pulse" />
        <div className="h-[540px] rounded-3xl bg-slate-900/90 p-8 flex flex-col justify-between animate-pulse">
          <div className="flex gap-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-1 flex-1 rounded-full bg-white/15" />
            ))}
          </div>
          <div className="space-y-4 max-w-md">
            <div className="h-5 w-36 rounded bg-white/15" />
            <div className="h-14 w-72 rounded bg-white/20" />
            <div className="h-4 w-64 rounded bg-white/15" />
          </div>
          <div className="h-10 w-32 rounded-full bg-white/15" />
        </div>
      </div>
    );
  }

  if (errorMsg || !data) {
    return (
      <div className="max-w-2xl mx-auto py-16">
        <div className="rounded-2xl border bg-card p-8 text-center space-y-4">
          <h1 className="text-2xl font-bold tracking-tight">Recap {RECAP_YEAR}</h1>
          <p className="text-sm text-muted-foreground">
            {errorMsg || 'Data Recap 2026 belum tersedia.'}
          </p>
          <Button onClick={fetchRecap}>Muat Ulang</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-5 pb-10 print:max-w-none print:p-0 print:space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Recap {RECAP_YEAR}
          </h1>
          <p className="text-sm text-muted-foreground">
            {data.kind === 'PERSONAL'
              ? data.viewerRole === 'PARENT'
                ? `Rangkuman perjalanan belajar & prestasi ${data.studentName} sepanjang ${RECAP_YEAR}.`
                : `Rangkuman perjalanan belajar & prestasi kamu sepanjang ${RECAP_YEAR}.`
              : `Kilas balik Semesta Olympiad Squad sepanjang ${RECAP_YEAR} · ${data.scopeLabel}.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdminViewer && !isScopeLocked && (
            <div className="inline-flex items-center rounded-lg bg-muted p-1">
              {(
                [
                  { id: 'ALL', label: 'Semua' },
                  { id: 'SOS', label: 'SOS' },
                  { id: 'STUDENT', label: 'Reguler' },
                ] as Array<{ id: RecapAudienceScope; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScope(opt.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    scope === opt.id
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          <div className="inline-flex items-center rounded-lg bg-muted p-1">
            <button
              type="button"
              onClick={() => setViewMode('STORY')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'STORY'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Play className="h-3.5 w-3.5" />
              Story
            </button>
            <button
              type="button"
              onClick={() => setViewMode('SUMMARY')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'SUMMARY'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Ringkasan
            </button>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={handlePrint}
            className="whitespace-nowrap shrink-0"
          >
            <Printer className="h-4 w-4 mr-1.5" />
            Cetak
          </Button>
        </div>
      </div>

      {/* STORY MODE (Spotify Wrapped Experience) */}
      {viewMode === 'STORY' && (
        <div
          className={
            isFullscreen
              ? 'fixed inset-0 z-50 flex flex-col justify-between overflow-hidden text-white p-4 sm:p-8'
              : 'relative w-full min-h-[600px] sm:min-h-[640px] rounded-3xl overflow-hidden text-white shadow-2xl border border-white/10 flex flex-col justify-between p-5 sm:p-8 md:p-10'
          }
          style={{
            background: currentTheme.background,
            transition: 'background 450ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
          onTouchStart={(e) => {
            touchStartXRef.current = e.touches[0].clientX;
          }}
          onTouchEnd={(e) => {
            if (touchStartXRef.current === null) return;
            const delta = e.changedTouches[0].clientX - touchStartXRef.current;
            touchStartXRef.current = null;
            if (Math.abs(delta) > 48) {
              if (delta < 0) handleNext();
              else handlePrev();
            }
          }}
        >
          {/* Decorative Kinetic SVG Geometry */}
          <svg
            viewBox="0 0 800 800"
            className="pointer-events-none absolute -right-40 -top-40 h-[520px] w-[520px] opacity-[0.14]"
            aria-hidden="true"
          >
            <circle cx="400" cy="400" r="350" fill="none" stroke={currentTheme.ringColor} strokeWidth="2" />
            <circle cx="400" cy="400" r="270" fill="none" stroke={currentTheme.ringColor} strokeWidth="1.5" />
            <circle cx="400" cy="400" r="190" fill="none" stroke="#ffffff" strokeWidth="1.5" />
            <circle cx="400" cy="400" r="110" fill="none" stroke={currentTheme.ringColor} strokeWidth="1.5" />
          </svg>

          {/* Top Progress Bars + Controls */}
          <div className="relative z-20 space-y-3">
            <div className="flex items-center gap-1.5">
              {Array.from({ length: totalSlides }).map((_, idx) => {
                const fillWidth =
                  idx < slideIndex ? 100 : idx === slideIndex ? (slideIndex === totalSlides - 1 ? 100 : progress) : 0;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => goToSlide(idx)}
                    aria-label={`Slide ${idx + 1}: ${slideLabels[idx] || ''}`}
                    className="h-1.5 flex-1 rounded-full bg-white/20 overflow-hidden cursor-pointer hover:bg-white/30 transition-colors"
                  >
                    <div
                      className="h-full rounded-full bg-white transition-[width] duration-75"
                      style={{ width: `${fillWidth}%` }}
                    />
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <img src={LOGO_BASE64} alt="SOS" className="h-6 w-6 object-contain shrink-0" />
                <span className="text-xs font-semibold tracking-wide text-white/90 truncate">
                  SOS Wrapped {RECAP_YEAR} · {slideLabels[slideIndex]}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  aria-label={isPlaying ? 'Jeda otomatis' : 'Putar otomatis'}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
                >
                  {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={handleReplay}
                  aria-label="Ulangi dari awal"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsFullscreen((f) => !f)}
                  aria-label={isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
                >
                  {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>

          {/* Clickable left/right invisible edge zones for desktop convenience */}
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Slide sebelumnya"
            className="hidden md:block absolute left-0 top-20 bottom-20 w-16 z-10 cursor-w-resize"
          />
          <button
            type="button"
            onClick={handleNext}
            aria-label="Slide berikutnya"
            className="hidden md:block absolute right-0 top-20 bottom-20 w-16 z-10 cursor-e-resize"
          />

          {/* Animated Slide Stage */}
          <div className="relative z-20 flex-1 flex items-center justify-center py-6 md:px-14">
            <AnimatePresence mode="wait">
              <motion.div
                key={`${data.kind}-${data.kind === 'ORGANIZATION' ? data.scope : data.studentId}-${slideIndex}`}
                initial={{ opacity: 0, y: 24, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -18, scale: 0.98 }}
                transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                className="w-full max-w-4xl"
              >
                {data.kind === 'PERSONAL' ? (
                  <PersonalSlideContent
                    data={data}
                    slideIndex={slideIndex}
                    accentText={currentTheme.accentText}
                    barColor={currentTheme.barColor}
                    shareCardRef={shareCardRef}
                    downloadingPng={downloadingPng}
                    onDownloadPng={handleDownloadPng}
                    onSwitchToSummary={() => setViewMode('SUMMARY')}
                  />
                ) : (
                  <OrganizationSlideContent
                    data={data}
                    slideIndex={slideIndex}
                    accentText={currentTheme.accentText}
                    barColor={currentTheme.barColor}
                    shareCardRef={shareCardRef}
                    downloadingPng={downloadingPng}
                    onDownloadPng={handleDownloadPng}
                    onSwitchToSummary={() => setViewMode('SUMMARY')}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Bottom Controls */}
          <div className="relative z-20 flex items-center justify-between gap-4 pt-2 border-t border-white/10">
            <span className="text-xs text-white/60 tabular-nums">
              {slideIndex + 1} / {totalSlides}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrev}
                disabled={slideIndex === 0}
                className="inline-flex h-10 items-center gap-1 rounded-full bg-white/10 px-4 text-xs font-medium text-white hover:bg-white/20 disabled:opacity-35 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
              >
                <ChevronLeft className="h-4 w-4" />
                Sebelumnya
              </button>
              <button
                type="button"
                onClick={slideIndex === totalSlides - 1 ? () => setViewMode('SUMMARY') : handleNext}
                className="inline-flex h-10 items-center gap-1 rounded-full bg-white px-5 text-xs font-semibold text-slate-950 hover:bg-white/90 transition-colors whitespace-nowrap shrink-0"
              >
                {slideIndex === totalSlides - 1 ? 'Lihat Semua' : 'Lanjut'}
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUMMARY / POSTER MODE (Printable & Complete Overview) */}
      {viewMode === 'SUMMARY' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Exportable Wrapped Card */}
            <div className="lg:col-span-5 space-y-4">
              <RecapShareCard data={data} cardRef={shareCardRef} />
              <div className="flex flex-wrap items-center justify-center gap-2 print:hidden">
                <Button
                  onClick={handleDownloadPng}
                  disabled={downloadingPng}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap shrink-0"
                >
                  <Download className="h-4 w-4 mr-2" />
                  {downloadingPng ? 'Menyiapkan PNG...' : 'Unduh Kartu PNG'}
                </Button>
                <Button
                  variant="outline"
                  onClick={handleReplay}
                  className="whitespace-nowrap shrink-0"
                >
                  <Play className="h-4 w-4 mr-2" />
                  Putar Story
                </Button>
              </div>
            </div>

            {/* Detailed 2026 Breakdown */}
            <div className="lg:col-span-7 space-y-6">
              {data.kind === 'PERSONAL' ? (
                <PersonalSummaryDetails data={data} />
              ) : (
                <OrganizationSummaryDetails data={data} />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * PERSONAL SLIDES (STUDENT & PARENT)
 * ========================================================================== */

function PersonalSlideContent({
  data,
  slideIndex,
  accentText,
  barColor,
  shareCardRef,
  downloadingPng,
  onDownloadPng,
  onSwitchToSummary,
}: {
  data: PersonalRecap2026;
  slideIndex: number;
  accentText: string;
  barColor: string;
  shareCardRef: React.RefObject<HTMLDivElement | null>;
  downloadingPng: boolean;
  onDownloadPng: () => void;
  onSwitchToSummary: () => void;
}) {
  const isParent = data.viewerRole === 'PARENT';
  const pronoun = isParent ? 'Ananda' : 'Kamu';
  const poss = isParent ? 'Ananda' : 'kamu';
  const maxMonthVal = Math.max(1, ...data.monthly.map((m) => m.hours || m.sessions));

  switch (slideIndex) {
    case 0:
      return (
        <div className="space-y-6 text-center md:text-left">
          <div className={`text-sm font-semibold tracking-wide ${accentText}`}>
            {isParent ? 'Laporan Apresiasi Orang Tua' : 'Semesta Olympiad Squad'} · {RECAP_YEAR}
          </div>
          <h2 className="text-4xl sm:text-6xl font-black tracking-tight leading-[1.05] text-balance">
            {isParent
              ? `Setahun perjalanan hebat ${data.studentName}.`
              : `${RECAP_YEAR} ${poss} di SOS telah berakhir.`}
          </h2>
          <p className="text-base sm:text-lg text-white/75 max-w-2xl leading-relaxed">
            {isParent
              ? `Terima kasih telah mendampingi setiap langkah belajar ${data.studentName}. Ini rangkuman dedikasi dan pencapaian sepanjang ${RECAP_YEAR}.`
              : `Dari latihan harian, catatan ringkasan, hingga panggung lomba. Ini rangkuman lengkap perjuangan ${poss} selama ${RECAP_YEAR}.`}
          </p>
          <div className="pt-2 text-sm text-white/65">
            {data.grade !== '-' ? `Kelas ${data.grade}` : 'Siswa SOS'} · Bidang {data.osnField}
          </div>
        </div>
      );

    case 1:
      return (
        <div className="space-y-6">
          <div className={`flex items-center gap-2 text-sm font-semibold ${accentText}`}>
            <BookOpen className="h-4 w-4" />
            Waktu &amp; Dedikasi Belajar
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-end">
            <div>
              <div className="text-6xl sm:text-8xl font-black tracking-tighter tabular-nums leading-none">
                {data.totalHours.toLocaleString('id-ID')}
              </div>
              <div className="mt-2 text-xl sm:text-2xl font-bold text-white/90">
                jam belajar tercatat di {RECAP_YEAR}.
              </div>
              <p className="mt-3 text-sm text-white/75 leading-relaxed">
                Tersebar dalam{' '}
                <strong className="text-white tabular-nums">{data.totalSessions}</strong> sesi
                guidance dan{' '}
                <strong className="text-white tabular-nums">{data.activeDays}</strong> hari aktif
                {data.avgHoursPerSession > 0
                  ? ` (rata-rata ${data.avgHoursPerSession} jam per sesi).`
                  : '.'}
              </p>
              {data.peakMonth && (
                <p className="mt-2 text-sm text-white/80">
                  Bulan paling produktif:{' '}
                  <strong className={accentText}>{data.peakMonth.fullLabel}</strong> (
                  {data.peakMonth.hours} jam · {data.peakMonth.sessions} sesi).
                </p>
              )}
            </div>

            {/* 12-Month Rhythm Bar Chart */}
            <div className="space-y-2">
              <div className="text-xs text-white/60">Ritme belajar Jan–Des {RECAP_YEAR}</div>
              <div className="flex items-end gap-1.5 h-36 pt-4">
                {data.monthly.map((m) => {
                  const val = m.hours || m.sessions;
                  const heightPct = val > 0 ? Math.max(10, Math.round((val / maxMonthVal) * 100)) : 4;
                  return (
                    <div key={m.monthIndex} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                      <div
                        className={`w-full rounded-t-md transition-all ${val > 0 ? barColor : 'bg-white/15'}`}
                        style={{ height: `${heightPct}%` }}
                        title={`${m.fullLabel}: ${m.hours} jam (${m.sessions} sesi)`}
                      />
                      <span className="text-[10px] text-white/60">{m.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      );

    case 2:
      return (
        <div className="space-y-7">
          <div className={`text-sm font-semibold ${accentText}`}>Volume Latihan {RECAP_YEAR}</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
            <div>
              <div className="text-5xl sm:text-7xl font-black tracking-tighter tabular-nums">
                {data.totalQuestions.toLocaleString('id-ID')}
              </div>
              <div className="mt-2 text-lg font-semibold text-white/85">
                soal latihan telah dikerjakan
              </div>
            </div>
            <div>
              <div className="text-5xl sm:text-7xl font-black tracking-tighter tabular-nums">
                {data.totalPages.toLocaleString('id-ID')}
              </div>
              <div className="mt-2 text-lg font-semibold text-white/85">
                halaman ringkasan telah disusun
              </div>
            </div>
          </div>

          <div className="pt-5 border-t border-white/15">
            <div className="text-xs text-white/60 mb-3">
              Topik yang paling sering dipelajari {poss}
            </div>
            {data.topTopics.length === 0 ? (
              <p className="text-sm text-white/70">Belum ada topik guidance yang tercatat di {RECAP_YEAR}.</p>
            ) : (
              <div className="space-y-3">
                {data.topTopics.map((t, i) => (
                  <div key={t.name} className="flex items-baseline justify-between gap-4">
                    <div className="flex items-baseline gap-3 min-w-0">
                      <span className={`text-2xl font-black tabular-nums ${accentText}`}>
                        0{i + 1}
                      </span>
                      <span className="text-lg font-semibold text-white break-words">
                        {t.name}
                      </span>
                    </div>
                    <span className="text-xs text-white/65 tabular-nums shrink-0">
                      {t.sessions} sesi
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      );

    case 3: {
      const totalMoods =
        data.moodBreakdown.GREAT +
        data.moodBreakdown.GOOD +
        data.moodBreakdown.BAD +
        data.moodBreakdown.TERRIBLE;
      const moodRows: Array<{ label: string; count: number; color: string }> = [
        { label: 'Sangat Bersemangat', count: data.moodBreakdown.GREAT, color: 'bg-emerald-400' },
        { label: 'Stabil & Positif', count: data.moodBreakdown.GOOD, color: 'bg-sky-400' },
        { label: 'Menantang', count: data.moodBreakdown.BAD, color: 'bg-amber-400' },
        { label: 'Butuh Istirahat', count: data.moodBreakdown.TERRIBLE, color: 'bg-rose-400' },
      ];
      return (
        <div className="space-y-6">
          <div className={`flex items-center gap-2 text-sm font-semibold ${accentText}`}>
            <Flame className="h-4 w-4" />
            Konsistensi &amp; Suasana Belajar
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
            <div className="space-y-3">
              <div className="text-6xl sm:text-8xl font-black tracking-tighter tabular-nums leading-none">
                {data.longestStreak}
              </div>
              <div className="text-xl font-bold text-white/90">hari streak terpanjang</div>
              {data.favoriteWeekday && (
                <p className="text-sm text-white/75">
                  Hari favorit belajar {poss}:{' '}
                  <strong className={accentText}>{data.favoriteWeekday.name}</strong> (
                  {data.favoriteWeekday.sessions} sesi).
                </p>
              )}
              {data.dominantMood && (
                <p className="text-sm text-white/75">
                  Suasana hati paling dominan:{' '}
                  <strong className="text-white">{data.dominantMood.label}</strong> (
                  {data.dominantMood.percentage}% sesi).
                </p>
              )}
            </div>

            <div className="space-y-3">
              <div className="text-xs text-white/60">Distribusi mood saat guidance</div>
              {totalMoods === 0 ? (
                <p className="text-sm text-white/70">Belum ada catatan mood di {RECAP_YEAR}.</p>
              ) : (
                <div className="space-y-3">
                  {moodRows.map((row) => {
                    const pct = totalMoods > 0 ? Math.round((row.count / totalMoods) * 100) : 0;
                    return (
                      <div key={row.label} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-white/85">{row.label}</span>
                          <span className="text-white/65 tabular-nums">
                            {row.count}x · {pct}%
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-white/15 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${row.color}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    case 4:
      return (
        <div className="space-y-6">
          <div className={`flex items-center gap-2 text-sm font-semibold ${accentText}`}>
            <Trophy className="h-4 w-4" />
            Panggung Lomba {RECAP_YEAR}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-5">
            <div>
              <div className="text-4xl sm:text-5xl font-black tabular-nums">
                {data.approvedRegistrations}
              </div>
              <div className="text-xs text-white/65 mt-1">Lomba disetujui</div>
            </div>
            <div>
              <div className="text-4xl sm:text-5xl font-black tabular-nums text-amber-300">
                {data.totalPoints}
              </div>
              <div className="text-xs text-white/65 mt-1">Poin resmi {RECAP_YEAR}</div>
            </div>
            <div>
              <div className="text-4xl sm:text-5xl font-black tabular-nums text-emerald-300">
                {data.totalMedalsWon}
              </div>
              <div className="text-xs text-white/65 mt-1">Medali &amp; HM</div>
            </div>
            <div>
              <div className="text-4xl sm:text-5xl font-black tabular-nums text-sky-300">
                {data.cvCount}
              </div>
              <div className="text-xs text-white/65 mt-1">Prestasi CV mandiri</div>
            </div>
          </div>

          <div className="text-xs text-white/75 pt-2 border-t border-white/15">
            Rincian hasil lomba resmi (tanpa Lomba Merah):{' '}
            <span className="font-semibold text-white tabular-nums">
              {data.medals.gold} Emas · {data.medals.silver} Perak · {data.medals.bronze} Perunggu
              · {data.medals.hm} HM · {data.medals.participation} Partisipasi
            </span>
          </div>

          {data.topAwards.length > 0 && (
            <div className="space-y-2.5 pt-2">
              <div className="text-xs text-white/60">Sorotan Pencapaian Terbaik</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {data.topAwards.map((aw, idx) => (
                  <div
                    key={`${aw.title}-${idx}`}
                    className="rounded-xl bg-white/8 px-4 py-3 border border-white/10"
                  >
                    <div className="text-sm font-bold text-white leading-snug break-words">
                      {aw.title}
                    </div>
                    <div className="text-xs text-white/70 mt-1">
                      {aw.medalLabel} · {aw.subtitle}
                      {aw.points > 0 ? ` · +${aw.points} poin` : ' · Portofolio CV'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      );

    case 5:
      return (
        <div className="space-y-6 text-center md:text-left">
          <div className={`flex items-center justify-center md:justify-start gap-2 text-sm font-semibold ${accentText}`}>
            <Award className="h-4 w-4" />
            Posisi di Leaderboard {RECAP_YEAR}
          </div>
          {data.leaderboardRank ? (
            <>
              <div className="text-7xl sm:text-9xl font-black tracking-tighter tabular-nums leading-none">
                #{data.leaderboardRank}
              </div>
              <div className="text-xl sm:text-3xl font-bold text-white/90">
                dari {data.leaderboardTotal} siswa Semesta Olympiad Squad
              </div>
              {data.topPercentile !== null && (
                <p className="text-base text-white/80 max-w-xl leading-relaxed">
                  {pronoun} berada di jajaran <strong className={accentText}>Top {data.topPercentile}%</strong>{' '}
                  perolehan poin kompetisi resmi sepanjang {RECAP_YEAR}.
                </p>
              )}
            </>
          ) : (
            <>
              <h2 className="text-4xl sm:text-6xl font-black tracking-tight leading-tight">
                {RECAP_YEAR} adalah tahun persiapan.
              </h2>
              <p className="text-base text-white/75 max-w-xl leading-relaxed">
                {pronoun} belum mencatat poin lomba resmi (selain kategori Merah) di {RECAP_YEAR}.
                Semua latihan tahun ini siap jadi bekal untuk menembus papan atas di 2027!
              </p>
            </>
          )}
        </div>
      );

    case 6:
      return (
        <div className="space-y-6 text-center md:text-left">
          <div className={`text-sm font-semibold ${accentText}`}>
            {isParent ? `Karakter Belajar ${data.studentName}` : `Persona Belajar ${RECAP_YEAR} Kamu`}
          </div>
          <h2 className="text-4xl sm:text-7xl font-black tracking-tight leading-[1.05] text-amber-300 text-balance">
            {data.persona.title}
          </h2>
          <p className="text-xl sm:text-2xl font-semibold text-white/90 max-w-2xl">
            {data.persona.tagline}
          </p>
          <p className="text-sm sm:text-base text-white/75 max-w-xl leading-relaxed pt-2 border-t border-white/15">
            {data.persona.reason}
          </p>
        </div>
      );

    case 7:
    default:
      return (
        <div className="flex flex-col lg:flex-row items-center justify-center gap-8">
          <RecapShareCard data={data} cardRef={shareCardRef} />
          <div className="space-y-4 text-center lg:text-left max-w-sm">
            <h3 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Siap menyambut 2027!
            </h3>
            <p className="text-sm text-white/75 leading-relaxed">
              Simpan kartu ringkasan {RECAP_YEAR} ini sebagai kenang-kenangan atau bagikan kepada
              keluarga dan pembina.
            </p>
            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2.5 pt-2">
              <Button
                onClick={onDownloadPng}
                disabled={downloadingPng}
                className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4 mr-2" />
                {downloadingPng ? 'Menyiapkan...' : 'Unduh Kartu PNG'}
              </Button>
              <Button
                variant="outline"
                onClick={onSwitchToSummary}
                className="border-white/25 bg-white/10 text-white hover:bg-white/20 whitespace-nowrap shrink-0"
              >
                <LayoutGrid className="h-4 w-4 mr-2" />
                Detail Lengkap
              </Button>
            </div>
          </div>
        </div>
      );
  }
}

/* ============================================================================
 * ORGANIZATION SLIDES (ADMIN & MANAGEMENT)
 * ========================================================================== */

function OrganizationSlideContent({
  data,
  slideIndex,
  accentText,
  barColor,
  shareCardRef,
  downloadingPng,
  onDownloadPng,
  onSwitchToSummary,
}: {
  data: OrganizationRecap2026;
  slideIndex: number;
  accentText: string;
  barColor: string;
  shareCardRef: React.RefObject<HTMLDivElement | null>;
  downloadingPng: boolean;
  onDownloadPng: () => void;
  onSwitchToSummary: () => void;
}) {
  const maxMonthVal = Math.max(1, ...data.monthly.map((m) => m.sessions + m.registrations));
  const maxFieldPoints = Math.max(1, ...data.topFields.map((f) => f.points || f.hours || f.registrations));

  switch (slideIndex) {
    case 0:
      return (
        <div className="space-y-6 text-center md:text-left">
          <div className={`text-sm font-semibold ${accentText}`}>
            Laporan Tahunan Eksekutif · {data.scopeLabel}
          </div>
          <h2 className="text-4xl sm:text-6xl font-black tracking-tight leading-[1.05] text-balance">
            Semesta Olympiad Squad {RECAP_YEAR} in Review.
          </h2>
          <p className="text-base sm:text-lg text-white/75 max-w-2xl leading-relaxed">
            Satu tahun penuh pembinaan, kompetisi, dan prestasi dari{' '}
            <strong className="text-white tabular-nums">{data.totalStudents}</strong> siswa dalam{' '}
            <strong className="text-white tabular-nums">{data.totalCompetitions}</strong> agenda
            lomba sepanjang {RECAP_YEAR}.
          </p>
        </div>
      );

    case 1:
      return (
        <div className="space-y-6">
          <div className={`flex items-center gap-2 text-sm font-semibold ${accentText}`}>
            <Users className="h-4 w-4" />
            Partisipasi &amp; Kurasi Kompetisi {RECAP_YEAR}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div>
              <div className="text-5xl sm:text-6xl font-black tabular-nums">
                {data.totalRegistrations}
              </div>
              <div className="text-xs text-white/65 mt-1">Total pengajuan lomba</div>
            </div>
            <div>
              <div className="text-5xl sm:text-6xl font-black tabular-nums text-emerald-300">
                {data.approvedRegistrations}
              </div>
              <div className="text-xs text-white/65 mt-1">Pendaftaran disetujui</div>
            </div>
            <div>
              <div className="text-5xl sm:text-6xl font-black tabular-nums text-amber-300">
                {data.approvalRate}%
              </div>
              <div className="text-xs text-white/65 mt-1">Tingkat persetujuan</div>
            </div>
          </div>

          <div className="pt-5 border-t border-white/15 space-y-3">
            <div className="text-xs text-white/60">
              Sebaran {data.totalCompetitions} kompetisi berdasarkan kategori kurasi
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-sm">
              <div>
                <div className="text-2xl font-black tabular-nums text-amber-300">
                  {data.curationBreakdown.gold}
                </div>
                <div className="text-xs text-white/70">Gold / Pemerintah</div>
              </div>
              <div>
                <div className="text-2xl font-black tabular-nums text-emerald-300">
                  {data.curationBreakdown.green}
                </div>
                <div className="text-xs text-white/70">Hijau</div>
              </div>
              <div>
                <div className="text-2xl font-black tabular-nums text-yellow-300">
                  {data.curationBreakdown.yellow}
                </div>
                <div className="text-xs text-white/70">Kuning</div>
              </div>
              <div>
                <div className="text-2xl font-black tabular-nums text-orange-300">
                  {data.curationBreakdown.orange}
                </div>
                <div className="text-xs text-white/70">Oranye</div>
              </div>
              <div>
                <div className="text-2xl font-black tabular-nums text-rose-300">
                  {data.curationBreakdown.red}
                </div>
                <div className="text-xs text-white/70">Merah (0 poin)</div>
              </div>
            </div>
          </div>
        </div>
      );

    case 2:
      return (
        <div className="space-y-6">
          <div className={`flex items-center gap-2 text-sm font-semibold ${accentText}`}>
            <Trophy className="h-4 w-4" />
            Panen Prestasi &amp; Medali {RECAP_YEAR}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-end">
            <div>
              <div className="text-6xl sm:text-8xl font-black tracking-tighter tabular-nums text-amber-300 leading-none">
                {data.totalMedalsWon}
              </div>
              <div className="mt-2 text-xl font-bold text-white/90">
                medali &amp; Honorable Mention resmi
              </div>
              <p className="mt-2 text-sm text-white/75">
                Total poin kolektif:{' '}
                <strong className="text-white tabular-nums">
                  {data.totalPoints.toLocaleString('id-ID')} pts
                </strong>{' '}
                · Portofolio CV mandiri:{' '}
                <strong className="text-white tabular-nums">{data.totalCvAchievements}</strong> entri.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-4 border-t md:border-t-0 md:border-l border-white/15 md:pl-6">
              <div>
                <div className="text-3xl font-black tabular-nums text-amber-300">
                  {data.medals.gold}
                </div>
                <div className="text-xs text-white/70">Medali Emas</div>
              </div>
              <div>
                <div className="text-3xl font-black tabular-nums text-slate-200">
                  {data.medals.silver}
                </div>
                <div className="text-xs text-white/70">Medali Perak</div>
              </div>
              <div>
                <div className="text-3xl font-black tabular-nums text-orange-300">
                  {data.medals.bronze}
                </div>
                <div className="text-xs text-white/70">Medali Perunggu</div>
              </div>
              <div>
                <div className="text-3xl font-black tabular-nums text-sky-300">
                  {data.medals.hm}
                </div>
                <div className="text-xs text-white/70">Honorable Mention</div>
              </div>
            </div>
          </div>
          <p className="text-xs text-white/60">
            Ditambah {data.medals.participation} partisipasi lomba terverifikasi (Lomba Merah tidak
            dihitung ke poin).
          </p>
        </div>
      );

    case 3:
      return (
        <div className="space-y-6">
          <div className={`flex items-center gap-2 text-sm font-semibold ${accentText}`}>
            <BarChart3 className="h-4 w-4" />
            Budaya Belajar Kolektif {RECAP_YEAR}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-5">
            <div>
              <div className="text-3xl sm:text-5xl font-black tabular-nums">
                {data.totalHours.toLocaleString('id-ID')}
              </div>
              <div className="text-xs text-white/65 mt-1">Total jam belajar</div>
            </div>
            <div>
              <div className="text-3xl sm:text-5xl font-black tabular-nums text-emerald-300">
                {data.totalSessions.toLocaleString('id-ID')}
              </div>
              <div className="text-xs text-white/65 mt-1">Sesi guidance</div>
            </div>
            <div>
              <div className="text-3xl sm:text-5xl font-black tabular-nums text-sky-300">
                {data.totalQuestions.toLocaleString('id-ID')}
              </div>
              <div className="text-xs text-white/65 mt-1">Soal dikerjakan</div>
            </div>
            <div>
              <div className="text-3xl sm:text-5xl font-black tabular-nums text-amber-300">
                {data.totalPages.toLocaleString('id-ID')}
              </div>
              <div className="text-xs text-white/65 mt-1">Hal. ringkasan</div>
            </div>
          </div>

          <div className="pt-3">
            <div className="flex items-center justify-between text-xs text-white/60 mb-2">
              <span>Aktivitas bulanan (Guidance + Registrasi Lomba)</span>
              {data.busiestMonth && (
                <span>
                  Puncak: <strong className={accentText}>{data.busiestMonth.fullLabel}</strong>
                </span>
              )}
            </div>
            <div className="flex items-end gap-1.5 h-32 pt-3">
              {data.monthly.map((m) => {
                const val = m.sessions + m.registrations;
                const heightPct = val > 0 ? Math.max(10, Math.round((val / maxMonthVal) * 100)) : 4;
                return (
                  <div key={m.monthIndex} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                    <div
                      className={`w-full rounded-t-md ${val > 0 ? barColor : 'bg-white/15'}`}
                      style={{ height: `${heightPct}%` }}
                      title={`${m.fullLabel}: ${m.sessions} sesi, ${m.registrations} registrasi`}
                    />
                    <span className="text-[10px] text-white/60">{m.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      );

    case 4:
      return (
        <div className="space-y-6">
          <div className={`text-sm font-semibold ${accentText}`}>
            Top 5 Bidang OSN Paling Bersinar
          </div>
          {data.topFields.length === 0 ? (
            <p className="text-sm text-white/70">Belum ada data bidang pada periode {RECAP_YEAR}.</p>
          ) : (
            <div className="space-y-4">
              {data.topFields.map((f, idx) => {
                const metric = f.points || f.hours || f.registrations;
                const pct = Math.max(12, Math.round((metric / maxFieldPoints) * 100));
                return (
                  <div key={f.field} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <div className="flex items-baseline gap-2.5 min-w-0">
                        <span className={`text-xl font-black tabular-nums ${accentText}`}>
                          0{idx + 1}
                        </span>
                        <span className="text-lg font-bold text-white truncate">{f.field}</span>
                      </div>
                      <span className="text-xs text-white/75 tabular-nums shrink-0">
                        {f.points} pts · {f.medals} medali · {f.hours} jam
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-white/15 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${barColor}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );

    case 5:
      return (
        <div className="space-y-6">
          <div className={`text-sm font-semibold ${accentText}`}>Hall of Fame {RECAP_YEAR}</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-3">
              <div className="text-xs font-semibold text-amber-300">
                Top 5 Poin Prestasi Resmi
              </div>
              {data.topAchievers.length === 0 ? (
                <p className="text-sm text-white/65">Belum ada peraih poin resmi di {RECAP_YEAR}.</p>
              ) : (
                <div className="space-y-2.5">
                  {data.topAchievers.map((s, idx) => (
                    <div
                      key={s.studentId}
                      className="flex items-center justify-between gap-3 border-b border-white/10 pb-2"
                    >
                      <div className="flex items-baseline gap-2.5 min-w-0">
                        <span className="text-sm font-black text-amber-300 tabular-nums shrink-0">
                          #{idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">{s.name}</div>
                          <div className="text-[11px] text-white/60">
                            {s.grade} · {s.osnField}
                          </div>
                        </div>
                      </div>
                      <span className="text-sm font-black tabular-nums text-amber-300 shrink-0">
                        {s.points} pts
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="text-xs font-semibold text-emerald-300">
                Top 5 Paling Rajin Guidance
              </div>
              {data.topLearners.length === 0 ? (
                <p className="text-sm text-white/65">Belum ada sesi guidance tercatat di {RECAP_YEAR}.</p>
              ) : (
                <div className="space-y-2.5">
                  {data.topLearners.map((s, idx) => (
                    <div
                      key={s.studentId}
                      className="flex items-center justify-between gap-3 border-b border-white/10 pb-2"
                    >
                      <div className="flex items-baseline gap-2.5 min-w-0">
                        <span className="text-sm font-black text-emerald-300 tabular-nums shrink-0">
                          #{idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">{s.name}</div>
                          <div className="text-[11px] text-white/60">
                            {s.sessions} sesi · {s.questions} soal
                          </div>
                        </div>
                      </div>
                      <span className="text-sm font-black tabular-nums text-emerald-300 shrink-0">
                        {s.hours} jam
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      );

    case 6:
      return (
        <div className="space-y-6">
          <div className={`flex items-center gap-2 text-sm font-semibold ${accentText}`}>
            <CalendarDays className="h-4 w-4" />
            Kompetisi Paling Diminati {RECAP_YEAR}
          </div>
          {data.topCompetitions.length === 0 ? (
            <p className="text-sm text-white/70">Belum ada data pendaftaran lomba di {RECAP_YEAR}.</p>
          ) : (
            <div className="space-y-3">
              {data.topCompetitions.map((c, idx) => (
                <div
                  key={c.competitionId}
                  className="flex items-center justify-between gap-4 rounded-xl bg-white/8 border border-white/10 px-4 py-3"
                >
                  <div className="flex items-baseline gap-3 min-w-0">
                    <span className={`text-xl font-black tabular-nums shrink-0 ${accentText}`}>
                      0{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm sm:text-base font-bold text-white leading-snug break-words">
                        {c.title}
                      </div>
                      <div className="text-xs text-white/65">
                        Kategori {curationLabel(c.curationColor)} · {c.approved} disetujui
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xl font-black tabular-nums text-white">
                      {c.registrations}
                    </div>
                    <div className="text-[11px] text-white/60">pendaftar</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      );

    case 7:
    default:
      return (
        <div className="flex flex-col lg:flex-row items-center justify-center gap-8">
          <RecapShareCard data={data} cardRef={shareCardRef} />
          <div className="space-y-4 text-center lg:text-left max-w-sm">
            <h3 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Siap melangkah ke 2027!
            </h3>
            <p className="text-sm text-white/75 leading-relaxed">
              Unduh poster ringkasan tahunan {RECAP_YEAR} untuk dibagikan ke tim pembina, orang tua,
              atau rapat evaluasi sekolah.
            </p>
            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2.5 pt-2">
              <Button
                onClick={onDownloadPng}
                disabled={downloadingPng}
                className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4 mr-2" />
                {downloadingPng ? 'Menyiapkan...' : 'Unduh Kartu PNG'}
              </Button>
              <Button
                variant="outline"
                onClick={onSwitchToSummary}
                className="border-white/25 bg-white/10 text-white hover:bg-white/20 whitespace-nowrap shrink-0"
              >
                <LayoutGrid className="h-4 w-4 mr-2" />
                Detail Lengkap
              </Button>
            </div>
          </div>
        </div>
      );
  }
}

/* ============================================================================
 * SUMMARY MODE DETAILS (CLEAN SAAS PRINTABLE VIEW)
 * ========================================================================== */

function PersonalSummaryDetails({ data }: { data: PersonalRecap2026 }) {
  const maxMonthVal = Math.max(1, ...data.monthly.map((m) => m.hours || m.sessions));

  return (
    <div className="space-y-5">
      <div className="rounded-xl border bg-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold">Ringkasan Aktivitas {RECAP_YEAR}</h2>
          <span className="text-xs text-muted-foreground tabular-nums">
            {data.activeDays} hari aktif
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <div className="text-xs text-muted-foreground">Jam Belajar</div>
            <div className="text-2xl font-bold tabular-nums">{data.totalHours}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Sesi Guidance</div>
            <div className="text-2xl font-bold tabular-nums">{data.totalSessions}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Jumlah Soal</div>
            <div className="text-2xl font-bold tabular-nums">
              {data.totalQuestions.toLocaleString('id-ID')}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Hal. Ringkasan</div>
            <div className="text-2xl font-bold tabular-nums">{data.totalPages}</div>
          </div>
        </div>

        <div className="pt-3 border-t">
          <div className="text-xs text-muted-foreground mb-2">Aktivitas Belajar per Bulan</div>
          <div className="flex items-end gap-1.5 h-24">
            {data.monthly.map((m) => {
              const val = m.hours || m.sessions;
              const pct = val > 0 ? Math.max(10, Math.round((val / maxMonthVal) * 100)) : 4;
              return (
                <div key={m.monthIndex} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                  <div
                    className={`w-full rounded-t ${val > 0 ? 'bg-emerald-600' : 'bg-muted'}`}
                    style={{ height: `${pct}%` }}
                  />
                  <span className="text-[10px] text-muted-foreground">{m.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="rounded-xl border bg-card p-5 space-y-3">
        <h2 className="text-base font-bold">Prestasi &amp; Lomba {RECAP_YEAR}</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm">
          <div>
            <div className="text-xs text-muted-foreground">Poin Resmi</div>
            <div className="text-xl font-bold tabular-nums">{data.totalPoints} pts</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Peringkat Leaderboard</div>
            <div className="text-xl font-bold tabular-nums">
              {data.leaderboardRank ? `#${data.leaderboardRank}` : '-'}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Streak Terpanjang</div>
            <div className="text-xl font-bold tabular-nums">{data.longestStreak} hari</div>
          </div>
        </div>
        <div className="text-xs text-muted-foreground pt-2 border-t tabular-nums">
          Medali Resmi: {data.medals.gold} Emas · {data.medals.silver} Perak · {data.medals.bronze}{' '}
          Perunggu · {data.medals.hm} HM · {data.medals.participation} Partisipasi · {data.cvCount}{' '}
          Prestasi CV Mandiri
        </div>
        {data.topAwards.length > 0 && (
          <div className="divide-y pt-2">
            {data.topAwards.map((aw, idx) => (
              <div key={`${aw.title}-${idx}`} className="py-2.5 flex items-baseline justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium break-words">{aw.title}</div>
                  <div className="text-xs text-muted-foreground">
                    {aw.medalLabel} · {aw.subtitle}
                  </div>
                </div>
                <span className="text-xs font-semibold tabular-nums shrink-0 text-emerald-700">
                  {aw.points > 0 ? `+${aw.points} pts` : 'CV'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function OrganizationSummaryDetails({ data }: { data: OrganizationRecap2026 }) {
  return (
    <div className="space-y-5">
      <div className="rounded-xl border bg-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold">Ringkasan Eksekutif {RECAP_YEAR}</h2>
          <span className="text-xs text-muted-foreground">{data.scopeLabel}</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <div className="text-xs text-muted-foreground">Siswa Tercatat</div>
            <div className="text-2xl font-bold tabular-nums">{data.totalStudents}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Lomba Disetujui</div>
            <div className="text-2xl font-bold tabular-nums">{data.approvedRegistrations}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Total Medali/HM</div>
            <div className="text-2xl font-bold tabular-nums">{data.totalMedalsWon}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Jam Belajar</div>
            <div className="text-2xl font-bold tabular-nums">
              {data.totalHours.toLocaleString('id-ID')}
            </div>
          </div>
        </div>

        <div className="text-xs text-muted-foreground pt-3 border-t tabular-nums">
          Medali: {data.medals.gold} Emas · {data.medals.silver} Perak · {data.medals.bronze}{' '}
          Perunggu · {data.medals.hm} HM · {data.medals.participation} Partisipasi ·{' '}
          {data.totalQuestions.toLocaleString('id-ID')} soal latihan · {data.totalPages} halaman
          ringkasan · {data.totalCvAchievements} prestasi CV mandiri.
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-xl border bg-card p-5 space-y-3">
          <h3 className="text-sm font-bold">Top 5 Poin Prestasi</h3>
          {data.topAchievers.length === 0 ? (
            <p className="text-xs text-muted-foreground">Belum ada data poin di {RECAP_YEAR}.</p>
          ) : (
            <div className="divide-y">
              {data.topAchievers.map((s, idx) => (
                <div key={s.studentId} className="py-2 flex items-center justify-between gap-2 text-sm">
                  <div className="min-w-0 truncate">
                    <span className="font-semibold tabular-nums text-muted-foreground mr-2">
                      #{idx + 1}
                    </span>
                    <span className="font-medium">{s.name}</span>
                  </div>
                  <span className="font-bold tabular-nums shrink-0">{s.points} pts</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border bg-card p-5 space-y-3">
          <h3 className="text-sm font-bold">Top 5 Jam Belajar Guidance</h3>
          {data.topLearners.length === 0 ? (
            <p className="text-xs text-muted-foreground">Belum ada data guidance di {RECAP_YEAR}.</p>
          ) : (
            <div className="divide-y">
              {data.topLearners.map((s, idx) => (
                <div key={s.studentId} className="py-2 flex items-center justify-between gap-2 text-sm">
                  <div className="min-w-0 truncate">
                    <span className="font-semibold tabular-nums text-muted-foreground mr-2">
                      #{idx + 1}
                    </span>
                    <span className="font-medium">{s.name}</span>
                  </div>
                  <span className="font-bold tabular-nums shrink-0">{s.hours} jam</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-xl border bg-card p-5 space-y-3">
        <h3 className="text-sm font-bold">Top 5 Kompetisi Paling Diminati</h3>
        {data.topCompetitions.length === 0 ? (
          <p className="text-xs text-muted-foreground">Belum ada pendaftaran lomba di {RECAP_YEAR}.</p>
        ) : (
          <div className="divide-y">
            {data.topCompetitions.map((c, idx) => (
              <div key={c.competitionId} className="py-2 flex items-baseline justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <span className="font-semibold tabular-nums text-muted-foreground mr-2">
                    {idx + 1}.
                  </span>
                  <span className="font-medium break-words">{c.title}</span>
                  <span className="text-xs text-muted-foreground ml-2">
                    ({curationLabel(c.curationColor)})
                  </span>
                </div>
                <span className="text-xs font-semibold tabular-nums shrink-0">
                  {c.registrations} pendaftar
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
