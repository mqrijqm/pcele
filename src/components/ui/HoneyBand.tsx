import type { ReactNode } from 'react';

import { POUR_DRIP, POUR_VIEWBOX } from '@/components/home/dripPaths';

/** Med koji s plohe curi na papir. Isti crtez kao zavjesa izmedju strana. */
export function HoneyDrip({ className = '' }: { className?: string }) {
  return (
    <svg
      className={`honey-drip ${className}`.trim()}
      viewBox={POUR_VIEWBOX}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <path d={POUR_DRIP} fill="currentColor" />
    </svg>
  );
}

/**
 * Zaglavlje mirnih strana (korpa, lista zelja, nalog): krupan naslov na medu,
 * a med curi u sadrzaj ispod.
 */
export default function HoneyBand({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <header className="honey-head header-offset" data-flow-scope="">
      <div className="container honey-head__in">
        <h1 className="honey-head__title">{title}</h1>
        {children ? (
          <p className="honey-head__lead" data-pour="text">
            {children}
          </p>
        ) : null}
      </div>
      <HoneyDrip />
    </header>
  );
}

/** Prazno stanje: crtez tegle, recenica, jedan put dalje. */
export function EmptyJar({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <div className="empty-jar" data-flow-scope="">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="empty-jar__art"
        src="/images/brand/teglica.svg"
        alt=""
        width={213}
        height={313}
        data-pour="eyebrow"
      />
      <div>
        <h2 className="empty-jar__title">{title}</h2>
        {note ? (
          <p className="empty-jar__note" data-pour="text">
            {note}
          </p>
        ) : null}
        <div className="empty-jar__cta" data-pour="cta">
          {children}
        </div>
      </div>
    </div>
  );
}
