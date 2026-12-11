import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const isAndroid = mode === 'android';
  return {
    plugins: [react()],
    base: isAndroid ? './' : '/',
    build: {
      outDir: isAndroid ? 'dist' : '../backend/public',
      emptyOutDir: true
    },
    server: {
      port: 3000,
      host: true
    }
  };
});
