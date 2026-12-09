// → assets/banner-slider.js (стили Swiper — в src/scss/sections/banner-slider.scss)
// Подключается в sections/image-banner.liquid, только если в секции есть блоки «Слайд».
// Разметка ищется и настройки читаются только через data-атрибуты;
// классы в разметке остаются для стилей (и для Swiper: swiper-wrapper / swiper-slide).
import Swiper from 'swiper';
import { A11y, Autoplay, EffectFade, Keyboard, Navigation, Pagination } from 'swiper/modules';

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
  };

  static defaults = {
    autoplay: true,
    delay: 5000,
    transitionSpeed: 1000, 
    dotClass: 'banner-slider__dot',
    dotActiveClass: 'is-active',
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
  }

  destroy() {
    this.abort?.abort();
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
