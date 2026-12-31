import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  Achievement,
  Competition,
  CurationColor,
  GuidanceLog,
  MedalType,
  Mood,
  Registration,
  RegistrationStatus,
  Student,
  StudentCvAchievement,
} from '../types';
import { UserRole } from '../types/auth';
import { getFriendlyDisplayName } from '../lib/utils';
import { getAllStudents, getStudentProfile } from './studentService';
import {
  getAllArchivedCompetitions,
  getAllCompetitions,
  getAllRegistrations,
  getAwardedRegistrations,
  getStudentRegistrations,
} from './competitionService';
import { calculateAchievementPoints, getStudentAchievements } from './achievementService';
import { getAllStudentCvAchievements, getStudentCvAchievements } from './cvAchievementService';
import { getStudentGuidanceLogs } from './guidanceService';

export const RECAP_YEAR = 2026;
const YEAR_START_MS = new Date(RECAP_YEAR, 0, 1, 0, 0, 0, 0).getTime();
const YEAR_END_MS = new Date(RECAP_YEAR, 11, 31, 23, 59, 59, 999).getTime();

export const MONTH_LABELS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

export const MONTH_LABELS_FULL = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

const DAY_LABELS_FULL = [
  'Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu',
];

export type RecapAudienceScope = 'ALL' | 'SOS' | 'STUDENT';

export interface MonthlyBucket {
  monthIndex: number; // 0..11
  label: string;
  fullLabel: string;
  sessions: number;
  hours: number;
  questions: number;
  pages: number;
  registrations: number;
}

export interface MedalBreakdown {
  gold: number;
  silver: number;
  bronze: number;
  hm: number;
  participation: number;
}

export interface CurationBreakdown {
  gold: number;
  green: number;
  yellow: number;
  orange: number;
  red: number;
}

export interface MoodBreakdown {
  GREAT: number;
  GOOD: number;
  BAD: number;
  TERRIBLE: number;
}

export interface RecapHighlightAward {
  title: string;
  subtitle: string;
  medalLabel: string;
  points: number;
  source: 'SOS' | 'CV';
}

export interface RecapPersona {
  title: string;
  tagline: string;
  reason: string;
}

export interface PersonalRecap2026 {
  kind: 'PERSONAL';
  viewerRole: 'STUDENT' | 'PARENT';
  year: number;
  studentId: string;
  studentName: string;
  parentName?: string;
  grade: string;
  osnField: string;
  studentTrackLabel: string;
  totalHours: number;
  totalSessions: number;
  activeDays: number;
  avgHoursPerSession: number;
  totalQuestions: number;
  totalPages: number;
  topTopic: string | null;
  topTopics: Array<{ name: string; sessions: number }>;
  longestStreak: number;
  peakMonth: { fullLabel: string; sessions: number; hours: number } | null;
  favoriteWeekday: { name: string; sessions: number } | null;
  moodBreakdown: MoodBreakdown;
  dominantMood: { key: keyof MoodBreakdown; label: string; percentage: number } | null;
  monthly: MonthlyBucket[];
  totalRegistrations: number;
  approvedRegistrations: number;
  totalPoints: number;
  medals: MedalBreakdown;
  totalMedalsWon: number;
  cvCount: number;
  topAwards: RecapHighlightAward[];
  leaderboardRank: number | null;
  leaderboardTotal: number;
  topPercentile: number | null;
  persona: RecapPersona;
  hasAnyActivity: boolean;
}

export interface AdminTopStudent {
  studentId: string;
  name: string;
  grade: string;
  osnField: string;
  points: number;
  medals: MedalBreakdown;
  totalMedals: number;
}

export interface AdminTopLearner {
  studentId: string;
  name: string;
  grade: string;
  osnField: string;
  hours: number;
  sessions: number;
  questions: number;
}

export interface AdminFieldStat {
  field: string;
  points: number;
  registrations: number;
  medals: number;
  hours: number;
}

export interface AdminTopCompetition {
  competitionId: string;
  title: string;
  registrations: number;
  approved: number;
  curationColor?: CurationColor;
}

export interface OrganizationRecap2026 {
  kind: 'ORGANIZATION';
  year: number;
  scope: RecapAudienceScope;
  scopeLabel: string;
  totalStudents: number;
  activeGuidanceStudents: number;
  totalCompetitions: number;
  totalRegistrations: number;
  approvedRegistrations: number;
  approvalRate: number;
  curationBreakdown: CurationBreakdown;
  totalPoints: number;
  medals: MedalBreakdown;
  totalMedalsWon: number;
  totalCvAchievements: number;
  totalHours: number;
  totalSessions: number;
  totalQuestions: number;
  totalPages: number;
  monthly: MonthlyBucket[];
  busiestMonth: { fullLabel: string; activityCount: number; hours: number; registrations: number } | null;
  topFields: AdminFieldStat[];
  topAchievers: AdminTopStudent[];
  topLearners: AdminTopLearner[];
  topCompetitions: AdminTopCompetition[];
  persona: RecapPersona;
  hasAnyActivity: boolean;
}

