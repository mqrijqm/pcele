'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect } from 'react';
import gsap from 'gsap';

import { HONEY_EVENT } from '@/components/layout/honeySignal';
import { honeyEdge } from './honeyClip';

/*
 * Ulazak elemenata na cijelom sajtu: jedan mlaz, jedan redoslijed.
 *
 *   natpis -> naslov -> slika -> tekst -> dugme
 *
 * Svaka sekcija ima svoj red cekanja. Sta god u nju udje, staje iza onoga sto
 * vec tece — pa se sekcija uvijek cita istim redom, bez obzira na to da li je
 * posjetilac dosao polako ili je preletio pola strane.
 *
 * Uloga se pogodi iz klase i sadrzaja, a `data-pour="title|image|text|cta|eyebrow"`
 * je izricit izbor i uvijek ima prednost.
 *
 * Pokret vodi Web Animations API a ne CSS prelaz: elementi imaju svoje
 * `transition` za hover i svoje `stagger-N`, i nista od toga se ne dira.
 */

type Role = 'eyebrow' | 'title' | 'image' | 'text' | 'cta';

const RANK: Record<Role, number> = { eyebrow: 0, title: 1, image: 2, text: 3, cta: 4 };

/** Koliko sljedeci ceka poslije ovoga (ms). Manje od trajanja: koraci se preklapaju. */
const GAP: Record<Role, number> = { eyebrow: 140, title: 340, image: 360, text: 130, cta: 110 };
/** Isti za istim (red kartica, tri slike) ide gusce. */
const GAP_SAME = 150;
/** Niko ne ceka duze od ovoga, ma koliko sekcija bila puna. */
const MAX_WAIT = 1300;

const IMAGE_S = 1.5;
/** Koliko slika kasni za medom koji ide ispred nje (udio trajanja). */
const HONEY_LEAD = 0.16;

/* Tromo krene, pusti se, mekano legne — polovina krive `honeyPour` sa duzim krajem. */
const POUR = 'cubic-bezier(0.55, 0, 0.1, 1)';
const SETTLE = 'cubic-bezier(0.22, 0.8, 0.2, 1)';

const WATCHDOG_MS = 6000;
const MAX_TITLE = 140;

const REVEALS =
  '.reveal, .reveal-left, .reveal-right, .reveal-scale, .reveal-draw, .reveal-pop, .pcl-in, [data-pour]';
const TITLES = 'main h1, main h2';
/* Naslovi koji vec imaju svoju GSAP scenu, i oni koje oko ne vidi. */
const SKIP_TITLE = '.sr-only, .hero-land__wordmark, .hero-jar__title, .apiary__heading';

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

function labelOf(heading: HTMLElement): string {
  const words = heading.querySelectorAll('.pcl-display__word');
  const raw = words.length
    ? Array.from(words, (word) => word.textContent ?? '').join(' ')
    : (heading.textContent ?? '');
  return raw.replace(/\s+/g, ' ').trim();
}

/** Svaka rijec u svoju masku. Tekst u izvoru strane ostaje cio. */
function split(heading: HTMLElement) {
  if (heading.querySelector('.hf-w')) return;
  const label = labelOf(heading);

  const shell = document.createElement('span');
  shell.setAttribute('aria-hidden', 'true');
  while (heading.firstChild) shell.append(heading.firstChild);
  heading.append(shell);
  heading.setAttribute('aria-label', label);

  const walker = document.createTreeWalker(shell, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);

  nodes.forEach((node) => {
    const frag = document.createDocumentFragment();
    /* Tvrdi razmak (\u00a0) ne lomi rijec: `1 kg` ostaje zajedno. */
    (node.data.match(/[^\S\u00a0]+|[\S\u00a0]+/g) ?? []).forEach((part) => {
      if (!part.trim()) {
        frag.append(part);
        return;
      }
      const mask = document.createElement('span');
      mask.className = 'hf-m';
      const word = document.createElement('span');
      word.className = 'hf-w';
      word.textContent = part;
      mask.append(word);
      frag.append(mask);
    });
    node.replaceWith(frag);
  });
}

