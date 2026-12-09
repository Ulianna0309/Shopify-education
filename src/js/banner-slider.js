// → assets/banner-slider.js (стили Swiper — в src/scss/sections/banner-slider.scss)
// Подключается в sections/image-banner.liquid, только если в секции есть блоки «Слайд».
// Разметка ищется и настройки читаются только через data-атрибуты;
// классы в разметке остаются для стилей (и для Swiper: swiper-wrapper / swiper-slide).
import Swiper from 'swiper';
import { A11y, Autoplay, EffectFade, Keyboard, Navigation, Pagination } from 'swiper/modules';
import DisplacementEffect from './components/_displacement-effect.js';

const toNumber = (value, fallback) => {
  const number = Number(value);
  return value !== undefined && value !== '' && Number.isFinite(number) ? number : fallback;
};

class BannerSlider {
  static selectors = {
    component: '[data-banner-slider]',
    root: '[data-banner]',
    container: '[data-banner-slider-container]',
    slide: '[data-banner-slide]',
    controls: '[data-banner-slider-controls]',
    prev: '[data-banner-slider-prev]',
    next: '[data-banner-slider-next]',
    dots: '[data-banner-slider-dots]',
    canvas: '[data-banner-slider-canvas]',
    image: 'img',
  };

  static defaults = {
    autoplay: true,
    delay: 5000,
    transitionSpeed: 1000, 
    dotClass: 'banner-slider__dot',
    dotActiveClass: 'is-active',
    effect: 'fade',
    intensity: 0.1,
    displacementSrc: '',
    labels: {
      prev: 'Previous slide',
      next: 'Next slide',
      slide: 'Slide',
      of: 'of',
    },
  };

  get settings() {
    const { dataset } = this.el;
    const { defaults } = BannerSlider;

    return {
      autoplay: dataset.autoplay ? dataset.autoplay === 'true' : defaults.autoplay,
      delay: toNumber(dataset.delay, defaults.delay),
      transitionSpeed: toNumber(dataset.transitionSpeed, defaults.transitionSpeed),
      dotClass: dataset.dotClass || defaults.dotClass,
      dotActiveClass: dataset.dotActiveClass || defaults.dotActiveClass,
      effect: dataset.effect || defaults.effect,
      intensity: toNumber(dataset.intensity, defaults.intensity),
      displacementSrc: dataset.displacementSrc || defaults.displacementSrc,
      blockIds: dataset.blockIds ? dataset.blockIds.split(',') : [],
      labels: {
        prev: dataset.labelPrev || defaults.labels.prev,
        next: dataset.labelNext || defaults.labels.next,
        slide: dataset.labelSlide || defaults.labels.slide,
        of: dataset.labelOf || defaults.labels.of,
      },
    };
  }

  getElements() {
    const { selectors } = BannerSlider;
    const controls = this.el.closest(selectors.root)?.querySelector(selectors.controls) ?? null;

    return {
      container: this.el.querySelector(selectors.container),
      slides: this.el.querySelectorAll(selectors.slide),
      canvas: this.el.querySelector(selectors.canvas),
      prev: controls?.querySelector(selectors.prev) ?? null,
      next: controls?.querySelector(selectors.next) ?? null,
      dots: controls?.querySelector(selectors.dots) ?? null,
    };
  }

  static instances = new WeakMap();

  static init(scope = document) {
    scope.querySelectorAll(BannerSlider.selectors.component).forEach((el) => {
      if (!BannerSlider.instances.has(el)) BannerSlider.instances.set(el, new BannerSlider(el));
    });
  }

  static destroy(scope = document) {
    scope.querySelectorAll(BannerSlider.selectors.component).forEach((el) => {
      BannerSlider.instances.get(el)?.destroy();
      BannerSlider.instances.delete(el);
    });
  }

  constructor(el) {
    this.el = el;
    this.init();
  }

  init() {
    this.elements = this.getElements();
    const { container, slides } = this.elements;
    if (!container || slides.length < 2) return;

    this.options = this.settings;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.autoplayOn = this.options.autoplay && !this.reducedMotion;

    this.swiper = new Swiper(container, this.getSwiperOptions());
    this.setupThemeEditor();
    this.setupEffect();
  }

