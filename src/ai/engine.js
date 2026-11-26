const { z } = require('zod');
const { config } = require('../config');
const { PROMPT_VERSION, SYSTEM, userPrompt } = require('./prompts');
const policy = require('./policy');
const { generateBuiltin } = require('./builtin');

const { ALL: PLATFORMS } = require('../platforms');

const AdSchema = z.object({
  platform: z.enum(PLATFORMS),
  hook: z.string().min(3).max(200),
  script: z.string().min(10).max(900),
  captions: z.array(z.string().max(120)).max(6).default([]),
  cta: z.string().max(60).default('Learn more'),
  storyboard: z.array(z.object({
    scene: z.number().int(),
    visual: z.string().max(300),
    voiceover: z.string().max(300),
  })).max(12).default([]),
  image_prompt: z.string().max(900).optional(), // private: used only to draw the preview image
  product: z.string().max(200).optional(),
});
const OutputSchema = z.object({
  ads: z.array(AdSchema).min(1).max(30),
  audience: z.object({
    summary: z.string().max(400),
    interests: z.array(z.string().max(80)).max(20).default([]),
    angles: z.array(z.string().max(160)).max(10).default([]),
  }),
});

let client = null;
function getClient() {
  if (!client) {
    const Anthropic = require('@anthropic-ai/sdk');
    client = new Anthropic({ apiKey: config.anthropicKey });
  }
  return client;
}

function extractJson(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('model returned no JSON');
  return JSON.parse(text.slice(start, end + 1));
}

async function generate({ brand, campaign, assets = [], tier = {} }) {
  // Claude writes the ads when ANTHROPIC_API_KEY is set; otherwise, or if Claude fails, the built-in engine does.
  let mode = config.aiProvider !== 'builtin' && config.anthropicKey ? 'live' : 'builtin';
  let raw;
  let parsed;
  if (mode === 'live') {
    try {
      const res = await getClient().messages.create({
        model: config.aiModel,
        max_tokens: 6000,
        system: SYSTEM,
        messages: [{ role: 'user', content: userPrompt({ brand, campaign, assets }) }],
      });
      raw = extractJson(res.content.map((b) => b.text || '').join(''));
      parsed = OutputSchema.parse(raw);
    } catch (err) {
      console.error('[ai] Claude failed, using the built-in engine:', err.message); // internal log only
      mode = 'builtin';
    }
  }
  if (mode === 'builtin') {
    raw = generateBuiltin({ brand, campaign, assets, tier });
    parsed = OutputSchema.parse(raw);
  }
  // Keep only platforms the user selected.
  parsed.ads = parsed.ads.filter((a) => campaign.platforms.includes(a.platform));

  // Products the ad platforms do not allow (e.g. vapes): every ad is flagged with the reason.
  const { detectCategory } = require('./builtin');
  const niche = detectCategory(`${brand.name} ${brand.description || ''}`, (campaign.products || []).map((p) => p.name).join(' . '));
  const ads = parsed.ads.map((a, i) => {
    const verdict = policy.check([a.hook, a.script, ...a.captions, a.cta].join(' '));
    if (niche.restricted) { verdict.ok = false; verdict.reasons = [...verdict.reasons, 'Restricted product category']; }
    const { image_prompt: imagePrompt, product, ...rest } = a;
    // The store product this ad features: the one the AI named, else spread across the products.
    const list = campaign.products || [];
    const p = list.find((x) => product && x.name.toLowerCase() === product.toLowerCase()) || (list.length ? list[(i + Math.floor(Math.random() * list.length)) % list.length] : null);
    return { ...rest, productName: p ? p.name : undefined, productImage: p && p.image ? p.image : undefined,
      imagePrompt: imagePrompt || require('./images').promptFor(brand, a, p), status: verdict.ok ? 'pending' : 'flagged', flagNote: verdict.ok ? undefined : niche.restricted || 'Needs edits to meet ad platform rules.', _reasons: verdict.reasons };
  });

  return {
    ads,
    audienceSummary: parsed.audience.summary,
    internal: { promptVersion: PROMPT_VERSION, model: mode === 'live' ? config.aiModel : `zenad-${tier.id || 'standard'}`, mode, rawOutput: raw, audiencePlan: parsed.audience },
  };
}

module.exports = { generate, OutputSchema };
