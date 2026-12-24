import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: "src",
  manifest: {
    name: 'Pergamum',
    description: 'DOI capture extension for Pergamum references',
    version: '0.1.0',
    permissions: ['storage', 'tabs'],
    host_permissions: ['<all_urls>'],
    browser_specific_settings: {
      gecko: { id: 'pergamum@realyhd.me' }
    }
  }
});
