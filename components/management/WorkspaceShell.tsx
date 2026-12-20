'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  Award,
  BadgePercent,
  BarChart3,
  Bell,
  Boxes,
  Building2,
  ChevronDown,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FileCheck2,
  FileSignature,
  FileText,
  FolderTree,
  Globe,
  Layers,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Package,
  PackageCheck,
  Receipt,
  ReceiptText,
  RotateCcw,
  Route,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Ship,
  ShoppingBag,
  Sparkles,
  Store,
  Tag,
  TicketPercent,
  Timer,
  Truck,
  Users,
  UserCog,
  X,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { StoreImage } from '@/components/StoreImage';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  markAllNotificationsRead,
  markNotificationRead,
  subscribeManagementCollection,
} from '@/lib/management-service';
import { isOwnerOnlyModule } from '@/lib/rbac';
import { DirectorModuleKey, NotificationRecord, WorkspaceRole } from '@/lib/types';

export type WorkspaceSectionSlug =
  | 'overview'
  | 'orders'
  | 'courier-tracking'
  | 'walk-in-sales'
  | 'walk-in-history'
  | 'invoices'
  | 'inventory'
  | 'packaging-materials'
  | 'suppliers'
  | 'purchase-orders'
  | 'landed-cost'
  | 'customers'
  | 'products'
  | 'pricing'
  | 'categories'
  | 'brands'
  | 'collections'
  | 'offers'
  | 'returns'
  | 'coupons'
  | 'coordination'
  | 'letterhead'
  | 'reports'
  | 'notifications'
  | 'activity'
  | 'finance'
  | 'expenses'
  | 'promotional-campaigns'
  | 'newsletter-subscribers'
  | 'users'
  | 'settings'
  | 'audit-logs'
  | 'data-protection';

interface NavItem {
  slug: WorkspaceSectionSlug;
  moduleKey: DirectorModuleKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: 'Command Center',
    items: [
      { slug: 'overview', moduleKey: 'dashboard', label: 'Overview', icon: LayoutDashboard },
      { slug: 'orders', moduleKey: 'orders', label: 'Orders', icon: ShoppingBag },
      { slug: 'courier-tracking', moduleKey: 'courierTracking', label: 'Courier & Tracking', icon: Route },
      { slug: 'walk-in-sales', moduleKey: 'walkInSales', label: 'Walk-in Sales (POS)', icon: Store },
      { slug: 'walk-in-history', moduleKey: 'walkInSales', label: 'Walk-in History', icon: Receipt },
      { slug: 'invoices', moduleKey: 'invoices', label: 'Invoices', icon: FileText },
      { slug: 'inventory', moduleKey: 'inventory', label: 'Inventory & Stock', icon: Boxes },
      { slug: 'packaging-materials', moduleKey: 'packagingMaterials', label: 'Packaging Materials Inventory', icon: PackageCheck },
      { slug: 'suppliers', moduleKey: 'suppliers', label: 'Suppliers', icon: Building2 },
      { slug: 'purchase-orders', moduleKey: 'purchaseOrders', label: 'Purchase Orders', icon: Truck },
      { slug: 'landed-cost', moduleKey: 'landedCosts', label: 'Landed Cost Calculator', icon: Ship },
    ],
  },
  {
    label: 'Catalog & Retention',
    items: [
      { slug: 'products', moduleKey: 'products', label: 'Products Catalog', icon: Package },
      { slug: 'pricing', moduleKey: 'pricing', label: 'Pricing & Tiers', icon: BadgePercent },
      { slug: 'categories', moduleKey: 'categories', label: 'Categories', icon: FolderTree },
      { slug: 'brands', moduleKey: 'brands', label: 'Brands', icon: Award },
      { slug: 'collections', moduleKey: 'collections', label: 'Collections', icon: Layers },
      { slug: 'offers', moduleKey: 'offers', label: 'Offers & Deals', icon: Tag },
      { slug: 'customers', moduleKey: 'customers', label: 'Customers CRM', icon: Users },
      { slug: 'returns', moduleKey: 'returns', label: 'Returns & Refunds', icon: RotateCcw },
      { slug: 'coupons', moduleKey: 'coupons', label: 'Coupons', icon: TicketPercent },
      { slug: 'coordination', moduleKey: 'dashboard', label: 'Website Coordination', icon: FileCheck2 },
      { slug: 'letterhead', moduleKey: 'dashboard', label: 'Letterhead Generator', icon: FileSignature },
    ],
  },
  {
    label: 'Analytics & Alerts',
    items: [
      { slug: 'reports', moduleKey: 'reports', label: 'Reports & Exports', icon: BarChart3 },
      { slug: 'notifications', moduleKey: 'notifications', label: 'Notifications', icon: Bell },
      { slug: 'activity', moduleKey: 'dashboard', label: 'My Activity History', icon: Clock },
    ],
  },
  {
    label: 'Owner Governance',
    items: [
      { slug: 'promotional-campaigns', moduleKey: 'promotionalCampaigns', label: 'Promotional Campaigns', icon: Timer },
      { slug: 'expenses', moduleKey: 'expenses', label: 'Expense Management', icon: ReceiptText },
      { slug: 'newsletter-subscribers', moduleKey: 'newsletterSubscribers', label: 'Newsletter Subscribers', icon: Mail },
      { slug: 'users', moduleKey: 'users', label: 'Director Users & RBAC', icon: UserCog },
      { slug: 'settings', moduleKey: 'businessSettings', label: 'Business Settings', icon: Settings },
      { slug: 'audit-logs', moduleKey: 'auditLogs', label: 'Complete Audit Logs', icon: Activity },
      { slug: 'data-protection', moduleKey: 'dataProtection', label: 'Data Protection & Deletion Control', icon: ShieldAlert },
    ],
  },
];

