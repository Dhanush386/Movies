/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        cinema: {
          bg: '#0b0c0e',
          surface: '#17181a',
          elevated: '#202226',
          border: '#2c2f36',
          accent: '#1f2de6',
          violet: '#1f2de6',
          glow: '#60a5fa',
        },
        studio: {
          bg: '#eef0f3',
          surface: '#e2e5ea',
          card: '#ffffff',
          ink: '#0b0c0e',
          muted: '#5d6470',
          accent: '#1f2de6',
        },
      },
      fontFamily: {
        sans: ['"Host Grotesk"', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        display: ['"Host Grotesk"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        cinema: '0 20px 60px -15px rgba(11, 12, 14, 0.45)',
        card: '0 1px 3px rgba(11, 12, 14, 0.08)',
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
    },
  },
  plugins: [],
};
