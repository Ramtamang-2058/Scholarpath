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
      <rect width="32" height="32" rx="8" fill="var(--acc)" />
      <path
        d="M10 7.25h7.75L22.5 12v11.75a1.5 1.5 0 0 1-1.5 1.5H10a1.5 1.5 0 0 1-1.5-1.5V8.75a1.5 1.5 0 0 1 1.5-1.5Z"
        fill="var(--bg)"
      />
      <path d="M17.75 7.25V12H22.5" fill="var(--soft)" />
      <path d="M17.75 7.25V12H22.5" stroke="var(--acc)" strokeWidth="1.2" strokeLinejoin="round" />
      <line x1="11.5" y1="15.5" x2="18.5" y2="15.5" stroke="var(--ink)" strokeWidth="1.5" strokeLinecap="round" />
      <line x1="11.5" y1="19" x2="15.5" y2="19" stroke="var(--ink)" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="19" cy="21" r="2.1" fill="var(--ok)" />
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
  const px = size === 'sm' ? 24 : size === 'lg' ? 34 : 28;
  const fontSize = size === 'sm' ? 19 : size === 'lg' ? 28 : 25;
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