export function WorkspaceShell({
  workspaceType,
  title,
  subtitle,
  actions,
  children,
}: {
  workspaceType: WorkspaceRole;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, adminProfile, directorProfile, hasPermission, logout } = useAdminAuth();
  const { websiteSettings } = useCms();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);

  const basePath = workspaceType === 'owner' ? '/owner' : '/director';

  const resolveNotificationHref = (linkHref?: string): string => {
    if (!linkHref || !linkHref.startsWith('/')) {
      return `${basePath}/notifications`;
    }
    if (linkHref.startsWith('/owner/')) {
      return `${basePath}${linkHref.slice('/owner'.length)}`;
    }
    if (linkHref.startsWith('/director/')) {
      return `${basePath}${linkHref.slice('/director'.length)}`;
    }
    return `${basePath}${linkHref}`;
  };

  const canViewNotifications = workspaceType === 'owner' || hasPermission('notifications', 'view');

  useEffect(() => {
    if (!canViewNotifications) {
      return;
    }
    const unsub = subscribeManagementCollection<NotificationRecord>(
      'notifications',
      (items) => {
        const filtered =
          workspaceType === 'owner'
            ? items
            : items.filter((n) => n.targetRole === 'all' || n.targetRole === 'director');
        setNotifications(filtered);
      },
      { orderByField: 'createdAt', direction: 'desc', maxItems: 25 }
    );
    return () => unsub();
  }, [canViewNotifications, workspaceType]);

  const visibleNotifications = useMemo(
    () => (canViewNotifications ? notifications : []),
    [canViewNotifications, notifications]
  );

  const unreadCount = useMemo(
    () => visibleNotifications.filter((n) => !n.read).length,
    [visibleNotifications]
  );

  const visibleGroups = useMemo(() => {
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (item.slug === 'activity' && workspaceType === 'owner') {
          return false;
        }
        if (workspaceType !== 'owner' && isOwnerOnlyModule(item.moduleKey)) {
          return false;
        }
        if (item.slug === 'expenses') {
          return (
            workspaceType === 'owner' ||
            hasPermission('expenses', 'view') ||
            hasPermission('finance', 'view')
          );
        }
        return workspaceType === 'owner' || hasPermission(item.moduleKey, 'view');
      }),
    })).filter((group) => group.items.length > 0);
  }, [hasPermission, workspaceType]);

  const handleLogout = async () => {
    await logout();
    router.replace('/dashboard-selection');
  };

  const displayName =
    workspaceType === 'owner'
      ? adminProfile?.displayName || 'HI OPPA Owner'
      : directorProfile?.displayName || 'HI OPPA Director';

  const navContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#e6ebe6]">
      <div className="px-5 py-4 border-b border-[#e6ebe6] flex items-center justify-between gap-2">
        <Link href={basePath} className="flex items-center gap-2.5 min-w-0">
          <StoreImage
            src={websiteSettings.logoUrl || '/assets/aistudio/hi-oppa-logo_a658686b.png'}
            alt={websiteSettings.websiteName || 'HI OPPA'}
            priority
            className="h-8 w-auto object-contain shrink-0"
          />
          <div className="min-w-0">
            <div className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20] truncate">
              {workspaceType === 'owner' ? 'Owner Workspace' : 'Director Workspace'}
            </div>
            <div className="text-[10px] font-semibold text-[#4a554a] truncate">
              {workspaceType === 'owner'
                ? 'Full Business Control'
                : directorProfile?.department || 'Operations Suite'}
            </div>
          </div>
        </Link>
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-[#4a554a] hover:bg-[#f5f7f5]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {visibleGroups.map((group) => (
          <div key={group.label}>
            <div className="px-3 mb-1.5 text-[10px] font-extrabold uppercase tracking-widest text-[#717a6d]">
              {group.label}
            </div>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const href = item.slug === 'overview' ? basePath : `${basePath}/${item.slug}`;
                const active =
                  item.slug === 'overview'
                    ? pathname === basePath
                    : pathname === href || pathname.startsWith(`${href}/`);

                return (
                  <li key={item.slug}>
                    <Link
                      href={href}
                      onClick={() => setSidebarOpen(false)}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                        active
                          ? 'bg-[#1b5e20] text-white shadow-xs'
                          : 'text-[#171c18] hover:bg-[#f5f7f5] hover:text-[#1b5e20]'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-[#a5d6a7]' : 'text-[#388e3c]'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      <div className="p-3 border-t border-[#e6ebe6] space-y-2 bg-[#f5f7f5]">
        {workspaceType === 'owner' && (
          <Link
            href="/admin"
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-[11px] font-bold transition-colors"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Website CMS</span>
          </Link>
        )}
        <Link
          href="/dashboard-selection"
          className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#e8f5e9]/60 text-[11px] font-bold text-[#171c18] transition-colors"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#388e3c]" />
          <span>Switch Workspace</span>
        </Link>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#ffdad6]/40 hover:text-[#ba1a1a] text-[11px] font-bold text-[#4a554a] transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f5f7f5] text-[#171c18] flex">
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {navContent}
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="fixed inset-0 bg-black/45" onClick={() => setSidebarOpen(false)} />
          <div className="fixed inset-y-0 left-0 w-64 z-10">{navContent}</div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#e6ebe6]">
          <div className="px-4 md:px-8 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                aria-label="Open menu"
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-2 rounded-lg border border-[#e6ebe6] text-[#171c18] hover:bg-[#f5f7f5]"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-base md:text-lg font-extrabold text-[#171c18] truncate">
                    {title}
                  </h1>
                  <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold uppercase tracking-wider">
                    <ShieldCheck className="w-3 h-3 text-[#388e3c]" />
                    {workspaceType === 'owner' ? 'Owner Verified' : 'Director Active'}
                  </span>
                </div>
                {subtitle && (
                  <p className="text-[11px] text-[#4a554a] truncate hidden sm:block">{subtitle}</p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold transition-colors shadow-xs"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">View Storefront</span>
              </Link>

              {canViewNotifications && (
                <div className="relative">
                  <button
                    type="button"
                    aria-label="System Notifications"
                    onClick={() => setNotifOpen((p) => !p)}
                    className="relative p-2 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-[#171c18] transition-colors"
                  >
                    <Bell className="w-4 h-4 text-[#1b5e20]" />
                    {unreadCount > 0 && (
                      <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#4caf50] text-white text-[9px] font-extrabold flex items-center justify-center">
                        {Math.min(9, unreadCount)}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-10"
                        onClick={() => setNotifOpen(false)}
                      />
                      <div className="absolute right-0 mt-2 w-80 bg-white rounded-xl border border-[#e6ebe6] shadow-xl z-20 p-4">
                        <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#e6ebe6]">
                          <span className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20] flex items-center gap-1.5">
                            <ClipboardCheck className="w-3.5 h-3.5" />
                            <span>Operations Alerts</span>
                          </span>
                          {unreadCount > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                void markAllNotificationsRead(
                                  visibleNotifications.filter((n) => !n.read).map((n) => n.id)
                                )
                              }
                              className="text-[10px] font-bold text-[#388e3c] hover:underline"
                            >
                              Mark all read
                            </button>
                          )}
                        </div>
                        {visibleNotifications.length === 0 ? (
                          <p className="text-xs text-[#4a554a] py-4 text-center">
                            No operational notifications yet.
                          </p>
                        ) : (
                          <ul className="space-y-2 max-h-72 overflow-y-auto pr-1">
                            {visibleNotifications.slice(0, 8).map((n) => (
                              <li
                                key={n.id}
                                onClick={() => {
                                  if (!n.read) void markNotificationRead(n.id);
                                  setNotifOpen(false);
                                  router.push(resolveNotificationHref(n.linkHref));
                                }}
                                className={`text-xs p-2.5 rounded-lg border cursor-pointer transition-colors ${
                                  n.read
                                    ? 'bg-[#f5f7f5] border-[#e6ebe6]'
                                    : 'bg-[#e8f5e9]/70 border-[#a5d6a7]'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 mb-0.5">
                                  <span className="text-[10px] font-bold uppercase text-[#1b5e20]">
                                    {n.category} &bull; {n.severity}
                                  </span>
                                  <span className="text-[10px] text-[#717a6d]">
                                    {n.createdAt
                                      ? new Date(n.createdAt).toLocaleDateString()
                                      : ''}
                                  </span>
                                </div>
                                <p className="font-bold text-[#171c18]">{n.title}</p>
                                <p className="text-[11px] text-[#4a554a] leading-snug">{n.message}</p>
                              </li>
                            ))}
                          </ul>
                        )}
                        <div className="pt-2 mt-2 border-t border-[#e6ebe6] text-center">
                          <Link
                            href={`${basePath}/notifications`}
                            onClick={() => setNotifOpen(false)}
                            className="text-[11px] font-bold text-[#1b5e20] hover:underline"
                          >
                            Open Notifications Center &rarr;
                          </Link>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileOpen((p) => !p)}
                  className="hidden md:flex items-center gap-2 pl-2 pr-3 py-1 rounded-full bg-[#f5f7f5] hover:bg-[#e8f5e9]/70 border border-[#e6ebe6] transition-colors"
                >
                  <span className="w-6 h-6 rounded-full bg-[#1b5e20] text-white text-[10px] font-extrabold flex items-center justify-center uppercase">
                    {displayName.charAt(0)}
                  </span>
                  <div className="leading-tight max-w-[140px] text-left">
                    <div className="text-[11px] font-bold text-[#171c18] truncate">
                      {displayName}
                    </div>
                    <div className="text-[9px] text-[#4a554a] truncate">{user?.email}</div>
                  </div>
                  <ChevronDown className="w-3.5 h-3.5 text-[#4a554a]" />
                </button>

                {profileOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-10"
                      onClick={() => setProfileOpen(false)}
                    />
                    <div className="absolute right-0 mt-2 w-60 bg-white rounded-xl border border-[#e6ebe6] shadow-xl z-20 p-3 space-y-2 text-xs">
                      <div className="pb-2 border-b border-[#e6ebe6]">
                        <div className="font-extrabold text-[#171c18] truncate">{displayName}</div>
                        <div className="text-[11px] text-[#4a554a] truncate">{user?.email}</div>
                        <span className="inline-block mt-1 px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-extrabold uppercase">
                          {workspaceType === 'owner'
                            ? 'Owner Role'
                            : `Director${directorProfile?.department ? ` · ${directorProfile.department}` : ''}`}
                        </span>
                      </div>
                      <Link
                        href={workspaceType === 'owner' ? '/owner/audit-logs' : '/director/activity'}
                        onClick={() => setProfileOpen(false)}
                        className="block px-2.5 py-1.5 rounded-lg hover:bg-[#f5f7f5] font-semibold text-[#171c18]"
                      >
                        {workspaceType === 'owner' ? 'Complete Audit Logs' : 'My Activity History'}
                      </Link>
                      {workspaceType === 'director' && hasPermission('auditLogs', 'view') && (
                        <Link
                          href="/director/audit-logs"
                          onClick={() => setProfileOpen(false)}
                          className="block px-2.5 py-1.5 rounded-lg hover:bg-[#f5f7f5] font-semibold text-[#171c18]"
                        >
                          Complete Audit Logs
                        </Link>
                      )}
                      <Link
                        href={`${basePath}/coordination`}
                        onClick={() => setProfileOpen(false)}
                        className="block px-2.5 py-1.5 rounded-lg hover:bg-[#f5f7f5] font-semibold text-[#171c18]"
                      >
                        Website Coordination
                      </Link>
                      <Link
                        href="/dashboard-selection"
                        onClick={() => setProfileOpen(false)}
                        className="block px-2.5 py-1.5 rounded-lg hover:bg-[#f5f7f5] font-semibold text-[#171c18]"
                      >
                        Switch Workspace
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          void handleLogout();
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#ffdad6]/40 font-bold text-[#ba1a1a]"
                      >
                        Sign Out
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {actions && (
            <div className="px-4 md:px-8 py-2.5 bg-[#f5f7f5]/80 border-t border-[#e6ebe6] flex flex-wrap items-center justify-between gap-3">
              {actions}
            </div>
          )}
        </header>

        <main className="flex-1 p-4 md:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
