const supportedWebhookPath = /^\/api\/webhooks\/(?:whatsapp|instagram|meta-leads|google-ads\/\d+|meta-client\/[A-Za-z0-9_-]{32}\/(?:leads|instagram|whatsapp))$/;

export function isUnknownWebhookPath(pathname) {
  return pathname.startsWith('/api/webhooks/') && !supportedWebhookPath.test(pathname);
}
