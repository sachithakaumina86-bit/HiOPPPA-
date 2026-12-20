'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { OwnerGuard } from '@/components/admin/AdminGuard';
import { ManagementWorkspacePage } from '@/components/management/ManagementWorkspacePage';
import { WorkspaceSectionSlug } from '@/components/management/WorkspaceShell';

const ALLOWED_SECTIONS = new Set<WorkspaceSectionSlug>([
  'overview',
  'orders',
  'courier-tracking',
  'walk-in-sales',
  'walk-in-history',
  'invoices',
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
  'finance',
  'expenses',
  'promotional-campaigns',
  'newsletter-subscribers',
  'users',
  'settings',
  'audit-logs',
  'data-protection',
]);

export default function OwnerSectionPage() {
  const params = useParams<{ section?: string | string[] }>();
  const rawParam = Array.isArray(params?.section) ? params.section[0] : params?.section;
  const rawSection = (rawParam || 'overview') as WorkspaceSectionSlug;
  const section: WorkspaceSectionSlug = ALLOWED_SECTIONS.has(rawSection)
    ? rawSection
    : 'overview';

  return (
    <OwnerGuard>
      <ManagementWorkspacePage workspaceType="owner" section={section} />
    </OwnerGuard>
  );
}
