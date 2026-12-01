import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: 5199, host: '127.0.0.1' },
  optimizeDeps: { include: ['three', 'three/addons/objects/Sky.js', 'three/addons/environments/RoomEnvironment.js'] },
  build: { chunkSizeWarningLimit: 1200 },
});