export type Recap2026Data = PersonalRecap2026 | OrganizationRecap2026;

function isInRecapYear(ts: unknown): boolean {
  if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) return false;
  return ts >= YEAR_START_MS && ts <= YEAR_END_MS;
}

function getDateKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function createEmptyMonthly(): MonthlyBucket[] {
  return MONTH_LABELS_SHORT.map((label, idx) => ({
    monthIndex: idx,
    label,
    fullLabel: MONTH_LABELS_FULL[idx],
    sessions: 0,
    hours: 0,
    questions: 0,
    pages: 0,
    registrations: 0,
  }));
}

function emptyMedals(): MedalBreakdown {
  return { gold: 0, silver: 0, bronze: 0, hm: 0, participation: 0 };
}

function medalToLabel(medal: MedalType): string {
  switch (medal) {
    case MedalType.GOLD:
      return 'Medali Emas';
    case MedalType.SILVER:
      return 'Medali Perak';
    case MedalType.BRONZE:
      return 'Medali Perunggu';
    case MedalType.FINALS:
      return 'Honorable Mention';
    case MedalType.PARTICIPANT:
      return 'Partisipasi';
    default:
      return 'Peserta';
  }
}

function medalRankValue(medal: MedalType): number {
  switch (medal) {
    case MedalType.GOLD:
      return 5;
    case MedalType.SILVER:
      return 4;
    case MedalType.BRONZE:
      return 3;
    case MedalType.FINALS:
      return 2;
    default:
      return 1;
  }
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function calculateLongestStreak(timestamps: number[]): number {
  if (timestamps.length === 0) return 0;
  const uniqueDays = Array.from(new Set(timestamps.map(getDateKey))).sort();
  if (uniqueDays.length === 0) return 0;

  let longest = 1;
  let current = 1;
  for (let i = 1; i < uniqueDays.length; i++) {
    const prev = new Date(`${uniqueDays[i - 1]}T00:00:00`).getTime();
    const curr = new Date(`${uniqueDays[i]}T00:00:00`).getTime();
    const diffDays = Math.round((curr - prev) / (24 * 60 * 60 * 1000));
    if (diffDays === 1) {
      current += 1;
      if (current > longest) longest = current;
    } else if (diffDays > 1) {
      current = 1;
    }
  }
  return longest;
}

function normalizeTopicLabel(raw?: string): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned || cleaned === '-') return null;
  return cleaned.length > 44 ? `${cleaned.slice(0, 41)}...` : cleaned;
}

function getMoodLabel(key: keyof MoodBreakdown): string {
  switch (key) {
    case 'GREAT':
      return 'Sangat Bersemangat';
    case 'GOOD':
      return 'Stabil & Positif';
    case 'BAD':
      return 'Menantang';
    case 'TERRIBLE':
      return 'Butuh Istirahat';
  }
}

