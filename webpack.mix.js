const mix = require('laravel-mix');

/*
 |--------------------------------------------------------------------------
 | Mix Asset Management
 |--------------------------------------------------------------------------
 |
 | Mix provides a clean, fluent API for defining some Webpack build steps
 | for your Laravel application. By default, we are compiling the Sass
 | file for the application as well as bundling up all the JS files.
 |
 */

mix.ts('resources/ts/index.tsx', 'public/js')
    .ts('resources/ts/roomOpening.ts', 'public/js')
    .sass('resources/sass/app.scss', 'public/css')
    .webpackConfig({ output: { chunkFilename: 'js/[name].[contenthash:8].js' } })
    .version();
