'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Film,
  Image as ImageIcon,
  Link2,
  Pencil,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { StoreImage } from '@/components/StoreImage';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { AdminShell } from '@/components/admin/AdminShell';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  deleteMediaItem,
  registerMediaUrl,
  subscribeAdminCollection,
  updateMediaMeta,
  uploadMediaFile,
} from '@/lib/cms-service';
import { normalizeExternalImageUrl } from '@/lib/image-utils';
import { toSafeUserMessage } from '@/lib/security';
import { MediaItem } from '@/lib/types';

const MEDIA_TYPES: MediaItem['mediaType'][] = [
  'product',
  'category',
  'brand',
  'collection',
  'banner',
  'logo',
  'video',
  'other',
];

function MediaLibraryContent() {
  const { user } = useAdminAuth();
  const [items, setItems] = useState<MediaItem[]>([]);
  const [queryText, setQueryText] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [uploadType, setUploadType] = useState<MediaItem['mediaType']>('product');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dragActive, setDragActive] = useState(false);
  const [extUrl, setExtUrl] = useState('');
  const [extName, setExtName] = useState('');
  const [extAlt, setExtAlt] = useState('');
  const [extType, setExtType] = useState<MediaItem['mediaType']>('banner');
  const [editing, setEditing] = useState<MediaItem | null>(null);
  const [deleteWarning, setDeleteWarning] = useState<{
    item: MediaItem;
    references: string[];
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeAdminCollection<MediaItem>('mediaLibrary', setItems);
    return () => unsub();
  }, []);

  const actor = user ? { uid: user.uid, email: user.email || 'owner' } : undefined;

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter !== 'all' && item.mediaType !== typeFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.altText.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q)
      );
    });
  }, [items, queryText, typeFilter]);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !actor) return;
    setError(null);
    setNotice(null);
    setUploading(true);
    let uploadedCount = 0;
    try {
      for (const file of Array.from(fileList)) {
        setProgress(0);
        const inferredType = file.type.startsWith('video/') ? 'video' : uploadType;
        await uploadMediaFile({
          file,
          mediaType: inferredType,
          altText: file.name.replace(/\.[^.]+$/, ''),
          onProgress: setProgress,
          actor,
        });
        uploadedCount++;
      }
      setNotice(`Uploaded ${uploadedCount} media asset${uploadedCount === 1 ? '' : 's'} ready for storefront.`);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to upload file.'));
    } finally {
      setUploading(false);
      setProgress(0);
    }
  };

  const handleRegisterUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extUrl.trim() || !actor) return;
    const resolvedName = extName.trim() || 'External Media Asset';
    setError(null);
    try {
      await registerMediaUrl({
        name: resolvedName,
        url: extUrl.trim(),
        mediaType: extType,
        altText: extAlt.trim() || resolvedName,
        actor,
      });
      setExtUrl('');
      setExtName('');
      setExtAlt('');
      setNotice('Registered external media asset URL.');
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to register URL.'));
    }
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !actor) return;
    await updateMediaMeta(editing, actor);
    setNotice(`Updated metadata for "${editing.name}".`);
    setEditing(null);
  };

  const handleDeleteRequest = async (item: MediaItem, force = false) => {
    if (!actor) return;
    try {
      const res = await deleteMediaItem(item, force, actor);
      if (!res.deleted) {
        setDeleteWarning({ item, references: res.references });
      } else {
        setDeleteWarning(null);
        setNotice(`Deleted "${item.name}" from Media Library.`);
      }
    } catch (err) {
      setError(toSafeUserMessage(err, 'Failed to delete media asset.'));
    }
  };

  const handleCopyUrl = async (item: MediaItem) => {
    try {
      await navigator.clipboard.writeText(item.url);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setNotice(`URL: ${item.url}`);
    }
  };

  return (
    <AdminShell
      title="Media Library"
      subtitle="Upload product images, brand logos, banners, or campaign videos up to 10 MB."
      actions={
        <div className="flex flex-wrap items-center justify-between w-full gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
              <input
                type="text"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="Search media by name or alt text..."
                className="bg-white border border-[#e6ebe6] rounded-lg pl-8 pr-3 py-1.5 text-xs w-60 focus:outline-none focus:border-[#1b5e20]"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="bg-white border border-[#e6ebe6] rounded-lg px-2.5 py-1.5 text-xs font-semibold"
            >
              <option value="all">All Asset Types ({items.length})</option>
              {MEDIA_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
          <span className="text-xs text-[#4a554a]">{filtered.length} assets shown</span>
        </div>
      }
    >
      <div className="space-y-6">
        {notice && (
          <div className="p-3.5 rounded-xl bg-[#e8f5e9] border border-[#a5d6a7] text-xs font-semibold text-[#1b5e20] flex items-center justify-between">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              {notice}
            </span>
            <button type="button" onClick={() => setNotice(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-xl bg-[#ffdad6]/60 border border-[#ba1a1a]/30 text-xs font-semibold text-[#ba1a1a] flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Upload Dropzone + Register URL */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              void handleFiles(e.dataTransfer.files);
            }}
            className={`lg:col-span-7 bg-white rounded-2xl border-2 border-dashed p-6 flex flex-col justify-between gap-4 transition-colors ${
              dragActive ? 'border-[#1b5e20] bg-[#e8f5e9]/40' : 'border-[#a5d6a7]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-[#171c18]">
                  Upload Images or Video to Media Library
                </h2>
                <p className="text-xs text-[#4a554a]">
                  Drag &amp; drop files here or click Upload. Images are optimized automatically (max 10 MB).
                </p>
              </div>
              <select
                value={uploadType}
                onChange={(e) => setUploadType(e.target.value as MediaItem['mediaType'])}
                className="bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-2.5 py-1.5 text-xs font-bold"
              >
                {MEDIA_TYPES.map((t) => (
                  <option key={t} value={t}>
                    Folder: {t}
                  </option>
                ))}
              </select>
            </div>

            {uploading ? (
              <div className="space-y-2 py-2">
                <div className="flex justify-between text-xs font-bold text-[#1b5e20]">
                  <span>Optimizing &amp; uploading asset...</span>
                  <span>{progress}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#e6ebe6] overflow-hidden">
                  <div
                    className="h-full bg-[#1b5e20] transition-all"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            ) : (
              <label className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider cursor-pointer w-full sm:w-auto self-start transition-colors">
                <Upload className="w-4 h-4" />
                <span>Choose Image / Video Files</span>
                <input
                  type="file"
                  multiple
                  accept="image/*,video/*"
                  onChange={(e) => void handleFiles(e.target.files)}
                  className="hidden"
                />
              </label>
            )}
          </div>

          <form
            onSubmit={handleRegisterUrl}
            className="lg:col-span-5 bg-white rounded-2xl border border-[#e6ebe6] p-6 space-y-3 shadow-xs"
          >
            <div className="flex items-center gap-2">
              <Link2 className="w-4 h-4 text-[#1b5e20]" />
              <h2 className="text-sm font-extrabold text-[#171c18]">Register Asset URL</h2>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={extName}
                onChange={(e) => setExtName(e.target.value)}
                placeholder="Asset label (optional)"
                className="bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 text-xs"
              />
              <select
                value={extType}
                onChange={(e) => setExtType(e.target.value as MediaItem['mediaType'])}
                className="bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 text-xs font-semibold"
              >
                {MEDIA_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="text"
              required
              value={extUrl}
              onChange={(e) => setExtUrl(e.target.value)}
              placeholder="Paste Google, Facebook, or https:// image URL"
              className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 text-xs font-mono"
            />
            {extUrl.trim() && extType !== 'video' && (
              <div className="flex items-center gap-2.5 p-2 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]">
                <div className="w-10 h-10 rounded bg-white border border-[#e6ebe6] flex items-center justify-center overflow-hidden shrink-0">
                  <StoreImage
                    src={extUrl}
                    alt={extName || 'External asset preview'}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1 text-[10px] text-[#4a554a] truncate font-mono">
                  {normalizeExternalImageUrl(extUrl)}
                </div>
              </div>
            )}
            <div className="flex gap-2">
              <input
                type="text"
                value={extAlt}
                onChange={(e) => setExtAlt(e.target.value)}
                placeholder="Alt text description"
                className="flex-1 bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#388e3c] hover:bg-[#1b5e20] text-white text-xs font-bold uppercase tracking-wider"
              >
                Add URL
              </button>
            </div>
          </form>
        </div>

        {/* Asset Grid */}
        {filtered.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#e6ebe6] py-16 text-center space-y-2">
            <ImageIcon className="w-10 h-10 text-[#81c784] mx-auto" />
            <p className="text-sm font-bold text-[#171c18]">No media assets found</p>
            <p className="text-xs text-[#4a554a]">
              Upload an image/video above or sync your initial storefront catalog from Overview.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {filtered.map((item) => {
              const isVideo =
                item.mediaType === 'video' ||
                Boolean(item.contentType?.startsWith('video/')) ||
                item.url.endsWith('.mp4');
              return (
                <div
                  key={item.id}
                  className="bg-white rounded-2xl border border-[#e6ebe6] p-3.5 shadow-xs flex flex-col justify-between gap-3"
                >
                  <div className="aspect-square bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] overflow-hidden flex items-center justify-center relative">
                    {isVideo ? (
                      <div className="flex flex-col items-center gap-1.5 text-[#1b5e20] p-4 text-center">
                        <Film className="w-9 h-9" />
                        <span className="text-[11px] font-bold uppercase tracking-wider">
                          Video Asset
                        </span>
                      </div>
                    ) : (
                      <StoreImage
                        src={item.url}
                        alt={item.altText || item.name}
                        className="max-h-full max-w-full object-contain p-2"
                      />
                    )}
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-white/95 border border-[#e6ebe6] text-[10px] font-bold uppercase text-[#1b5e20]">
                      {item.mediaType}
                    </span>
                  </div>

                  <div className="space-y-1 min-w-0">
                    <div className="text-xs font-extrabold text-[#171c18] truncate">{item.name}</div>
                    <div className="text-[11px] text-[#4a554a] truncate">
                      Alt: {item.altText || 'Not set'}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[#e6ebe6]">
                    <button
                      type="button"
                      onClick={() => void handleCopyUrl(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#f5f7f5] hover:bg-[#e8f5e9] border border-[#e6ebe6] text-[11px] font-bold text-[#1b5e20]"
                    >
                      {copiedId === item.id ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy URL</span>
                        </>
                      )}
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Edit ${item.name}`}
                        onClick={() => setEditing({ ...item })}
                        className="p-1.5 rounded-lg border border-[#e6ebe6] hover:border-[#1b5e20] text-[#1b5e20]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${item.name}`}
                        onClick={() => void handleDeleteRequest(item, false)}
                        className="p-1.5 rounded-lg border border-[#e6ebe6] hover:border-[#ba1a1a] text-[#ba1a1a]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Edit Metadata Modal */}
      {editing && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={() => setEditing(null)} />
          <form
            onSubmit={handleSaveMeta}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <h3 className="text-sm font-extrabold text-[#171c18]">Edit Asset Details</h3>
              <button type="button" onClick={() => setEditing(null)}>
                <X className="w-4 h-4 text-[#4a554a]" />
              </button>
            </div>
            <div>
              <label className="font-bold block mb-1">Display Name *</label>
              <input
                type="text"
                required
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Alt Text (Accessibility &amp; SEO)</label>
              <input
                type="text"
                value={editing.altText}
                onChange={(e) => setEditing({ ...editing, altText: e.target.value })}
                className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Asset Category</label>
              <select
                value={editing.mediaType}
                onChange={(e) =>
                  setEditing({ ...editing, mediaType: e.target.value as MediaItem['mediaType'] })
                }
                className="w-full bg-[#f5f7f5] border border-[#e6ebe6] rounded-lg px-3 py-2"
              >
                {MEDIA_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#1b5e20] text-white font-bold uppercase"
              >
                Save Details
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Safe Deletion Warning Modal */}
      {deleteWarning && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setDeleteWarning(null)}
          />
          <div className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-[#171c18]">Asset In Active Use</h3>
                <p className="text-xs text-[#4a554a] mt-1">
                  &ldquo;{deleteWarning.item.name}&rdquo; is currently referenced in the following
                  storefront records:
                </p>
              </div>
            </div>
            <ul className="max-h-40 overflow-y-auto bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] p-3 space-y-1 text-xs font-semibold text-[#171c18]">
              {deleteWarning.references.map((refStr) => (
                <li key={refStr}>&bull; {refStr}</li>
              ))}
            </ul>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteWarning(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Keep Asset
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteRequest(deleteWarning.item, true)}
                className="px-4 py-2 rounded-lg bg-[#ba1a1a] text-white text-xs font-bold uppercase"
              >
                Force Delete Anyway
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}

export default function AdminMediaPage() {
  return (
    <AdminGuard>
      <MediaLibraryContent />
    </AdminGuard>
  );
}