function derivePersonalPersona(params: {
  totalHours: number;
  totalQuestions: number;
  totalPages: number;
  longestStreak: number;
  totalPoints: number;
  totalMedalsWon: number;
  approvedRegistrations: number;
  totalSessions: number;
  viewerRole: 'STUDENT' | 'PARENT';
}): RecapPersona {
  const {
    totalHours,
    totalQuestions,
    totalPages,
    longestStreak,
    totalPoints,
    totalMedalsWon,
    approvedRegistrations,
    totalSessions,
    viewerRole,
  } = params;

  const subject = viewerRole === 'PARENT' ? 'Ananda' : 'Kamu';
  const poss = viewerRole === 'PARENT' ? 'Ananda' : 'kamu';

  if (totalMedalsWon >= 3 || totalPoints >= 180) {
    return {
      title: 'The Medal Hunter',
      tagline: 'Panggung kompetisi adalah habitat alami.',
      reason: `${totalMedalsWon} pencapaian medali/finalis dan ${totalPoints} poin resmi berhasil diraih sepanjang 2026.`,
    };
  }
  if (totalQuestions >= 400) {
    return {
      title: 'The Problem Crusher',
      tagline: 'Setiap soal sulit hanya tinggal menunggu waktu.',
      reason: `${totalQuestions.toLocaleString('id-ID')} soal latihan telah dituntaskan ${poss} selama 2026.`,
    };
  }
  if (longestStreak >= 7) {
    return {
      title: 'The Unstoppable Streak',
      tagline: 'Disiplin harian yang jarang goyah.',
      reason: `${subject} menjaga ritme belajar hingga ${longestStreak} hari berturut-turut tanpa putus.`,
    };
  }
  if (totalHours >= 60) {
    return {
      title: 'The Marathon Scholar',
      tagline: 'Daya tahan tinggi untuk perjalanan panjang.',
      reason: `Total ${round1(totalHours).toLocaleString('id-ID')} jam belajar tercatat rapi dalam ${totalSessions} sesi guidance.`,
    };
  }
  if (totalPages >= 40) {
    return {
      title: 'The Concept Architect',
      tagline: 'Membangun pemahaman dari fondasi paling rapi.',
      reason: `${totalPages.toLocaleString('id-ID')} halaman ringkasan telah disusun sepanjang 2026.`,
    };
  }
  if (approvedRegistrations >= 2) {
    return {
      title: 'The Fearless Challenger',
      tagline: 'Berani turun gelanggang untuk mengasah nyali.',
      reason: `${approvedRegistrations} kompetisi diikuti secara aktif oleh ${poss} sepanjang 2026.`,
    };
  }
  if (totalSessions > 0 || approvedRegistrations > 0) {
    return {
      title: 'The Rising Explorer',
      tagline: 'Setiap langkah kecil adalah awal dari lompatan besar.',
      reason: `Jejak awal 2026 sudah terbentuk. Mari buat 2027 jauh lebih bersinar!`,
    };
  }
  return {
    title: 'Fresh Canvas 2026',
    tagline: 'Panggung 2027 sudah menanti cerita terbaik.',
    reason: 'Belum ada aktivitas lomba atau guidance yang tercatat sepanjang 2026.',
  };
}

function deriveOrgPersona(params: {
  totalMedalsWon: number;
  totalHours: number;
  totalRegistrations: number;
  approvalRate: number;
}): RecapPersona {
  if (params.totalMedalsWon >= 10) {
    return {
      title: 'Golden Generation 2026',
      tagline: 'Kolektif berprestasi dengan panen medali sepanjang tahun.',
      reason: `${params.totalMedalsWon} medali dan finalis diraih dari ${params.totalRegistrations} partisipasi lomba.`,
    };
  }
  if (params.totalHours >= 300) {
    return {
      title: 'Relentless Builders',
      tagline: 'Ratusan jam pembinaan yang membentuk karakter juara.',
      reason: `${round1(params.totalHours).toLocaleString('id-ID')} jam belajar kolektif tercatat dalam log guidance 2026.`,
    };
  }
  return {
    title: 'Momentum Squad 2026',
    tagline: 'Fondasi kuat yang siap melesat tinggi di 2027.',
    reason: `${params.totalRegistrations} pendaftaran lomba dengan tingkat persetujuan ${params.approvalRate}%.`,
  };
}

function compareLeaderboardEntries(
  a: { points: number; medals: MedalBreakdown },
  b: { points: number; medals: MedalBreakdown }
): number {
  if (b.points !== a.points) return b.points - a.points;
  if (b.medals.gold !== a.medals.gold) return b.medals.gold - a.medals.gold;
  if (b.medals.silver !== a.medals.silver) return b.medals.silver - a.medals.silver;
  if (b.medals.bronze !== a.medals.bronze) return b.medals.bronze - a.medals.bronze;
  if (b.medals.hm !== a.medals.hm) return b.medals.hm - a.medals.hm;
  return b.medals.participation - a.medals.participation;
}

function isRegistrationInYear(reg: Registration, comp?: Competition): boolean {
  if (isInRecapYear(reg.createdAt) || isInRecapYear(reg.updatedAt)) return true;
  if (comp && isInRecapYear(comp.registrationDeadline)) return true;
  return false;
}

function buildCompetitionsMap(
  active: Competition[],
  archived: Competition[]
): Map<string, Competition> {
  const map = new Map<string, Competition>();
  archived.forEach((c) => map.set(c.id, c));
  active.forEach((c) => map.set(c.id, c));
  return map;
}

function accumulateMedal(target: MedalBreakdown, medal: MedalType): void {
  if (medal === MedalType.GOLD) target.gold += 1;
  else if (medal === MedalType.SILVER) target.silver += 1;
  else if (medal === MedalType.BRONZE) target.bronze += 1;
  else if (medal === MedalType.FINALS) target.hm += 1;
  else if (medal === MedalType.PARTICIPANT) target.participation += 1;
}

