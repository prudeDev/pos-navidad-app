/** Mismos colores que el panel web, para que la app y el panel se vean de la misma familia. */
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        canvas: '#E8E3D8',
        frame: '#F6F3EC',
        soft: '#EFEAE0',
        line: '#E6E0D4',
        ink: { DEFAULT: '#1C1F1B', 2: '#3A3F39' },
        muted: '#6B6F66',
        faint: '#8C8F86',
        pine: { DEFAULT: '#1F6E4A', dark: '#155438', deep: '#0F3D2E', soft: '#D9EBDF', wash: '#E8F2EC' },
        gold: { DEFAULT: '#C8962E', soft: '#F7EBCF' },
        amber: { DEFAULT: '#A9620D', ring: '#D39A3A', soft: '#FBE9CF', ink: '#8A4B06' },
        red: { DEFAULT: '#A3242A', soft: '#F6DEDD', ink: '#8A1C22' },
      },
    },
  },
}
