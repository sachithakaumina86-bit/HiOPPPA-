import Image from 'next/image';

export type LakNexusBadgeVariant = 'brand' | 'dark' | 'light';

interface LakNexusBadgeProps {
  variant?: LakNexusBadgeVariant;
  logoSrc?: string;
  className?: string;
}

const VARIANT_CLASS: Record<LakNexusBadgeVariant, string> = {
  brand: 'laknexus-theme-brand',
  dark: 'laknexus-theme-dark',
  light: 'laknexus-theme-light',
};

export function LakNexusBadge({
  variant = 'brand',
  logoSrc = '/assets/aistudio/laknexus_logo_9751174c.jpg',
  className = '',
}: LakNexusBadgeProps) {
  return (
    <div
      className={`laknexus-badge-wrap ${VARIANT_CLASS[variant]} group relative inline-flex max-w-full items-center justify-center rounded-full opacity-90 transition-opacity duration-200 hover:opacity-100 ${className}`.trim()}
    >
      {/* Subtle pulsing outer ambient glow */}
      <span
        aria-hidden="true"
        className="laknexus-glow pointer-events-none absolute -inset-1.5 rounded-full blur-md"
      />

      {/* Rotating conic-gradient border light beam masked to a crisp 1px edge */}
      <span className="laknexus-border-frame relative inline-flex overflow-hidden rounded-full p-px">
        <span aria-hidden="true" className="laknexus-beam pointer-events-none" />

        {/* Inner pill surface */}
        <span className="laknexus-inner relative z-10 inline-flex items-center gap-2 overflow-hidden rounded-full px-3.5 py-1.5 text-[11px] leading-none">
          {/* Continuous center shimmer sweep */}
          <span aria-hidden="true" className="laknexus-shimmer pointer-events-none" />

          <span className="laknexus-muted relative z-10 whitespace-nowrap font-medium">
            Designed &amp; Developed by
          </span>

          <span className="laknexus-logo-ring relative z-10 inline-flex h-4 w-4 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white">
            <Image
              src={logoSrc}
              alt="LakNexus logo"
              width={20}
              height={20}
              referrerPolicy="no-referrer"
              className="h-full w-full scale-[1.28] object-cover object-center"
            />
          </span>

          <span className="relative z-10 whitespace-nowrap font-semibold tracking-wide">
            LakNexus
          </span>
        </span>
      </span>
    </div>
  );
}
