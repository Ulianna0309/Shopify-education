// → assets/banner-slider.js + assets/banner-slider.css (стили Swiper)
// Подключается в sections/image-banner.liquid, только если в секции есть блоки «Слайд».
import Swiper from 'swiper';
import { A11y, Autoplay, EffectFade, Keyboard, Navigation, Pagination } from 'swiper/modules';
import 'swiper/css';
import 'swiper/css/effect-fade';
import 'swiper/css/a11y';

if (!customElements.get('banner-slider')) {
  class BannerSlider extends HTMLElement {
    connectedCallback() {
      const container = this.querySelector('.swiper');
      const slidesCount = this.querySelectorAll('.swiper-slide').length;
      if (!container || slidesCount < 2) return;

      const banner = this.closest('.banner');
      const controls = banner.querySelector('[data-banner-slider-controls]');
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const autoplayOn = this.dataset.autoplay === 'true' && !reducedMotion;
      const { labelPrev, labelNext, labelSlide, labelOf } = this.dataset;

      this.swiper = new Swiper(container, {
        modules: [A11y, Autoplay, EffectFade, Keyboard, Navigation, Pagination],
        effect: 'fade',
        fadeEffect: { crossFade: true },
        speed: reducedMotion ? 0 : 1000,
        rewind: true, // после последнего слайда — снова первый
        keyboard: { enabled: true, onlyInViewport: true },
        // свайп ловим по всему баннеру, а не только по картинке (поверх неё лежит текст)
        touchEventsTarget: 'container',
        autoplay: autoplayOn
          ? {
              delay: Number(this.dataset.speed) || 5000,
              disableOnInteraction: false,
              pauseOnMouseEnter: true,
            }
          : false,
        navigation: {
          prevEl: controls?.querySelector('[data-slide-prev]'),
          nextEl: controls?.querySelector('[data-slide-next]'),
        },
        pagination: {
          el: controls?.querySelector('.banner-slider__dots'),
          clickable: true,
          bulletElement: 'button',
          bulletClass: 'banner-slider__dot',
          bulletActiveClass: 'is-active',
        },
        a11y: {
          prevSlideMessage: labelPrev,
          nextSlideMessage: labelNext,
          paginationBulletMessage: `${labelSlide} {{index}} ${labelOf} ${slidesCount}`,
        },
      });

      this.setupAutoplayButton(controls?.querySelector('[data-slide-autoplay]'), autoplayOn);
      this.setupThemeEditor();
    }

    disconnectedCallback() {
      this.abort?.abort();
      this.swiper?.destroy(true, true);
      this.swiper = null;
    }

    setupAutoplayButton(button, autoplayOn) {
      if (!button) return;
      if (!autoplayOn) {
        button.hidden = true;
        return;
      }
      button.addEventListener('click', () => {
        const paused = !button.classList.contains('is-paused');
        button.classList.toggle('is-paused', paused);
        button.setAttribute('aria-label', paused ? button.dataset.labelPlay : button.dataset.labelPause);
        if (paused) this.swiper.autoplay.stop();
        else this.swiper.autoplay.start();
      });
    }

    // Редактор темы: выбрали блок «Слайд» — показываем его и останавливаем автопрокрутку
    setupThemeEditor() {
      if (!window.Shopify?.designMode) return;
      const blockIds = (this.dataset.blockIds || '').split(',');
      this.abort = new AbortController();
      const { signal } = this.abort;

      document.addEventListener(
        'shopify:block:select',
        (e) => {
          const index = blockIds.indexOf(e.detail.blockId);
          if (index === -1) return;
          this.swiper.autoplay?.stop();
          this.swiper.slideTo(index, 0);
        },
        { signal }
      );
      document.addEventListener(
        'shopify:block:deselect',
        (e) => {
          if (blockIds.includes(e.detail.blockId) && this.dataset.autoplay === 'true') this.swiper.autoplay?.start();
        },
        { signal }
      );
    }
  }

  customElements.define('banner-slider', BannerSlider);
}
