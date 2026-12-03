'use client';

import React, { useState } from 'react';
import { ImageOff } from 'lucide-react';
import {
  getProxiedImageUrl,
  isProxyEligibleUrl,
  normalizeExternalImageUrl,
} from '@/lib/image-utils';

export interface StoreImageProps
  extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src' | 'referrerPolicy'> {
  src?: string | null;
  alt: string;
  priority?: boolean;
  fallback?: React.ReactNode;
}

interface StoreImageInnerProps extends Omit<StoreImageProps, 'src'> {
  normalized: string;
}

function StoreImageInner({
  normalized,
  alt,
  priority = false,
  fallback,
  className,
  onError,
  ...rest
}: StoreImageInnerProps) {
  const [stage, setStage] = useState<'direct' | 'proxy' | 'failed'>('direct');

  if (stage === 'failed') {
    if (fallback !== undefined) {
      return <>{fallback}</>;
    }
    return (
      <div
        className={`flex items-center justify-center bg-[#f0f5ee] text-[#717a6d] ${className || ''}`}
        role="img"
        aria-label={alt || 'Product image unavailable'}
      >
        <ImageOff className="w-5 h-5 opacity-60" />
      </div>
    );
  }

  const effectiveSrc =
    stage === 'proxy' && isProxyEligibleUrl(normalized)
      ? getProxiedImageUrl(normalized)
      : normalized;

  const handleError = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    if (stage === 'direct' && isProxyEligibleUrl(normalized)) {
      setStage('proxy');
      return;
    }
    setStage('failed');
    onError?.(e);
  };

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={effectiveSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      decoding={priority ? 'sync' : 'async'}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined}
      onError={handleError}
      className={className}
      {...rest}
    />
  );
}

export function StoreImage({
  src,
  alt,
  fallback,
  className,
  ...rest
}: StoreImageProps) {
  const normalized = normalizeExternalImageUrl(src || '');

  if (!normalized) {
    if (fallback !== undefined) {
      return <>{fallback}</>;
    }
    return (
      <div
        className={`flex items-center justify-center bg-[#f0f5ee] text-[#717a6d] ${className || ''}`}
        role="img"
        aria-label={alt || 'Product image unavailable'}
      >
        <ImageOff className="w-5 h-5 opacity-60" />
      </div>
    );
  }

  return (
    <StoreImageInner
      key={normalized}
      normalized={normalized}
      alt={alt}
      fallback={fallback}
      className={className}
      {...rest}
    />
  );
}
