import React, { useEffect, useState, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { getAllGuidanceLogs } from '../../services/guidanceService';
import { getAllStudents } from '../../services/studentService';
import { GuidanceLog, Mood, Student } from '../../types';
import { UserRole } from '../../types/auth';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
import { Input } from '../../components/ui/input';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Search, Trash2, Download, BarChart2, Bell, Mail, CheckCircle2, Clock } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { toast } from 'sonner';
import { deleteDoc, doc, collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { ConfirmDeleteDialog } from '../../components/ui/ConfirmDeleteDialog';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, Legend } from 'recharts';
import { format } from 'date-fns';
import { isRawId, getFriendlyDisplayName } from '../../lib/utils';
import { AdminReminderBroadcastDialog } from '../../components/reminders/AdminReminderBroadcastDialog';
import { GuidanceRecapPanel } from '../../components/features/guidance/GuidanceRecapPanel';
import {
  DailyStatusResponse,
  formatWibTime,
  getDailyReminderStatus,
  syncDailyReminderSnapshot,
} from '../../services/emailReminderService';



const MOOD_EMOJIS = {
  [Mood.GREAT]: '🤩 Sangat Baik',
  [Mood.GOOD]: '😊 Baik',
  [Mood.BAD]: '😔 Sedih/Lelah',
  [Mood.TERRIBLE]: '😭 Sangat Buruk',
};

const getMoodBadgeColor = (mood: Mood) => {
  switch (mood) {
    case Mood.GREAT:
    case Mood.GOOD:
      return 'bg-green-100 text-green-800 border-green-200';
    case Mood.BAD:
    case Mood.TERRIBLE:
      return 'bg-red-100 text-red-800 border-red-200';
    default:
      return 'bg-gray-100 text-gray-800';
  }
};

