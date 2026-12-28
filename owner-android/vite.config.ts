import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function injectCordovaScriptPlugin(): Plugin {
  const isCordovaBuild = process.env.CORDOVA_BUILD === '1';
  return {
    name: 'inject-cordova-script',
    transformIndexHtml(html) {
      if (!isCordovaBuild) return html;
      return html.replace(
        '</body>',
        '    <script src="cordova.js"></script>\n  </body>',
      );
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), injectCordovaScriptPlugin()],
  build: {
    outDir: 'www',
    emptyOutDir: true,
  },
  server: {
    port: 5174,
    host: true,
  },
  preview: {
    port: 4174,
    host: true,
  },
});
