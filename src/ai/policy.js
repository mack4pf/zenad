// Pre-launch ad policy screen. Catches common ad-platform violations before launch.
const RULES = [
  [/\bguarantee[sd]?\b/i, 'Contains a guarantee claim'],
  [/\b(100%|risk[- ]free)\b/i, 'Contains an absolute claim'],
  [/\b(get rich|make \$?\d+[\d,]* (a|per) (day|week|month))\b/i, 'Contains an income claim'],
  [/\b(cure[sd]?|miracle|lose \d+ ?(lbs|kg|pounds))\b/i, 'Contains a health claim'],
  [/\b(before and after)\b/i, 'Contains a before/after claim'],
  [/\b(you are|are you) (fat|depressed|broke|in debt|lonely)\b/i, 'Targets a personal attribute'],
];

function check(text) {
  const reasons = RULES.filter(([re]) => re.test(text)).map(([, why]) => why);
  return { ok: reasons.length === 0, reasons };
}

module.exports = { check };
