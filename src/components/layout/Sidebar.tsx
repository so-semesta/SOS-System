import React from 'react';
import { cn } from '../../lib/utils';
import { Button, buttonVariants } from '../ui/button';
import { useAuth } from '../../context/AuthContext';
import { 
  GraduationCap, 
  Users, 
  CalendarDays, 
  BookOpen, 
  Settings, 
  BarChart, 
  Trophy,
  Laptop,
  UserCheck,
  Award,
  PlayCircle
} from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { UserRole } from '../../types/auth';
import { LOGO_BASE64 } from '../../lib/constants';

interface SidebarProps {
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
}

export function Sidebar({ isOpen, setIsOpen }: SidebarProps) {
  const { userRole } = useAuth();
  const location = useLocation();

  const navItems = [
    // SEMUA ROLE
    { name: 'Recap 2026', icon: PlayCircle, path: '/recap-2026', roles: [UserRole.SOS, UserRole.STUDENT, UserRole.PARENT, UserRole.ADMIN, UserRole.ADMIN_SOS, UserRole.ADMIN_STUDENT, UserRole.MANAGEMENT] },
    { name: 'Home', icon: CalendarDays, path: '/home', roles: [UserRole.SOS, UserRole.STUDENT, UserRole.ADMIN, UserRole.ADMIN_SOS, UserRole.ADMIN_STUDENT, UserRole.MANAGEMENT] },
    { name: 'Dashboard Analitik', icon: BarChart, path: '/analytics', roles: [UserRole.ADMIN, UserRole.ADMIN_SOS, UserRole.ADMIN_STUDENT, UserRole.MANAGEMENT] },
    { name: 'Leaderboard', icon: Trophy, path: '/leaderboard', roles: [UserRole.SOS, UserRole.STUDENT, UserRole.ADMIN, UserRole.ADMIN_SOS, UserRole.ADMIN_STUDENT, UserRole.MANAGEMENT] },
    
    // PARENT
    { name: 'Portal Orang Tua', icon: UserCheck, path: '/parent', roles: [UserRole.PARENT] },

    // STUDENT & SOS
    { name: 'Profil Saya', icon: Users, path: '/profile', roles: [UserRole.SOS, UserRole.STUDENT] },
    { name: 'Izin Device', icon: Laptop, path: '/device-permit', roles: [UserRole.SOS, UserRole.STUDENT] },
    { name: 'Lomba', icon: Trophy, path: '/competitions', roles: [UserRole.SOS, UserRole.STUDENT] },
    { name: 'Guidance', icon: BookOpen, path: '/guidance', roles: [UserRole.SOS, UserRole.STUDENT] },
    { name: 'OSN Corner', icon: GraduationCap, path: '/osn-corner', roles: [UserRole.SOS, UserRole.STUDENT] },
    { name: 'Classroom', icon: CalendarDays, path: '/classroom', roles: [UserRole.SOS, UserRole.STUDENT] },

    // ADMIN & MANAGEMENT
    { name: 'Izin Device', icon: Laptop, path: '/admin/device-permits', roles: [UserRole.ADMIN, UserRole.ADMIN_SOS, UserRole.ADMIN_STUDENT, UserRole.MANAGEMENT] },
    { name: 'Manajemen Siswa', icon: Users, path: '/admin/students', roles: [UserRole.ADMIN, UserRole.ADMIN_SOS, UserRole.ADMIN_STUDENT, UserRole.MANAGEMENT] },
    { name: 'Rekap Prestasi & CV', icon: Award, path: '/admin/achievements', roles: [UserRole.ADMIN, UserRole.ADMIN_SOS, UserRole.ADMIN_STUDENT, UserRole.MANAGEMENT] },
    { name: 'Akun Orang Tua', icon: UserCheck, path: '/admin/parents', roles: [UserRole.ADMIN, UserRole.ADMIN_SOS, UserRole.ADMIN_STUDENT, UserRole.MANAGEMENT] },
    { name: 'Manajemen Lomba', icon: Trophy, path: '/admin/competitions', roles: [UserRole.ADMIN, UserRole.ADMIN_SOS, UserRole.ADMIN_STUDENT, UserRole.MANAGEMENT] },
    { name: 'Perizinan Lomba', icon: CalendarDays, path: '/admin/registrations', roles: [UserRole.ADMIN, UserRole.ADMIN_SOS, UserRole.ADMIN_STUDENT, UserRole.MANAGEMENT] },
    { name: 'Review Guidance', icon: BookOpen, path: '/admin/guidance', roles: [UserRole.ADMIN, UserRole.ADMIN_SOS, UserRole.ADMIN_STUDENT, UserRole.MANAGEMENT] },
    { name: 'Manajemen OSN', icon: GraduationCap, path: '/admin/osn', roles: [UserRole.ADMIN, UserRole.ADMIN_SOS, UserRole.ADMIN_STUDENT, UserRole.MANAGEMENT] },

    // MANAGEMENT ONLY
    { name: 'Manajemen User', icon: Settings, path: '/management/users', roles: [UserRole.MANAGEMENT] },
  ];

  const filteredNavItems = navItems.filter((item) => {
    if (!userRole) return false;
    return item.roles.includes(userRole);
  });

  return (
    <>
      <div 
        className={cn(
          "fixed inset-0 z-40 bg-background/80 backdrop-blur-sm md:hidden print:hidden",
          isOpen ? "block" : "hidden"
        )}
        onClick={() => setIsOpen(false)}
      />
      <div className={cn(
        "fixed inset-y-0 left-0 z-50 w-64 border-r bg-background transition-transform duration-300 md:relative md:translate-x-0 flex flex-col print:hidden",
        isOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        <div className="flex h-16 items-center border-b px-6">
          <img src={LOGO_BASE64} alt="Logo" className="h-6 w-6 mr-2 object-contain" />
          <span className="font-bold tracking-tight">SOS System (Beta)</span>
        </div>
        <div className="flex-1 overflow-auto py-4">
          <nav className="grid gap-1 px-2">
            {filteredNavItems.map((item) => {
              const isActive = location.pathname === item.path;
              const isRecap = item.path === '/recap-2026';
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={cn(
                    buttonVariants({ variant: isActive ? "secondary" : "ghost" }),
                    "justify-start whitespace-nowrap shrink-0",
                    isActive
                      ? isRecap
                        ? "bg-emerald-600 text-white hover:bg-emerald-700 hover:text-white"
                        : "bg-secondary"
                      : isRecap
                        ? "text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 dark:text-emerald-400 dark:hover:bg-emerald-950/40 font-semibold"
                        : ""
                  )}
                  onClick={() => setIsOpen(false)}
                >
                  <item.icon className="mr-2 h-4 w-4 shrink-0" />
                  {item.name}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>
    </>
  );
}