export async function loadPersonalRecap2026(params: {
  studentId: string;
  viewerRole: 'STUDENT' | 'PARENT';
  fallbackStudentName?: string;
  parentName?: string;
}): Promise<PersonalRecap2026> {
  const { studentId, viewerRole, fallbackStudentName, parentName } = params;

  const [
    studentProfile,
    allStudents,
    activeComps,
    archivedComps,
    myRegs,
    awardedRegs,
    guidanceLogs,
    cvAchievements,
    achievements,
  ] = await Promise.all([
    getStudentProfile(studentId).catch(() => null),
    getAllStudents().catch(() => [] as Student[]),
    getAllCompetitions().catch(() => [] as Competition[]),
    getAllArchivedCompetitions().catch(() => [] as Competition[]),
    getStudentRegistrations(studentId).catch(() => [] as Registration[]),
    getAwardedRegistrations().catch(() => [] as Registration[]),
    getStudentGuidanceLogs(studentId).catch(() => [] as GuidanceLog[]),
    getStudentCvAchievements(studentId).catch(() => [] as StudentCvAchievement[]),
    getStudentAchievements(studentId).catch(() => [] as Achievement[]),
  ]);

  const compsMap = buildCompetitionsMap(activeComps, archivedComps);
  const monthly = createEmptyMonthly();

  // Filter Guidance Logs to 2026
  const logs2026 = guidanceLogs.filter((l) => isInRecapYear(l.date || l.createdAt));

  let totalHours = 0;
  let totalQuestions = 0;
  let totalPages = 0;
  const topicCounts = new Map<string, number>();
  const weekdayCounts = new Array<number>(7).fill(0);
  const moodBreakdown: MoodBreakdown = { GREAT: 0, GOOD: 0, BAD: 0, TERRIBLE: 0 };
  const logTimestamps: number[] = [];

  logs2026.forEach((log) => {
    const ts = Number(log.date || log.createdAt || 0);
    if (!ts) return;
    logTimestamps.push(ts);
    const d = new Date(ts);
    const m = d.getMonth();
    const hours = Number(log.studyHours || 0);
    const questions = Number(log.questionsCompleted || 0);
    const pages = Number(log.summaryPages || 0);

    totalHours += hours;
    totalQuestions += questions;
    totalPages += pages;

    if (monthly[m]) {
      monthly[m].sessions += 1;
      monthly[m].hours = round1(monthly[m].hours + hours);
      monthly[m].questions += questions;
      monthly[m].pages += pages;
    }

    weekdayCounts[d.getDay()] += 1;

    const topic = normalizeTopicLabel(log.academicSubject);
    if (topic) {
      topicCounts.set(topic, (topicCounts.get(topic) || 0) + 1);
    }

    const moodVal = String(log.mood || '').toUpperCase();
    if (moodVal === Mood.GREAT) moodBreakdown.GREAT += 1;
    else if (moodVal === Mood.GOOD) moodBreakdown.GOOD += 1;
    else if (moodVal === Mood.BAD) moodBreakdown.BAD += 1;
    else if (moodVal === Mood.TERRIBLE) moodBreakdown.TERRIBLE += 1;
  });

  const activeDays = new Set(logTimestamps.map(getDateKey)).size;
  const totalSessions = logs2026.length;
  const avgHoursPerSession = totalSessions > 0 ? round1(totalHours / totalSessions) : 0;
  const longestStreak = calculateLongestStreak(logTimestamps);

  const topTopics = Array.from(topicCounts.entries())
    .map(([name, sessions]) => ({ name, sessions }))
    .sort((a, b) => b.sessions - a.sessions)
    .slice(0, 3);

  const topTopic = topTopics[0]?.name || null;

  const peakMonthBucket = [...monthly]
    .filter((m) => m.sessions > 0)
    .sort((a, b) => b.hours - a.hours || b.sessions - a.sessions)[0];

  const peakMonth = peakMonthBucket
    ? {
        fullLabel: peakMonthBucket.fullLabel,
        sessions: peakMonthBucket.sessions,
        hours: round1(peakMonthBucket.hours),
      }
    : null;

  const maxWeekdayCount = Math.max(...weekdayCounts);
  const favoriteWeekday =
    maxWeekdayCount > 0
      ? {
          name: DAY_LABELS_FULL[weekdayCounts.indexOf(maxWeekdayCount)],
          sessions: maxWeekdayCount,
        }
      : null;

  const totalMoodEntries =
    moodBreakdown.GREAT + moodBreakdown.GOOD + moodBreakdown.BAD + moodBreakdown.TERRIBLE;
  let dominantMood: PersonalRecap2026['dominantMood'] = null;
  if (totalMoodEntries > 0) {
    const entries = (Object.keys(moodBreakdown) as Array<keyof MoodBreakdown>).map((k) => ({
      key: k,
      count: moodBreakdown[k],
    }));
    entries.sort((a, b) => b.count - a.count);
    dominantMood = {
      key: entries[0].key,
      label: getMoodLabel(entries[0].key),
      percentage: Math.round((entries[0].count / totalMoodEntries) * 100),
    };
  }

  // Filter registrations to 2026
  const regs2026 = myRegs.filter((r) => isRegistrationInYear(r, compsMap.get(r.competitionId)));
  const approvedRegs2026 = regs2026.filter((r) => r.status === RegistrationStatus.APPROVED);

  regs2026.forEach((r) => {
    const ts = Number(r.createdAt || r.updatedAt || 0);
    if (isInRecapYear(ts)) {
      const m = new Date(ts).getMonth();
      if (monthly[m]) monthly[m].registrations += 1;
    }
  });

  // Personal points & medals (exclude CurationColor.RED)
  const medals = emptyMedals();
  let totalPoints = 0;
  const awardCandidates: RecapHighlightAward[] = [];
  const countedCompIds = new Set<string>();

  regs2026.forEach((reg) => {
    if (!reg.finalResult) return;
    const comp = compsMap.get(reg.competitionId);
    if (comp?.curationColor === CurationColor.RED) return;

    countedCompIds.add(reg.competitionId);
    const pts = calculateAchievementPoints(comp?.curationColor, reg.finalResult);
    totalPoints += pts;
    accumulateMedal(medals, reg.finalResult);

    awardCandidates.push({
      title: comp?.title || reg.competitionTitle || 'Kompetisi',
      subtitle: (comp?.field || []).join(', ') || 'Olimpiade',
      medalLabel: medalToLabel(reg.finalResult),
      points: pts,
      source: 'SOS',
    });
  });

  // Also include standalone `achievements` docs in 2026 if not already counted via registration
  achievements
    .filter((a) => isInRecapYear(a.createdAt || a.updatedAt))
    .forEach((ach) => {
      if (countedCompIds.has(ach.competitionId)) return;
      const comp = compsMap.get(ach.competitionId);
      if (comp?.curationColor === CurationColor.RED) return;
      const pts = calculateAchievementPoints(comp?.curationColor, ach.medalType);
      totalPoints += pts;
      accumulateMedal(medals, ach.medalType);
      awardCandidates.push({
        title: comp?.title || 'Pencapaian Olimpiade',
        subtitle: (comp?.field || []).join(', ') || 'Olimpiade',
        medalLabel: medalToLabel(ach.medalType),
        points: pts,
        source: 'SOS',
      });
    });

  // Manual CV achievements in 2026 (shown in highlights, no Leaderboard point impact)
  const cv2026 = cvAchievements.filter((cv) => Number(cv.year) === RECAP_YEAR);
  cv2026.forEach((cv) => {
    awardCandidates.push({
      title: cv.competitionTitle,
      subtitle: `${cv.level} · ${cv.field || 'Umum'}`,
      medalLabel: cv.customAchievementLabel?.trim() || medalToLabel(cv.medalType),
      points: 0,
      source: 'CV',
    });
  });

  const labelRank = (lbl: string): number => {
    const l = lbl.toLowerCase();
    if (l.includes('emas') || l.includes('gold')) return 5;
    if (l.includes('perak') || l.includes('silver')) return 4;
    if (l.includes('perunggu') || l.includes('bronze')) return 3;
    if (l.includes('honorable') || l.includes('final')) return 2;
    return 1;
  };

  awardCandidates.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    const rankDiff = labelRank(b.medalLabel) - labelRank(a.medalLabel);
    if (rankDiff !== 0) return rankDiff;
    return a.source === 'SOS' ? -1 : 1;
  });

  const totalMedalsWon = medals.gold + medals.silver + medals.bronze + medals.hm;

  // Compute Leaderboard 2026 Rank across students
  const lbPoints = new Map<string, number>();
  const lbMedals = new Map<string, MedalBreakdown>();
  awardedRegs
    .filter((r) => isRegistrationInYear(r, compsMap.get(r.competitionId)))
    .forEach((reg) => {
      if (!reg.finalResult) return;
      const comp = compsMap.get(reg.competitionId);
      if (comp?.curationColor === CurationColor.RED) return;
      const sid = reg.studentId;
      lbPoints.set(sid, (lbPoints.get(sid) || 0) + calculateAchievementPoints(comp?.curationColor, reg.finalResult));
      if (!lbMedals.has(sid)) lbMedals.set(sid, emptyMedals());
      accumulateMedal(lbMedals.get(sid)!, reg.finalResult);
    });

  const uniqueStudentIds = new Set<string>();
  allStudents.forEach((s) => uniqueStudentIds.add(s.userId || s.id));
  lbPoints.forEach((_v, k) => uniqueStudentIds.add(k));
  uniqueStudentIds.add(studentId);

  const rankedEntries = Array.from(uniqueStudentIds)
    .map((sid) => ({
      studentId: sid,
      points: lbPoints.get(sid) || 0,
      medals: lbMedals.get(sid) || emptyMedals(),
    }))
    .sort(compareLeaderboardEntries);

  const myIndex = rankedEntries.findIndex((e) => e.studentId === studentId);
  const leaderboardTotal = rankedEntries.length;
  const leaderboardRank = myIndex >= 0 && totalPoints > 0 ? myIndex + 1 : null;
  const topPercentile =
    leaderboardRank && leaderboardTotal > 0
      ? Math.max(1, Math.ceil((leaderboardRank / leaderboardTotal) * 100))
      : null;

  const studentName = getFriendlyDisplayName(
    studentProfile?.fullName || fallbackStudentName,
    studentProfile?.semestaEmail || studentProfile?.activeEmail,
    'Siswa SOS'
  );

  const persona = derivePersonalPersona({
    totalHours,
    totalQuestions,
    totalPages,
    longestStreak,
    totalPoints,
    totalMedalsWon,
    approvedRegistrations: approvedRegs2026.length,
    totalSessions,
    viewerRole,
  });

  const hasAnyActivity =
    totalSessions > 0 || regs2026.length > 0 || totalPoints > 0 || cv2026.length > 0;

  return {
    kind: 'PERSONAL',
    viewerRole,
    year: RECAP_YEAR,
    studentId,
    studentName,
    parentName,
    grade: studentProfile?.grade || '-',
    osnField: studentProfile?.osnField || 'Olimpiade',
    studentTrackLabel: 'Semesta Olympiad Squad',
    totalHours: round1(totalHours),
    totalSessions,
    activeDays,
    avgHoursPerSession,
    totalQuestions,
    totalPages,
    topTopic,
    topTopics,
    longestStreak,
    peakMonth,
    favoriteWeekday,
    moodBreakdown,
    dominantMood,
    monthly,
    totalRegistrations: regs2026.length,
    approvedRegistrations: approvedRegs2026.length,
    totalPoints,
    medals,
    totalMedalsWon,
    cvCount: cv2026.length,
    topAwards: awardCandidates.slice(0, 4),
    leaderboardRank,
    leaderboardTotal,
    topPercentile,
    persona,
    hasAnyActivity,
  };
}

