import type { Metadata } from 'next';
import TransitionLink from '@/components/ui/TransitionLink';
import { notFound } from 'next/navigation';
import HoneyBand, { EmptyJar } from '@/components/ui/HoneyBand';

import { meta } from '@/content/pages';
import { createTranslator, isLocale, localeHref, type Locale } from '@/i18n/config';
import { pageMetadata } from '@/lib/seo';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const l: Locale = isLocale(locale) ? locale : 'sr';
  return pageMetadata({ locale: l, path: '/account', ...meta[l].account, noindex: true });
}

export default async function AccountPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = createTranslator(locale);

  const shortcuts = [
    { label: t('account.orders'), note: t('account.noOrdersMessage') },
    { label: t('account.addresses'), note: t('account.noAddresses') },
    { label: t('account.settings'), note: t('account.settingsSubtitle') },
  ];

  return (
    <div className="bg-ivory">
      <HoneyBand title={t('account.title')}>{t('account.subtitle')}</HoneyBand>
      <section className="quiet">
        <div className="container">
          <EmptyJar title={t('account.signInPrompt')} note={t('account.guestCheckoutNote')}>
            <TransitionLink href={localeHref(locale, '/products')} className="btn">
              {t('account.startShopping')}
            </TransitionLink>
          </EmptyJar>

          <div className="account-rows">
            {shortcuts.map(({ label, note }) => (
              <div key={label} className="account-rows__row" data-pour="text">
                <p className="account-rows__label">{label}</p>
                <p>{note}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
