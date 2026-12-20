'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { DirectorGuard } from '@/components/admin/AdminGuard';
import { ManagementWorkspacePage } from '@/components/management/ManagementWorkspacePage';
import { WorkspaceSectionSlug } from '@/components/management/WorkspaceShell';

const ALLOWED_SECTIONS = new Set<WorkspaceSectionSlug>([
  'overview',
  'orders',
  'courier-tracking',
  'inventory',
  'packaging-materials',
  'suppliers',
  'purchase-orders',
  'landed-cost',
  'customers',
  'products',
  'pricing',
  'categories',
  'brands',
  'collections',
  'offers',
  'returns',
  'coupons',
  'letterhead',
  'reports',
  'notifications',
  'coordination',
  'activity',
  'walk-in-sales',
  'walk-in-history',
  'invoices',
  'finance',
  'expenses',
  'users',
  'settings',
  'audit-logs',
  'data-protection',
]);

export default function DirectorSectionPage() {
  const params = useParams<{ section?: string | string[] }>();
  const rawParam = Array.isArray(params?.section) ? params.section[0] : params?.section;
  const rawSection = (rawParam || 'overview') as WorkspaceSectionSlug;
  const section: WorkspaceSectionSlug = ALLOWED_SECTIONS.has(rawSection)
    ? rawSection
    : 'overview';

  return (
    <DirectorGuard>
      <ManagementWorkspacePage workspaceType="director" section={section} />
    </DirectorGuard>
  );
}
