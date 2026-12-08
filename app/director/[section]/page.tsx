'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { DirectorGuard } from '@/components/admin/AdminGuard';
import { ManagementWorkspacePage } from '@/components/management/ManagementWorkspacePage';
import { WorkspaceSectionSlug } from '@/components/management/WorkspaceShell';

const ALLOWED_SECTIONS = new Set<WorkspaceSectionSlug>([
  'overview',
  'orders',
  'inventory',
  'suppliers',
  'purchase-orders',
  'customers',
  'products',
  'categories',
  'brands',
  'collections',
  'offers',
  'returns',
  'coupons',
  'reports',
  'notifications',
  'coordination',
  'activity',
  'finance',
  'users',
  'settings',
  'audit-logs',
]);

export default function DirectorSectionPage() {
  const params = useParams<{ section: string }>();
  const rawSection = (params?.section || 'overview') as WorkspaceSectionSlug;
  const section: WorkspaceSectionSlug = ALLOWED_SECTIONS.has(rawSection)
    ? rawSection
    : 'overview';

  return (
    <DirectorGuard>
      <ManagementWorkspacePage workspaceType="director" section={section} />
    </DirectorGuard>
  );
}
