import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateLeadScore } from './leadScorer';
import type { LeadGenConfig } from '../types/leadgen';

const CFG: LeadGenConfig = {
  project: { name: 'test', db_path: 'leadgen/leads.db', default_export_path: 'leadgen/batch_ready.json' },
  pilot: { city: 'Екатеринбург', niche: 'Кухни на заказ' },
  cities: { wave_1: ['Екатеринбург', 'Челябинск'], wave_2: ['Уфа'] },
  niches: { priority_1: ['Кухни на заказ'], priority_2: ['Строительные компании'] },
  thresholds: {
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
  },
  limits: {
    per_city_niche_collect: 200,
    playwright_verify_top_n: 40,
    web_recheck_top_n: 40,
  },
  pseudo_sites: {
    social: ['vk.com', 't.me'],
    link_aggregator: ['taplink.cc'],
    marketplace_or_booking: ['avito.ru'],
  },
  outdated_builders: {
    domains: ['tilda.ws', 'ucoz.ru'],
    html_signatures: ['tilda.ws', 'ucoz'],
  },
};

test('scores hot outdated-site lead with Telegram at 20/20 Tier A', () => {
  const now = new Date('2026-12-03T12:00:00Z');
  const res = calculateLeadScore(
    {
      name: 'Салон Кухни Идеал',
      city: 'Екатеринбург',
      niche: 'Кухни на заказ',
      segment: 'OUTDATED_SITE',
      website_status: 'BROKEN_WEBSITE',
      domain: 'ideal-ekb.tilda.ws',
      telegram: '@ideal_ekb',
      rating: 4.7,
      reviews_count: 19,
      last_review_date: '2026-11-20',
      branch_count: 1,
    },
    CFG,
    { http_status: 404 },
    now
  );

  assert.equal(res.total, 20);
  assert.equal(res.tier, 'A');
  assert.equal(res.recommended_channel, 'telegram');
  assert.ok(res.outreach_hook.includes('HTTP 404'));
});

test('ranks confirmed outdated/no-site leads above TECH_* errors and keeps score within 0..20', () => {
  const now = new Date('2026-12-03T12:00:00Z');
  const base = {
    city: 'Екатеринбург',
    niche: 'Кухни на заказ',
    whatsapp: '+79221107730',
    rating: 4.5,
    reviews_count: 47,
    last_review_date: '2026-11-18',
    branch_count: 1,
  };
  const outdated = calculateLeadScore(
    { ...base, website_status: 'OUTDATED_WEBSITE', segment: 'OUTDATED_SITE' },
    CFG,
    null,
    now
  );
  const tech403 = calculateLeadScore(
    { ...base, website_status: 'TECH_HTTP_403', segment: 'OUTDATED_SITE', domain: 'skandi.blizko.ru' },
    CFG,
    null,
    now
  );
  const good = calculateLeadScore(
    { ...base, website_status: 'GOOD_WEBSITE', segment: null },
    CFG,
    null,
    now
  );

  assert.ok(outdated.total > tech403.total);
  assert.equal(good.website_trigger, 0);
  assert.ok(outdated.total <= 20 && good.total >= 0);
  assert.ok(tech403.outreach_hook.includes('TECH_HTTP_403'));
});
