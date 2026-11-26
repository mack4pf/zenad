// Ad platform connectors. Each one must use the platform's OFFICIAL API and OAuth.
// To enable a platform: get API access approved, add its credentials to .env, and
// implement authUrl(), exchangeCode(), createCampaign() and fetchMetrics() below.
function stub(label, envKeys) {
  return {
    label,
    isConfigured: () => envKeys.every((k) => !!process.env[k]) && false, // flip when implemented
    authUrl() { throw new Error('not implemented'); },
    async exchangeCode() { throw new Error('not implemented'); },
    async createCampaign() { throw new Error('not implemented'); },
    async fetchMetrics() { throw new Error('not implemented'); },
  };
}

module.exports = {
  meta: stub('Meta', ['META_APP_ID', 'META_APP_SECRET']),
  google: stub('Google Ads', ['GOOGLE_ADS_DEVELOPER_TOKEN', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']),
  tiktok: stub('TikTok', ['TIKTOK_APP_ID', 'TIKTOK_APP_SECRET']),
  pinterest: stub('Pinterest', ['PINTEREST_APP_ID', 'PINTEREST_APP_SECRET']),
};
