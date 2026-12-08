/* Build config for crash reports. Empty in the repo on purpose: with no DSN the
 * reporter does nothing. sync-web.js writes the real value into www/ from the
 * HOMELAB_CRASH_DSN environment variable at build time. Never commit a DSN. */
window.HOMELAB_CRASH_DSN = '';
