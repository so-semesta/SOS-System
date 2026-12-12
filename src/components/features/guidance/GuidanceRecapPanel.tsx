import React, { useEffect, useMemo, useState } from 'react';
import { getGuidanceLogsByDateRange } from '../../../services/guidanceService';
import { GuidanceLog, Student } from '../../../types';
import { UserRole } from '../../../types/auth';
import { getFriendlyDisplayName, isRawId } from '../../../lib/utils';
import { Button } from '../../ui/button';
import { Input } from '../../ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../ui/dialog';
import { toast } from 'sonner';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  Download,
  Printer,
  RefreshCw,
  Search,
} from 'lucide-react';

type RangePreset = 'TODAY' | '7D' | '30D' | 'THIS_MONTH' | 'LAST_MONTH' | 'ALL' | 'CUSTOM';
type GroupingMode = 'BY_STUDENT_TOTAL' | 'BY_STUDENT_SUBJECT';
type SortKey = 'student' | 'subject' | 'sessions' | 'hours' | 'questions' | 'pages';
type SortDir = 'asc' | 'desc';

interface GuidanceRecapPanelProps {
  students: Student[];
  userRolesMap: Map<string, string>;
  userRole: UserRole | null;
  isRoleLocked: boolean;
  roleFilter: string;
  onRoleFilterChange: (value: string) => void;
}

interface RecapRow {
  key: string;
  studentId: string;
  studentName: string;
  studentMeta: string;
  studentRole: string;
  subjectLabel: string;
  sessionsCount: number;
  studyHours: number;
  questionsCompleted: number;
  summaryPages: number;
  logs: GuidanceLog[];
}

function toLocalInputDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getPresetRange(preset: Exclude<RangePreset, 'CUSTOM'>): { start: string; end: string } {
  const now = new Date();
  const end = toLocalInputDate(now);

  if (preset === 'TODAY') {
    return { start: end, end };
  }
  if (preset === '7D') {
    const startDate = new Date(now);
    startDate.setDate(startDate.getDate() - 6);
    return { start: toLocalInputDate(startDate), end };
  }
  if (preset === '30D') {
    const startDate = new Date(now);
    startDate.setDate(startDate.getDate() - 29);
    return { start: toLocalInputDate(startDate), end };
  }
  if (preset === 'THIS_MONTH') {
    const startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    return { start: toLocalInputDate(startDate), end };
  }
  if (preset === 'LAST_MONTH') {
    const startDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const endDate = new Date(now.getFullYear(), now.getMonth(), 0);
    return { start: toLocalInputDate(startDate), end: toLocalInputDate(endDate) };
  }
  return { start: '', end: '' };
}

