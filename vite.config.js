import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' makes the build work from any folder, including GitHub Pages (username.github.io/repo/).
export default defineConfig({
  plugins: [react()],
  base: './',
});
