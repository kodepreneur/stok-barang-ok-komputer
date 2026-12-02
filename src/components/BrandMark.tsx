import React from "react";

export function BrandLogo({ className = "h-10 w-auto" }: { className?: string }) {
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src="/images/ok-computer-logo.png"
      alt="OK Computer — Toko Komputer, Laptop & Aksesoris"
      width={992}
      height={313}
      className={className}
    />
  );
}

export function BrandIcon({ className = "h-10 w-10" }: { className?: string }) {
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src="/images/ok-computer-icon.png"
      alt="OK Computer"
      width={512}
      height={512}
      className={className}
    />
  );
}
