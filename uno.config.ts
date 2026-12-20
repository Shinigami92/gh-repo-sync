import {
  defineConfig,
  presetIcons,
  presetWind4,
  transformerDirectives,
  transformerVariantGroup,
} from 'unocss';

export default defineConfig({
  content: {
    pipeline: {
      include: [/\.(vue|ts|html)($|\?)/u],
    },
  },
  presets: [
    presetWind4({
      dark: 'media',
      preflights: { reset: true },
    }),
    presetIcons({
      scale: 1.2,
      extraProperties: {
        display: 'inline-block',
        'vertical-align': 'middle',
        'flex-shrink': '0',
      },
    }),
  ],
  transformers: [transformerDirectives(), transformerVariantGroup()],
  shortcuts: {
    btn: 'inline-flex items-center justify-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-800 transition-colors hover:bg-zinc-100 disabled:(cursor-not-allowed opacity-50) dark:(border-zinc-700 bg-zinc-900 text-zinc-100 hover:bg-zinc-800)',
    'btn-sm': 'px-2 py-1 text-xs',
    'btn-primary':
      'border-emerald-700 bg-emerald-600 text-white hover:bg-emerald-700 dark:(border-emerald-600 bg-emerald-700 text-white hover:bg-emerald-600)',
    'btn-danger':
      'border-red-300 text-red-700 hover:bg-red-50 dark:(border-red-900 text-red-400 hover:bg-red-950)',
    input:
      'w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 outline-none focus:(border-emerald-500 ring-2 ring-emerald-500/30) dark:(border-zinc-700 bg-zinc-900 text-zinc-100)',
    card: 'rounded-lg border border-zinc-200 bg-white p-4 shadow-sm dark:(border-zinc-800 bg-zinc-900)',
    muted: 'text-zinc-500 dark:text-zinc-400',
    code: 'rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs dark:bg-zinc-800',
  },
});
