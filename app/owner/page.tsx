'use client';

import React from 'react';
import { OwnerGuard } from '@/components/admin/AdminGuard';
import { ManagementWorkspacePage } from '@/components/management/ManagementWorkspacePage';

export default function OwnerOverviewPage() {
  return (
    <OwnerGuard>
      <ManagementWorkspacePage workspaceType="owner" section="overview" />
    </OwnerGuard>
  );
}
