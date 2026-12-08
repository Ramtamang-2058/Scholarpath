export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="brand-mark"
    >
      <defs>
        <linearGradient id="pw-mark-grad" x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--acc)" />
          <stop offset="100%" stopColor="var(--ink)" stopOpacity="0.92" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#pw-mark-grad)" />
      <path d="M6.5 22.5C6.5 14.5 10.2 10.5 15.2 9.5V23.5C11.4 23.2 8.6 23.5 6.5 22.5Z" fill="#FBFBFA" fillOpacity="0.95" />
      <path d="M25.5 22.5C25.5 14.5 21.8 10.5 16.8 9.5V23.5C20.6 23.2 23.4 23.5 25.5 22.5Z" fill="#DCE4FA" fillOpacity="0.95" />
      <path d="M16 5.2L19.6 11.4L16 18.8L12.4 11.4L16 5.2Z" fill="#FBFBFA" stroke="#1E2B6B" strokeWidth="1.2" strokeLinejoin="round" />
      <line x1="16" y1="5.6" x2="16" y2="12.2" stroke="#1E2B6B" strokeWidth="1.2" strokeLinecap="round" />
      <circle cx="16" cy="12.6" r="1.5" fill="#D99B26" />
    </svg>
  );
}

export default function BrandLogo({
  size = 'md',
  showWordmark = true,
  label = 'Paperwise',
}: {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  label?: string;
}) {
  const px = size === 'sm' ? 26 : size === 'lg' ? 36 : 30;
  const fontSize = size === 'sm' ? 19 : size === 'lg' ? 28 : 24;
  return (
    <div className="brand-lockup">
      <BrandMark size={px} />
      {showWordmark && (
        <span className="brand-word" style={{ fontSize }}>
          {label}
        </span>
      )}
    </div>
  );
}
