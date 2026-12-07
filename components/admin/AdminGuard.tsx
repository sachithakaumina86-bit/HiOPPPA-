'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Lock, LogOut, ShieldAlert } from 'lucide-react';
import { useAdminAuth } from '@/lib/admin-auth';
import { DirectorModuleKey, PermissionAction, WorkspaceRole } from '@/lib/types';

function WorkspaceRoleGuard({
  requiredRole,
  loginPath,
  loadingLabel,
  deniedMessage,
  children,
}: {
  requiredRole: WorkspaceRole;
  loginPath: string;
  loadingLabel: string;
  deniedMessage: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { authReady, user, role, directorProfile, logout, authError } = useAdminAuth();

  useEffect(() => {
    if (authReady && !user) {
      router.replace(loginPath);
    }
  }, [authReady, loginPath, router, user]);

  if (!authReady || !user) {
    return (
      <div className="min-h-screen bg-[#f5f7f5] flex flex-col items-center justify-center px-4 text-center">
        <div className="w-11 h-11 rounded-full border-4 border-[#e8f5e9] border-t-[#1b5e20] animate-spin mb-4" />
        <p className="text-sm font-bold text-[#1b5e20]">{loadingLabel}</p>
      </div>
    );
  }

  const isDirectorDisabled = requiredRole === 'director' && role === 'director' && !directorProfile?.active;

  if (role !== requiredRole || isDirectorDisabled) {
    return (
      <div className="min-h-screen bg-[#f5f7f5] flex items-center justify-center px-4 py-16">
        <div className="max-w-md w-full bg-white rounded-2xl border border-[#e2e8e2] shadow-sm p-8 text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-[#ffdad6]/50 text-[#ba1a1a] flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-[#171c18]">Access Denied</h1>
            <p className="text-sm text-[#4a554a] mt-2 leading-relaxed">
              {isDirectorDisabled
                ? 'Your Director workspace account has been deactivated by the Owner.'
                : authError || deniedMessage}
            </p>
          </div>
          <div className="flex flex-col gap-2.5 pt-2">
            <button
              type="button"
              onClick={async () => {
                await logout();
                router.replace(loginPath);
              }}
              className="w-full py-2.5 px-4 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out &amp; Switch Account</span>
            </button>
            <Link
              href="/dashboard-selection"
              className="w-full py-2.5 px-4 rounded-lg border border-[#e2e8e2] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-[#171c18] text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Workspace Selection</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

export function AdminGuard({ children }: { children: React.ReactNode }) {
  return (
    <WorkspaceRoleGuard
      requiredRole="owner"
      loginPath="/admin/login"
      loadingLabel="Verifying Owner Website Dashboard access..."
      deniedMessage="Only the authorized HI OPPA Owner account can access the Website Dashboard CMS."
    >
      {children}
    </WorkspaceRoleGuard>
  );
}

export function OwnerGuard({ children }: { children: React.ReactNode }) {
  return (
    <WorkspaceRoleGuard
      requiredRole="owner"
      loginPath="/owner/login"
      loadingLabel="Verifying Owner Workspace access..."
      deniedMessage="Only the authorized HI OPPA Owner account can access the Owner Business Workspace."
    >
      {children}
    </WorkspaceRoleGuard>
  );
}

export function DirectorGuard({ children }: { children: React.ReactNode }) {
  return (
    <WorkspaceRoleGuard
      requiredRole="director"
      loginPath="/director/login"
      loadingLabel="Verifying Director Workspace access..."
      deniedMessage="Only an active authorized HI OPPA Director account can access the Director Operations Workspace."
    >
      {children}
    </WorkspaceRoleGuard>
  );
}

export function PermissionGuard({
  moduleKey,
  action = 'view',
  backHref = '/director',
  children,
}: {
  moduleKey: DirectorModuleKey;
  action?: PermissionAction;
  backHref?: string;
  children: React.ReactNode;
}) {
  const { hasPermission } = useAdminAuth();

  if (!hasPermission(moduleKey, action)) {
    return (
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-8 md:p-12 text-center max-w-xl mx-auto my-8 space-y-4 shadow-xs">
        <div className="w-12 h-12 rounded-2xl bg-[#e8f5e9] text-[#1b5e20] flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-extrabold text-[#171c18]">Module Access Restricted</h2>
        <p className="text-xs md:text-sm text-[#4a554a] leading-relaxed">
          This module requires Owner authorization or an updated Director permission grant.
          Contact the HI OPPA Owner to enable access if required for your operational role.
        </p>
        <Link
          href={backHref}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Return to Workspace Overview</span>
        </Link>
      </div>
    );
  }

  return <>{children}</>;
}
