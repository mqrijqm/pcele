'use client';

import Image from 'next/image';
import TransitionLink from '@/components/ui/TransitionLink';
import { X } from 'lucide-react';

import { formatPrice, getProduct, lowestPrice } from '@/data/products';
import { createTranslator, localeHref, type Locale } from '@/i18n/config';
import { useWishlist } from '@/lib/wishlist';
import HoneyBand, { EmptyJar } from '@/components/ui/HoneyBand';

export default function WishlistView({ locale }: { locale: Locale }) {
  const t = createTranslator(locale);
  const wishlist = useWishlist();
  const items = wishlist.slugs.map(getProduct).filter((p) => p !== undefined);

  return (
    <div className="bg-ivory">
      <HoneyBand title={t('wishlist.title')} />
      <section className="quiet">
        <div className="container">
          {items.length === 0 ? (
            <EmptyJar title={t('wishlist.empty')} note={t('wishlist.emptyMessage')}>
              <TransitionLink href={localeHref(locale, '/products')} className="btn">
                {t('wishlist.continueShopping')}
              </TransitionLink>
            </EmptyJar>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:gap-10">
              {items.map((product) => (
                <div key={product.slug} className="relative" data-pour="text">
                  <button
                    type="button"
                    onClick={() => wishlist.remove(product.slug)}
                    aria-label={t('wishlist.removeItem')}
                    className="absolute right-4 top-4 z-10 rounded-full flex h-9 w-9 items-center justify-center border border-[#885B27]/15 bg-[var(--paper)]/85 text-[#885B27] backdrop-blur-sm transition-colors hover:border-[#EEC660] hover:text-[#885B27]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                  <TransitionLink
                    href={localeHref(locale, `/products/${product.slug}`)}
                    className="group block"
                  >
                    <div
                      className="relative flex aspect-[4/4.8] items-center justify-center overflow-hidden border border-[#885B27]/25 bg-transparent p-8"
                    >
                      <Image
                        src={product.image}
                        alt={product.name[locale]}
                        fill
                        sizes="(max-width: 640px) 100vw, 33vw"
                        className="object-contain p-6 transition-transform duration-500 group-hover:scale-[1.025]"
                      />
                    </div>
                    <div className="border-b border-[#885B27]/15 px-1 py-6">
                      <div className="flex items-start justify-between gap-4">
                        <h3 className="font-display text-2xl font-normal leading-tight text-[#885B27]">
                          {product.name[locale]}
                        </h3>
                        <p className="shrink-0 text-sm font-semibold text-honey-700">
                          {t('products.priceFrom')} {formatPrice(lowestPrice(product))}
                        </p>
                      </div>
                      <p className="mt-2 text-sm text-[#885B27]">{product.tagline[locale]}</p>
                    </div>
                  </TransitionLink>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
