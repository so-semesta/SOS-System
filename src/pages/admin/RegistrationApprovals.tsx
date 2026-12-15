import React, { useEffect, useState, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { getAllRegistrations, updateRegistrationStatus, updateRegistration, getCompetitionById, getAllCompetitions, applyForCompetition } from '../../services/competitionService';
import { getStudentProfile, getAllStudents } from '../../services/studentService';
import { Registration, RegistrationStatus, Competition, CompetitionStatus, Student, RoundChecklist, MedalType } from '../../types';
import { UserRole } from '../../types/auth';
import { collection, getDocs, query } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../../components/ui/dialog';
import { Checkbox } from '../../components/ui/checkbox';
import { Switch } from '../../components/ui/switch';
import { Search, CheckCircle2, XCircle, Eye, Download, UserPlus, Check, X } from 'lucide-react';
import { toast } from "sonner";
import { safeFormatDate, isRawId, getFriendlyDisplayName } from "../../lib/utils";


interface GodModeStudentOption {
  id: string;
  userId: string;
  fullName: string;
  grade: string;
  osnField: string;
  email: string;
  role: string;
  hasProfile: boolean;
}

export function RegistrationApprovals() {
  const { userRole } = useAuth();
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [competitionFilter, setCompetitionFilter] = useState<string>('ALL');
  
  // Role segregation and Sortir
  const initialRoleFilter = userRole === UserRole.ADMIN_STUDENT ? 'STUDENT' : 'SOS';
  const [roleFilter, setRoleFilter] = useState<string>(initialRoleFilter);
  const [userRolesMap, setUserRolesMap] = useState<Map<string, string>>(new Map());
  const isRoleLocked = userRole === UserRole.ADMIN_SOS || userRole === UserRole.ADMIN_STUDENT;
  
  const [selectedReg, setSelectedReg] = useState<Registration | null>(null);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [selectedCompetition, setSelectedCompetition] = useState<Competition | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [savingChecklist, setSavingChecklist] = useState(false);

  // God Mode state
  const [isGodModeOpen, setIsGodModeOpen] = useState(false);
  const [allStudents, setAllStudents] = useState<GodModeStudentOption[]>([]);
  const [gmLoadingStudents, setGmLoadingStudents] = useState(false);
  const [gmSelectedStudent, setGmSelectedStudent] = useState<string>('');
  const [gmSelectedCompetition, setGmSelectedCompetition] = useState<string>('');
  const [gmStudentSearch, setGmStudentSearch] = useState<string>('');
  const [gmCompSearch, setGmCompSearch] = useState<string>('');
  const [gmIncludeClosedComps, setGmIncludeClosedComps] = useState<boolean>(false);
  const [gmSubmitting, setGmSubmitting] = useState(false);

  const openGodMode = async () => {
    setGmStudentSearch('');
    setGmCompSearch('');
    setGmSelectedStudent('');
    setGmSelectedCompetition('');
    setGmIncludeClosedComps(false);
    setIsGodModeOpen(true);
    setGmLoadingStudents(true);
    try {
      const [usersSnap, studentsData] = await Promise.all([
        getDocs(query(collection(db, 'users'))),
        getAllStudents(),
      ]);

      const profileMap = new Map<string, Student>();
      studentsData.forEach(s => {
        const key = s.userId || s.id;
        if (key && !profileMap.has(key)) {
          profileMap.set(key, s);
        }
      });

      const userDataMap = new Map<string, { role: string; name?: string; email?: string }>();
      usersSnap.docs.forEach(d => {
        const data = d.data() as { role?: string; name?: string; email?: string };
        userDataMap.set(d.id, {
          role: String(data.role || UserRole.STUDENT).toUpperCase(),
          name: data.name,
          email: data.email,
        });
      });

      const allowedRoles =
        userRole === UserRole.ADMIN_SOS
          ? new Set<string>([UserRole.SOS])
          : userRole === UserRole.ADMIN_STUDENT
            ? new Set<string>([UserRole.STUDENT])
            : new Set<string>([UserRole.SOS, UserRole.STUDENT]);

      const mergedMap = new Map<string, GodModeStudentOption>();

      // 1. Include all student accounts from `users` (even if they haven't completed `students` profile)
      userDataMap.forEach((u, uid) => {
        if (!allowedRoles.has(u.role)) return;
        const profile = profileMap.get(uid);
        const fullName = getFriendlyDisplayName(
          profile?.fullName?.trim() || u.name,
          profile?.semestaEmail || profile?.activeEmail || u.email,
          'Belum isi profil'
        );
        mergedMap.set(uid, {
          id: profile?.id || uid,
          userId: uid,
          fullName,
          grade: profile?.grade || '-',
          osnField: profile?.osnField || '-',
          email: profile?.semestaEmail || profile?.activeEmail || u.email || '',
          role: u.role,
          hasProfile: Boolean(profile),
        });
      });

      // 2. Include any `students` docs not present in `users` (skipping non-student admin/parent/teacher accounts)
      profileMap.forEach((profile, key) => {
        if (mergedMap.has(key)) return;
        const knownUser = userDataMap.get(key);
        if (knownUser && !allowedRoles.has(knownUser.role)) return;
        if (!knownUser && userRole === UserRole.ADMIN_STUDENT) return;

        const fullName = getFriendlyDisplayName(
          profile.fullName,
          profile.semestaEmail || profile.activeEmail,
          'Siswa'
        );
        mergedMap.set(key, {
          id: profile.id || key,
          userId: key,
          fullName,
          grade: profile.grade || '-',
          osnField: profile.osnField || '-',
          email: profile.semestaEmail || profile.activeEmail || '',
          role: knownUser?.role || UserRole.SOS,
          hasProfile: true,
        });
      });

      setAllStudents(Array.from(mergedMap.values()));
    } catch (error: any) {
      console.error('Error loading God Mode students:', error);
      toast.error(error?.message ? `Gagal mengambil data siswa: ${error.message}` : 'Gagal mengambil data siswa');
    } finally {
      setGmLoadingStudents(false);
    }
  };

  const handleGodModeSubmit = async () => {
    if (!gmSelectedStudent || !gmSelectedCompetition) {
      toast.error('Pilih siswa dan lomba terlebih dahulu');
      return;
    }
    
    const student = allStudents.find(s => s.userId === gmSelectedStudent || s.id === gmSelectedStudent);
    const competition = competitions.find(c => c.id === gmSelectedCompetition);
    
    if (!student || !competition) {
      toast.error('Data siswa atau lomba tidak valid');
      return;
    }

    const targetStudentId = student.userId || student.id;
    const existingReg = registrations.find(
      r => r.studentId === targetStudentId && r.competitionId === competition.id
    );
    if (existingReg && existingReg.status === RegistrationStatus.APPROVED) {
      toast.error('Siswa sudah terdaftar dan disetujui pada lomba ini');
      return;
    }

    setGmSubmitting(true);
    try {
      if (existingReg) {
        await updateRegistrationStatus(existingReg.id, RegistrationStatus.APPROVED);
        toast.success('Pendaftaran siswa yang sudah ada berhasil disetujui!');
      } else {
        const safeStudentKey = targetStudentId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'student';
        const newRegId = `reg_${Date.now()}_${safeStudentKey}`;
        await applyForCompetition(newRegId, {
          studentId: targetStudentId,
          studentName: student.fullName || 'Siswa',
          competitionId: competition.id,
          competitionTitle: competition.title,
          status: RegistrationStatus.APPROVED, // auto approved
          createdAt: Date.now(),
          updatedAt: Date.now()
        });
        toast.success('Siswa berhasil ditambahkan ke lomba!');
      }

      if (!isRoleLocked && roleFilter !== 'ALL' && student.role !== roleFilter) {
        setRoleFilter('ALL');
      }
      setIsGodModeOpen(false);
      setGmSelectedStudent('');
      setGmSelectedCompetition('');
      await loadData();
    } catch (error: any) {
      console.error('God Mode submit failed:', error);
      toast.error(error?.message ? `Gagal mendaftarkan siswa: ${error.message}` : 'Gagal mendaftarkan siswa');
    } finally {
      setGmSubmitting(false);
    }
  };

  const loadData = async () => {
    try {
      const [regsData, compsData, usersSnap] = await Promise.all([
        getAllRegistrations(),
        getAllCompetitions(),
        getDocs(query(collection(db, 'users')))
      ]);
      const roleMap = new Map<string, string>();
      usersSnap.docs.forEach(d => {
        roleMap.set(d.id, d.data().role || UserRole.SOS);
      });
      setUserRolesMap(roleMap);
      setRegistrations(regsData);
      setCompetitions(compsData);
    } catch (error) {
      toast.error('Gagal mengambil data perizinan');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openDetail = async (reg: Registration) => {
    setSelectedReg(reg);
    setSelectedStudent(null);
    setSelectedCompetition(null);
    setIsDetailOpen(true);

    try {
      const [student, comp] = await Promise.all([
        getStudentProfile(reg.studentId),
        getCompetitionById(reg.competitionId)
      ]);
      setSelectedStudent(student);
      setSelectedCompetition(comp);

      // Initialize roundsChecklist if empty and competition has rounds
      if (comp && comp.rounds && (!reg.roundsChecklist || reg.roundsChecklist.length === 0)) {
        const initialChecklist = comp.rounds.map(r => ({
          roundName: r.name,
          date: r.date,
          passed: false,
          notes: ''
        }));
        await updateRegistration(reg.id, { roundsChecklist: initialChecklist });
        setSelectedReg(prev => prev ? { ...prev, roundsChecklist: initialChecklist } : null);
        setRegistrations(prev => prev.map(r => r.id === reg.id ? { ...r, roundsChecklist: initialChecklist } : r));
      }

    } catch (error) {
      toast.error('Gagal mengambil detail pendaftaran');
    }
  };

  const toggleRoundPassed = async (index: number, passed: boolean) => {
    if (!selectedReg || !selectedReg.roundsChecklist) return;
    setSavingChecklist(true);
    const newChecklist = [...selectedReg.roundsChecklist];
    newChecklist[index].passed = passed;

    try {
      await updateRegistration(selectedReg.id, { roundsChecklist: newChecklist });
      setSelectedReg({ ...selectedReg, roundsChecklist: newChecklist });
      setRegistrations(prev => prev.map(r => r.id === selectedReg.id ? { ...r, roundsChecklist: newChecklist } : r));
    } catch (error) {
      toast.error('Gagal mengupdate checklist');
    } finally {
      setSavingChecklist(false);
    }
  };

  const updateRoundNotes = async (index: number, notes: string) => {
    if (!selectedReg || !selectedReg.roundsChecklist) return;
    const newChecklist = [...selectedReg.roundsChecklist];
    newChecklist[index].notes = notes;
    setSelectedReg({ ...selectedReg, roundsChecklist: newChecklist });
  };

  const saveRoundNotes = async (index: number) => {
    if (!selectedReg || !selectedReg.roundsChecklist) return;
    setSavingChecklist(true);
    try {
      await updateRegistration(selectedReg.id, { roundsChecklist: selectedReg.roundsChecklist });
      setRegistrations(prev => prev.map(r => r.id === selectedReg.id ? { ...r, roundsChecklist: selectedReg.roundsChecklist } : r));
      toast.success('Catatan berhasil disimpan');
    } catch (error) {
      toast.error('Gagal mengupdate catatan');
    } finally {
      setSavingChecklist(false);
    }
  };
  
  const updateFinalResult = async (val: string) => {
    if (!selectedReg) return;
    try {
      const finalResult = val === 'CLEAR' ? undefined : val as MedalType;
      // We pass an object, if finalResult is undefined we can either set it or remove it.
      await updateRegistration(selectedReg.id, { finalResult });
      setSelectedReg({ ...selectedReg, finalResult });
      setRegistrations(prev => prev.map(r => r.id === selectedReg.id ? { ...r, finalResult } : r));
      toast.success('Hasil akhir berhasil disimpan');
    } catch(e) {
      toast.error('Gagal menyimpan hasil akhir');
    }
  };

  const handleUpdateStatus = async (id: string, status: RegistrationStatus) => {
    try {
      await updateRegistrationStatus(id, status);
      toast.success(`Berhasil mengubah status menjadi ${status}`);
      // Optimistic update
      setRegistrations(prev => 
        prev.map(r => r.id === id ? { ...r, status, updatedAt: Date.now() } : r)
      );
    } catch (error) {
      toast.error('Gagal mengubah status');
    }
  };

  const filteredRegs = useMemo(() => {
    return registrations.filter(
      (r) => {
        const studentRole = userRolesMap.get(r.studentId) || UserRole.SOS;

        // Role access based on admin role
        if (userRole === UserRole.ADMIN_SOS && studentRole !== UserRole.SOS) return false;
        if (userRole === UserRole.ADMIN_STUDENT && studentRole !== UserRole.STUDENT) return false;

        // Sortir for Management/Admin (Default SOS, or ALL or STUDENT)
        if (!isRoleLocked && roleFilter !== 'ALL') {
          if (studentRole !== roleFilter) return false;
        }

        const matchesSearch = (r.studentName?.toLowerCase() || '').includes(search.toLowerCase()) || 
                              r.competitionTitle.toLowerCase().includes(search.toLowerCase());
        const matchesComp = competitionFilter === 'ALL' || r.competitionId === competitionFilter;
        return matchesSearch && matchesComp;
      }
    );
  }, [registrations, search, competitionFilter, userRolesMap, userRole, roleFilter, isRoleLocked]);

  const handleExportCSV = () => {
    if (filteredRegs.length === 0) {
      toast.error('Tidak ada data untuk diekspor');
      return;
    }

    const headers = ['ID Pendaftaran', 'Tanggal Pengajuan', 'Nama Siswa', 'Kompetisi', 'Status', 'Hasil Akhir'];
    
    const formatField = (val: any) => {
      if (val === null || val === undefined) return '""';
      let str = String(val);
      if (str.startsWith('data:')) return '"[Data File/Gambar]"';
      return `"${str.replace(/"/g, '""').replace(/\n/g, ' ')}"`;
    };

    const rows = filteredRegs.map(r => [
      formatField(r.id),
      formatField(safeFormatDate(r.createdAt)),
      formatField(r.studentName || 'Siswa Tanpa Nama'),
      formatField(r.competitionTitle),
      formatField(r.status),
      formatField(r.finalResult)
    ].join(';'));

    const csvContent = '\uFEFF' + headers.join(';') + '\n' + rows.join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Perizinan_Lomba_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const selectedCompetitionLabel = useMemo(() => {
    if (competitionFilter === 'ALL') return 'Semua Lomba';
    const comp = competitions.find(c => c.id === competitionFilter);
    return comp?.title || 'Semua Lomba';
  }, [competitionFilter, competitions]);

  const sortedFilteredGmStudents = useMemo(() => {
    const q = gmStudentSearch.trim().toLowerCase();
    return [...allStudents]
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'id'))
      .filter((s) => {
        if (!q) return true;
        const name = s.fullName.toLowerCase();
        const grade = (s.grade || '').toLowerCase();
        const field = (s.osnField || '').toLowerCase();
        const email = (s.email || '').toLowerCase();
        const roleLabel = s.role === UserRole.SOS ? 'sos' : 'reguler';
        return name.includes(q) || grade.includes(q) || field.includes(q) || email.includes(q) || roleLabel.includes(q);
      });
  }, [allStudents, gmStudentSearch]);

  const sortedFilteredGmCompetitions = useMemo(() => {
    const q = gmCompSearch.trim().toLowerCase();
    return [...competitions]
      .filter((c) => gmIncludeClosedComps || c.status === CompetitionStatus.OPEN)
      .sort((a, b) => (a.title || '').localeCompare(b.title || '', 'id'))
      .filter((c) => {
        if (!q) return true;
        const title = (c.title || '').toLowerCase();
        const location = (c.location || '').toLowerCase();
        const fields = (c.field || []).join(' ').toLowerCase();
        const typeStr = (c.type || '').toLowerCase();
        return title.includes(q) || location.includes(q) || fields.includes(q) || typeStr.includes(q);
      });
  }, [competitions, gmCompSearch, gmIncludeClosedComps]);

  const selectedGmStudentObj = useMemo(() => {
    if (!gmSelectedStudent) return null;
    return allStudents.find(st => (st.userId || st.id) === gmSelectedStudent) || null;
  }, [gmSelectedStudent, allStudents]);

  const selectedGmCompObj = useMemo(() => {
    if (!gmSelectedCompetition) return null;
    return competitions.find(comp => comp.id === gmSelectedCompetition) || null;
  }, [gmSelectedCompetition, competitions]);

  const existingGmRegistration = useMemo(() => {
    if (!gmSelectedStudent || !gmSelectedCompetition) return null;
    return registrations.find(
      r => r.studentId === gmSelectedStudent && r.competitionId === gmSelectedCompetition
    ) || null;
  }, [registrations, gmSelectedStudent, gmSelectedCompetition]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Perizinan Lomba</h1>
          <p className="text-muted-foreground">Review dan setujui pengajuan perizinan lomba dari siswa.</p>
        </div>
        <div className="flex flex-wrap gap-2 w-full sm:w-auto items-center">
          {!isRoleLocked ? (
            <Select value={roleFilter} onValueChange={setRoleFilter}>
              <SelectTrigger className="w-full sm:w-[180px]">
                <SelectValue placeholder="Sortir Role Siswa">
                  {roleFilter === 'SOS' ? 'Hanya Siswa SOS (Default)' : roleFilter === 'STUDENT' ? 'Hanya Siswa Reguler' : 'Semua Siswa'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="w-auto min-w-[210px] max-h-72">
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

          <Select value={competitionFilter} onValueChange={setCompetitionFilter}>
            <SelectTrigger className="w-full sm:w-[200px]">
              <SelectValue placeholder="Semua Lomba">
                {selectedCompetitionLabel}
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="w-auto min-w-[240px] max-w-[380px] max-h-72">
              <SelectItem value="ALL">Semua Lomba</SelectItem>
              {competitions.map(c => (
                <SelectItem key={c.id} value={c.id}>{c.title}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="relative w-full sm:w-56">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Cari siswa/lomba..."
              className="pl-8"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Button variant="outline" onClick={handleExportCSV}>
            <Download className="w-4 h-4 mr-2" />
            Ekspor CSV
          </Button>
          <Button onClick={openGodMode} className="bg-indigo-600 hover:bg-indigo-700 text-white">
            <UserPlus className="w-4 h-4 mr-2" />
            Tambah Siswa
          </Button>
        </div>
      </div>

      <div className="rounded-md border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tgl Pengajuan</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Nama Siswa</TableHead>
              <TableHead>Lomba / Kompetisi</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center">Memuat data perizinan...</TableCell>
              </TableRow>
            ) : filteredRegs.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">Tidak ada pengajuan perizinan pada kategori ini.</TableCell>
              </TableRow>
            ) : (
              filteredRegs.map((reg) => (
                <TableRow key={reg.id}>
                  <TableCell className="whitespace-nowrap">
                    {safeFormatDate(reg.createdAt, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </TableCell>
                  <TableCell>
                    {(userRolesMap.get(reg.studentId) || UserRole.SOS) === UserRole.SOS ? (
                      <Badge className="bg-purple-100 text-purple-800 border-purple-200 text-xs">SOS</Badge>
                    ) : (
                      <Badge className="bg-blue-100 text-blue-800 border-blue-200 text-xs">Siswa</Badge>
                    )}
                  </TableCell>
                  <TableCell className="font-medium">{getFriendlyDisplayName(reg.studentName, undefined, 'Siswa Tanpa Nama')}</TableCell>
                  <TableCell>{reg.competitionTitle}</TableCell>
                  <TableCell>
                    <Badge 
                      variant={
                        reg.status === RegistrationStatus.APPROVED ? 'default' : 
                        reg.status === RegistrationStatus.REJECTED ? 'destructive' : 'secondary'
                      }
                    >
                      {reg.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" size="icon" onClick={() => openDetail(reg)}>
                        <Eye className="w-4 h-4 text-blue-500" />
                      </Button>
                      {reg.status === RegistrationStatus.PENDING ? (
                        <>
                          <Button 
                            size="sm" 
                            variant="outline" 
                            className="bg-green-50 text-green-700 hover:bg-green-100 border-green-200"
                            onClick={() => handleUpdateStatus(reg.id, RegistrationStatus.APPROVED)}
                          >
                            <CheckCircle2 className="h-4 w-4 mr-1" /> Setujui
                          </Button>
                          <Button 
                            size="sm" 
                            variant="outline" 
                            className="bg-red-50 text-red-700 hover:bg-red-100 border-red-200"
                            onClick={() => handleUpdateStatus(reg.id, RegistrationStatus.REJECTED)}
                          >
                            <XCircle className="h-4 w-4 mr-1" /> Tolak
                          </Button>
                        </>
                      ) : userRole === 'MANAGEMENT' ? (
                          <Button 
                            size="sm" 
                            variant="outline" 
                            className="bg-yellow-50 text-yellow-700 hover:bg-yellow-100 border-yellow-200"
                            onClick={() => handleUpdateStatus(reg.id, RegistrationStatus.PENDING)}
                            title="God Mode: Batalkan Review"
                          >
                            <XCircle className="h-4 w-4 mr-1" /> God Mode: Pending
                          </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={isDetailOpen} onOpenChange={setIsDetailOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Detail Perizinan Lomba</DialogTitle>
          </DialogHeader>
          
          <div className="space-y-6">
            {/* Student Info */}
            <div className="bg-muted/20 p-4 rounded-lg">
              <h3 className="font-semibold text-lg border-b pb-2 mb-4">Informasi Siswa</h3>
              {selectedStudent ? (
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div><span className="text-muted-foreground block">Nama Lengkap</span> <span className="font-medium">{selectedStudent.fullName}</span></div>
                  <div><span className="text-muted-foreground block">NISN</span> <span className="font-medium">{selectedStudent.nisn}</span></div>
                  <div><span className="text-muted-foreground block">Kelas</span> <span className="font-medium">{selectedStudent.grade}</span></div>
                  <div><span className="text-muted-foreground block">Email</span> <span className="font-medium">{selectedStudent.activeEmail}</span></div>
                  <div><span className="text-muted-foreground block">Bidang OSN</span> <span className="font-medium">{selectedStudent.osnField}</span></div>
                  <div><span className="text-muted-foreground block">No HP (WA)</span> <span className="font-medium">{selectedStudent.activePhoneWA}</span></div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Data siswa belum lengkap atau tidak ditemukan.</p>
              )}
            </div>

            {/* Checklist Babak & Hasil Akhir */}
            {selectedReg?.status === RegistrationStatus.APPROVED && (
              <div className="bg-muted/20 p-4 rounded-lg">
                <h3 className="font-semibold text-lg border-b pb-2 mb-4">Checklist Progres Lomba & Hasil Akhir</h3>
                
                <div className="flex items-center justify-between p-3 border rounded-md bg-muted/10 mb-6">
                  <span className="font-medium text-sm">Sudah Mendaftar ke Penyelenggara?</span>
                  <Switch
                    checked={!!selectedReg.isRegisteredDirectly}
                    onCheckedChange={async (checked) => {
                      try {
                        await updateRegistration(selectedReg.id, { isRegisteredDirectly: checked });
                        setSelectedReg({ ...selectedReg, isRegisteredDirectly: checked });
                        setRegistrations(prev => prev.map(r => r.id === selectedReg.id ? { ...r, isRegisteredDirectly: checked } : r));
                        toast.success('Status pendaftaran penyelenggara diperbarui');
                      } catch (error) {
                        toast.error('Gagal mengupdate status pendaftaran');
                      }
                    }}
                  />
                </div>
                
                {selectedReg.roundsChecklist && selectedReg.roundsChecklist.length > 0 && (
                  <div className="space-y-4 mb-6">
                    {selectedReg.roundsChecklist.map((rc, idx) => {
                      const roundDate = rc.date || selectedCompetition?.rounds?.find(r => r.name === rc.roundName)?.date;
                      return (
                      <div key={idx} className="flex flex-col gap-2 p-3 border rounded-md bg-card">
                        <div className="flex items-center gap-3">
                          <Checkbox 
                            id={`round-${idx}`} 
                            checked={rc.passed} 
                            onCheckedChange={(checked) => toggleRoundPassed(idx, checked === true)} 
                            disabled={savingChecklist}
                          />
                          <div className="flex-1">
                            <label htmlFor={`round-${idx}`} className="font-medium cursor-pointer block">
                              {rc.roundName}
                            </label>
                            {roundDate && !isNaN(new Date(roundDate).getTime()) && <span className="text-xs text-muted-foreground block">{safeFormatDate(roundDate, { day: 'numeric', month: 'long', year: 'numeric' })}</span>}
                          </div>
                          <Badge variant={rc.passed ? 'default' : 'secondary'}>
                            {rc.passed ? 'Lolos' : 'Belum Lolos'}
                          </Badge>
                        </div>
                        <div className="flex gap-2 pl-7 mt-1">
                          <Input 
                            placeholder="Catatan babak ini (opsional)" 
                            value={rc.notes || ''}
                            onChange={(e) => updateRoundNotes(idx, e.target.value)}
                            className="flex-1 text-sm h-8"
                          />
                          <Button size="sm" onClick={() => saveRoundNotes(idx)} disabled={savingChecklist} variant="secondary" className="h-8">Simpan</Button>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}

                <div className="pt-2 border-t">
                  <p className="font-semibold text-sm mb-2">Hasil Akhir Lomba</p>
                  <Select 
                    value={selectedReg.finalResult || 'CLEAR'} 
                    onValueChange={updateFinalResult}
                  >
                    <SelectTrigger className="w-full bg-card">
                      <SelectValue placeholder="Pilih pencapaian/hasil akhir..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="CLEAR">Belum Ada Hasil</SelectItem>
                      <SelectItem value="GOLD">Emas</SelectItem>
                      <SelectItem value="SILVER">Perak</SelectItem>
                      <SelectItem value="BRONZE">Perunggu</SelectItem>
                      <SelectItem value="FINALS">Honorable Mention / Finalis</SelectItem>
                      <SelectItem value="PARTICIPANT">Partisipasi Lomba</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground mt-2">Data ini akan terhubung ke kalkulasi poin Leaderboard siswa.</p>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* God Mode Dialog */}
      <Dialog open={isGodModeOpen} onOpenChange={setIsGodModeOpen}>
        <DialogContent className="sm:max-w-[600px] max-h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Tambahkan Siswa ke Lomba</DialogTitle>
            <p className="text-xs text-muted-foreground">
              Pendaftaran yang ditambahkan admin langsung berstatus disetujui.
            </p>
          </DialogHeader>

          <div className="space-y-5 py-2 overflow-y-auto pr-1">
            {/* Picker 1: Siswa */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-sm font-medium text-foreground">1. Pilih Siswa</label>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {sortedFilteredGmStudents.length} dari {allStudents.length} siswa
                </span>
              </div>

              {selectedGmStudentObj && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <div className="font-medium text-indigo-950 break-words">
                      {selectedGmStudentObj.fullName}
                    </div>
                    <div className="text-xs text-indigo-800/80">
                      Kelas {selectedGmStudentObj.grade || '-'} · {selectedGmStudentObj.osnField || 'Umum'} · {selectedGmStudentObj.role === UserRole.SOS ? 'SOS' : 'Reguler'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGmSelectedStudent('')}
                    className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100 whitespace-nowrap"
                  >
                    Ganti
                  </button>
                </div>
              )}

              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Cari nama siswa, email, kelas (mis. 10B), atau bidang OSN..."
                  className="pl-8 pr-8"
                  value={gmStudentSearch}
                  onChange={(e) => setGmStudentSearch(e.target.value)}
                />
                {gmStudentSearch && (
                  <button
                    type="button"
                    onClick={() => setGmStudentSearch('')}
                    className="absolute right-2 top-2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                    aria-label="Hapus pencarian siswa"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="max-h-48 overflow-y-auto rounded-lg border bg-background divide-y divide-border">
                {gmLoadingStudents ? (
                  <div className="p-4 text-center text-sm text-muted-foreground">
                    Memuat daftar siswa...
                  </div>
                ) : sortedFilteredGmStudents.length === 0 ? (
                  <div className="p-4 text-center text-sm text-muted-foreground">
                    Tidak ada siswa yang cocok dengan pencarian.
                  </div>
                ) : (
                  sortedFilteredGmStudents.map((s) => {
                    const id = s.userId;
                    const isSelected = gmSelectedStudent === id;
                    const existingForComp = gmSelectedCompetition
                      ? registrations.find(r => r.studentId === id && r.competitionId === gmSelectedCompetition)
                      : undefined;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setGmSelectedStudent(id)}
                        className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                          isSelected
                            ? 'bg-indigo-50 text-indigo-950'
                            : 'hover:bg-muted/50 text-foreground'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium leading-snug break-words">
                            {s.fullName}
                          </div>
                          <div className="text-xs text-muted-foreground mt-0.5">
                            Kelas {s.grade || '-'} · {s.osnField || '-'} · {s.role === UserRole.SOS ? 'SOS' : 'Reguler'}
                            {!s.hasProfile && (
                              <span className="text-slate-500"> · Profil belum dilengkapi</span>
                            )}
                            {existingForComp && (
                              <span className="text-amber-700 font-medium"> · Sudah terdaftar ({existingForComp.status})</span>
                            )}
                          </div>
                        </div>
                        {isSelected && (
                          <Check className="h-4 w-4 shrink-0 text-indigo-600" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Picker 2: Lomba */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-sm font-medium text-foreground">2. Pilih Lomba</label>
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
                  <Checkbox
                    checked={gmIncludeClosedComps}
                    onCheckedChange={(checked) => setGmIncludeClosedComps(checked === true)}
                  />
                  <span>Sertakan lomba non-aktif</span>
                </label>
              </div>

              {selectedGmCompObj && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <div className="font-medium text-indigo-950 break-words leading-snug">
                      {selectedGmCompObj.title}
                    </div>
                    <div className="text-xs text-indigo-800/80 mt-0.5">
                      {(selectedGmCompObj.field || []).join(', ') || 'Umum'} · {selectedGmCompObj.type}{selectedGmCompObj.location ? ` (${selectedGmCompObj.location})` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGmSelectedCompetition('')}
                    className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100 whitespace-nowrap"
                  >
                    Ganti
                  </button>
                </div>
              )}

              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Cari nama lomba, bidang, atau lokasi..."
                  className="pl-8 pr-8"
                  value={gmCompSearch}
                  onChange={(e) => setGmCompSearch(e.target.value)}
                />
                {gmCompSearch && (
                  <button
                    type="button"
                    onClick={() => setGmCompSearch('')}
                    className="absolute right-2 top-2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                    aria-label="Hapus pencarian lomba"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="max-h-48 overflow-y-auto rounded-lg border bg-background divide-y divide-border">
                {sortedFilteredGmCompetitions.length === 0 ? (
                  <div className="p-4 text-center text-sm text-muted-foreground">
                    Tidak ada lomba yang sesuai.
                  </div>
                ) : (
                  sortedFilteredGmCompetitions.map((c) => {
                    const isSelected = gmSelectedCompetition === c.id;
                    const alreadyInCompForStudent = Boolean(
                      gmSelectedStudent &&
                      registrations.some(r => r.studentId === gmSelectedStudent && r.competitionId === c.id)
                    );
                    const deadlineStr = c.registrationDeadline ? safeFormatDate(c.registrationDeadline, { day: '2-digit', month: 'short', year: 'numeric' }) : '-';
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setGmSelectedCompetition(c.id)}
                        className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                          isSelected
                            ? 'bg-indigo-50 text-indigo-950'
                            : 'hover:bg-muted/50 text-foreground'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium leading-snug break-words">
                            {c.title}
                          </div>
                          <div className="text-xs text-muted-foreground mt-0.5">
                            {(c.field || []).join(', ') || 'Umum'} · {c.type}{c.location ? ` (${c.location})` : ''} · Batas {deadlineStr}
                            {c.status !== CompetitionStatus.OPEN && (
                              <span className="text-slate-500"> · {c.status}</span>
                            )}
                            {alreadyInCompForStudent && (
                              <span className="text-amber-700 font-medium"> · Sudah terdaftar</span>
                            )}
                          </div>
                        </div>
                        {isSelected && (
                          <Check className="h-4 w-4 shrink-0 text-indigo-600" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {existingGmRegistration && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                {existingGmRegistration.status === RegistrationStatus.APPROVED ? (
                  <>Siswa ini sudah terdaftar dan berstatus <strong>APPROVED</strong> pada lomba tersebut.</>
                ) : (
                  <>Siswa ini memiliki pendaftaran berstatus <strong>{existingGmRegistration.status}</strong> pada lomba ini. Klik tombol di bawah untuk langsung menyetujuinya.</>
                )}
              </div>
            )}
          </div>

          <DialogFooter className="pt-2 border-t">
            <Button variant="outline" onClick={() => setIsGodModeOpen(false)} disabled={gmSubmitting}>
              Batal
            </Button>
            <Button
              onClick={handleGodModeSubmit}
              disabled={
                gmSubmitting ||
                !gmSelectedStudent ||
                !gmSelectedCompetition ||
                existingGmRegistration?.status === RegistrationStatus.APPROVED
              }
              className="bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              {gmSubmitting
                ? 'Memproses...'
                : existingGmRegistration && existingGmRegistration.status !== RegistrationStatus.APPROVED
                  ? 'Setujui Pendaftaran'
                  : 'Tambahkan'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
