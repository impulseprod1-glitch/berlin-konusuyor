// Everything from Firestore or a feed is untrusted: escape before it touches innerHTML.
export const escapeHtml = (text) =>
  String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Only http(s) URLs survive; anything else (javascript:, data:) becomes ''. */
export const safeUrl = (url) => {
  try {
    const u = new URL(String(url ?? ''), location.href);
    return u.protocol === 'https:' || u.protocol === 'http:' ? escapeHtml(u.href) : '';
  } catch {
    return '';
  }
};
