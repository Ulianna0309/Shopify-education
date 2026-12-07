import { defineConfig } from 'vite';
import { readdirSync, existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import browserslist from 'browserslist';
import { browserslistToTargets } from 'lightningcss';

/**
 * Каждый .scss в папке → отдельный файл в assets/ с префиксом.
 *   src/scss/components/button.scss    → assets/component-button.css
 *   src/scss/sections/hero-banner.scss → assets/section-hero-banner.css
 * Каждый .js в src/js → assets/<имя>.js (без префикса).
 *   src/js/banner-slider.js → assets/banner-slider.js
 *   CSS, который импортирует JS (например стили Swiper), → assets/<имя>.css
 * Файлы, начинающиеся с "_", — партиалы (переменные, миксины):
 * отдельно не собираются, их подключают через @use / import.
 */
function collect(dir, prefix, ext = '.scss') {
  if (!existsSync(dir)) return {};
  return Object.fromEntries(
    readdirSync(dir)
      .filter((file) => file.endsWith(ext) && !file.startsWith('_'))
      .map((file) => [`${prefix}${basename(file, ext)}`, join(dir, file)]),
  );
}

const entries = {
  main: 'src/scss/main.scss', // общие стили: reset, переменные, базовая типографика
  ...collect('src/scss/components', 'component-'),
  ...collect('src/scss/sections', 'section-'),
  ...collect('src/js', '', '.js'),
};

export default defineConfig(({ mode }) => {
  const isDev = mode === 'development';

  return {
    publicDir: false,
    css: {
      transformer: 'lightningcss',
      lightningcss: {
        targets: browserslistToTargets(browserslist()),
      },
    },
    build: {
      outDir: 'assets',
      emptyOutDir: false, // в assets лежат svg и другие файлы темы — не трогаем
      assetsDir: '',
      cssCodeSplit: true,
      cssMinify: isDev ? false : 'lightningcss',
      minify: !isDev,
      rolldownOptions: {
        input: entries,
        output: {
          // без хешей: Shopify подключает файлы по имени через asset_url
          entryFileNames: '[name].js',
          assetFileNames: '[name][extname]',
        },
      },
    },
  };
});
