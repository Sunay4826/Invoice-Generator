import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    fs: {
      // Some local setups resolve vite client files from a sibling workspace path.
      allow: ['/Users/sunayrevad/Desktop']
    }
  }
});
