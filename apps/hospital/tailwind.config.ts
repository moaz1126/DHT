import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-ibm-arabic)', 'system-ui', '-apple-system', 'sans-serif'],
        arabic: ['var(--font-ibm-arabic)', 'system-ui', 'sans-serif'],
      },
      colors: {
        brand: {
          primary: '#22C55E',
          dark: '#15803D',
          light: '#DCFCE7',
          accent: '#10B981',
        },
      },
    },
  },
  plugins: [],
};

export default config;
