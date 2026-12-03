import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assessBusinessFreshness,
  evaluateOutdatedAudit,
  isPrivateIpAddress,
  isSafeHttpUrl,
} from './siteAuditor';
import type { LeadGenConfig } from '../types/leadgen';

const TEST_CONFIG: LeadGenConfig = {
  project: { name: 'test', db_path: 'leadgen/leads.db', default_export_path: 'leadgen/batch_ready.json' },
  pilot: { city: 'Екатеринбург', niche: 'Кухни на заказ' },
  cities: { wave_1_pilot: ['Екатеринбург'] },
  niches: { priority_1: ['Кухни на заказ'] },
  thresholds: {
    min_rating: 4.2,
    min_reviews: 5,
    max_reviews: 150,
    new_business_min_reviews: 1,
    new_business_max_reviews: 15,
    new_business_first_review_max_days: 180,
    active_last_review_max_days: 60,
    max_chain_branches: 2,
    outdated_score_threshold: 5,
    cache_ttl_days: 60,
    good_site_cache_ttl_days: 90,
    httpx_concurrency: 25,
    httpx_timeout_sec: 6,
    ttfb_slow_ms: 2500,
    export_default_limit: 20,
  },
  limits: {
    per_city_niche_collect: 200,
    playwright_verify_top_n: 30,
    web_recheck_top_n: 20,
  },
  pseudo_sites: {
    social: ['vk.com', 't.me'],
    link_aggregator: ['taplink.cc'],
    marketplace_or_booking: ['avito.ru'],
  },
  outdated_builders: {
    domains: ['tilda.ws', 'ucoz.ru', 'wixsite.com', 'blizko.ru'],
    html_signatures: ['ucoz', 'nethouse', 'wixsite.com', 'tilda.ws'],
  },
};

test('SSRF guard blocks localhost, metadata IP, private RFC1918 and non-http schemes', () => {
  assert.equal(isPrivateIpAddress('127.0.0.1'), true);
  assert.equal(isPrivateIpAddress('169.254.169.254'), true);
  assert.equal(isPrivateIpAddress('10.0.0.12'), true);
  assert.equal(isPrivateIpAddress('192.168.1.5'), true);
  assert.equal(isPrivateIpAddress('::1'), true);
  assert.equal(isPrivateIpAddress('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateIpAddress('77.88.55.88'), false);

  assert.equal(isSafeHttpUrl('http://localhost:3000/api').safe, false);
  assert.equal(isSafeHttpUrl('http://169.254.169.254/latest/meta-data/').safe, false);
  assert.equal(isSafeHttpUrl('file:///etc/passwd').safe, false);
  assert.equal(isSafeHttpUrl('javascript:alert(1)').safe, false);
  assert.equal(isSafeHttpUrl('https://kuhni-ekb.ru').safe, true);
});

test('weak single signal does not trigger OUTDATED_WEBSITE while multi-signal >= 5 does', () => {
  const singleWeak = evaluateOutdatedAudit(
    {
      url: 'https://good-kitchen.ru',
      html: '<html><head><meta name="viewport" content="width=device-width"></head><body><footer>© 2022</footer></body></html>',
      http_status: 200,
      has_https: true,
      ssl_valid: true,
      ttfb_ms: 420,
      is_active_business: true,
    },
    TEST_CONFIG
  );
  assert.equal(singleWeak.outdated_score, 2);
  assert.equal(singleWeak.website_status, 'GOOD_WEBSITE');
  assert.equal(singleWeak.pipeline_status, 'SKIP_GOOD_SITE');
  assert.equal(singleWeak.cache_ttl_days, 90);

  const multiSignal = evaluateOutdatedAudit(
    {
      url: 'http://studio-ekb.tilda.ws',
      html: '<html><head><title>Кухни</title></head><body><footer>© 2020</footer></body></html>',
      http_status: 200,
      has_https: false,
      ssl_valid: false,
      ttfb_ms: 3100,
      is_active_business: true,
    },
    TEST_CONFIG
  );
  assert.equal(multiSignal.outdated_score, 14);
  assert.equal(multiSignal.website_status, 'OUTDATED_WEBSITE');
  assert.equal(multiSignal.pipeline_status, 'PASSED');
  assert.equal(multiSignal.segment, 'OUTDATED_SITE');
});

test('separates TECH_HTTP_403, TECH_CAPTCHA and TECH_TIMEOUT from BROKEN_WEBSITE', () => {
  const forbidden = evaluateOutdatedAudit(
    {
      url: 'https://protected.ru',
      html: 'Access Denied',
      http_status: 403,
      has_https: true,
      ssl_valid: true,
      ttfb_ms: 180,
      is_active_business: true,
    },
    TEST_CONFIG
  );
  assert.equal(forbidden.website_status, 'TECH_HTTP_403');
  assert.equal(forbidden.pipeline_status, 'NEW');

  const captcha = evaluateOutdatedAudit(
    {
      url: 'https://captcha-site.ru',
      html: '<html><body>Yandex SmartCaptcha — подтвердите, что вы не робот</body></html>',
      http_status: 200,
      has_https: true,
      ssl_valid: true,
      ttfb_ms: 300,
      is_active_business: true,
    },
    TEST_CONFIG
  );
  assert.equal(captcha.website_status, 'TECH_CAPTCHA');
  assert.equal(captcha.pipeline_status, 'NEW');

  const broken404 = evaluateOutdatedAudit(
    {
      url: 'https://dead-site.ru',
      html: '<h1>404 Not Found</h1>',
      http_status: 404,
      has_https: true,
      ssl_valid: true,
      ttfb_ms: 210,
      is_active_business: true,
    },
    TEST_CONFIG
  );
  assert.equal(broken404.website_status, 'BROKEN_WEBSITE');
  assert.equal(broken404.pipeline_status, 'PASSED');
  assert.equal(broken404.segment, 'OUTDATED_SITE');
});

test('freshness detects NEW_BUSINESS when first review is within 180 days and count 1..15', () => {
  const now = new Date('2026-12-03T12:00:00Z');
  const fresh = assessBusinessFreshness(
    {
      first_review_date: '2026-10-01',
      last_review_date: '2026-11-28',
      reviews_count: 7,
    },
    TEST_CONFIG.thresholds,
    now
  );
  assert.equal(fresh.isNewBusiness, true);
  assert.equal(fresh.isActiveBusiness, true);
});
