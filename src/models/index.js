const mongoose = require('mongoose');
const { Schema } = mongoose;
const { ALL: PLATFORM_LIST } = require('../platforms');
const oid = Schema.Types.ObjectId;

const User = mongoose.model('User', new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, trim: true, maxlength: 80 },
  passwordHash: { type: String, required: true },
  plan: { type: String, default: 'free' }, // free | starter | growth | scale (see src/plans.js)
  planExpiresAt: { type: Date, default: null },
  isTest: { type: Boolean, default: false }, // test account: admin traffic automation is allowed here
  creditCents: { type: Number, default: 0 }, // ad credit balance in US cents
}, { timestamps: true }));

const Brand = mongoose.model('Brand', new Schema({
  userId: { type: oid, required: true, index: true },
  name: { type: String, required: true, maxlength: 120 },
  website: { type: String, maxlength: 300 },
  description: { type: String, maxlength: 2000 },
  country: { type: String, maxlength: 80 },
  state: { type: String, maxlength: 80 },
  city: { type: String, maxlength: 80 },
  tone: { type: String, maxlength: 60 },
  rules: [{ type: String, maxlength: 200 }],
}, { timestamps: true }));

const Campaign = mongoose.model('Campaign', new Schema({
  userId: { type: oid, required: true, index: true },
  brandId: { type: oid, required: true },
  goal: { type: String, enum: ['sales', 'leads', 'installs', 'traffic', 'awareness'], required: true },
  dailyBudget: { type: Number, min: 1, max: 100000, required: true },
  platforms: [{ type: String, enum: PLATFORM_LIST }],
  launchedAt: Date,
  lastTrafficAt: Date, // last time any view, visit or sale was recorded
  products: [{ name: { type: String, maxlength: 200 }, price: Number, image: { type: String, maxlength: 1000 } }], // store products the ads feature
  targetType: { type: String, enum: ['store', 'products'], default: 'store' },
  targetProducts: [{ type: String, maxlength: 200 }],
  chargedCents: { type: Number, default: 0 }, // spend already taken from the ad credit balance
  reservedCents: { type: Number, default: 0 }, // finite campaign budget deducted up front, not yet spent
  budgetPrepaid: { type: Boolean, default: false },
  source: { type: String, default: 'app' }, // 'app' or 'partner' (created through the partner API)
  partnerName: { type: String, maxlength: 60 },  // e.g. Shoplinea
  style: { type: String, enum: ['realistic', 'demo', 'ugc', 'carousel'], default: 'realistic' },
  languages: [{ type: String, maxlength: 20 }],
  // review = the user approves the ads; admin_review = the Zenad team checks them before they run.
  status: { type: String, enum: ['review', 'approved', 'ready_to_launch', 'admin_review', 'awaiting_credit', 'live', 'paused', 'completed'], default: 'review' },
  submittedAt: { type: Date, default: null },     // user approved the ads and sent them for final review
  adminApprovedAt: { type: Date, default: null }, // the Zenad team approved the ads
  reviewNote: { type: String, maxlength: 300 },   // shown to the user when the Zenad team asks for changes
  liveEmailSentAt: { type: Date, default: null },
  lastOptimizedAt: { type: Date, default: null }, // last time the AI engine worked on this campaign
  aiRuns: { type: Number, default: 0 },
  // Store traffic reported by the connected store (e.g. Shoplinea): running totals already recorded.
  partnerTotals: { views: { type: Number, default: 0 }, visits: { type: Number, default: 0 }, sales: { type: Number, default: 0 } },
  partnerCountries: [{ type: String, maxlength: 60 }],
  zenadStates: [{ type: String, maxlength: 80 }],
  zenadCities: [{ type: String, maxlength: 80 }],
  // Traffic recorded in Zenad itself (admin panel). Sent back to the connected store to show there.
  zenadAdded: { views: { type: Number, default: 0 }, visits: { type: Number, default: 0 }, sales: { type: Number, default: 0 } },
  zenadCountries: [{ type: String, maxlength: 60 }], // countries of traffic recorded in Zenad
  partnerToday: { day: String, views: { type: Number, default: 0 }, visits: { type: Number, default: 0 }, sales: { type: Number, default: 0 } }, // store traffic received today (UTC)
  durationDays: { type: Number, min: 1, max: 365, default: null }, // null = run until paused
  endsAt: { type: Date, default: null }, // estimated end, kept up to date by daily billing
  billedDays: { type: Number, default: 0 }, // days of budget already taken from ad credit
  nextBillAt: { type: Date, default: null }, // when the next day of budget is due (old prepaid system)
  lastAccrualAt: { type: Date, default: null }, // ad spend is taken from credit continuously since this time
  accrualCarry: { type: Number, default: 0 },     // fraction of a cent carried to the next minute
  // Plain-language summary shown to the user. The real targeting logic stays in AiInternal.
  audienceSummary: { type: String, maxlength: 400 },
  assetIds: [{ type: oid }], // images the user uploaded for this campaign
}, { timestamps: true }));

