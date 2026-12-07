'use client';

import React from 'react';
import { DirectorGuard } from '@/components/admin/AdminGuard';
import { ManagementWorkspacePage } from '@/components/management/ManagementWorkspacePage';

export default function DirectorOverviewPage() {
  return (
    <DirectorGuard>
      <ManagementWorkspacePage workspaceType="director" section="overview" />
    </DirectorGuard>
  );
}
