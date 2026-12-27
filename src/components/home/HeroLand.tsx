'use client';

import TransitionLink from '@/components/ui/TransitionLink';
import { useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';
import { ArrowUpRight, ShoppingBag } from 'lucide-react';

import { localeHref, type Locale } from '@/i18n/config';
import { useCart } from '@/lib/cart';
import { createHeroPen, loadHeroLines } from './heroPen';

const copy = {
  sr: {
    drawingAlt: 'Crtež livade oko Mračaja: niski brežuljci s drvoredima i grmljem',
    title: 'Iz naših pčelinjaka, pravo do vašeg stola.',
    lead: 'Sirov med iz sela nadomak Prnjavora.',
    cta: 'Kupi med',
    cart: 'Korpa',
  },
  en: {
    drawingAlt: 'A drawing of the meadows around Mračaj: low hills lined with trees and shrubs',
    title: 'Honey that still smells of the meadow.',
    lead:
      'Raw family honey from our apiaries near Prnjavor. ' +
      'Nothing added, no sugar feeding — since 1980.',
    cta: 'Shop honey',
    cart: 'Cart',
  },
} as const;

/*
 * Koliko mastila crtez nosi kad se sve slegne. Ista vrijednost stoji i na
 * `.hero-land__drawing` u CSS-u — ovdje je da bi animacija znala gdje da
 * stane; da su dvije, crtez bi na kraju animacije skocio na drugu jacinu.
 *
 * Crtez je podloga pod slogom, ne slika iza njega: punom bojom nadjacava
 * naslov koji stoji na njemu.
 */
const DRAWING_INK = 0.7;

/** Koliko olovka vuce cijeli pejzaz, u sekundama. */
const PEN_SECONDS = 4.2;

/** Koliko se najvise ceka na linije prije nego crtez udje bez olovke. */
const LINES_WAIT_MS = 1500;

/**
 * Pocetni ekran: ime, jedna recenica, jedno dugme, i crtez livade pod njima.
 *
 * Sve stoji u jednoj koloni po sredini — ime, naslov, opis, dugme — i cita se
 * kao jedna grupa, ne kao cetiri stvari razbacane po platnu. Crtez je pod
 * njima, prilijepljen za dno i pusten preko obje ivice ekrana, pa je pejzaz
 * ono sto jeste: horizont pod sadrzajem.
 *
 * **Sta je otislo.** Rukopisni natpis "Listaj i prati pcelu" i isprekidana
 * strelica uz njega. Oboje je bilo uputstvo za citanje strane, a strana koja
 * mora da objasni da se skroluje ima vec drugi problem. Uz njih je otisla i
 * "plata" — kutija zadatog omjera u kojoj je svaki element stajao na svom
 * postotku. Ona je imala smisla dok su se cetiri crteza morala poklopiti u
 * pikselu; sada je heroj obican tok, pa razmake drzi `clamp` a ne geometrija.
 *
 * **Zasto je ime i dalje `h1`.** Ono je i dalje ime firme i i dalje je prvo
 * sto se na strani vidi; naslov pod njim je recenica o proizvodu, ne o kuci.
 * Isto je bilo i prije ove dorade, pa se ostatak strane — a `HeroJar` na to
 * racuna u svom komentaru — nije morao dirati.
 *
 * **Akcije.** Primarno dugme vodi pravo na proizvode, a drugo na punu stranicu
 * korpe. Bočni drawer se iz heroja namjerno ne otvara.
 */
export default function HeroLand({ locale }: { locale: Locale }) {
  const t = copy[locale];
  const href = localeHref(locale, '/products');
  const cartHref = localeHref(locale, '/cart');
  const cart = useCart();

  const heroRef = useRef<HTMLElement>(null);
  const penRef = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const hero = heroRef.current;
    if (!hero) return;

    const ctx = gsap.context(() => {
      const drawing = hero.querySelector<HTMLImageElement>('img.hero-land__drawing');
      const canvas = penRef.current;
      const wordmark = hero.querySelector('.hero-land__wordmark');
      const lowerContent = hero.querySelectorAll(
        '.hero-land__title, .hero-land__lead, .hero-land__cta',
      );
      if (!drawing || !canvas || !wordmark || !lowerContent.length) return;

      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        gsap.set([wordmark, ...lowerContent], { opacity: 1, y: 0 });
        // Samo prozirnost: `y` bi ovdje upisao transform i obrisao
        // `translateX(-50%)` kojim crtez stoji na sredini.
        gsap.set(drawing, { opacity: DRAWING_INK });
        return;
      }

      /*
       * Crtez se ne pojavljuje nego se crta: olovka vuce brda slijeva nadesno,
       * a grmlje i krosnje izrastu kad linija stigne do njih. Slika ceka
       * skrivena i preuzme mjesto tek kad je zadnji potez gotov.
       */
      gsap.set(drawing, { opacity: 0 });
      canvas.style.visibility = '';
      gsap.set(wordmark, { opacity: 0, y: 10 });
      gsap.set(lowerContent, { opacity: 0, y: 12 });

      let timeline: gsap.core.Timeline | null = null;
      let started = false;
      const play = () => {
        if (started) return;
        started = true;
        timeline = gsap.timeline({ defaults: { ease: 'power2.out' } });
        timeline
          .to(wordmark, { opacity: 1, y: 0, duration: 0.65 }, 0.75)
          .to(lowerContent, { opacity: 1, y: 0, duration: 0.65, stagger: 0.12 });
        void drawByPen();
      };

      const abort = new AbortController();
      const lines = Promise.all([loadHeroLines(abort.signal), drawing.decode()]).then(
        ([data]) => data,
        () => null,
      );
      let penTween: gsap.core.Tween | null = null;

      const drawByPen = async () => {
        const late = new Promise<null>((resolve) => {
          window.setTimeout(() => resolve(null), LINES_WAIT_MS);
        });
        const data = await Promise.race([lines, late]);
        if (abort.signal.aborted) return;

        const drawTo = data && createHeroPen(canvas, drawing, data);
        if (!drawTo) {
          // Bez linija (spora mreza, stari browser) crtez udje mirno, kao slika.
          penTween = gsap.to(drawing, { opacity: DRAWING_INK, duration: 1.15 });
          return;
        }

        const pen = { at: 0 };
        penTween = gsap.to(pen, {
          at: 1.002,
          duration: PEN_SECONDS,
          ease: 'sine.inOut',
          onUpdate: () => drawTo(pen.at),
          onComplete: () => {
            drawing.style.opacity = String(DRAWING_INK);
            canvas.style.visibility = 'hidden';
            canvas.width = 0; // vrati memoriju
          },
        });
      };

      const preloading = document.documentElement.classList.contains('is-preloading');
      if (preloading) window.addEventListener('preloader:done', play, { once: true });
      else play();

      const watchdog = window.setTimeout(play, 6000);
      return () => {
        window.clearTimeout(watchdog);
        window.removeEventListener('preloader:done', play);
        timeline?.kill();
        abort.abort();
        penTween?.kill();
      };
    }, hero);

    return () => ctx.revert();
  }, [locale]);

  return (
    <section className="hero-land" ref={heroRef} data-no-type>
        <h1 className="hero-land__wordmark">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/hero/foot.svg" alt="Pčelarstvo Jevtić" fetchPriority="high" />
        </h1>

        <div className="hero-land__content">
          {/*
            * `data-no-type` iskljucuje kucanje slova koje inace dobija svaki
            * naslov na sajtu. Ovdje je heroj namjerno miran: ime, recenica i
            * dugme treba da stoje ispisani cim zavjesa padne.
            */}
          <h2 className="hero-land__title" data-no-type>
            {t.title}
          </h2>

          <p className="hero-land__lead">{t.lead}</p>

          <div className="hero-land__actions">
            <TransitionLink
              href={href}
              className="brand-cta brand-cta--pill hero-land__cta hero-land__cta--primary"
              aria-label={t.cta}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className="brand-cta__art hero-land__cta-art"
                src="/hero/cta-products.svg"
                alt=""
                aria-hidden="true"
              />
              <ArrowUpRight aria-hidden="true" />
            </TransitionLink>

            <TransitionLink
              href={cartHref}
              className="brand-cta brand-cta--pill hero-land__cta hero-land__cta--cart"
              aria-label={`${t.cart}${cart.count ? ` (${cart.count})` : ''}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className="brand-cta__art hero-land__cta-art"
                src="/hero/cta-cart.svg"
                alt=""
                aria-hidden="true"
              />
              <ShoppingBag aria-hidden="true" />
              {cart.count > 0 && <span className="hero-land__cart-count">{cart.count}</span>}
            </TransitionLink>
          </div>
        </div>

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="hero-land__drawing"
          src="/hero/hero-pejzaz-opt.webp"
          alt={t.drawingAlt}
          width="2400"
          height="779"
        />
        {/* Isti okvir kao slika: olovka crta tacno preko mjesta gdje ce ona stati. */}
        <canvas
          ref={penRef}
          className="hero-land__drawing"
          style={{ aspectRatio: '2400 / 779', maxWidth: '100%' }}
          aria-hidden="true"
        />
    </section>
  );
}