const Ad = mongoose.model('Ad', new Schema({
  userId: { type: oid, required: true, index: true },
  campaignId: { type: oid, required: true, index: true },
  platform: { type: String, required: true },
  hook: String,
  script: String,
  captions: [String],
  cta: String,
  storyboard: [{ scene: Number, visual: String, voiceover: String }],
  videoUrl: { type: String, default: null }, // filled when a video provider is connected
  imageId: { type: oid, default: null },      // the uploaded image this ad is built around
  aiImage: { type: String, default: null },   // preview image drawn by Grok (file name in uploads/ad-images)
  productName: { type: String, maxlength: 200 }, // the store product this ad features
  productImage: { type: String, maxlength: 1000 }, // that product's own photo (https link from the store)
  imagePrompt: { type: String, select: false }, // PRIVATE: never sent to clients
  status: { type: String, enum: ['pending', 'approved', 'rejected', 'flagged'], default: 'pending' },
  flagNote: String, // generic reason only
}, { timestamps: true }));

// PRIVATE: prompts versions, raw model output, scores, targeting plans, decisions.
// No route may read or return this collection to a client.
const AiInternal = mongoose.model('AiInternal', new Schema({
  userId: { type: oid, required: true, index: true },
  campaignId: { type: oid, required: true, index: true },
  promptVersion: String,
  model: String,
  mode: String,
  rawOutput: Schema.Types.Mixed,
  audiencePlan: Schema.Types.Mixed,
  decisions: [Schema.Types.Mixed],
}, { timestamps: true, collection: 'ai_internal' }));

const Activity = mongoose.model('Activity', new Schema({
  userId: { type: oid, required: true, index: true },
  campaignId: { type: oid, required: true, index: true },
  message: { type: String, maxlength: 300 },
}, { timestamps: true }));

const Metric = mongoose.model('Metric', new Schema({
  userId: { type: oid, required: true, index: true },
  campaignId: { type: oid, required: true, index: true },
  adId: { type: oid, required: true },
  date: { type: Date, required: true },
  spend: { type: Number, default: 0 },
  impressions: { type: Number, default: 0 },
  clicks: { type: Number, default: 0 },
  results: { type: Number, default: 0 },
  platform: String,
}));
Metric.schema.index({ adId: 1, date: 1 }, { unique: true });
Metric.schema.index({ userId: 1, date: 1 });

const Connection = mongoose.model('Connection', new Schema({
  userId: { type: oid, required: true, index: true },
  platform: { type: String, enum: ['meta', 'google', 'tiktok', 'pinterest'], required: true },
  status: { type: String, enum: ['connected', 'error'], default: 'connected' },
  externalAccountId: String,
  tokenEnc: String, // encrypted, never returned to the client
}, { timestamps: true }));
Connection.schema.index({ userId: 1, platform: 1 }, { unique: true });

