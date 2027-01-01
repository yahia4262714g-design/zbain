const NOT_PROFILES = new Set([
  'p', 'reel', 'reels', 'tv', 'share', 'explore', 'accounts', 'direct', 'about', 'developer', 'legal',
]);
const USERNAME = /^[a-z0-9._]{1,30}$/;

/**
 * Accept @name, a plain name or a full profile link and return the clean username.
 * Returns an empty string when it is not a valid Instagram profile.
 */
export function cleanInstagram(raw: string): string {
  // Strip invisible direction marks that come along when copying from RTL text.
  let text = raw.replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '').trim();
  if (!text) return '';

  const link = text.match(/(?:instagram\.com|instagr\.am|ig\.me)\/([^\s]*)/i);
  if (link) {
    const parts = link[1].split(/[?#]/)[0].split('/').filter(Boolean);
    if (parts[0] === '_u' || parts[0] === 'm' || parts[0] === 'stories') parts.shift();
    text = parts[0] ?? '';
    if (NOT_PROFILES.has(text.toLowerCase())) return '';
  }

  text = text.replace(/^@+/, '').replace(/\/+$/, '').toLowerCase();
  if (!USERNAME.test(text)) return '';
  if (text.startsWith('.') || text.endsWith('.') || text.includes('..')) return '';
  return text;
}

export const instagramProfileUrl = (username: string) => `https://www.instagram.com/${username}/`;
export const instagramChatUrl = (username: string) => `https://ig.me/m/${username}`;
