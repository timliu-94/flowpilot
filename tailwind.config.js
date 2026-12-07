/** @type {import('tailwindcss').Config} */
// Custom theme colors migrated from the former inline `tailwind.config` block
// in index.html. Content globs cover both the shell and the per-page modules
// that land in Phase 1 so dynamically referenced utility classes are generated.
export default {
  content: ['./index.html', './src/**/*.{js,html}'],
  // Avatar/badge colors are composed at runtime (e.g. `bg-${c.color}-50`) from
  // seed data, so the literal class names never appear in source for Tailwind to
  // scan. Safelist the palette used by contact/account cards so they survive purge.
  safelist: [
    { pattern: /^(bg|text|border)-(red|amber|blue|purple|emerald|indigo|slate|brand)-(50|100|500|600|700)$/ },
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#e6f7ff',
          100: '#bae7ff',
          500: '#1890ff',
          600: '#0066ff',
          700: '#0050b3',
        },
        status: {
          overdue: '#ff4d4f',
          warning: '#fa8c16',
          success: '#52c41a',
          done: '#8c8c8c',
        },
      },
    },
  },
  plugins: [],
};
