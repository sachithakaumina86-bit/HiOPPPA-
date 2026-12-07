'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Film,
  Image as ImageIcon,
  Link2,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { StoreImage } from '@/components/StoreImage';
import { useAdminAuth } from '@/lib/admin-auth';
import { registerMediaUrl, subscribeAdminCollection, uploadMediaFile } from '@/lib/cms-service';
import { toSafeUserMessage } from '@/lib/security';
import { normalizeExternalImageUrl } from '@/lib/image-utils';
import { MediaItem } from '@/lib/types';

interface MediaPickerModalProps {
  open: boolean;
  onClose: () => void;
  onSelect: (url: string, item?: MediaItem) => void;
  defaultMediaType?: MediaItem['mediaType'];
  accept?: 'image' | 'video' | 'all';
  title?: string;
}

export function MediaPickerModal({
  open,
  onClose,
  onSelect,
  defaultMediaType = 'product',
  accept = 'image',
  title = 'Select or Upload Media Asset',
}: MediaPickerModalProps) {
  const { user } = useAdminAuth();
  const [items, setItems] = useState<MediaItem[]>([]);
  const [queryText, setQueryText] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [externalName, setExternalName] = useState('');
  const [urlBusy, setUrlBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const unsub = subscribeAdminCollection<MediaItem>('mediaLibrary', (list) => {
      setItems(list);
    });
    return () => unsub();
  }, [open]);

  const filteredItems = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return items.filter((item) => {
      const isVid =
        item.mediaType === 'video' ||
        Boolean(item.contentType?.startsWith('video/')) ||
        item.url.endsWith('.mp4');
      if (accept === 'image' && isVid) return false;
      if (accept === 'video' && !isVid) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.altText.toLowerCase().includes(q) ||
        item.mediaType.toLowerCase().includes(q)
      );
    });
  }, [accept, items, queryText]);

  if (!open) return null;

  const actor = user ? { uid: user.uid, email: user.email || 'owner' } : undefined;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(true);
    setProgress(0);
    try {
      const inferredType = file.type.startsWith('video/') ? 'video' : defaultMediaType;
      const uploaded = await uploadMediaFile({
        file,
        mediaType: inferredType,
        altText: file.name.replace(/\.[^.]+$/, ''),
        onProgress: setProgress,
        actor,
      });
      onSelect(uploaded.url, uploaded);
      onClose();
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to upload file.'));
    } finally {
      setUploading(false);
      setProgress(0);
    }
  };

  const handleRegisterUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!externalUrl.trim()) return;
    setError('');
    setUrlBusy(true);
    try {
      const registered = await registerMediaUrl({
        name: externalName.trim() || 'External Media Asset',
        url: externalUrl.trim(),
        mediaType: accept === 'video' ? 'video' : defaultMediaType,
        actor,
      });
      onSelect(registered.url, registered);
      setExternalUrl('');
      setExternalName('');
      onClose();
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save media URL.'));
    } finally {
      setUrlBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={onClose} />
      <div className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#e6ebe6] flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-[#171c18]">{title}</h2>
            <p className="text-xs text-[#4a554a]">
              Pick from your HI OPPA Media Library or upload a new file (max 10 MB).
            </p>
          </div>
          <button
            type="button"
            aria-label="Close media picker"
            onClick={onClose}
            className="p-2 rounded-lg text-[#4a554a] hover:bg-[#f5f7f5]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 border-b border-[#e6ebe6] bg-[#f5f7f5] space-y-3">
          {error && (
            <div className="p-3 rounded-lg bg-[#ffdad6]/60 text-[#ba1a1a] text-xs font-semibold">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            <div className="md:col-span-5 relative">
              <Search className="w-4 h-4 text-[#717a6d] absolute left-3 top-2.5" />
              <input
                type="text"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="Search library by name or alt text..."
                className="w-full bg-white border border-[#e6ebe6] rounded-lg pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-[#1b5e20]"
              />
            </div>

            <div className="md:col-span-7 flex flex-wrap items-center gap-2 justify-end">
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors">
                <Upload className="w-4 h-4" />
                <span>{uploading ? `Uploading ${progress}%...` : 'Upload New File'}</span>
                <input
                  type="file"
                  accept={accept === 'video' ? 'video/*' : accept === 'image' ? 'image/*' : 'image/*,video/*'}
                  disabled={uploading}
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <form onSubmit={handleRegisterUrl} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <div className="sm:col-span-4">
              <input
                type="text"
                value={externalName}
                onChange={(e) => setExternalName(e.target.value)}
                placeholder="Asset label (optional)"
                className="w-full bg-white border border-[#e6ebe6] rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#1b5e20]"
              />
            </div>
            <div className="sm:col-span-6 relative">
              <Link2 className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
              <input
                type="text"
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
                placeholder="Paste Google, Facebook, or HTTPS image URL"
                className="w-full bg-white border border-[#e6ebe6] rounded-lg pl-8 pr-3 py-2 text-xs focus:outline-none focus:border-[#1b5e20]"
              />
            </div>
            <button
              type="submit"
              disabled={urlBusy || !externalUrl.trim()}
              className="sm:col-span-2 py-2 px-3 rounded-lg bg-[#388e3c] hover:bg-[#1b5e20] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-50"
            >
              Use URL
            </button>
          </form>
          {externalUrl.trim() && (
            <div className="mt-2.5 flex items-center gap-3 p-2 rounded-lg bg-white border border-[#e6ebe6]">
              <div className="w-10 h-10 rounded-md overflow-hidden border border-[#e6ebe6] bg-[#f5f7f5] shrink-0">
                <StoreImage
                  src={normalizeExternalImageUrl(externalUrl)}
                  alt="External preview"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold text-[#171c18]">Live URL Preview</p>
                <p className="text-[11px] text-[#717a6d] truncate">
                  {normalizeExternalImageUrl(externalUrl)}
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {filteredItems.length === 0 ? (
            <div className="py-14 text-center space-y-2">
              <ImageIcon className="w-10 h-10 text-[#81c784] mx-auto" />
              <p className="text-sm font-bold text-[#171c18]">No matching media items found</p>
              <p className="text-xs text-[#4a554a]">
                Upload an image/video above or sync your initial storefront assets from the Overview
                page.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {filteredItems.map((item) => {
                const isVideo =
                  item.mediaType === 'video' ||
                  Boolean(item.contentType?.startsWith('video/')) ||
                  item.url.endsWith('.mp4');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelect(item.url, item);
                      onClose();
                    }}
                    className="group text-left bg-[#f5f7f5] hover:bg-[#e8f5e9]/50 rounded-xl border border-[#e6ebe6] hover:border-[#1b5e20] p-2.5 transition-all flex flex-col gap-2"
                  >
                    <div className="aspect-square bg-white rounded-lg border border-[#e6ebe6] overflow-hidden flex items-center justify-center relative">
                      {isVideo ? (
                        <div className="flex flex-col items-center gap-1 text-[#1b5e20]">
                          <Film className="w-8 h-8" />
                          <span className="text-[10px] font-bold uppercase">MP4 Video</span>
                        </div>
                      ) : (
                        <StoreImage
                          src={item.url}
                          alt={item.altText || item.name}
                          className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform"
                        />
                      )}
                      <span className="opacity-0 group-hover:opacity-100 absolute bottom-2 right-2 w-6 h-6 rounded-full bg-[#1b5e20] text-white flex items-center justify-center transition-opacity">
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#171c18] truncate">{item.name}</div>
                      <div className="text-[10px] text-[#4a554a] uppercase">{item.mediaType}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
