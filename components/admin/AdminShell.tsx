'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  Award,
  Bell,
  Compass,
  ExternalLink,
  Eye,
  FileText,
  FolderTree,
  Globe,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  LayoutTemplate,
  LogOut,
  Menu,
  Package,
  PanelBottom,
  Phone,
  Search,
  Settings,
  Share2,
  Snowflake,
  Sparkles,
  Tag,
  UserCheck,
  X,
} from 'lucide-react';
import { useAdminAuth } from '@/lib/admin-auth';
import { subscribeActivityLogs } from '@/lib/cms-service';
import { ActivityLogEntry } from '@/lib/types';
import { StoreImage } from '@/components/StoreImage';
import { useCms } from '../CmsContext';

interface AdminShellProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
}

const NAV_GROUPS = [
  {
    label: 'Workspace',
    items: [{ href: '/admin', label: 'Overview', icon: LayoutDashboard }],
  },
  {
    label: 'Catalog & Merchandising',
    items: [
      { href: '/admin/products', label: 'Products', icon: Package },
      { href: '/admin/categories', label: 'Categories', icon: FolderTree },
      { href: '/admin/brands', label: 'Brands', icon: Award },
      { href: '/admin/collections', label: 'Collections', icon: Layers },
      { href: '/admin/offers', label: 'Offers & Deals', icon: Tag },
    ],
  },
  {
    label: 'Storefront & Content',
    items: [
      { href: '/admin/homepage', label: 'Homepage Builder', icon: LayoutTemplate },
      { href: '/admin/holiday-snow', label: 'Holiday Snow', icon: Snowflake },
      { href: '/admin/navigation', label: 'Navigation', icon: Compass },
      { href: '/admin/media', label: 'Media Library', icon: ImageIcon },
      { href: '/admin/policies', label: 'Policies & Pages', icon: FileText },
      { href: '/admin/footer', label: 'Footer Management', icon: PanelBottom },
    ],
  },
  {
    label: 'Business & Settings',
    items: [
      { href: '/admin/contact', label: 'Contact Management', icon: Phone },
      { href: '/admin/social-links', label: 'Social Media', icon: Share2 },
      { href: '/admin/seo', label: 'SEO Settings', icon: Search },
      { href: '/admin/website-settings', label: 'Website Settings', icon: Settings },
      { href: '/admin/activity-logs', label: 'Activity Logs', icon: Activity },
      { href: '/admin/profile', label: 'Admin Profile', icon: UserCheck },
    ],
  },
];

