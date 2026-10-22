/**
 * The Recompiled mark: a double chevron (compile, fast-forward) cut into a
 * gradient tile. Used in the header, footer, favicon, share image and
 * manifest so the brand is identical everywhere.
 */
export const BRAND = {
  name: "Recompiled",
  tagline: "Decompiled. Recompiled. Verified.",
  gradientFrom: "#8da2ff",
  gradientTo: "#5f7bff",
  ink: "#0a0c11",
};

export function Mark({
  size = 20,
  id = "rc-mark",
  className,
}: {
  size?: number;
  id?: string;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      className={className}
      aria-hidden
      focusable="false"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={BRAND.gradientFrom} />
          <stop offset="1" stopColor={BRAND.gradientTo} />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="7" fill={`url(#${id})`} />
      <path
        d="M9 9l6 7-6 7M17 9l6 7-6 7"
        fill="none"
        stroke={BRAND.ink}
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Wordmark({ size = 20 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2 font-semibold tracking-tight">
      <Mark size={size} />
      {BRAND.name}
    </span>
  );
}