  /** WebGL-эффект поверх слайдов: Swiper переключает слайды мгновенно, переход рисует canvas */
  async setupEffect() {
    const { canvas, slides } = this.elements;
    const { effect, intensity, transitionSpeed, displacementSrc } = this.options;
    if (effect !== 'distortion' || !canvas || this.reducedMotion) return;

    const images = [...slides].map((slide) => slide.querySelector(BannerSlider.selectors.image));
    if (images.some((image) => !image)) return; // слайд без картинки (плейсхолдер) — оставляем fade

    const displacement = new DisplacementEffect(canvas, {
      intensity,
      duration: transitionSpeed,
      displacementSrc,
    });
    const ready = await displacement.init(images, this.swiper.realIndex);

    // Не вышло (нет WebGL, картинка без CORS) или слайдер уже уничтожен — остаётся обычный fade
    if (!ready || !this.swiper) {
      displacement.destroy();
      return;
    }

    this.effect = displacement;
    displacement.jumpTo(this.swiper.realIndex);
    this.swiper.params.speed = 0;
    this.swiper.on('slideChange', () => displacement.transitionTo(this.swiper.realIndex));
    this.setupEffectDrag();
    this.el.setAttribute('data-effect-ready', '');
  }

  /** Драг Swiper ведёт искажение за пальцем/мышью; решение «листать или нет» принимает сам Swiper */
  setupEffectDrag() {
    const { swiper, effect } = this;
    const count = swiper.slides.length;

    swiper.on('sliderMove', () => {
      const diff = swiper.touches.diff;
      if (!diff) return;
      // rewind: с последнего слайда драг ведёт на первый и наоборот
      const target = (swiper.realIndex + (diff < 0 ? 1 : -1) + count) % count;
      effect.dragTo(target, Math.min(Math.abs(diff) / swiper.width, 1));
    });

    // touchEnd приходит до slideChange: если Swiper перелистнул, transitionTo уже подхватил драг.
    // Если нет — на следующем кадре драг ещё висит, возвращаем картинку назад.
    swiper.on('touchEnd', () => {
      requestAnimationFrame(() => {
        if (effect.drag) effect.cancelDrag();
      });
    });
  }

  destroy() {
    this.abort?.abort();
    this.effect?.destroy();
    this.effect = null;
    this.swiper?.destroy(true, true);
    this.swiper = null;
  }

  /** Конфиг Swiper, собранный из настроек */
  getSwiperOptions() {
    const { delay, transitionSpeed, dotClass, dotActiveClass, labels } = this.options;
    const { prev, next, dots, slides } = this.elements;

    return {
      modules: [A11y, Autoplay, EffectFade, Keyboard, Navigation, Pagination],
      effect: 'fade',
      fadeEffect: { crossFade: true },
      speed: this.reducedMotion ? 0 : transitionSpeed,
      rewind: true,
      keyboard: { enabled: true, onlyInViewport: true },
      touchEventsTarget: 'container',
      grabCursor: true,
      autoplay: this.autoplayOn
        ? {
            delay,
            disableOnInteraction: false,
            pauseOnMouseEnter: true,
          }
        : false,
      navigation: {
        prevEl: prev,
        nextEl: next,
      },
      pagination: {
        el: dots,
        clickable: true,
        bulletElement: 'button',
        bulletClass: dotClass,
        bulletActiveClass: dotActiveClass,
      },
      a11y: {
        prevSlideMessage: labels.prev,
        nextSlideMessage: labels.next,
        paginationBulletMessage: `${labels.slide} {{index}} ${labels.of} ${slides.length}`,
      },
    };
  }

  setupThemeEditor() {
    if (!window.Shopify?.designMode) return;

    const { blockIds } = this.options;
    this.abort = new AbortController();
    const { signal } = this.abort;

    document.addEventListener(
      'shopify:block:select',
      (event) => {
        const index = blockIds.indexOf(event.detail.blockId);
        if (index === -1) return;
        this.swiper.autoplay?.stop();
        this.swiper.slideTo(index, 0);
        this.effect?.jumpTo(index);
      },
      { signal }
    );

    document.addEventListener(
      'shopify:block:deselect',
      (event) => {
        if (blockIds.includes(event.detail.blockId) && this.autoplayOn) this.swiper.autoplay?.start();
      },
      { signal }
    );
  }
}

BannerSlider.init();

if (window.Shopify?.designMode) {
  document.addEventListener('shopify:section:unload', (event) => BannerSlider.destroy(event.target));
  document.addEventListener('shopify:section:load', (event) => BannerSlider.init(event.target));
}