export async function loadOrganizationRecap2026(
  scope: RecapAudienceScope
): Promise<OrganizationRecap2026> {
  const [
    usersSnap,
    allStudents,
    activeComps,
    archivedComps,
    allRegs,
    allLogsSnap,
    allCv,
  ] = await Promise.all([
    getDocs(query(collection(db, 'users'))),
    getAllStudents().catch(() => [] as Student[]),
    getAllCompetitions().catch(() => [] as Competition[]),
    getAllArchivedCompetitions().catch(() => [] as Competition[]),
    getAllRegistrations().catch(() => [] as Registration[]),
    getDocs(
      query(
        collection(db, 'guidanceLogs'),
        where('date', '>=', YEAR_START_MS),
        where('date', '<=', YEAR_END_MS)
      )
    ).catch(() => null),
    getAllStudentCvAchievements().catch(() => [] as StudentCvAchievement[]),
  ]);

  const roleMap = new Map<string, string>();
  const userNameMap = new Map<string, string>();
  usersSnap.docs.forEach((d) => {
    const data = d.data() as { role?: string; name?: string; email?: string };
    roleMap.set(d.id, String(data.role || UserRole.SOS).toUpperCase());
    userNameMap.set(d.id, getFriendlyDisplayName(data.name, data.email, 'Siswa'));
  });

  const allowedRoles =
    scope === 'SOS'
      ? new Set<string>([UserRole.SOS])
      : scope === 'STUDENT'
        ? new Set<string>([UserRole.STUDENT])
        : new Set<string>([UserRole.SOS, UserRole.STUDENT]);

  const studentProfileMap = new Map<string, Student>();
  allStudents.forEach((s) => {
    const key = s.userId || s.id;
    studentProfileMap.set(key, s);
  });

  const includedStudentIds = new Set<string>();
  roleMap.forEach((role, uid) => {
    if (allowedRoles.has(role)) includedStudentIds.add(uid);
  });
  studentProfileMap.forEach((_s, uid) => {
    const r = roleMap.get(uid);
    if (!r && scope !== 'STUDENT') includedStudentIds.add(uid);
  });

  const getStudentMeta = (uid: string) => {
    const profile = studentProfileMap.get(uid);
    return {
      name: getFriendlyDisplayName(
        profile?.fullName || userNameMap.get(uid),
        profile?.semestaEmail || profile?.activeEmail,
        'Siswa'
      ),
      grade: profile?.grade || '-',
      osnField: profile?.osnField?.trim() || 'Umum',
    };
  };

  const compsMap = buildCompetitionsMap(activeComps, archivedComps);
  const allCompsList = Array.from(compsMap.values());
  const comps2026 = allCompsList.filter(
    (c) =>
      isInRecapYear(c.registrationDeadline) ||
      isInRecapYear(c.createdAt) ||
      (c.rounds || []).some((r) => isInRecapYear(r.date))
  );

  const curationBreakdown: CurationBreakdown = {
    gold: 0,
    green: 0,
    yellow: 0,
    orange: 0,
    red: 0,
  };
  comps2026.forEach((c) => {
    if (c.curationColor === CurationColor.GOLD) curationBreakdown.gold += 1;
    else if (c.curationColor === CurationColor.GREEN) curationBreakdown.green += 1;
    else if (c.curationColor === CurationColor.YELLOW) curationBreakdown.yellow += 1;
    else if (c.curationColor === CurationColor.ORANGE) curationBreakdown.orange += 1;
    else if (c.curationColor === CurationColor.RED) curationBreakdown.red += 1;
  });

  const monthly = createEmptyMonthly();
  const fieldMap = new Map<string, AdminFieldStat>();
  const ensureField = (fieldName: string): AdminFieldStat => {
    const key = fieldName.trim() || 'Umum';
    if (!fieldMap.has(key)) {
      fieldMap.set(key, { field: key, points: 0, registrations: 0, medals: 0, hours: 0 });
    }
    return fieldMap.get(key)!;
  };

  // Registrations in scope & 2026
  const regs2026 = allRegs.filter((r) => {
    if (!includedStudentIds.has(r.studentId)) return false;
    return isRegistrationInYear(r, compsMap.get(r.competitionId));
  });

  let approvedRegistrations = 0;
  let totalPoints = 0;
  const medals = emptyMedals();
  const achieverMap = new Map<string, AdminTopStudent>();
  const compCountMap = new Map<string, AdminTopCompetition>();

  regs2026.forEach((reg) => {
    const comp = compsMap.get(reg.competitionId);
    if (reg.status === RegistrationStatus.APPROVED) approvedRegistrations += 1;

    const ts = Number(reg.createdAt || reg.updatedAt || 0);
    if (isInRecapYear(ts)) {
      const m = new Date(ts).getMonth();
      if (monthly[m]) monthly[m].registrations += 1;
    }

    // Track competition popularity
    if (!compCountMap.has(reg.competitionId)) {
      compCountMap.set(reg.competitionId, {
        competitionId: reg.competitionId,
        title: comp?.title || reg.competitionTitle || 'Kompetisi',
        registrations: 0,
        approved: 0,
        curationColor: comp?.curationColor,
      });
    }
    const compStat = compCountMap.get(reg.competitionId)!;
    compStat.registrations += 1;
    if (reg.status === RegistrationStatus.APPROVED) compStat.approved += 1;

    const studentMeta = getStudentMeta(reg.studentId);
    const fieldStat = ensureField(studentMeta.osnField);
    fieldStat.registrations += 1;

    if (reg.finalResult && comp?.curationColor !== CurationColor.RED) {
      const pts = calculateAchievementPoints(comp?.curationColor, reg.finalResult);
      totalPoints += pts;
      accumulateMedal(medals, reg.finalResult);
      fieldStat.points += pts;
      if (reg.finalResult !== MedalType.PARTICIPANT) {
        fieldStat.medals += 1;
      }

      if (!achieverMap.has(reg.studentId)) {
        achieverMap.set(reg.studentId, {
          studentId: reg.studentId,
          name: studentMeta.name,
          grade: studentMeta.grade,
          osnField: studentMeta.osnField,
          points: 0,
          medals: emptyMedals(),
          totalMedals: 0,
        });
      }
      const achEntry = achieverMap.get(reg.studentId)!;
      achEntry.points += pts;
      accumulateMedal(achEntry.medals, reg.finalResult);
      achEntry.totalMedals =
        achEntry.medals.gold + achEntry.medals.silver + achEntry.medals.bronze + achEntry.medals.hm;
    }
  });

  // Guidance Logs in scope & 2026
  let totalHours = 0;
  let totalSessions = 0;
  let totalQuestions = 0;
  let totalPages = 0;
  const learnerMap = new Map<string, AdminTopLearner>();

  const logs2026: GuidanceLog[] = allLogsSnap
    ? allLogsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, any>) }) as GuidanceLog)
    : [];

  logs2026.forEach((log) => {
    if (!includedStudentIds.has(log.studentId)) return;
    const hours = Number(log.studyHours || 0);
    const questions = Number(log.questionsCompleted || 0);
    const pages = Number(log.summaryPages || 0);
    totalHours += hours;
    totalSessions += 1;
    totalQuestions += questions;
    totalPages += pages;

    const m = new Date(log.date).getMonth();
    if (monthly[m]) {
      monthly[m].sessions += 1;
      monthly[m].hours = round1(monthly[m].hours + hours);
      monthly[m].questions += questions;
      monthly[m].pages += pages;
    }

    const meta = getStudentMeta(log.studentId);
    const fieldStat = ensureField(meta.osnField);
    fieldStat.hours = round1(fieldStat.hours + hours);

    if (!learnerMap.has(log.studentId)) {
      learnerMap.set(log.studentId, {
        studentId: log.studentId,
        name: meta.name,
        grade: meta.grade,
        osnField: meta.osnField,
        hours: 0,
        sessions: 0,
        questions: 0,
      });
    }
    const learner = learnerMap.get(log.studentId)!;
    learner.hours = round1(learner.hours + hours);
    learner.sessions += 1;
    learner.questions += questions;
  });

  const totalCvAchievements = allCv.filter(
    (cv) => Number(cv.year) === RECAP_YEAR && includedStudentIds.has(cv.studentId)
  ).length;

  const totalMedalsWon = medals.gold + medals.silver + medals.bronze + medals.hm;
  const approvalRate =
    regs2026.length > 0 ? Math.round((approvedRegistrations / regs2026.length) * 100) : 0;

  const busiestBucket = [...monthly]
    .map((m) => ({
      ...m,
      activityCount: m.sessions + m.registrations,
    }))
    .filter((m) => m.activityCount > 0)
    .sort((a, b) => b.activityCount - a.activityCount)[0];

  const busiestMonth = busiestBucket
    ? {
        fullLabel: busiestBucket.fullLabel,
        activityCount: busiestBucket.activityCount,
        hours: round1(busiestBucket.hours),
        registrations: busiestBucket.registrations,
      }
    : null;

  const topFields = Array.from(fieldMap.values())
    .sort((a, b) => b.points - a.points || b.hours - a.hours || b.registrations - a.registrations)
    .slice(0, 5);

  const topAchievers = Array.from(achieverMap.values())
    .sort(compareLeaderboardEntries)
    .slice(0, 5);

  const topLearners = Array.from(learnerMap.values())
    .sort((a, b) => b.hours - a.hours || b.sessions - a.sessions || b.questions - a.questions)
    .slice(0, 5);

  const topCompetitions = Array.from(compCountMap.values())
    .sort((a, b) => b.registrations - a.registrations || b.approved - a.approved)
    .slice(0, 5);

  const scopeLabel =
    scope === 'SOS'
      ? 'Khusus Squad SOS'
      : scope === 'STUDENT'
        ? 'Khusus Siswa Reguler'
        : 'Seluruh Siswa (SOS & Reguler)';

  const persona = deriveOrgPersona({
    totalMedalsWon,
    totalHours,
    totalRegistrations: regs2026.length,
    approvalRate,
  });

  const hasAnyActivity =
    regs2026.length > 0 || totalSessions > 0 || totalMedalsWon > 0 || totalCvAchievements > 0;

  return {
    kind: 'ORGANIZATION',
    year: RECAP_YEAR,
    scope,
    scopeLabel,
    totalStudents: includedStudentIds.size,
    activeGuidanceStudents: learnerMap.size,
    totalCompetitions: comps2026.length,
    totalRegistrations: regs2026.length,
    approvedRegistrations,
    approvalRate,
    curationBreakdown,
    totalPoints,
    medals,
    totalMedalsWon,
    totalCvAchievements,
    totalHours: round1(totalHours),
    totalSessions,
    totalQuestions,
    totalPages,
    monthly,
    busiestMonth,
    topFields,
    topAchievers,
    topLearners,
    topCompetitions,
    persona,
    hasAnyActivity,
  };
}
