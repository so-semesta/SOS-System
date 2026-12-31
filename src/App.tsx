/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { MainLayout } from './components/layout/MainLayout';
import { Dashboard } from './pages/Dashboard';
import { Login } from './pages/Login';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { UserRole } from './types/auth';
import { MyProfile } from './pages/student/MyProfile';
import { StudentsDirectory } from './pages/admin/StudentsDirectory';
import { Guidance } from './pages/student/Guidance';
import { GuidanceMonitor } from './pages/admin/GuidanceMonitor';
import { Toaster } from './components/ui/sonner';

import { Competitions } from './pages/student/Competitions';
import { CompetitionsAdmin } from './pages/admin/CompetitionsAdmin';
import { RegistrationApprovals } from './pages/admin/RegistrationApprovals';
import { Leaderboard } from './pages/student/Leaderboard';
import { OSN } from './pages/OSNCorner';
import { Classroom } from './pages/Classroom';
import { UsersManagement } from './pages/management/UsersManagement';

import { PublicHome } from './pages/PublicHome';
import { InternalHome } from './pages/InternalHome';
import { PublicPermitVerification } from './pages/public/PublicPermitVerification';
import { PublicPermitPdfViewer } from './pages/public/PublicPermitPdfViewer';
import { StudentDevicePermit } from './pages/student/StudentDevicePermit';
import { AdminDevicePermits } from './pages/admin/AdminDevicePermits';
import { ParentsManagement } from './pages/admin/ParentsManagement';
import { ParentPortal } from './pages/parent/ParentPortal';
import { AchievementsRecap } from './pages/admin/AchievementsRecap';
import { Recap2026 } from './pages/Recap2026';

// Komponen helper agar Dashboard melakukan hal yang tepat berdasarkan role
const RootRedirect = () => {
  const { userRole } = useAuth();
  if (userRole === UserRole.PARENT) return <Navigate to="/parent" replace />;
  if (userRole === UserRole.STUDENT) return <Navigate to="/home" replace />;
  if (userRole === UserRole.ADMIN || userRole === UserRole.MANAGEMENT) return <Navigate to="/home" replace />;
  return <Navigate to="/home" replace />;
};

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* PUBLIC ROUTES (TANPA LOGIN - AKSES QR CODE RESMI) */}
          <Route path="/" element={<PublicHome />} />
          <Route path="/login" element={<Login />} />
          <Route path="/permit/:id" element={<PublicPermitVerification />} />
          <Route path="/permit" element={<PublicPermitVerification />} />
          <Route path="/permit/pdf/:unit" element={<PublicPermitPdfViewer />} />
          <Route path="/api/device-permits/pdf/:unit" element={<PublicPermitPdfViewer />} />
          <Route path="/verify-device/:id" element={<PublicPermitVerification />} />
          
          <Route element={<ProtectedRoute />}>
            <Route element={<MainLayout />}>
              <Route path="/dashboard" element={<RootRedirect />} />

              {/* RECAP 2026 (ALL AUTHENTICATED ROLES) */}
              <Route
                element={
                  <ProtectedRoute
                    allowedRoles={[
                      UserRole.SOS,
                      UserRole.STUDENT,
                      UserRole.PARENT,
                      UserRole.ADMIN,
                      UserRole.ADMIN_SOS,
                      UserRole.ADMIN_STUDENT,
                      UserRole.MANAGEMENT,
                    ]}
                  />
                }
              >
                <Route path="/recap-2026" element={<Recap2026 />} />
              </Route>

              {/* INTERNAL HOME & LEADERBOARD (NON-PARENT) */}
              <Route element={<ProtectedRoute allowedRoles={[UserRole.SOS, UserRole.STUDENT, UserRole.ADMIN, UserRole.ADMIN_SOS, UserRole.ADMIN_STUDENT, UserRole.MANAGEMENT]} />}>
                <Route path="/home" element={<InternalHome />} />
                <Route path="/leaderboard" element={<Leaderboard />} />
              </Route>

              {/* PARENT PORTAL ROUTES */}
              <Route element={<ProtectedRoute allowedRoles={[UserRole.PARENT]} />}>
                <Route path="/parent" element={<ParentPortal />} />
              </Route>
              
              {/* STUDENT & SOS ROUTES */}
              <Route element={<ProtectedRoute allowedRoles={[UserRole.SOS, UserRole.STUDENT]} />}>
                <Route path="/profile" element={<MyProfile />} />
                <Route path="/competitions" element={<Competitions />} />
                <Route path="/guidance" element={<Guidance />} />
                <Route path="/osn-corner" element={<OSN />} />
                <Route path="/classroom" element={<Classroom />} />
                <Route path="/device-permit" element={<StudentDevicePermit />} />
              </Route>

              {/* ADMIN & MANAGEMENT ROUTES */}
              <Route element={<ProtectedRoute allowedRoles={[UserRole.ADMIN, UserRole.ADMIN_SOS, UserRole.ADMIN_STUDENT, UserRole.MANAGEMENT]} />}>
                <Route path="/analytics" element={<Dashboard />} />
                <Route path="/admin/students" element={<StudentsDirectory />} />
                <Route path="/admin/achievements" element={<AchievementsRecap />} />
                <Route path="/admin/parents" element={<ParentsManagement />} />
                <Route path="/admin/competitions" element={<CompetitionsAdmin />} />
                <Route path="/admin/registrations" element={<RegistrationApprovals />} />
                <Route path="/admin/guidance" element={<GuidanceMonitor />} />
                <Route path="/admin/osn" element={<OSN />} />
                <Route path="/admin/device-permits" element={<AdminDevicePermits />} />
              </Route>

              {/* MANAGEMENT ONLY ROUTES */}
              <Route element={<ProtectedRoute allowedRoles={[UserRole.MANAGEMENT]} />}>
                <Route path="/management/users" element={<UsersManagement />} />
              </Route>
              
            </Route>
          </Route>
        </Routes>
      </BrowserRouter>
      <Toaster position="top-right" richColors />
    </AuthProvider>
  );
}