// Ad credit a user moves from a connected store (e.g. their Shoplinea ad balance) into Zenad.
// The store takes the amount off its own balance first; the Zenad team approves before it is added here.
const creditTransferSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  apiKeyId: { type: Schema.Types.ObjectId, required: true },
  partner: { type: String, required: true, maxlength: 60 },
  storeName: { type: String, maxlength: 120 },
  partnerRef: { type: String, required: true, maxlength: 80 }, // the store's own id for this transfer
  amountCents: { type: Number, required: true, min: 100 },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
  reason: { type: String, maxlength: 300 },
  decidedAt: Date,
}, { timestamps: true });
creditTransferSchema.index({ apiKeyId: 1, partnerRef: 1 }, { unique: true });
const CreditTransfer = mongoose.model('CreditTransfer', creditTransferSchema);

// Traffic the Zenad team adds from the admin panel.
// kind 'manual' = numbers the team recorded once; kind 'auto' = an automation that adds numbers on a timer
// (test accounts only). Every tick writes views/visits/sales into the campaign's metrics.
const range = { min: { type: Number, default: 0, min: 0 }, max: { type: Number, default: 0, min: 0 } };
const trafficRunSchema = new Schema({
  campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', required: true, index: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  kind: { type: String, enum: ['manual', 'auto'], required: true },
  everyMinutes: { type: Number, min: 1, max: 1440 },
  views: range, visits: range, sales: range,
  startedAt: { type: Date, default: Date.now },
  endsAt: Date,
  nextAt: { type: Date, index: true },
  ticks: { type: Number, default: 0 },
  totals: { views: { type: Number, default: 0 }, visits: { type: Number, default: 0 }, sales: { type: Number, default: 0 } },
  status: { type: String, enum: ['running', 'done', 'stopped'], default: 'running', index: true },
  createdBy: { type: String, maxlength: 200 },
}, { timestamps: true });
const TrafficRun = mongoose.model('TrafficRun', trafficRunSchema);
// Practice mode (see src/practice.js): orders the admin sends to a connected store as practice orders.
const PracticeBatch = mongoose.model('PracticeBatch', new Schema({
  campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  orders: { type: Number, min: 1, max: 50, required: true },
  countries: [{ type: String, maxlength: 60 }],
  states: [{ type: String, maxlength: 80 }],
  cities: [{ type: String, maxlength: 80 }],
  status: { type: String, enum: ['queued', 'delivered'], default: 'queued', index: true },
  deliveredAt: Date,
  createdBy: { type: String, maxlength: 200 },
}, { timestamps: true }));
// Lifestyle images Grok drew for a product, reused across ads so the same product does not cost new images every time.
const ProductImage = mongoose.model('ProductImage', new Schema({ key: { type: String, unique: true }, files: [String] }, { timestamps: true }));
const PracticeState = mongoose.model('PracticeState', new Schema({ key: { type: String, unique: true }, on: Boolean, by: String }, { timestamps: true }));

module.exports = {
  CreditTransfer,
  TrafficRun, PracticeBatch, PracticeState, ProductImage, User, Brand, Campaign, Ad, AiInternal, Activity, Metric, Connection };


// ---------------- API keys ----------------
// Looked up by SHA-256 hash. An AES-GCM encrypted copy lets the owner view/copy the key again.
const ApiKey = mongoose.model('ApiKey', new Schema({
  userId: { type: oid, required: true, index: true },
  name: { type: String, maxlength: 60, default: 'My key' },
  prefix: { type: String, required: true },
  hash: { type: String, required: true, unique: true },
  keyEnc: { type: String, required: true },
  lastUsedAt: Date,
  revokedAt: Date,
}, { timestamps: true }));

// ---------------- Uploaded images ----------------
const Asset = mongoose.model('Asset', new Schema({
  userId: { type: oid, required: true, index: true },
  kind: { type: String, enum: ['product', 'logo', 'lifestyle'], default: 'product' },
  name: { type: String, maxlength: 120 },
  mime: { type: String, required: true },
  size: Number,
  file: { type: String, required: true }, // stored file name inside uploads/, never sent to clients
}, { timestamps: true }));

module.exports.ApiKey = ApiKey;
module.exports.Asset = Asset;

