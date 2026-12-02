"use client";

import React, { useState } from "react";

export const DEFAULT_PRODUCT_IMAGE = "/images/default-product.jpg";

/**
 * Renders a product image with automatic fallback to the default product image
 * whenever `src` is empty or fails to load.
 */
export function ProductImage({
  src,
  alt,
  className = "",
}: {
  src?: string | null;
  alt: string;
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const trimmed = src?.trim() || "";
  const resolvedSrc =
    trimmed && failedSrc !== trimmed ? trimmed : DEFAULT_PRODUCT_IMAGE;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={resolvedSrc}
      alt={alt}
      onError={() => {
        if (trimmed && failedSrc !== trimmed) {
          setFailedSrc(trimmed);
        }
      }}
      className={className}
    />
  );
}
