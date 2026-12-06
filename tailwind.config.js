/** Mismos colores que el panel web, para que la app y el panel se vean de la misma familia. */
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        pine: { DEFAULT: '#1F7A4D', dark: '#155C39', soft: '#DDF0E4', wash: '#E8F3EC' },
        ink: { DEFAULT: '#151A17', 2: '#3D4540' },
        muted: '#6B746E',
        faint: '#A3ABA6',
        frame: '#F2F3F1',
        line: '#E3E6E3',
        red: { soft: '#FBE1E1', ink: '#A32020' },
        amber: { soft: '#FCEFD6', ink: '#8A5A00' },
      },
    },
  },
}
