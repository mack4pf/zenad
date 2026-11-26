// Where Zenad AI runs ads. 'meta' and 'pinterest' are kept only so older campaigns still load.
const PLATFORMS = ['facebook', 'instagram', 'tiktok', 'youtube', 'google', 'snapchat'];
const LEGACY = ['meta', 'pinterest'];
const ALL = [...PLATFORMS, ...LEGACY];
module.exports = { PLATFORMS, LEGACY, ALL };
