import React, { useEffect, useState } from 'react';
import { getAllStudents } from '../../services/studentService';
import { getAllArchivedCompetitions, getAllCompetitions, getAwardedRegistrations } from '../../services/competitionService';
import { ACHIEVEMENT_POINTS_MATRIX, calculateAchievementPoints } from '../../services/achievementService';
import { Competition, CurationColor, MedalType, Student } from '../../types';
import { Trophy, Medal, Award, Crown, Info, ChevronDown, ChevronUp } from 'lucide-react';
import { Card, CardContent } from '../../components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
import { getFriendlyDisplayName } from '../../lib/utils';

interface LeaderboardEntry {
  student: Student;
  totalPoints: number;
  medals: {
    gold: number;
    silver: number;
    bronze: number;
    hm: number;
    participation: number;
  };
}

const CURATION_RULE_ROWS: Array<{
  color: CurationColor;
  label: string;
  sublabel: string;
  badgeClass: string;
}> = [
  {
    color: CurationColor.GOLD,
    label: 'Lomba Gold (Pemerintah)',
    sublabel: 'Bobot tertinggi (OSN, KSM, Puspresnas, dll.)',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  {
    color: CurationColor.GREEN,
    label: 'Lomba Hijau',
    sublabel: 'Sangat Disarankan (di bawah Gold)',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  },
  {
    color: CurationColor.YELLOW,
    label: 'Lomba Kuning',
    sublabel: 'Sangat Disarankan (hampir setara Hijau)',
    badgeClass: 'bg-yellow-100 text-yellow-800 border-yellow-300',
  },
  {
    color: CurationColor.ORANGE,
    label: 'Lomba Oranye',
    sublabel: 'Disarankan (di bawah Hijau/Kuning)',
    badgeClass: 'bg-orange-100 text-orange-800 border-orange-300',
  },
  {
    color: CurationColor.RED,
    label: 'Lomba Merah',
    sublabel: 'Tidak Disarankan (tidak dihitung ke poin/leaderboard)',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
  },
];

export function Leaderboard() {
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [showScoringRules, setShowScoringRules] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [students, activeCompetitions, archivedCompetitions, registrations] = await Promise.all([
          getAllStudents(),
          getAllCompetitions(),
          getAllArchivedCompetitions().catch(() => [] as Competition[]),
          getAwardedRegistrations(),
        ]);

        const competitionsMap = new Map<string, Competition>();
        archivedCompetitions.forEach((c) => competitionsMap.set(c.id, c));
        activeCompetitions.forEach((c) => competitionsMap.set(c.id, c));

        const pointsMap: Record<string, number> = {};
        const medalsMap: Record<string, { gold: number; silver: number; bronze: number; hm: number; participation: number }> = {};

        registrations.forEach((reg) => {
          if (!reg.finalResult) return;

          const comp = competitionsMap.get(reg.competitionId);
          // Lomba Merah tidak dihitung ke poin maupun leaderboard
          if (comp?.curationColor === CurationColor.RED) {
            return;
          }

          if (!pointsMap[reg.studentId]) pointsMap[reg.studentId] = 0;
          if (!medalsMap[reg.studentId]) {
            medalsMap[reg.studentId] = { gold: 0, silver: 0, bronze: 0, hm: 0, participation: 0 };
          }

          pointsMap[reg.studentId] += calculateAchievementPoints(comp?.curationColor, reg.finalResult);

          if (reg.finalResult === MedalType.GOLD) medalsMap[reg.studentId].gold += 1;
          else if (reg.finalResult === MedalType.SILVER) medalsMap[reg.studentId].silver += 1;
          else if (reg.finalResult === MedalType.BRONZE) medalsMap[reg.studentId].bronze += 1;
          else if (reg.finalResult === MedalType.FINALS) medalsMap[reg.studentId].hm += 1;
          else if (reg.finalResult === MedalType.PARTICIPANT) medalsMap[reg.studentId].participation += 1;
        });

        const uniqueStudents = Array.from(
          new Map(students.map((s) => [s.userId || s.id, s])).values()
        );

        const leaderboardData: LeaderboardEntry[] = uniqueStudents
          .map((student) => {
            const key = student.userId || student.id;
            return {
              student: {
                ...student,
                fullName: getFriendlyDisplayName(student.fullName, undefined, 'Siswa'),
              },
              totalPoints: pointsMap[key] || 0,
              medals: medalsMap[key] || { gold: 0, silver: 0, bronze: 0, hm: 0, participation: 0 },
            };
          })
          .filter((entry) => entry.totalPoints > 0);

        // Sort descending by total points, then by medal hierarchy as tie-breaker
        leaderboardData.sort((a, b) => {
          if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
          if (b.medals.gold !== a.medals.gold) return b.medals.gold - a.medals.gold;
          if (b.medals.silver !== a.medals.silver) return b.medals.silver - a.medals.silver;
          if (b.medals.bronze !== a.medals.bronze) return b.medals.bronze - a.medals.bronze;
          if (b.medals.hm !== a.medals.hm) return b.medals.hm - a.medals.hm;
          return a.student.fullName.localeCompare(b.student.fullName, 'id');
        });

        setLeaderboard(leaderboardData);
      } catch (error) {
        console.error('Failed to load leaderboard:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  if (loading) {
    return <div className="py-12 flex justify-center text-muted-foreground">Memuat Leaderboard...</div>;
  }

  const top3 = leaderboard.slice(0, 3);

  return (
    <div className="space-y-10">
      <div className="text-center space-y-2">
        <h1 className="text-4xl font-bold tracking-tight">Leaderboard Prestasi</h1>
        <p className="text-muted-foreground text-lg">
          Peringkat siswa berdasarkan bobot jenis lomba dan capaian prestasi tahun ini.
        </p>
        <div className="pt-1 flex justify-center">
          <button
            type="button"
            onClick={() => setShowScoringRules((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 bg-indigo-50/70 hover:bg-indigo-100/80 border border-indigo-200 rounded-md px-3 py-1.5 transition-colors cursor-pointer"
          >
            <Info className="w-3.5 h-3.5" />
            <span>Aturan Bobot Poin</span>
            {showScoringRules ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {showScoringRules && (
        <Card className="max-w-5xl mx-auto border-slate-200">
          <CardContent className="p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <h2 className="text-sm font-semibold text-foreground">Rincian Bobot Poin Berdasarkan Jenis Lomba</h2>
              <span className="text-xs text-muted-foreground">
                Termasuk lomba aktif &amp; arsip (kecuali Lomba Merah tidak dihitung)
              </span>
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40">
                    <TableHead>Jenis Lomba</TableHead>
                    <TableHead className="text-right">Emas</TableHead>
                    <TableHead className="text-right">Perak</TableHead>
                    <TableHead className="text-right">Perunggu</TableHead>
                    <TableHead className="text-right">Honorable Mention</TableHead>
                    <TableHead className="text-right">Partisipasi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {CURATION_RULE_ROWS.map((rule) => {
                    const rowPts = ACHIEVEMENT_POINTS_MATRIX[rule.color];
                    const isZero = rule.color === CurationColor.RED;
                    return (
                      <TableRow key={rule.color} className={isZero ? 'opacity-70' : ''}>
                        <TableCell>
                          <div className="flex flex-col gap-0.5">
                            <span className={`inline-flex w-fit items-center rounded border px-2 py-0.5 text-xs font-semibold ${rule.badgeClass}`}>
                              {rule.label}
                            </span>
                            <span className="text-[11px] text-muted-foreground">{rule.sublabel}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-mono font-semibold tabular-nums">{rowPts[MedalType.GOLD]}</TableCell>
                        <TableCell className="text-right font-mono font-semibold tabular-nums">{rowPts[MedalType.SILVER]}</TableCell>
                        <TableCell className="text-right font-mono font-semibold tabular-nums">{rowPts[MedalType.BRONZE]}</TableCell>
                        <TableCell className="text-right font-mono font-semibold tabular-nums">{rowPts[MedalType.FINALS]}</TableCell>
                        <TableCell className="text-right font-mono font-semibold tabular-nums">{rowPts[MedalType.PARTICIPANT]}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {leaderboard.length > 0 ? (
        <>
          {/* Podium for Top 3 */}
          <div className="flex flex-col md:flex-row items-end justify-center gap-6 pt-10">
            {/* Rank 2 */}
            {top3[1] && (
              <div className="flex flex-col items-center flex-1 max-w-[200px]">
                <div className="bg-slate-100 rounded-full w-20 h-20 flex items-center justify-center mb-4 shadow-sm border-2 border-slate-200 z-10">
                  <Medal className="w-10 h-10 text-slate-400" />
                </div>
                <div className="text-center mb-2">
                  <p className="font-bold line-clamp-1">{top3[1].student.fullName}</p>
                  <p className="text-sm font-semibold text-muted-foreground tabular-nums">{top3[1].totalPoints} Pts</p>
                </div>
                <div className="w-full bg-slate-200 h-32 rounded-t-lg flex justify-center">
                  <span className="text-slate-400 font-bold text-4xl mt-4">2</span>
                </div>
              </div>
            )}

            {/* Rank 1 */}
            {top3[0] && (
              <div className="flex flex-col items-center flex-1 max-w-[200px]">
                <div className="relative">
                  <Crown className="w-10 h-10 text-yellow-500 absolute -top-8 left-1/2 -translate-x-1/2 -rotate-12" />
                  <div className="bg-yellow-50 rounded-full w-24 h-24 flex items-center justify-center mb-4 shadow-md border-2 border-yellow-300 z-10">
                    <Trophy className="w-12 h-12 text-yellow-500" />
                  </div>
                </div>
                <div className="text-center mb-2">
                  <p className="font-bold text-lg line-clamp-1">{top3[0].student.fullName}</p>
                  <p className="text-sm font-bold text-yellow-600 tabular-nums">{top3[0].totalPoints} Pts</p>
                </div>
                <div className="w-full bg-yellow-100 h-40 rounded-t-lg flex justify-center border-t-4 border-yellow-300">
                  <span className="text-yellow-600 font-bold text-5xl mt-4">1</span>
                </div>
              </div>
            )}

            {/* Rank 3 */}
            {top3[2] && (
              <div className="flex flex-col items-center flex-1 max-w-[200px]">
                <div className="bg-orange-50 rounded-full w-20 h-20 flex items-center justify-center mb-4 shadow-sm border-2 border-orange-200 z-10">
                  <Award className="w-10 h-10 text-orange-400" />
                </div>
                <div className="text-center mb-2">
                  <p className="font-bold line-clamp-1">{top3[2].student.fullName}</p>
                  <p className="text-sm font-semibold text-muted-foreground tabular-nums">{top3[2].totalPoints} Pts</p>
                </div>
                <div className="w-full bg-orange-100 h-24 rounded-t-lg flex justify-center">
                  <span className="text-orange-400 font-bold text-4xl mt-4">3</span>
                </div>
              </div>
            )}
          </div>

          {/* Table for All Leaderboard Entries */}
          {leaderboard.length > 0 && (
            <Card className="max-w-6xl mx-auto mt-12">
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="w-20 text-center">Peringkat</TableHead>
                      <TableHead>Nama Siswa</TableHead>
                      <TableHead className="text-center">Emas</TableHead>
                      <TableHead className="text-center">Perak</TableHead>
                      <TableHead className="text-center">Perunggu</TableHead>
                      <TableHead className="text-center">Honorable Mention</TableHead>
                      <TableHead className="text-center">Partisipasi Lomba</TableHead>
                      <TableHead className="text-right">Total Poin</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {leaderboard.map((entry, index) => (
                      <TableRow key={entry.student.userId || entry.student.id || `entry-${index}`}>
                        <TableCell className="text-center font-semibold text-muted-foreground tabular-nums">
                          {index + 1}
                        </TableCell>
                        <TableCell className="font-medium">{entry.student.fullName}</TableCell>
                        <TableCell className="text-center font-semibold text-yellow-600 tabular-nums">{entry.medals.gold}</TableCell>
                        <TableCell className="text-center font-semibold text-slate-400 tabular-nums">{entry.medals.silver}</TableCell>
                        <TableCell className="text-center font-semibold text-orange-600 tabular-nums">{entry.medals.bronze}</TableCell>
                        <TableCell className="text-center font-semibold text-blue-600 tabular-nums">{entry.medals.hm}</TableCell>
                        <TableCell className="text-center font-semibold text-green-600 tabular-nums">{entry.medals.participation}</TableCell>
                        <TableCell className="text-right font-bold text-lg tabular-nums">{entry.totalPoints}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </>
      ) : (
        <div className="py-12 text-center text-muted-foreground">
          Belum ada data prestasi.
        </div>
      )}
    </div>
  );
}
