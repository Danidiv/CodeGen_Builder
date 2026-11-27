import { useId } from "react";

type BrandMarkProps = {
  size?: number;
  className?: string;
};

export function BrandMark({ size = 32, className = "" }: BrandMarkProps) {
  const gradientId = useId().replace(/:/g, "");
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-label="NEXA"
      role="img"
      className={className}
    >
      <rect x="1" y="1" width="38" height="38" rx="13" fill="#11121b" stroke="rgba(255,255,255,.14)" />
      <path d="M12 28V12L28 28V12" stroke={`url(#${gradientId})`} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="29" cy="10" r="2" fill="#a5f3fc" />
      <defs>
        <linearGradient id={gradientId} x1="11" y1="11" x2="29" y2="29" gradientUnits="userSpaceOnUse">
          <stop stopColor="#a5f3fc" />
          <stop offset="1" stopColor="#a78bfa" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function Brand({ size = 32, className = "" }: BrandMarkProps) {
  return (
    <span aria-label="NEXA AI" className={`inline-flex items-center gap-2.5 ${className}`}>
      <BrandMark size={size} className="shrink-0" />
      <span className="font-semibold tracking-[.12em] text-white">
        NEXA<span className="ml-1.5 text-[.68em] font-medium tracking-[.16em] text-white/45">AI</span>
      </span>
    </span>
  );
}