function parseLocalDateStartMs(dateStr: string): number | undefined {
  if (!dateStr) return undefined;
  const parsed = new Date(`${dateStr}T00:00:00`).getTime();
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseLocalDateEndMs(dateStr: string): number | undefined {
  if (!dateStr) return undefined;
  const parsed = new Date(`${dateStr}T23:59:59.999`).getTime();
  return Number.isFinite(parsed) ? parsed : undefined;
}

function formatReadableDateId(dateStr: string): string {
  if (!dateStr) return '-';
  const d = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveStudentField(profile: Student | undefined, logsForStudent: GuidanceLog[]): string {
  const rawOsn = (profile?.osnField || '').trim();
  if (rawOsn && rawOsn !== '-' && rawOsn.toLowerCase() !== 'none') {
    return rawOsn;
  }
  for (const log of logsForStudent) {
    const subj = (log.academicSubject || '').trim().toLowerCase();
    if (!subj) continue;
    if (subj.includes('geo')) return 'Geografi';
    if (subj.includes('astro')) return 'Astronomi';
    if (subj.includes('bio')) return 'Biologi';
    if (subj.includes('fis')) return 'Fisika';
    if (subj.includes('kim')) return 'Kimia';
    if (subj.includes('mat') || subj.includes('math')) return 'Matematika';
    if (subj.includes('komp') || subj.includes('info') || subj.includes('coding')) return 'Informatika';
    if (subj.includes('ekon')) return 'Ekonomi';
    if (subj.includes('bumi') || subj.includes('kebum')) return 'Kebumian';
    if (subj.includes('ipa')) return 'IPA';
    if (subj.includes('ips')) return 'IPS';
    if (subj.includes('logik')) return 'Logika';
  }
  return '-';
}

export function GuidanceRecapPanel({
  students,
  userRolesMap,
  userRole,
  isRoleLocked,
  roleFilter,
  onRoleFilterChange,
}: GuidanceRecapPanelProps) {
  const initialRange = useMemo(() => getPresetRange('30D'), []);

  const [preset, setPreset] = useState<RangePreset>('30D');
  const [startDate, setStartDate] = useState<string>(initialRange.start);
  const [endDate, setEndDate] = useState<string>(initialRange.end);
  const [groupingMode, setGroupingMode] = useState<GroupingMode>('BY_STUDENT_TOTAL');
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');
  const [selectedStudentFilter, setSelectedStudentFilter] = useState<string>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('student');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const [rangeLogs, setRangeLogs] = useState<GuidanceLog[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [detailRow, setDetailRow] = useState<RecapRow | null>(null);

  const fetchRangeLogs = async () => {
    try {
      setLoading(true);
      setLoadError(null);

      if (preset === 'ALL' || (!startDate && !endDate)) {
        const logs = await getGuidanceLogsByDateRange();
        setRangeLogs(logs);
        return;
      }

      const effectiveStart = startDate || endDate;
      const effectiveEnd = endDate || startDate;
      const startMs = parseLocalDateStartMs(effectiveStart);
      const endMs = parseLocalDateEndMs(effectiveEnd);

      if (startMs !== undefined && endMs !== undefined && startMs > endMs) {
        setRangeLogs([]);
        setLoadError('Tanggal mulai tidak boleh lebih besar dari tanggal akhir.');
        return;
      }

      const logs = await getGuidanceLogsByDateRange(startMs, endMs);
      setRangeLogs(logs);
    } catch (err: any) {
      console.error('Error loading guidance recap logs:', err);
      setLoadError(err?.message || 'Gagal memuat data rekap guidance.');
      toast.error('Gagal memuat data rekap guidance');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchRangeLogs();
  }, [preset, startDate, endDate]);

  const handleSelectPreset = (nextPreset: Exclude<RangePreset, 'CUSTOM'>) => {
    setPreset(nextPreset);
    const { start, end } = getPresetRange(nextPreset);
    setStartDate(start);
    setEndDate(end);
  };

  const handleCustomStartChange = (val: string) => {
    setPreset('CUSTOM');
    setStartDate(val);
    if (endDate && val && val > endDate) {
      setEndDate(val);
    }
  };

  const handleCustomEndChange = (val: string) => {
    setPreset('CUSTOM');
    setEndDate(val);
    if (startDate && val && val < startDate) {
      setStartDate(val);
    }
  };

  const studentLookup = useMemo(() => {
    const map = new Map<string, Student>();
    students.forEach((s) => {
      const uid = s.userId || s.id;
      if (uid) map.set(uid, s);
    });
    return map;
  }, [students]);

  const roleFilteredLogs = useMemo(() => {
    return rangeLogs.filter((log) => {
      const studentRole = userRolesMap.get(log.studentId) || UserRole.SOS;
      if (userRole === UserRole.ADMIN_SOS && studentRole !== UserRole.SOS) return false;
      if (userRole === UserRole.ADMIN_STUDENT && studentRole !== UserRole.STUDENT) return false;
      if (!isRoleLocked && roleFilter !== 'ALL') {
        if (studentRole !== roleFilter) return false;
      }
      return true;
    });
  }, [rangeLogs, userRolesMap, userRole, isRoleLocked, roleFilter]);

  const studentLogsById = useMemo(() => {
    const map = new Map<string, GuidanceLog[]>();
    roleFilteredLogs.forEach((l) => {
      if (!l.studentId) return;
      const arr = map.get(l.studentId);
      if (arr) arr.push(l);
      else map.set(l.studentId, [l]);
    });
    return map;
  }, [roleFilteredLogs]);

  const studentFieldById = useMemo(() => {
    const map = new Map<string, string>();
    studentLogsById.forEach((sLogs, sid) => {
      map.set(sid, resolveStudentField(studentLookup.get(sid), sLogs));
    });
    return map;
  }, [studentLogsById, studentLookup]);

  const availableSubjects = useMemo(() => {
    const map = new Map<string, string>();
    if (groupingMode === 'BY_STUDENT_TOTAL') {
      studentFieldById.forEach((field) => {
        const clean = field.trim();
        if (!clean || clean === '-') return;
        const key = clean.toLowerCase();
        if (!map.has(key)) map.set(key, clean);
      });
    } else {
      roleFilteredLogs.forEach((l) => {
        const clean = (l.academicSubject || '').trim();
        if (!clean) return;
        const key = clean.toLowerCase();
        if (!map.has(key)) map.set(key, clean);
      });
    }
    return Array.from(map.entries())
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'id'));
  }, [groupingMode, studentFieldById, roleFilteredLogs]);

  const availableStudents = useMemo(() => {
    const map = new Map<string, string>();
    roleFilteredLogs.forEach((l) => {
      if (!l.studentId) return;
      const profile = studentLookup.get(l.studentId);
      const name = getFriendlyDisplayName(
        profile?.fullName || l.studentName,
        undefined,
        'Siswa'
      );
      if (!map.has(l.studentId)) {
        map.set(l.studentId, name);
      }
    });
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }, [roleFilteredLogs, studentLookup]);

  useEffect(() => {
    if (subjectFilter !== 'ALL' && !availableSubjects.some((s) => s.key === subjectFilter)) {
      setSubjectFilter('ALL');
    }
  }, [availableSubjects, subjectFilter]);

  useEffect(() => {
    if (selectedStudentFilter !== 'ALL' && !availableStudents.some((s) => s.id === selectedStudentFilter)) {
      setSelectedStudentFilter('ALL');
    }
  }, [availableStudents, selectedStudentFilter]);

  const recapRows = useMemo<RecapRow[]>(() => {
    const filtered = roleFilteredLogs.filter((l) => {
      if (selectedStudentFilter !== 'ALL' && l.studentId !== selectedStudentFilter) return false;
      if (subjectFilter !== 'ALL') {
        const subjNorm =
          groupingMode === 'BY_STUDENT_TOTAL'
            ? (studentFieldById.get(l.studentId) || '-').trim().toLowerCase()
            : (l.academicSubject || '').trim().toLowerCase();
        if (subjNorm !== subjectFilter) return false;
      }
      return true;
    });

    const grouped = new Map<string, RecapRow>();

    filtered.forEach((log) => {
      const studentId = log.studentId || 'unknown';
      const profile = studentLookup.get(studentId);
      const studentRole = userRolesMap.get(studentId) || (profile as any)?.role || UserRole.SOS;
      const resolvedName = getFriendlyDisplayName(
        profile?.fullName || (log.studentName && !isRawId(log.studentName) ? log.studentName : ''),
        (profile as any)?.email,
        'Siswa'
      );
      const studentField = studentFieldById.get(studentId) || resolveStudentField(profile, [log]);

      const metaParts: string[] = [];
      if (profile?.grade && profile.grade !== 'Active' && profile.grade !== '-') {
        metaParts.push(profile.grade);
      }
      // Only include osnField in student subtitle when splitting by topic, to avoid duplicating the Mapel column
      if (groupingMode === 'BY_STUDENT_SUBJECT' && studentField !== '-') {
        metaParts.push(studentField);
      }
      if (!isRoleLocked && roleFilter === 'ALL') {
        metaParts.push(studentRole === UserRole.SOS ? 'SOS' : 'Reguler');
      }

      const rawTopic = (log.academicSubject || '').trim() || 'Lainnya';
      const groupKey =
        groupingMode === 'BY_STUDENT_SUBJECT'
          ? `${studentId}::${rawTopic.toLowerCase()}`
          : studentId;

      const hours = Number(log.studyHours) || 0;
      const questions = Number(log.questionsCompleted) || 0;
      const pages = Number(log.summaryPages) || 0;

      const existing = grouped.get(groupKey);
      if (!existing) {
        grouped.set(groupKey, {
          key: groupKey,
          studentId,
          studentName: resolvedName,
          studentMeta: metaParts.join(' · '),
          studentRole,
          subjectLabel: groupingMode === 'BY_STUDENT_TOTAL' ? studentField : rawTopic,
          sessionsCount: 1,
          studyHours: hours,
          questionsCompleted: questions,
          summaryPages: pages,
          logs: [log],
        });
      } else {
        existing.sessionsCount += 1;
        existing.studyHours += hours;
        existing.questionsCompleted += questions;
        existing.summaryPages += pages;
        existing.logs.push(log);
      }
    });

    let result = Array.from(grouped.values());

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter(
        (r) =>
          r.studentName.toLowerCase().includes(q) ||
          r.subjectLabel.toLowerCase().includes(q) ||
          r.studentMeta.toLowerCase().includes(q)
      );
    }

    result.sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1;
      if (sortKey === 'student') {
        const cmp = a.studentName.localeCompare(b.studentName, 'id');
        if (cmp !== 0) return cmp * dir;
        return b.studyHours - a.studyHours;
      }
      if (sortKey === 'subject') {
        const cmp = a.subjectLabel.localeCompare(b.subjectLabel, 'id');
        if (cmp !== 0) return cmp * dir;
        return a.studentName.localeCompare(b.studentName, 'id');
      }
      if (sortKey === 'sessions') {
        const diff = a.sessionsCount - b.sessionsCount;
        if (diff !== 0) return diff * dir;
        return a.studentName.localeCompare(b.studentName, 'id');
      }
      if (sortKey === 'hours') {
        const diff = a.studyHours - b.studyHours;
        if (diff !== 0) return diff * dir;
        return a.studentName.localeCompare(b.studentName, 'id');
      }
      if (sortKey === 'questions') {
        const diff = a.questionsCompleted - b.questionsCompleted;
        if (diff !== 0) return diff * dir;
        return a.studentName.localeCompare(b.studentName, 'id');
      }
      const diff = a.summaryPages - b.summaryPages;
      if (diff !== 0) return diff * dir;
      return a.studentName.localeCompare(b.studentName, 'id');
    });

    return result;
  }, [
    roleFilteredLogs,
    selectedStudentFilter,
    subjectFilter,
    studentLookup,
    studentFieldById,
    userRolesMap,
    isRoleLocked,
    roleFilter,
    groupingMode,
    search,
    sortKey,
    sortDir,
  ]);

  const totals = useMemo(() => {
    const distinctStudents = new Set<string>();
    let sessions = 0;
    let hours = 0;
    let questions = 0;
    let pages = 0;
    recapRows.forEach((r) => {
      distinctStudents.add(r.studentId);
      sessions += r.sessionsCount;
      hours += r.studyHours;
      questions += r.questionsCompleted;
      pages += r.summaryPages;
    });
    return {
      students: distinctStudents.size,
      sessions,
      hours,
      questions,
      pages,
    };
  }, [recapRows]);

  const rangeLabel = useMemo(() => {
    if (preset === 'ALL' || (!startDate && !endDate)) {
      return 'Seluruh Riwayat';
    }
    if (startDate && endDate && startDate === endDate) {
      return formatReadableDateId(startDate);
    }
    return `${formatReadableDateId(startDate)} – ${formatReadableDateId(endDate)}`;
  }, [preset, startDate, endDate]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'student' || key === 'subject' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-slate-900" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-slate-900" />
    );
  };

  const handleExportRecapCsv = () => {
    if (recapRows.length === 0) {
      toast.error('Tidak ada data rekap pada rentang tanggal ini.');
      return;
    }

    const formatCell = (val: unknown) => {
      if (val === null || val === undefined) return '""';
      return `"${String(val).replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`;
    };

    const headers = ['Siswa', 'Mapel', 'Sesi Diisi', 'Jam Belajar', 'Jml Soal', 'Halaman'];
    const rows = recapRows.map((r) => [
      r.studentName,
      r.subjectLabel,
      String(r.sessionsCount),
      String(r.studyHours),
      String(r.questionsCompleted),
      String(r.summaryPages),
    ]);
    rows.push([
      'TOTAL KESELURUHAN',
      `${totals.students} siswa (${rangeLabel})`,
      String(totals.sessions),
      String(totals.hours),
      String(totals.questions),
      String(totals.pages),
    ]);

    const csvContent =
      '\uFEFF' +
      headers.map(formatCell).join(';') +
      '\n' +
      rows.map((r) => r.map(formatCell).join(';')).join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const fileTag = startDate && endDate ? `${startDate}_sd_${endDate}` : 'semua';
    link.setAttribute('href', url);
    link.setAttribute('download', `Recap_Guidance_${fileTag}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`Rekap guidance (${recapRows.length} baris) berhasil diunduh.`);
  };

  const handlePrintRecap = () => {
    if (recapRows.length === 0) {
      toast.error('Tidak ada data rekap untuk dicetak.');
      return;
    }

    const roleCaption = isRoleLocked
      ? userRole === UserRole.ADMIN_SOS
        ? 'Khusus Siswa SOS'
        : 'Khusus Siswa Reguler'
      : roleFilter === 'SOS'
      ? 'Siswa SOS'
      : roleFilter === 'STUDENT'
      ? 'Siswa Reguler'
      : 'Semua Siswa';

    const printedAt = new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

    const rowsHtml = recapRows
      .map(
        (r, i) => `
      <tr>
        <td class="num">${i + 1}</td>
        <td>
          <div class="name">${escapeHtml(r.studentName)}</div>
          ${r.studentMeta ? `<div class="sub">${escapeHtml(r.studentMeta)}</div>` : ''}
        </td>
        <td>${escapeHtml(r.subjectLabel)}</td>
        <td class="num">${r.sessionsCount}x</td>
        <td class="num">${r.studyHours}</td>
        <td class="num">${r.questionsCompleted}</td>
        <td class="num">${r.summaryPages}</td>
      </tr>`
      )
      .join('');

    const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Rekap Guidance Siswa - ${escapeHtml(rangeLabel)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 28px; font-size: 12.5px; }
    .header { border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
    .kicker { font-size: 11px; color: #475569; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 4px; }
    h1 { margin: 0; font-size: 20px; }
    .meta { text-align: right; font-size: 11.5px; color: #334155; line-height: 1.5; }
    .summary { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; margin-bottom: 16px; }
    .sum-box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; }
    .sum-label { font-size: 10.5px; color: #64748b; }
    .sum-val { font-size: 16px; font-weight: 700; margin-top: 2px; font-variant-numeric: tabular-nums; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; font-size: 11.5px; font-weight: 700; color: #1e293b; }
    td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .name { font-weight: 600; color: #0f172a; }
    .sub { font-size: 10.5px; color: #64748b; margin-top: 2px; }
    tfoot td { background: #f8fafc; font-weight: 700; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="kicker">Semesta Olympiad Squad · Rekap Jurnal Harian</div>
      <h1>Recap Guidance Siswa</h1>
    </div>
    <div class="meta">
      <div><strong>Periode:</strong> ${escapeHtml(rangeLabel)}</div>
      <div><strong>Kategori:</strong> ${escapeHtml(roleCaption)} · Dicetak ${escapeHtml(printedAt)}</div>
    </div>
  </div>
  <div class="summary">
    <div class="sum-box"><div class="sum-label">Siswa Aktif</div><div class="sum-val">${totals.students}</div></div>
    <div class="sum-box"><div class="sum-label">Total Sesi Diisi</div><div class="sum-val">${totals.sessions}x</div></div>
    <div class="sum-box"><div class="sum-label">Total Jam Belajar</div><div class="sum-val">${totals.hours} jam</div></div>
    <div class="sum-box"><div class="sum-label">Total Jml Soal</div><div class="sum-val">${totals.questions}</div></div>
    <div class="sum-box"><div class="sum-label">Total Halaman</div><div class="sum-val">${totals.pages}</div></div>
  </div>
  <table>
    <thead>
      <tr>
        <th class="num" style="width: 42px;">No</th>
        <th>Siswa</th>
        <th>Mapel</th>
        <th class="num">Sesi Diisi</th>
        <th class="num">Jam Belajar</th>
        <th class="num">Jml Soal</th>
        <th class="num">Halaman</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="3">Total Keseluruhan (${totals.students} siswa)</td>
        <td class="num">${totals.sessions}x</td>
        <td class="num">${totals.hours}</td>
        <td class="num">${totals.questions}</td>
        <td class="num">${totals.pages}</td>
      </tr>
    </tfoot>
  </table>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const docRef = iframe.contentWindow?.document;
    if (!docRef || !iframe.contentWindow) {
      document.body.removeChild(iframe);
      toast.error('Gagal menyiapkan halaman cetak.');
      return;
    }

    docRef.open();
    docRef.write(html);
    docRef.close();

    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 1500);
    }, 250);
  };

  return (
    <div className="space-y-5">
      {/* Range Picker & Controls Bar */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-card p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Quick Date Range Presets */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg w-fit">
            {(
              [
                { id: 'TODAY', label: 'Hari Ini' },
                { id: '7D', label: '7 Hari' },
                { id: '30D', label: '30 Hari' },
                { id: 'THIS_MONTH', label: 'Bulan Ini' },
                { id: 'LAST_MONTH', label: 'Bulan Lalu' },
                { id: 'ALL', label: 'Semua' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectPreset(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  preset === item.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Custom Start / End Date Inputs */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span className="whitespace-nowrap">Dari</span>
            </div>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => handleCustomStartChange(e.target.value)}
              className="h-9 w-[148px] text-xs tabular-nums"
              aria-label="Tanggal Mulai"
            />
            <span className="text-xs text-slate-400">s.d.</span>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => handleCustomEndChange(e.target.value)}
              className="h-9 w-[148px] text-xs tabular-nums"
              aria-label="Tanggal Selesai"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void fetchRangeLogs()}
              disabled={loading}
              className="h-9 px-3 whitespace-nowrap shrink-0"
              title="Muat ulang data rentang ini"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>

        {/* Secondary Filter & Export Bar */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            {/* Grouping Mode Toggle */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg">
              <button
                type="button"
                onClick={() => setGroupingMode('BY_STUDENT_TOTAL')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  groupingMode === 'BY_STUDENT_TOTAL'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                Per Siswa (Bidang)
              </button>
              <button
                type="button"
                onClick={() => setGroupingMode('BY_STUDENT_SUBJECT')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  groupingMode === 'BY_STUDENT_SUBJECT'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                Rincian Topik
              </button>
            </div>

            {!isRoleLocked && (
              <Select value={roleFilter} onValueChange={onRoleFilterChange}>
                <SelectTrigger className="h-9 w-[170px] text-xs">
                  <SelectValue placeholder="Filter Role">
                    {roleFilter === 'SOS'
                      ? 'Hanya Siswa SOS'
                      : roleFilter === 'STUDENT'
                      ? 'Hanya Siswa Reguler'
                      : 'Semua Siswa'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="SOS">Hanya Siswa SOS</SelectItem>
                  <SelectItem value="ALL">Semua Siswa</SelectItem>
                  <SelectItem value="STUDENT">Hanya Siswa Reguler</SelectItem>
                </SelectContent>
              </Select>
            )}

            <Select value={subjectFilter} onValueChange={setSubjectFilter}>
              <SelectTrigger className="h-9 w-[175px] text-xs">
                <SelectValue placeholder={groupingMode === 'BY_STUDENT_TOTAL' ? 'Semua Bidang' : 'Semua Topik'}>
                  {subjectFilter === 'ALL'
                    ? groupingMode === 'BY_STUDENT_TOTAL'
                      ? 'Semua Bidang'
                      : 'Semua Topik'
                    : availableSubjects.find((s) => s.key === subjectFilter)?.label || 'Semua Bidang'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">
                  {groupingMode === 'BY_STUDENT_TOTAL' ? 'Semua Bidang' : 'Semua Topik'}
                </SelectItem>
                {availableSubjects.map((s) => (
                  <SelectItem key={s.key} value={s.key}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={selectedStudentFilter} onValueChange={setSelectedStudentFilter}>
              <SelectTrigger className="h-9 w-[190px] text-xs">
                <SelectValue placeholder="Semua Siswa">
                  {selectedStudentFilter === 'ALL'
                    ? 'Semua Siswa'
                    : availableStudents.find((s) => s.id === selectedStudentFilter)?.name || 'Semua Siswa'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Semua Siswa</SelectItem>
                {availableStudents.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-52">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                type="search"
                placeholder="Cari siswa atau mapel..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-9 pl-8 text-xs"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportRecapCsv}
              className="h-9 px-3.5 text-xs whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 mr-1.5" />
              Ekspor CSV
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handlePrintRecap}
              className="h-9 px-3.5 text-xs whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5 mr-1.5" />
              Cetak Rekap
            </Button>
          </div>
        </div>
      </div>

      {/* Period & KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-card px-4 py-3">
          <div className="text-xs text-muted-foreground">Periode Terpilih</div>
          <div className="text-sm font-semibold text-foreground mt-1 truncate" title={rangeLabel}>
            {rangeLabel}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-card px-4 py-3">
          <div className="text-xs text-muted-foreground">Siswa · Laporan</div>
          <div className="text-lg font-bold text-foreground mt-0.5 tabular-nums">
            {totals.students} <span className="text-xs font-normal text-muted-foreground">· {totals.sessions} sesi</span>
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-card px-4 py-3">
          <div className="text-xs text-muted-foreground">Total Jam Belajar</div>
          <div className="text-lg font-bold text-foreground mt-0.5 tabular-nums">
            {totals.hours} <span className="text-xs font-normal text-muted-foreground">jam</span>
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-card px-4 py-3">
          <div className="text-xs text-muted-foreground">Total Jml Soal</div>
          <div className="text-lg font-bold text-foreground mt-0.5 tabular-nums">
            {totals.questions} <span className="text-xs font-normal text-muted-foreground">soal</span>
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-card px-4 py-3">
          <div className="text-xs text-muted-foreground">Total Halaman</div>
          <div className="text-lg font-bold text-foreground mt-0.5 tabular-nums">
            {totals.pages} <span className="text-xs font-normal text-muted-foreground">hal</span>
          </div>
        </div>
      </div>

      {/* Main Recap Table: Siswa | Mapel | Sesi Diisi | Jam Belajar | Jml Soal | Halaman */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-slate-50/70 dark:bg-slate-900/50">
              <TableHead className="w-[26%]">
                <button
                  type="button"
                  onClick={() => toggleSort('student')}
                  className="inline-flex items-center gap-1.5 font-semibold text-foreground hover:text-primary cursor-pointer"
                >
                  <span>Siswa</span>
                  {renderSortIcon('student')}
                </button>
              </TableHead>
              <TableHead className="w-[30%]">
                <button
                  type="button"
                  onClick={() => toggleSort('subject')}
                  className="inline-flex items-center gap-1.5 font-semibold text-foreground hover:text-primary cursor-pointer"
                >
                  <span>Mapel</span>
                  {renderSortIcon('subject')}
                </button>
              </TableHead>
              <TableHead className="text-right w-[11%]">
                <button
                  type="button"
                  onClick={() => toggleSort('sessions')}
                  className="inline-flex items-center justify-end gap-1.5 font-semibold text-foreground hover:text-primary w-full cursor-pointer"
                >
                  <span>Sesi Diisi</span>
                  {renderSortIcon('sessions')}
                </button>
              </TableHead>
              <TableHead className="text-right w-[11%]">
                <button
                  type="button"
                  onClick={() => toggleSort('hours')}
                  className="inline-flex items-center justify-end gap-1.5 font-semibold text-foreground hover:text-primary w-full cursor-pointer"
                >
                  <span>Jam Belajar</span>
                  {renderSortIcon('hours')}
                </button>
              </TableHead>
              <TableHead className="text-right w-[11%]">
                <button
                  type="button"
                  onClick={() => toggleSort('questions')}
                  className="inline-flex items-center justify-end gap-1.5 font-semibold text-foreground hover:text-primary w-full cursor-pointer"
                >
                  <span>Jml Soal</span>
                  {renderSortIcon('questions')}
                </button>
              </TableHead>
              <TableHead className="text-right w-[11%]">
                <button
                  type="button"
                  onClick={() => toggleSort('pages')}
                  className="inline-flex items-center justify-end gap-1.5 font-semibold text-foreground hover:text-primary w-full cursor-pointer"
                >
                  <span>Halaman</span>
                  {renderSortIcon('pages')}
                </button>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell><div className="h-4 w-40 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" /></TableCell>
                  <TableCell><div className="h-4 w-32 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" /></TableCell>
                  <TableCell className="text-right"><div className="h-4 w-10 bg-slate-100 dark:bg-slate-800 rounded animate-pulse ml-auto" /></TableCell>
                  <TableCell className="text-right"><div className="h-4 w-12 bg-slate-100 dark:bg-slate-800 rounded animate-pulse ml-auto" /></TableCell>
                  <TableCell className="text-right"><div className="h-4 w-12 bg-slate-100 dark:bg-slate-800 rounded animate-pulse ml-auto" /></TableCell>
                  <TableCell className="text-right"><div className="h-4 w-12 bg-slate-100 dark:bg-slate-800 rounded animate-pulse ml-auto" /></TableCell>
                </TableRow>
              ))
            ) : loadError ? (
              <TableRow>
                <TableCell colSpan={6} className="h-28 text-center">
                  <div className="space-y-2">
                    <p className="text-sm text-destructive">{loadError}</p>
                    <Button type="button" variant="outline" size="sm" onClick={() => void fetchRangeLogs()}>
                      Coba Lagi
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ) : recapRows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-28 text-center text-sm text-muted-foreground">
                  Belum ada catatan guidance pada rentang tanggal {rangeLabel}.
                </TableCell>
              </TableRow>
            ) : (
              <>
                {recapRows.map((row) => (
                  <TableRow
                    key={row.key}
                    onClick={() => setDetailRow(row)}
                    className="cursor-pointer hover:bg-slate-50/80 dark:hover:bg-slate-900/40 transition-colors"
                    title="Klik untuk melihat rincian catatan pada rentang ini"
                  >
                    <TableCell className="py-2.5">
                      <div className="font-medium text-foreground">{row.studentName}</div>
                      {row.studentMeta && (
                        <div className="text-xs text-muted-foreground mt-0.5">{row.studentMeta}</div>
                      )}
                    </TableCell>
                    <TableCell className="py-2.5">
                      <div className="text-sm text-foreground">{row.subjectLabel}</div>
                    </TableCell>
                    <TableCell className="py-2.5 text-right font-mono text-sm font-semibold tabular-nums text-indigo-700 dark:text-indigo-400">
                      {row.sessionsCount}x
                    </TableCell>
                    <TableCell className="py-2.5 text-right font-mono text-sm font-semibold tabular-nums">
                      {row.studyHours}
                    </TableCell>
                    <TableCell className="py-2.5 text-right font-mono text-sm font-semibold tabular-nums">
                      {row.questionsCompleted}
                    </TableCell>
                    <TableCell className="py-2.5 text-right font-mono text-sm font-semibold tabular-nums">
                      {row.summaryPages}
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow className="bg-slate-50/90 dark:bg-slate-900/70 font-semibold border-t-2 border-slate-200 dark:border-slate-700">
                  <TableCell className="py-3 text-sm">
                    Total ({totals.students} Siswa)
                  </TableCell>
                  <TableCell className="py-3 text-xs text-muted-foreground font-normal">
                    Periode: {rangeLabel}
                  </TableCell>
                  <TableCell className="py-3 text-right font-mono text-sm tabular-nums text-indigo-700 dark:text-indigo-400">
                    {totals.sessions}x
                  </TableCell>
                  <TableCell className="py-3 text-right font-mono text-sm tabular-nums">
                    {totals.hours}
                  </TableCell>
                  <TableCell className="py-3 text-right font-mono text-sm tabular-nums">
                    {totals.questions}
                  </TableCell>
                  <TableCell className="py-3 text-right font-mono text-sm tabular-nums">
                    {totals.pages}
                  </TableCell>
                </TableRow>
              </>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Drill-down Detail Dialog */}
      <Dialog open={!!detailRow} onOpenChange={(open) => !open && setDetailRow(null)}>
        <DialogContent className="sm:max-w-[680px] max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Rincian Jurnal Guidance · {detailRow?.studentName}
            </DialogTitle>
            <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-2 pt-1">
              <span>{detailRow?.subjectLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{rangeLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {detailRow?.sessionsCount}x sesi diisi · {detailRow?.studyHours} jam / {detailRow?.questionsCompleted} soal / {detailRow?.summaryPages} halaman
              </span>
            </div>
          </DialogHeader>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 border rounded-lg">
            {detailRow?.logs
              .slice()
              .sort((a, b) => b.date - a.date)
              .map((log) => (
                <div key={log.id} className="p-3.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="font-semibold text-foreground">
                      {new Date(log.date).toLocaleDateString('id-ID', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}{' '}
                      · {log.academicSubject}
                    </div>
                    <div className="font-mono text-muted-foreground tabular-nums">
                      {log.studyHours || 0} jam · {log.questionsCompleted || 0} soal · {log.summaryPages || 0} hal
                    </div>
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {log.studyProgress}
                  </p>
                </div>
              ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
