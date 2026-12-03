import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDedupKeys,
  classifyWebsiteUrl,
  evaluatePrefilterDecision,
  isSafeExternalUrl,
  normalizeDomain,
  normalizeName,
  normalizePhone,
  normalizeSocialHandle,
} from './leadLogic';

const sampleConfig = {
  pseudo_sites: {
    social: ['vk.com', 't.me', 'wa.me', 'instagram.com'],
    link_aggregator: ['taplink.cc', 'mssg.me'],
    marketplace_or_booking: ['avito.ru', 'yclients.com', 'yandex.ru/maps'],
  },
  outdated_builders: {
    domains: ['tilda.ws', 'ucoz.ru', 'blizko.ru', 'wixsite.com'],
    html_signatures: ['tilda.ws', 'ucoz'],
  },
};

const sampleThresholds = {
  min_rating: 4.2,
  min_reviews: 5,
  max_reviews: 150,
  new_business_min_reviews: 1,
  new_business_max_reviews: 15,
  new_business_first_review_max_days: 90,
  active_last_review_max_days: 60,
  max_chain_branches: 2,
  outdated_score_threshold: 5,
  cache_ttl_days: 60,
  good_site_cache_ttl_days: 90,
  httpx_concurrency: 25,
  httpx_timeout_sec: 6,
  ttfb_slow_ms: 2500,
  export_default_limit: 20,
};

test('normalizes Russian phones, legal prefixes, domains, and social handles', () => {
  assert.equal(normalizePhone('8 (343) 201-44-11'), '+73432014411');
  assert.equal(normalizePhone('912-602-88-19'), '+79126028819');
  assert.equal(normalizeName('ООО "Студия Кухни Мария"'), 'кухни мария');
  assert.equal(normalizeDomain('https://www.Taplink.cc/kuhni?utm=1'), 'taplink.cc');
  assert.equal(normalizeDomain('https://yandex.ru/maps/org/123'), 'yandex.ru/maps');
  assert.equal(normalizeSocialHandle({ telegram: 'https://t.me/Nord_Kuhni/' }), 'tg:nord_kuhni');
});

test('classifies pseudo-sites, legacy builders, and unknown empty sites without network calls', () => {
  assert.equal(classifyWebsiteUrl('', sampleConfig).websiteStatus, 'UNKNOWN');
  assert.equal(classifyWebsiteUrl('https://vk.com/ural_kuhni', sampleConfig).websiteStatus, 'SOCIAL_ONLY');
  assert.equal(classifyWebsiteUrl('https://taplink.cc/kuhni', sampleConfig).websiteStatus, 'LINK_AGGREGATOR_ONLY');
  assert.equal(classifyWebsiteUrl('https://avito.ru/ekb/mebel', sampleConfig).websiteStatus, 'MARKETPLACE_ONLY');
  assert.equal(classifyWebsiteUrl('http://vektor.tilda.ws', sampleConfig).websiteStatus, 'OUTDATED_WEBSITE');
  assert.equal(classifyWebsiteUrl('https://berezka-ekb.ru', sampleConfig).websiteStatus, 'UNKNOWN');
});

test('dedup keys exclude shared pseudo-site domains so different businesses do not collide', () => {
  const keys = buildDedupKeys({
    source: 'twogis',
    sourceId: '123',
    normalizedPhone: '+73432014411',
    domain: 'vk.com',
    socialHandle: 'vk:studio1',
    websiteStatus: 'SOCIAL_ONLY',
  });
  assert.equal(keys.some((k) => k.keyType === 'domain'), false);
  assert.equal(keys.some((k) => k.keyType === 'social_handle'), true);
});

test('prefilter rejects chains (>2 branches) and assigns 90-day TTL for GOOD_WEBSITE', () => {
  const refNow = new Date('2026-12-03T12:00:00Z');
  const chainDecision = evaluatePrefilterDecision(
    {
      website_status: 'SOCIAL_ONLY',
      domain: 'vk.com',
      telegram: '@chain',
      whatsapp: null,
      vk_url: null,
      instagram_url: null,
      social_handle: 'tg:chain',
      rating: 4.8,
      reviews_count: 45,
      branch_count: 3,
      first_review_date: '2025-05-01',
      last_review_date: '2026-11-28',
    },
    sampleThresholds,
    refNow
  );
  assert.equal(chainDecision.status, 'SKIP_CHAIN');

  const goodSiteDecision = evaluatePrefilterDecision(
    {
      website_status: 'GOOD_WEBSITE',
      domain: 'premium-ekb.ru',
      telegram: '@prem',
      whatsapp: null,
      vk_url: null,
      instagram_url: null,
      social_handle: 'tg:prem',
      rating: 4.9,
      reviews_count: 80,
      branch_count: 1,
      first_review_date: '2025-01-01',
      last_review_date: '2026-11-29',
    },
    sampleThresholds,
    refNow
  );
  assert.equal(goodSiteDecision.status, 'SKIP_GOOD_SITE');
  assert.equal(goodSiteDecision.ttlDays, 90);

  const newBizDecision = evaluatePrefilterDecision(
    {
      website_status: 'UNKNOWN',
      domain: null,
      telegram: '@nord_ekb',
      whatsapp: null,
      vk_url: null,
      instagram_url: null,
      social_handle: 'tg:nord_ekb',
      rating: 5.0,
      reviews_count: 8,
      branch_count: 1,
      first_review_date: '2026-11-01',
      last_review_date: '2026-11-30',
    },
    sampleThresholds,
    refNow
  );
  assert.equal(newBizDecision.status, 'PASSED');
  assert.equal(newBizDecision.segment, 'NEW_BUSINESS');
});

test('blocks unsafe URL schemes for external link rendering', () => {
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), null);
  assert.equal(isSafeExternalUrl('data:text/html,<b>x</b>'), null);
  assert.equal(isSafeExternalUrl('https://taplink.cc/kuhni'), 'https://taplink.cc/kuhni');
});
