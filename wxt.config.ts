import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  srcDir: 'src',
  manifest: {
    name: 'Web Algorithm',
    description: 'An LLM-powered recommendation algorithm for the open web',
    permissions: [
      'storage',
      'activeTab',
      'scripting',
      'tabs',
      'sidePanel',
      'alarms',
      'notifications',
      'offscreen',
    ],
    host_permissions: ['<all_urls>'],
  },
});