export function AdminShell({ title, subtitle, children, actions }: AdminShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAdminAuth();
  const { websiteSettings, previewMode } = useCms();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [logs, setLogs] = useState<ActivityLogEntry[]>([]);

  useEffect(() => {
    const unsub = subscribeActivityLogs((entries) => {
      setLogs(entries);
    }, 15);
    return () => unsub();
  }, []);

  const handleLogout = async () => {
    await logout();
    router.replace('/dashboard-selection');
  };

  const navContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#e6ebe6]">
      <div className="px-5 py-4 border-b border-[#e6ebe6] flex items-center justify-between gap-2">
        <Link href="/admin" className="flex items-center gap-2.5 min-w-0">
          <StoreImage
            src={websiteSettings.logoUrl || '/assets/aistudio/hi-oppa-logo_a658686b.png'}
            alt={websiteSettings.websiteName || 'HI OPPA'}
            priority
            className="h-8 w-auto object-contain shrink-0"
          />
          <div className="min-w-0">
            <div className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20] truncate">
              Website CMS
            </div>
            <div className="text-[10px] font-semibold text-[#4a554a] truncate">
              Owner Workspace
            </div>
          </div>
        </Link>
        <button
          type="button"
          aria-label="Close navigation drawer"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-[#4a554a] hover:bg-[#f5f7f5]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <div className="px-3 mb-1.5 text-[10px] font-extrabold uppercase tracking-widest text-[#717a6d]">
              {group.label}
            </div>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === '/admin'
                    ? pathname === '/admin'
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setSidebarOpen(false)}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                        active
                          ? 'bg-[#1b5e20] text-white shadow-xs'
                          : 'text-[#171c18] hover:bg-[#f5f7f5] hover:text-[#1b5e20]'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#94f990]' : 'text-[#388e3c]'}`} />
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
        <Link
          href="/dashboard-selection"
          className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#e6ebe6] bg-white hover:bg-[#e8f5e9]/60 text-[11px] font-bold text-[#171c18] transition-colors"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#388e3c]" />
          <span>Switch Dashboard</span>
        </Link>
        <button
          type="button"
          onClick={handleLogout}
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
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {navContent}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="fixed inset-0 bg-black/45" onClick={() => setSidebarOpen(false)} />
          <div className="fixed inset-y-0 left-0 w-64 z-10">{navContent}</div>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Admin Header */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#e6ebe6]">
          <div className="px-4 md:px-8 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                aria-label="Open admin menu"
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
                  <span
                    className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                      websiteSettings.sitePublished
                        ? 'bg-[#e8f5e9] text-[#1b5e20]'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    <Globe className="w-3 h-3" />
                    {websiteSettings.sitePublished ? 'Live' : 'Maintenance'}
                  </span>
                </div>
                {subtitle && (
                  <p className="text-[11px] text-[#4a554a] truncate hidden sm:block">{subtitle}</p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <Link
                href="/?preview=1"
                className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors ${
                  previewMode
                    ? 'bg-[#1b5e20] text-white border-[#1b5e20]'
                    : 'bg-[#f5f7f5] hover:bg-[#e8f5e9] border-[#e6ebe6] text-[#171c18]'
                }`}
              >
                <Eye className="w-3.5 h-3.5 text-[#388e3c]" />
                <span>Preview Drafts</span>
              </Link>

              <Link
                href="/"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold transition-colors shadow-xs"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">View Website</span>
              </Link>

              {/* Activity Logs Bell */}
              <div className="relative">
                <button
                  type="button"
                  aria-label="Recent Admin Activity"
                  onClick={() => setActivityOpen((prev) => !prev)}
                  className="relative p-2 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-[#171c18] transition-colors"
                >
                  <Bell className="w-4 h-4 text-[#1b5e20]" />
                  {logs.length > 0 && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#4caf50] text-white text-[9px] font-extrabold flex items-center justify-center">
                      {Math.min(9, logs.length)}
                    </span>
                  )}
                </button>

                {activityOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-10"
                      onClick={() => setActivityOpen(false)}
                    />
                    <div className="absolute right-0 mt-2 w-80 bg-white rounded-xl border border-[#e6ebe6] shadow-xl z-20 p-4">
                      <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#e6ebe6]">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20] flex items-center gap-1.5">
                          <Activity className="w-3.5 h-3.5" />
                          <span>Recent CMS Activity</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setActivityOpen(false)}
                          className="text-[#717a6d] hover:text-[#171c18]"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {logs.length === 0 ? (
                        <p className="text-xs text-[#4a554a] py-4 text-center">
                          No recent Firestore activity recorded yet.
                        </p>
                      ) : (
                        <ul className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                          {logs.map((entry) => (
                            <li
                              key={entry.id}
                              className="text-xs p-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                            >
                              <div className="flex items-center justify-between gap-2 mb-0.5">
                                <span className="text-[10px] font-bold uppercase text-[#1b5e20] bg-[#e8f5e9] px-1.5 py-0.5 rounded">
                                  {entry.action} • {entry.entityType}
                                </span>
                                <span className="text-[10px] text-[#717a6d]">
                                  {entry.createdAt
                                    ? new Date(entry.createdAt).toLocaleTimeString([], {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })
                                    : ''}
                                </span>
                              </div>
                              <p className="font-medium text-[#171c18] leading-snug">
                                {entry.summary}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </>
                )}
              </div>

              <Link
                href="/admin/profile"
                className="hidden md:flex items-center gap-2 pl-2 pr-3 py-1 rounded-full bg-[#f5f7f5] border border-[#e6ebe6] hover:border-[#1b5e20] transition-colors"
              >
                <span className="w-6 h-6 rounded-full bg-[#1b5e20] text-white text-[10px] font-extrabold flex items-center justify-center uppercase">
                  {user?.email?.charAt(0) || 'O'}
                </span>
                <span className="text-[11px] font-bold text-[#171c18] max-w-[140px] truncate">
                  {user?.email}
                </span>
              </Link>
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