export function GuidanceMonitor() {
  const { userRole } = useAuth();
  const [logs, setLogs] = useState<GuidanceLog[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [deletingLogId, setDeletingLogId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [selectedStudentFilter, setSelectedStudentFilter] = useState<string>('ALL');
  const [showAllLogs, setShowAllLogs] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [dailyStatus, setDailyStatus] = useState<DailyStatusResponse | null>(null);
  const [viewMode, setViewMode] = useState<'DAILY' | 'RECAP'>('DAILY');

  // Role segregation & Sortir
  const initialRoleFilter = userRole === UserRole.ADMIN_STUDENT ? 'STUDENT' : 'SOS';
  const [roleFilter, setRoleFilter] = useState<string>(initialRoleFilter);
  const [userRolesMap, setUserRolesMap] = useState<Map<string, string>>(new Map());
  const isRoleLocked = userRole === UserRole.ADMIN_SOS || userRole === UserRole.ADMIN_STUDENT;

  const isManagement = userRole === UserRole.MANAGEMENT || userRole === UserRole.ADMIN || userRole === UserRole.ADMIN_SOS || userRole === UserRole.ADMIN_STUDENT;

  const fetchData = async (fetchAll: boolean = false) => {
    try {
      const [logsData, allStudentsData, usersSnap] = await Promise.all([
        getAllGuidanceLogs(fetchAll ? undefined : 300),
        getAllStudents().catch(() => []),
        getDocs(query(collection(db, 'users'))).catch(() => null)
      ]);
      setLogs(logsData);

      const rMap = new Map<string, string>();
      const profileMap = new Map<string, any>();
      const studentMap = new Map<string, any>();

      // 1. Index profiles from students collection (no forced SOS role assumption)
      allStudentsData.forEach(p => {
        const key = p.userId || p.id;
        profileMap.set(key, p);
      });

      // 2. Process users collection for exact roles; only include SOS & STUDENT in studentMap
      if (usersSnap) {
        usersSnap.docs.forEach(docSnap => {
          const uData = docSnap.data();
          const uRole = uData.role || UserRole.STUDENT;
          rMap.set(docSnap.id, uRole);

          if (uRole !== UserRole.SOS && uRole !== UserRole.STUDENT) {
            return;
          }

          const profile = profileMap.get(docSnap.id);
          const profileName = profile?.fullName && !isRawId(profile.fullName) ? profile.fullName.trim() : '';
          const cleanName = getFriendlyDisplayName(
            profileName || uData.name,
            uData.email,
            ''
          );

          studentMap.set(docSnap.id, {
            id: profile?.id || docSnap.id,
            userId: docSnap.id,
            fullName: cleanName,
            email: profile?.activeEmail || profile?.semestaEmail || uData.email || '',
            osnField: profile?.osnField || uData.osnField || uData.field || '',
            role: uRole,
            grade: profile?.grade || uData.grade || 'Active'
          });
        });
      }

      // 3. Ensure any historical student who submitted a log is represented without wrongly labeling them SOS
      logsData.forEach(log => {
        if (!log.studentId) return;
        const knownRole = rMap.get(log.studentId);
        if (knownRole && knownRole !== UserRole.SOS && knownRole !== UserRole.STUDENT) return;

        const existing = studentMap.get(log.studentId);
        const logNameValid = log.studentName && !isRawId(log.studentName) ? log.studentName.trim() : '';
        if (!existing) {
          const profile = profileMap.get(log.studentId);
          const profileName = profile?.fullName && !isRawId(profile.fullName) ? profile.fullName.trim() : '';
          studentMap.set(log.studentId, {
            id: profile?.id || log.studentId,
            userId: log.studentId,
            fullName: profileName || logNameValid || 'Siswa',
            email: profile?.activeEmail || profile?.semestaEmail || '',
            osnField: profile?.osnField || '',
            role: knownRole || UserRole.STUDENT,
            grade: profile?.grade || 'Active'
          });
        } else if (!existing.fullName || isRawId(existing.fullName)) {
          if (logNameValid) {
            existing.fullName = logNameValid;
          }
        }
      });

      // Final pass: ensure absolutely no student in studentMap has an empty or raw ID name
      let unnamedIndex = 1;
      studentMap.forEach((val) => {
        if (!val.fullName || isRawId(val.fullName)) {
          val.fullName = `Siswa ${unnamedIndex++}`;
        }
      });

      setUserRolesMap(rMap);
      setStudents(Array.from(studentMap.values()) as any);
    } catch (error) {
      toast.error('Gagal mengambil data monitoring guidance');
    } finally {
      setLoading(false);
      setIsLoadingMore(false);
    }
  };

  const refreshDailyStatus = async () => {
    try {
      const statusData = await getDailyReminderStatus();
      setDailyStatus(statusData);
    } catch (err) {
      console.warn('Failed loading daily reminder status:', err);
    }
  };

  useEffect(() => {
    fetchData(showAllLogs);
    void refreshDailyStatus();
    const timer = setInterval(() => {
      void refreshDailyStatus();
    }, 60000);
    return () => clearInterval(timer);
  }, [showAllLogs, userRole]);

  const triggerDelete = (id: string) => {
    if(!id) {
      toast.error('ID catatan tidak valid');
      return;
    }
    setDeletingLogId(id);
  };

  const confirmDelete = async () => {
    if (!deletingLogId) return;
    setIsDeleting(true);
    try {
      await deleteDoc(doc(db, 'guidanceLogs', deletingLogId));
      toast.success('Data berhasil dihapus');
      setLogs(prev => prev.filter(log => log.id !== deletingLogId));
    } catch (err: any) {
      toast.error(`Gagal menghapus data: ${err.message || 'Unknown error'}`);
    } finally {
      setIsDeleting(false);
      setDeletingLogId(null);
    }
  };

  const filteredLogs = logs.filter((l) => {
    const studentRole = userRolesMap.get(l.studentId) || UserRole.SOS;

    // Role access based on admin role
    if (userRole === UserRole.ADMIN_SOS && studentRole !== UserRole.SOS) return false;
    if (userRole === UserRole.ADMIN_STUDENT && studentRole !== UserRole.STUDENT) return false;

    // Sortir for Management/Admin (Default SOS, or ALL or STUDENT)
    if (!isRoleLocked && roleFilter !== 'ALL') {
      if (studentRole !== roleFilter) return false;
    }

    const matchesSearch = (l.studentName?.toLowerCase() || '').includes(search.toLowerCase()) ||
      l.academicSubject.toLowerCase().includes(search.toLowerCase());
    const matchesStudent = selectedStudentFilter === 'ALL' || l.studentId === selectedStudentFilter;
    return matchesSearch && matchesStudent;
  });

  const studentSessionCounts = useMemo(() => {
    const map = new Map<string, number>();
    logs.forEach((l) => {
      if (!l.studentId) return;
      map.set(l.studentId, (map.get(l.studentId) || 0) + 1);
    });
    return map;
  }, [logs]);

  const handleExportCSV = () => {
    if (filteredLogs.length === 0) {
      toast.error('Tidak ada data untuk diekspor');
      return;
    }

    const headers = isManagement 
      ? ['Tanggal', 'Nama Siswa', 'Sesi Diisi', 'Mata Pelajaran', 'Progress Akademik', 'Kondisi Psikologis', 'Catatan Private', 'Jam Belajar', 'Jml Soal', 'Jml Halaman']
      : ['Tanggal', 'Nama Siswa', 'Sesi Diisi', 'Mata Pelajaran', 'Progress Akademik'];

    const formatField = (val: any) => {
      if (val === null || val === undefined) return '""';
      let str = String(val);
      return `"${str.replace(/"/g, '""').replace(/\n/g, ' ')}"`;
    };

    const rows = filteredLogs.map(l => {
      const studentName = getFriendlyDisplayName(
        students.find(s => (s.userId || s.id) === l.studentId)?.fullName || l.studentName,
        undefined,
        'Siswa'
      );
      const totalSessions = studentSessionCounts.get(l.studentId) || 1;
      const baseFields = [
        formatField(new Date(l.date).toLocaleDateString('id-ID')),
        formatField(studentName),
        formatField(totalSessions),
        formatField(l.academicSubject),
        formatField(l.studyProgress)
      ];
      if (isManagement) {
        baseFields.push(
          formatField(MOOD_EMOJIS[l.mood] || l.mood),
          formatField(l.psychologicalNotes || '-'),
          formatField(l.studyHours || 0),
          formatField(l.questionsCompleted || 0),
          formatField(l.summaryPages || 0)
        );
      }
      return baseFields.join(';');
    });

    const csvContent = '\uFEFF' + headers.join(';') + '\n' + rows.join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Monitoring_Guidance_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Filter students for the dropdown based on current role filter
  const dropdownStudents = useMemo(() => {
    return students.filter(s => {
      const studentRole = userRolesMap.get(s.userId || s.id) || (s as any).role || UserRole.SOS;
      if (userRole === UserRole.ADMIN_SOS && studentRole !== UserRole.SOS) return false;
      if (userRole === UserRole.ADMIN_STUDENT && studentRole !== UserRole.STUDENT) return false;
      if (!isRoleLocked && roleFilter !== 'ALL') {
        if (studentRole !== roleFilter) return false;
      }
      return true;
    }).sort((a, b) => (a.fullName || '').localeCompare(b.fullName || ''));
  }, [students, userRolesMap, userRole, isRoleLocked, roleFilter]);

  // Selected student label for the select trigger to guarantee no raw ID is ever shown
  const selectedStudentLabel = useMemo(() => {
    if (selectedStudentFilter === 'ALL') return 'Semua Siswa';
    const found = students.find(s => (s.userId || s.id) === selectedStudentFilter);
    if (found && found.fullName && !isRawId(found.fullName)) {
      return found.fullName;
    }
    const matchingLog = logs.find(l => l.studentId === selectedStudentFilter);
    if (matchingLog?.studentName && !isRawId(matchingLog.studentName)) {
      return matchingLog.studentName;
    }
    return 'Semua Siswa';
  }, [selectedStudentFilter, students, logs]);

  // If role filter changes and currently selected student is not in the dropdown list, reset to ALL
  useEffect(() => {
    if (selectedStudentFilter !== 'ALL') {
      const matches = dropdownStudents.some(s => (s.userId || s.id) === selectedStudentFilter);
      if (!matches) {
        setSelectedStudentFilter('ALL');
      }
    }
  }, [roleFilter, dropdownStudents, selectedStudentFilter]);

  // Student specific chart data
  const chartData = useMemo(() => {
    const dataToProcess = selectedStudentFilter === 'ALL' 
      ? logs 
      : logs.filter(l => l.studentId === selectedStudentFilter);

    const sortedLogs = [...dataToProcess].sort((a, b) => a.date - b.date);

    // Group by dateStr
    const grouped = sortedLogs.reduce((acc, log) => {
      const dateStr = format(new Date(log.date), 'dd MMM');
      if (!acc[dateStr]) {
        acc[dateStr] = { dateStr, 'Jam Belajar': 0, 'Soal': 0, 'Halaman': 0 };
      }
      acc[dateStr]['Jam Belajar'] += (log.studyHours || 0);
      acc[dateStr]['Soal'] += (log.questionsCompleted || 0);
      acc[dateStr]['Halaman'] += (log.summaryPages || 0);
      return acc;
    }, {} as Record<string, any>);

    return Object.values(grouped);
  }, [logs, selectedStudentFilter]);

  const canSendSosReminders = userRole !== UserRole.ADMIN_STUDENT;

  // List of SOS-labeled students ONLY who haven't submitted a report today (Siswa Reguler is always excluded)
  const unsubmittedStudentsToday = useMemo(() => {
    if (!canSendSosReminders) return [];
    const today = new Date();
    const checkedInStudentIds = new Set(
      logs
        .filter(l => new Date(l.date).toDateString() === today.toDateString())
        .map(l => l.studentId)
    );

    return students
      .filter(s => {
        const uid = s.userId || s.id;
        const actualRole = userRolesMap.get(uid) || (s as any).role;
        return actualRole === UserRole.SOS && !checkedInStudentIds.has(uid);
      })
      .sort((a, b) => (a.fullName || '').localeCompare(b.fullName || ''))
      .map(s => ({
        id: s.id,
        userId: s.userId || s.id,
        fullName: s.fullName,
        email: (s as any).email || '',
        grade: s.grade,
        osnField: (s as any).osnField,
        role: UserRole.SOS,
      }));
  }, [canSendSosReminders, students, userRolesMap, logs]);

  // Sync today's unsubmitted SOS student snapshot to server so automated 20:30 WIB scheduler uses live SOS-only targets
  useEffect(() => {
    if (loading || !canSendSosReminders) return;
    syncDailyReminderSnapshot(unsubmittedStudentsToday, 'GuidanceMonitor')
      .then(() => refreshDailyStatus())
      .catch(() => {});
  }, [loading, canSendSosReminders, unsubmittedStudentsToday]);

  const isReminderSentToday = Boolean(dailyStatus?.status?.reportSent);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Guidance & Monitoring</h1>
          <p className="text-muted-foreground">
            {isManagement 
              ? 'Pantau progress akademik dan kondisi psikologis siswa secara menyeluruh.'
              : 'Pantau laporan harian jurnal akademik siswa.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 w-full sm:w-auto items-center">
          {canSendSosReminders && (
            <AdminReminderBroadcastDialog
              unsubmittedStudents={unsubmittedStudentsToday}
              dailyStatus={dailyStatus}
              onStatusUpdated={refreshDailyStatus}
            />
          )}

          {viewMode === 'DAILY' && (
            <>
              {!isRoleLocked ? (
                <Select value={roleFilter} onValueChange={setRoleFilter}>
                  <SelectTrigger className="w-full sm:w-[180px]">
                    <SelectValue placeholder="Sortir Role Siswa">
                      {roleFilter === 'SOS' ? 'Hanya Siswa SOS (Default)' : roleFilter === 'STUDENT' ? 'Hanya Siswa Reguler' : 'Semua Siswa'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SOS">Hanya Siswa SOS (Default)</SelectItem>
                    <SelectItem value="ALL">Semua Siswa</SelectItem>
                    <SelectItem value="STUDENT">Hanya Siswa Reguler</SelectItem>
                  </SelectContent>
                </Select>
              ) : (
                <Badge className={userRole === UserRole.ADMIN_SOS ? "bg-purple-100 text-purple-800 border-purple-200 py-1 px-3 text-xs" : "bg-blue-100 text-blue-800 border-blue-200 py-1 px-3 text-xs"}>
                  {userRole === UserRole.ADMIN_SOS ? "Admin SOS: Khusus Siswa SOS" : "Admin Siswa: Khusus Siswa Reguler"}
                </Badge>
              )}

              <div className="relative w-full sm:w-56">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  type="search"
                  placeholder="Cari siswa atau materi..."
                  className="pl-8"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <Button variant="outline" onClick={handleExportCSV}>
                <Download className="w-4 h-4 mr-2" />
                Ekspor CSV
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Mode Switcher: Monitoring Harian vs Recap Guidance */}
      <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setViewMode('DAILY')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            viewMode === 'DAILY'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          Monitoring Harian
        </button>
        <button
          type="button"
          onClick={() => setViewMode('RECAP')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            viewMode === 'RECAP'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          Recap Guidance
        </button>
      </div>

      {viewMode === 'RECAP' ? (
        <GuidanceRecapPanel
          students={students}
          userRolesMap={userRolesMap}
          userRole={userRole}
          isRoleLocked={isRoleLocked}
          roleFilter={roleFilter}
          onRoleFilterChange={setRoleFilter}
        />
      ) : (
        <>

      {canSendSosReminders && unsubmittedStudentsToday.length > 0 && (
        <div
          className={
            isReminderSentToday
              ? 'bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs'
              : 'bg-amber-50 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs'
          }
        >
          <div className="flex items-start gap-3">
            <div
              className={
                isReminderSentToday
                  ? 'p-2 bg-emerald-100 dark:bg-emerald-900/50 rounded-lg text-emerald-700 dark:text-emerald-300 shrink-0'
                  : 'p-2 bg-amber-100 dark:bg-amber-900/50 rounded-lg text-amber-700 dark:text-amber-300 shrink-0'
              }
            >
              {isReminderSentToday ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              ) : (
                <Bell className="w-5 h-5 text-amber-600" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4
                  className={
                    isReminderSentToday
                      ? 'font-semibold text-sm text-emerald-950 dark:text-emerald-100'
                      : 'font-semibold text-sm text-amber-950 dark:text-amber-100'
                  }
                >
                  {isReminderSentToday
                    ? `Pengingat Harian SOS Sudah Dikirim · ${unsubmittedStudentsToday.length} Siswa SOS Masih Belum Mengisi`
                    : `Pengingat Harian: ${unsubmittedStudentsToday.length} Siswa SOS Belum Mengisi Laporan Hari Ini`}
                </h4>
                {isReminderSentToday ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 tabular-nums">
                    <CheckCircle2 className="w-3 h-3" />
                    Terkirim {formatWibTime(dailyStatus?.status?.lastSentAt)} WIB ·{' '}
                    {dailyStatus?.status?.lastSentMode === 'AUTO' ? 'Otomatis' : 'Manual'} (
                    {dailyStatus?.status?.totalSentCount || 0} siswa SOS)
                  </span>
                ) : dailyStatus?.config?.autoScheduleEnabled ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900 tabular-nums">
                    <Clock className="w-3 h-3" />
                    Terjadwal Otomatis {dailyStatus.config.autoScheduleTime} WIB
                  </span>
                ) : null}
              </div>
              <p
                className={
                  isReminderSentToday
                    ? 'text-xs text-emerald-800 dark:text-emerald-300 mt-0.5'
                    : 'text-xs text-amber-800 dark:text-amber-300 mt-0.5'
                }
              >
                {isReminderSentToday
                  ? 'Email pengingat hari ini sudah dikirimkan khusus kepada siswa SOS. Anda dapat melihat status per siswa atau mengirim ulang bila diperlukan.'
                  : 'Kirim pengingat email massal, notifikasi in-app, atau broadcast WhatsApp khusus untuk siswa berlabel SOS (Siswa Reguler dikecualikan).'}
              </p>
            </div>
          </div>
          <div className="shrink-0">
            <AdminReminderBroadcastDialog
              unsubmittedStudents={unsubmittedStudentsToday}
              dailyStatus={dailyStatus}
              onStatusUpdated={refreshDailyStatus}
              trigger={
                <Button
                  size="sm"
                  variant={isReminderSentToday ? 'outline' : 'default'}
                  className={
                    isReminderSentToday
                      ? 'border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50 text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0'
                      : 'bg-amber-600 hover:bg-amber-700 text-white text-xs shadow-xs flex items-center gap-1.5 whitespace-nowrap shrink-0'
                  }
                >
                  <Mail className="w-3.5 h-3.5" />
                  {isReminderSentToday
                    ? 'Detail Pengiriman / Kirim Ulang'
                    : `Kirim Pengingat & Email (${unsubmittedStudentsToday.length} Siswa SOS)`}
                </Button>
              }
            />
          </div>
        </div>
      )}


      {isManagement && (
        <Card className="mb-6">
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <CardTitle className="flex items-center text-lg">
              <BarChart2 className="mr-2 h-5 w-5 text-indigo-500" />
              Analitik Jurnal Harian Siswa
            </CardTitle>
            <Select value={selectedStudentFilter} onValueChange={setSelectedStudentFilter}>
              <SelectTrigger className="w-[250px]">
                <SelectValue placeholder="Pilih Siswa">
                  {selectedStudentLabel}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Semua Siswa</SelectItem>
                {dropdownStudents.map(s => (
                  <SelectItem key={s.userId || s.id} value={s.userId || s.id}>
                    {s.fullName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardHeader>
          <CardContent>
            {chartData.length > 0 ? (
              <div className="h-[250px] w-full mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="dateStr" fontSize={12} tickLine={false} axisLine={false} />
                    <YAxis yAxisId="left" fontSize={12} tickLine={false} axisLine={false} />
                    <RechartsTooltip />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: '12px' }} />
                    <Line yAxisId="left" type="monotone" dataKey="Jam Belajar" stroke="#6366f1" strokeWidth={2} dot={{ r: 3 }} />
                    <Line yAxisId="left" type="monotone" dataKey="Soal" stroke="#10b981" strokeWidth={2} dot={{ r: 3 }} />
                    <Line yAxisId="left" type="monotone" dataKey="Halaman" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-[200px] flex items-center justify-center border border-dashed rounded-lg text-muted-foreground mt-4 text-sm">
                Belum ada data daily report.
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <div className="rounded-md border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tanggal</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Nama Siswa</TableHead>
              <TableHead className="text-center" title="Total sesi guidance yang telah diisi siswa">Sesi Diisi</TableHead>
              <TableHead>Mata Pelajaran</TableHead>
              <TableHead className="w-1/3">Progress Akademik</TableHead>
              {isManagement && (
                <>
                  <TableHead className="text-center">Jam Belajar</TableHead>
                  <TableHead className="text-center">Jml Soal</TableHead>
                  <TableHead className="text-center">Halaman</TableHead>
                  <TableHead>Kondisi Psikologis</TableHead>
                  <TableHead className="w-1/4">Catatan Private</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={isManagement ? 12 : 6} className="h-24 text-center">
                  Memuat data monitoring...
                </TableCell>
              </TableRow>
            ) : filteredLogs.length === 0 ? (
              <TableRow>
                <TableCell colSpan={isManagement ? 12 : 6} className="h-24 text-center text-muted-foreground">
                  Tidak ada data yang ditemukan pada kategori ini.
                </TableCell>
              </TableRow>
            ) : (
              filteredLogs.map((log) => (
                <TableRow key={log.id} className={isManagement && (log.mood === Mood.BAD || log.mood === Mood.TERRIBLE) ? 'bg-red-50/30' : ''}>
                  <TableCell className="whitespace-nowrap">
                    {new Date(log.date).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })}
                  </TableCell>
                  <TableCell>
                    {(userRolesMap.get(log.studentId) || UserRole.SOS) === UserRole.SOS ? (
                      <Badge className="bg-purple-100 text-purple-800 border-purple-200 text-xs">SOS</Badge>
                    ) : (
                      <Badge className="bg-blue-100 text-blue-800 border-blue-200 text-xs">Siswa</Badge>
                    )}
                  </TableCell>
                  <TableCell className="font-semibold">
                    {getFriendlyDisplayName(
                      students.find(s => (s.userId || s.id) === log.studentId)?.fullName || log.studentName,
                      undefined,
                      'Siswa'
                    )}
                  </TableCell>
                  <TableCell className="text-center font-mono text-sm font-semibold tabular-nums text-indigo-700 dark:text-indigo-400" title="Total sesi guidance yang telah diisi siswa">
                    {studentSessionCounts.get(log.studentId) || 1}x
                  </TableCell>
                  <TableCell>{log.academicSubject}</TableCell>
                  <TableCell className="text-sm">
                    <p className="line-clamp-2" title={log.studyProgress}>{log.studyProgress}</p>
                  </TableCell>

                  {/* KONDISI PSIKOLOGIS - HANYA UNTUK MANAGEMENT */}
                  {isManagement && (
                    <>
                      <TableCell className="text-center font-medium">
                        {log.studyHours ? `${log.studyHours}j` : '-'}
                      </TableCell>
                      <TableCell className="text-center font-medium">
                        {log.questionsCompleted || '-'}
                      </TableCell>
                      <TableCell className="text-center font-medium">
                        {log.summaryPages || '-'}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={getMoodBadgeColor(log.mood)}>
                          {MOOD_EMOJIS[log.mood] || log.mood}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground italic">
                        <p className="line-clamp-2" title={log.psychologicalNotes}>
                          {log.psychologicalNotes || '-'}
                        </p>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="icon" onClick={() => triggerDelete(log.id!)}>
                          <Trash2 className="w-4 h-4 text-red-500" />
                        </Button>
                      </TableCell>
                    </>
                  )}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex justify-center mt-4">
        {!showAllLogs && (
          <Button 
            variant="outline" 
            onClick={() => {
              setIsLoadingMore(true);
              setShowAllLogs(true);
            }}
            disabled={isLoadingMore || loading}
          >
            {isLoadingMore ? 'Memuat Semua Data...' : 'Muat Semua Riwayat'}
          </Button>
        )}
      </div>

      <ConfirmDeleteDialog 
        isOpen={!!deletingLogId} 
        onClose={() => setDeletingLogId(null)} 
        onConfirm={confirmDelete}
        isLoading={isDeleting}
      />
        </>
      )}
    </div>
  );
}
