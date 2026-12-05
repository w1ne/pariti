export function Logo({ logo }: { logo: { label: string; href: string; ariaLabel: string } }) {
  return (
    <a href={logo.href} aria-label={logo.ariaLabel} className="inline-flex items-center gap-2.5 text-2xl font-bold font-display ">
      <span className="brand-mark">=</span>
      {logo.label}
      <span className="text-lime">.</span>
    </a>
  );
}