// ---------------- Ad credit (crypto only) ----------------
const Deposit = mongoose.model('Deposit', new Schema({
  userId: { type: oid, required: true, index: true },
  reference: { type: String, required: true, unique: true }, // e.g. ZN-7KQ2MX, shown to the user
  amountCents: { type: Number, required: true },               // credit the user asked for (USD cents)
  purpose: { type: String, enum: ['credit', 'plan'], default: 'credit' },
  plan: { type: String, default: null },                       // plan bought with this payment (purpose 'plan')
  method: { type: String, required: true },                    // e.g. usdt_trc20
  coin: String,
  network: String,
  address: { type: String, required: true },                   // wallet address at the time of the order
  txHash: { type: String, default: null },
  status: { type: String, enum: ['awaiting_payment', 'submitted', 'confirmed', 'rejected', 'cancelled', 'expired'], default: 'awaiting_payment', index: true },
  creditedCents: { type: Number, default: 0 },
  rejectReason: { type: String, maxlength: 200 },
  expiresAt: Date,
  submittedAt: Date,
  reviewedAt: Date,
}, { timestamps: true }));
Deposit.schema.index({ method: 1, txHash: 1 }, { unique: true, partialFilterExpression: { txHash: { $type: 'string' } } });

const CreditTx = mongoose.model('CreditTx', new Schema({
  userId: { type: oid, required: true, index: true },
  type: { type: String, enum: ['deposit', 'spend', 'refund', 'adjustment', 'plan'], required: true },
  day: { type: Date, default: null }, // ad spend rows: one per campaign per day
  amountCents: { type: Number, required: true },        // + adds credit, - removes it
  balanceAfterCents: { type: Number, required: true },
  ref: String,
  note: { type: String, maxlength: 200 },
}, { timestamps: true }));

module.exports.Deposit = Deposit;
module.exports.CreditTx = CreditTx;

// Each user's personal deposit address per coin/network, assigned at signup.
const UserWallet = mongoose.model('UserWallet', new Schema({
  userId: { type: oid, required: true },
  method: { type: String, required: true },
  address: { type: String, required: true },
  override: { type: Boolean, default: false }, // set by an admin for this user
}, { timestamps: true }));
UserWallet.schema.index({ userId: 1, method: 1 }, { unique: true });
UserWallet.schema.index({ method: 1, address: 1 }, { unique: true });
module.exports.UserWallet = UserWallet;

// A storefront (e.g. a Shoplinea store) connected to Zenad through one of the user's API keys.
const PartnerConnection = mongoose.model('PartnerConnection', new Schema({
  userId: { type: oid, required: true, index: true },
  apiKeyId: { type: oid, required: true, index: true },
  partner: { type: String, required: true, maxlength: 60 },
  storeName: { type: String, maxlength: 120 },
  storeUrl: { type: String, maxlength: 300 },
  campaignCount: { type: Number, default: 0 },
  lastSeenAt: Date,
  salesByCountry: { type: Schema.Types.Mixed, default: {} }, // { 'United States': 12, ... } reported by the store
  trafficSyncedAt: Date,
}, { timestamps: true }));
PartnerConnection.schema.index({ apiKeyId: 1, partner: 1 }, { unique: true });
module.exports.PartnerConnection = PartnerConnection;

// Support chat between a user and the Zenad team.
const SupportMessage = mongoose.model('SupportMessage', new Schema({
  userId: { type: oid, required: true, index: true },
  from: { type: String, enum: ['user', 'admin'], required: true },
  text: { type: String, required: true, maxlength: 2000 },
  readByUser: { type: Boolean, default: false },
  readByAdmin: { type: Boolean, default: false },
}, { timestamps: true }));
SupportMessage.schema.index({ userId: 1, createdAt: 1 });
module.exports.SupportMessage = SupportMessage;

// Admin-controlled crypto settings per coin/network (override .env once saved).
const PaymentSetting = mongoose.model('PaymentSetting', new Schema({
  method: { type: String, required: true, unique: true },
  enabled: { type: Boolean, default: true },
  mode: { type: String, enum: ['shared', 'pool'], default: 'shared' }, // shared = one address for everyone
  addresses: [{ type: String, maxlength: 200 }],
}, { timestamps: true }));
module.exports.PaymentSetting = PaymentSetting;
