// 画面が使う公開設定（秘密情報は含めない）
'use strict';
const { settings, send, TERMS } = require('./_lib/common');

module.exports = async (req, res) => {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return send(res, 405, { error: 'method_not_allowed' }); }
  const s = settings();
  const e = process.env;
  return send(res, 200, {
    appEnv: s.isTest ? 'test' : 'production',
    aiEnabled: s.aiEnabled,
    applyEnabled: s.applyEnabled,
    turnstileSiteKey: s.turnstile ? e.TURNSTILE_SITE_KEY : '',
    terms: s.applyEnabled ? TERMS : null,
    privacyUrl: /^https:\/\//.test(e.PRIVACY_URL || '') ? e.PRIVACY_URL : '',
    aiRetentionNote: (e.AI_RETENTION_NOTE || '').slice(0, 200)
  });
};