function roleOf(el: HTMLElement): Role {
  const given = el.dataset.pour as Role | undefined;
  if (given && given in RANK) return given;
  if (el.matches('.pe-split')) return 'title';
  if (el.matches('a, button, .btn')) return 'cta';
  if (/eyebrow|pretitle|label/.test(el.className)) return 'eyebrow';
  const bare = !el.textContent?.trim();
  if (bare && !el.matches('img') && el.offsetHeight >= 160 && el.querySelector('img, video')) {
    return 'image';
  }
  return 'text';
}

export default function HoneyFlow() {
  const pathname = usePathname();

  useIsomorphicLayoutEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const roles = new Map<HTMLElement, Role>();
    const queues = new WeakMap<Element, { at: number; last: Role | null }>();
    const running = new Set<Animation>();
    const tweens = new Set<gsap.core.Tween>();
    const films = new Set<HTMLElement>();
    let observer: IntersectionObserver | null = null;
    let late: MutationObserver | null = null;
    let started = false;

    document.querySelectorAll<HTMLElement>(REVEALS).forEach((el) => {
      if (!el.hasAttribute('data-flowed')) roles.set(el, roleOf(el));
    });

    document.querySelectorAll<HTMLElement>(`${TITLES}, [data-pour="title"]`).forEach((el) => {
      const forced = el.dataset.pour === 'title';
      if (el.hasAttribute('data-flowed') || el.matches('.pe-split')) return;
      if (!forced && (el.closest(SKIP_TITLE) || el.closest('[data-no-type]'))) return;
      const text = labelOf(el);
      if (!text || text.length > MAX_TITLE) return;
      split(el);
      el.setAttribute('data-flow-title', '');
      roles.set(el, 'title');
    });

    const play = (
      el: Element,
      frames: Keyframe[],
      options: KeyframeAnimationOptions,
    ) => {
      const animation = el.animate(frames, { fill: 'backwards', ...options });
      running.add(animation);
      animation.finished.then(
        () => running.delete(animation),
        () => undefined,
      );
    };

    const pourTitle = (el: HTMLElement, delay: number) => {
      const words = Array.from(el.querySelectorAll<HTMLElement>('.hf-w, .pe-split__word'));
      let line = -1;
      let inLine = 0;
      let top = Number.NaN;
      words.forEach((word) => {
        const y = (word.parentElement as HTMLElement).getBoundingClientRect().top;
        if (Number.isNaN(top) || Math.abs(y - top) > 8) {
          line += 1;
          inLine = 0;
          top = y;
        }
        /* Rijec se razvuce dok pada, kao nit, i skupi se kad legne. */
        play(
          word,
          [
            { transform: 'translateY(-150%) scaleY(1.55)' },
            { transform: 'translateY(0) scaleY(1)' },
          ],
          {
            duration: 1250,
            delay: delay + Math.min(line, 4) * 130 + Math.min(inLine, 6) * 45,
            easing: POUR,
          },
        );
        inLine += 1;
      });
    };

    const pourImage = (el: HTMLElement, delay: number, seed: number) => {
      const { offsetWidth: w, offsetHeight: h } = el;
      if (!w || !h) return;
      const edge = honeyEdge(w, h, seed);

      /* Med ide prvi, slika se otkriva iza njega. */
      const film = document.createElement('span');
      film.className = 'hf-film';
      film.setAttribute('aria-hidden', 'true');
      const canHost = getComputedStyle(el).position !== 'static';
      if (canHost) {
        el.append(film);
        films.add(film);
      }

      const lag = canHost ? HONEY_LEAD : 0;
      const ease = gsap.parseEase('power2.inOut');
      const at = (t: number) => ease(Math.min(1, Math.max(0, t)));
      const state = { t: 0 };
      const draw = () => {
        el.style.clipPath = edge.above(at(state.t / (1 - lag)));
        if (canHost) film.style.clipPath = edge.below(at((state.t - lag) / (1 - lag)));
      };
      const clean = () => {
        el.style.clipPath = '';
        el.style.transition = '';
        film.remove();
        films.delete(film);
      };

      el.style.transition = 'none';
      draw();
      const tween = gsap.to(state, {
        t: 1,
        duration: IMAGE_S,
        delay: delay / 1000,
        ease: 'none',
        onUpdate: draw,
        onComplete: () => {
          tweens.delete(tween);
          clean();
        },
      });
      tweens.add(tween);
    };

    const enter = (el: HTMLElement, role: Role, delay: number, seed: number) => {
      if (role === 'title') pourTitle(el, delay);
      else if (role === 'image') pourImage(el, delay, seed);
      else if (el.matches('.reveal-draw')) el.style.setProperty('--draw-delay', `${delay}ms`);
      else if (el.matches('.reveal-pop')) el.style.transitionDelay = `${delay}ms`;
      else {
        const cta = role === 'cta';
        play(
          el,
          [
            {
              opacity: 0,
              transform: cta ? 'translateY(-22px) scale(0.94)' : 'translateY(-30px)',
            },
            { opacity: 1, transform: 'none' },
          ],
          { duration: cta ? 900 : 1100, delay, easing: SETTLE },
        );
      }
      /* Klase su stari znak da je element usao; na njih se oslanja postojeci CSS. */
      el.classList.add(el.classList.contains('pcl-in') ? 'is-in' : 'in-view');
      el.setAttribute('data-flowed', '');
    };

    const scan = () => {
      if (started) return;
      started = true;
      let seed = 0;

      const arrive = (list: { el: HTMLElement; box: DOMRectReadOnly }[]) => {
        const now = performance.now();
        list
          .map((item) => ({ ...item, role: roles.get(item.el) ?? ('text' as Role) }))
          .sort(
            (a, b) =>
              RANK[a.role] - RANK[b.role] || a.box.top - b.box.top || a.box.left - b.box.left,
          )
          .forEach(({ el, role }) => {
            observer?.unobserve(el);
            const scope = el.closest('[data-flow-scope], section, footer') ?? document.body;
            const queue = queues.get(scope) ?? { at: 0, last: null };
            if (queue.last === role) queue.at -= GAP[role] - Math.min(GAP[role], GAP_SAME);
            const start = Math.min(Math.max(now, queue.at), now + MAX_WAIT);
            enter(el, role, start - now, seed);
            queues.set(scope, { at: start + GAP[role], last: role });
            seed += 1;
          });
      };

      observer = new IntersectionObserver(
        (entries) =>
          arrive(
            entries
              .filter((entry) => entry.isIntersecting)
              .map((entry) => ({
                el: entry.target as HTMLElement,
                box: entry.boundingClientRect,
              })),
          ),
        { rootMargin: '0px 0px -12% 0px', threshold: 0.05 },
      );

      /* Prvi kadar ulazi cio: donji rub ekrana ne smije cekati skrol da se popuni. */
      const first: { el: HTMLElement; box: DOMRectReadOnly }[] = [];
      roles.forEach((_, el) => {
        const box = el.getBoundingClientRect();
        const seen =
          box.height > 0 && box.bottom > 0 && box.top + box.height * 0.3 < window.innerHeight;
        if (seen) first.push({ el, box });
        else observer?.observe(el);
      });
      arrive(first);

      /* Sto React doda kasnije (korpa iz memorije, filter) ne smije ostati skriveno. */
      late = new MutationObserver((changes) => {
        changes.forEach(({ addedNodes }) =>
          addedNodes.forEach((node) => {
            if (!(node instanceof HTMLElement) || node.matches('.hf-film')) return;
            const found = Array.from(node.querySelectorAll<HTMLElement>(REVEALS));
            if (node.matches(REVEALS)) found.push(node);
            found.forEach((el) => {
              if (roles.has(el) || el.hasAttribute('data-flowed')) return;
              const role = roleOf(el);
              if (role === 'title') split(el);
              roles.set(el, role);
              observer?.observe(el);
            });
          }),
        );
      });
      late.observe(document.body, { childList: true, subtree: true });
    };

    /* Prvi ekran ceka da se kadar otvori: zavjesa pri ulasku ili med izmedju strana. */
    const root = document.documentElement;
    if (root.classList.contains('is-preloading')) {
      window.addEventListener('preloader:done', scan, { once: true });
    } else if (root.dataset.honey) {
      window.addEventListener(HONEY_EVENT, scan, { once: true });
    } else scan();
    const watchdog = window.setTimeout(scan, WATCHDOG_MS);

    return () => {
      window.clearTimeout(watchdog);
      window.removeEventListener('preloader:done', scan);
      window.removeEventListener(HONEY_EVENT, scan);
      observer?.disconnect();
      late?.disconnect();
      running.forEach((animation) => animation.cancel());
      tweens.forEach((tween) => tween.progress(1).kill());
      films.forEach((film) => film.remove());
    };
  }, [pathname]);

  return null;
}
