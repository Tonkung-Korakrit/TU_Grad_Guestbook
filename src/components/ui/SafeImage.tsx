"use client";

import { useState } from "react";

export const FALLBACK_IMAGE_SRC = "/images/fallback-photo.jpg";

interface SafeImageProps
  extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src"> {
  src?: string | null;
  fallbackSrc?: string;
}

export function SafeImage({
  src,
  fallbackSrc = FALLBACK_IMAGE_SRC,
  alt,
  onError,
  ...rest
}: SafeImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const resolvedSrc =
    !src || failedSrc === src ? fallbackSrc : src;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...rest}
      src={resolvedSrc}
      alt={alt || "Graduation Guestbook Photo"}
      onError={(e) => {
        if (src && failedSrc !== src) {
          setFailedSrc(src);
        }
        onError?.(e);
      }}
    />
  );
}
