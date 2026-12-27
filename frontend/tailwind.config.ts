import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#EEF3FF',
          100: '#DCE6FF',
          200: '#B9CCFF',
          300: '#8AA9FF',
          400: '#5C89FF',
          DEFAULT: '#2F6BFF',
          500: '#2F6BFF',
          600: '#1F55E0',
          700: '#1843B3',
        },
        ink: '#0B0B0F',
        body: '#4B5563',
        muted: '#9CA3AF',
        success: '#16A34A',
        warning: '#F59E0B',
        danger: '#DC2626',
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        card: '18px',
        input: '10px',
      },
      boxShadow: {
        glass: '0 10px 30px rgba(30,60,150,0.08)',
      },
    },
  },
  plugins: [],
} satisfies Config
