import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  srcDir: 'src',
  manifest: {
    name: 'This Is All You Need',
    description: 'An AI-powered browsing copilot that learns your patterns, surfaces relevant content, and automates your workflow',
    icons: {
      16: '/icons/active-16.png',
      32: '/icons/active-32.png',
      48: '/icons/active-48.png',
      128: '/icons/active-128.png',
    },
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
