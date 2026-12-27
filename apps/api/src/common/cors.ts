const list = (value?: string) =>
  (value ?? '')
    .split(',')
    .map((item) => item.trim().replace(/\/$/, ''))
    .filter(Boolean);

/**
 * The web app reaches the API through a same-origin proxy and the extension uses host
 * permissions, so only these known origins need CORS. Add others with CORS_ORIGINS.
 */
export function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  const allowed = [
    ...list(process.env.NEXT_PUBLIC_WEB_URL || 'http://localhost:3000'),
    ...list(process.env.NEXT_PUBLIC_LANDING_URL || 'http://localhost:3002'),
    ...list(process.env.CORS_ORIGINS),
  ];
  if (allowed.includes(origin)) return true;
  // Extension IDs differ per unpacked install, so pin one only when configured.
  const extensionIds = list(process.env.EXTENSION_IDS);
  return extensionIds.length > 0
    ? extensionIds.some((id) => origin === `chrome-extension://${id}`)
    : /^chrome-extension:\/\/[a-p]{32}$/.test(origin);
}
