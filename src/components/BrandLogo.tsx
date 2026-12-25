import React from 'react';
import { avatarColorFromSeed, getInitials } from '../utils/chatHelpers';
import { isSafeMediaUrl } from '../utils/validation';

export function BrandLogo({ size = 36, showWordmark = true, className = '' }: { size?: number; showWordmark?: boolean; className?: string }) {
  return (
    <span dir="ltr" className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="zwLogoGrad" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#7961F2" />
            <stop offset="100%" stopColor="#4D8BFF" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="18" fill="url(#zwLogoGrad)" />
        <path
          d="M17 22H47L23 42H41"
          stroke="#FFFFFF"
          strokeWidth="5.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="47" cy="42" r="3.4" fill="#EDF1FB" />
      </svg>
      {showWordmark && (
        <span className="text-xl font-bold tracking-tight text-slate-900 dark:text-[#EDF1FB] whitespace-nowrap">
          zahıd<span className="text-[#7961F2] dark:text-[#A78BFA]">wats</span>
        </span>
      )}
    </span>
  );
}

interface AvatarProps {
  name: string;
  src?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  seed?: string;
  icon?: React.ReactNode;
}

const SIZE_MAP = {
  xs: 'w-7 h-7 text-[10px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
};

export function Avatar({ name, src, size = 'md', online, seed, icon }: AvatarProps) {
  const [imgFailed, setImgFailed] = React.useState(false);
  React.useEffect(() => {
    setImgFailed(false);
  }, [src]);

  const validSrc = !imgFailed && isSafeMediaUrl(src) ? src : null;
  const bg = avatarColorFromSeed(seed || name || 'zw');

  return (
    <div className={`relative shrink-0 ${SIZE_MAP[size]}`}>
      {validSrc ? (
        <img
          src={validSrc}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full rounded-full object-cover bg-slate-200 dark:bg-[#1C283D]"
        />
      ) : (
        <div
          dir="ltr"
          className="w-full h-full rounded-full flex items-center justify-center font-semibold text-white tracking-tight"
          style={{ backgroundColor: bg }}
          aria-hidden="true"
        >
          {icon ?? getInitials(name)}
        </div>
      )}
      {online && (
        <span
          className="absolute bottom-0 end-0 block w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#101827]"
          aria-label="Online"
        />
      )}
    </div>
  );
}
