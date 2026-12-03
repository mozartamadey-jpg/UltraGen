export type PipelineStatus =
  | 'NEW'
  | 'PASSED'
  | 'SKIP_GOOD_SITE'
  | 'SKIP_DEAD'
  | 'SKIP_CHAIN'
  | 'SKIP_NO_CONTACT'
  | 'SENT';

export type WebsiteStatus =
  | 'NO_WEBSITE_CONFIRMED'
  | 'SOCIAL_ONLY'
  | 'LINK_AGGREGATOR_ONLY'
  | 'MARKETPLACE_ONLY'
  | 'BROKEN_WEBSITE'
  | 'OUTDATED_WEBSITE'
  | 'GOOD_WEBSITE'
  | 'UNKNOWN'
  | 'TECH_HTTP_403'
  | 'TECH_CAPTCHA'
  | 'TECH_TIMEOUT'
  | 'TECH_ACCESS_ERROR';

export type SegmentType = 'NO_SITE_SOCIALS' | 'OUTDATED_SITE' | 'NEW_BUSINESS' | null;

export interface LeadRecord {
  id: number;
  source: string;
  source_id: string | null;
  name: string;
  normalized_name: string;
  city: string;
  niche: string;
  address: string | null;
  raw_phone: string | null;
  normalized_phone: string | null;
  website_raw: string | null;
  domain: string | null;
  website_status: WebsiteStatus;
  social_handle: string | null;
  telegram: string | null;
  whatsapp: string | null;
  vk_url: string | null;
  instagram_url: string | null;
  rating: number | null;
  reviews_count: number;
  first_review_date: string | null;
  last_review_date: string | null;
  segment: SegmentType;
  pipeline_status: PipelineStatus;
  skip_reason: string | null;
  score: number;
  trigger_summary: string | null;
  branch_count: number;
  created_at: string;
  checked_at: string;
  updated_at: string;
}

export interface CacheEntry {
  id: number;
  cache_key: string;
  key_type: string;
  entity_status: string;
  website_status: string;
  lead_id: number | null;
  checked_at: string;
  expires_at: string;
}

export interface LeadGenConfig {
  project: {
    name: string;
    db_path: string;
    default_export_path: string;
  };
  pilot: {
    city: string;
    niche: string;
  };
  cities: Record<string, string[]>;
  niches: Record<string, string[]>;
  thresholds: {
    min_rating: number;
    min_reviews: number;
    max_reviews: number;
    new_business_min_reviews: number;
    new_business_max_reviews: number;
    new_business_first_review_max_days: number;
    active_last_review_max_days: number;
    max_chain_branches: number;
    outdated_score_threshold: number;
    cache_ttl_days: number;
    good_site_cache_ttl_days: number;
    httpx_concurrency: number;
    httpx_timeout_sec: number;
    ttfb_slow_ms: number;
    export_default_limit: number;
  };
  limits: {
    per_city_niche_collect: number;
    playwright_verify_top_n: number;
    web_recheck_top_n: number;
  };
  pseudo_sites: {
    social: string[];
    link_aggregator: string[];
    marketplace_or_booking: string[];
  };
  outdated_builders: {
    domains: string[];
    html_signatures: string[];
  };
}

export interface CompactStats {
  total: number;
  cached_keys: number;
  passed: number;
  new: number;
  sent: number;
  skipped_total: number;
  skipped_by_reason: Record<string, number>;
  by_website_status: Record<string, number>;
  by_segment: Record<string, number>;
}

export interface LeadInput {
  source?: string;
  source_id?: string;
  name: string;
  city: string;
  niche: string;
  address?: string;
  phone?: string;
  website?: string;
  website_status?: WebsiteStatus;
  telegram?: string;
  whatsapp?: string;
  vk_url?: string;
  instagram_url?: string;
  rating?: number | null;
  reviews_count?: number;
  first_review_date?: string;
  last_review_date?: string;
}

export interface PrefilterSummary {
  total: number;
  passed: number;
  skipped_by_reason: Record<string, number>;
}

export interface CacheCheckResponse {
  cached: boolean;
  normalized: {
    name: string;
    phone: string | null;
    domain: string | null;
    website_status: WebsiteStatus;
    signal: string | null;
    social_handle: string | null;
  };
  hit: CacheEntry | null;
}

export interface CollectionRun {
  id: number;
  source: string;
  city: string;
  niche: string;
  status: string;
  collected: number;
  inserted: number;
  cached: number;
  passed: number;
  note: string | null;
  ran_at: string;
}

export interface CollectorStatusItem {
  id: 'osm' | 'twogis' | 'ymaps' | 'vk' | 'searxng';
  title: string;
  mode: string;
  ready: boolean;
  detail: string;
}

export interface CollectActionResponse {
  source: string;
  status: string;
  city: string;
  niche: string;
  collected: number;
  inserted: number;
  cached: number;
  passed: number;
  skipped_by_reason: Record<string, number>;
  note: string;
}

export interface SiteAuditRecord {
  id: number;
  lead_id: number;
  lead_name?: string;
  lead_city?: string;
  lead_niche?: string;
  domain: string | null;
  http_status: number | null;
  has_https: number | null;
  ssl_valid: number | null;
  has_viewport: number | null;
  has_horizontal_scroll: number | null;
  ttfb_ms: number | null;
  copyright_year: number | null;
  cms_or_builder: string | null;
  outdated_score: number;
  website_status: WebsiteStatus;
  tech_error: string | null;
  details_json: string | null;
  audited_at: string;
}

export interface AuditQueueItem {
  id: number;
  name: string;
  city: string;
  niche: string;
  website_raw: string;
  domain: string | null;
  website_status: WebsiteStatus;
  pipeline_status: PipelineStatus;
  reviews_count: number;
  rating: number | null;
}

export interface AuditSummaryCounts {
  audited: number;
  outdated: number;
  broken: number;
  good_site: number;
  tech_errors: number;
  pending: number;
}

export interface AuditBatchSummary {
  audited: number;
  outdated: number;
  broken: number;
  good_site_cached_90d: number;
  tech_errors: number;
}

export interface AuditAnalyzeInput {
  url: string;
  html: string;
  http_status: number | null;
  has_https: boolean;
  ssl_valid: boolean;
  ttfb_ms: number | null;
  is_active_business: boolean;
  has_horizontal_scroll?: boolean | null;
  tech_error?: string | null;
}

export interface AuditAnalyzeResult {
  domain: string;
  website_status: WebsiteStatus;
  pipeline_status: PipelineStatus;
  segment: SegmentType;
  outdated_score: number;
  http_status: number | null;
  has_https: boolean;
  ssl_valid: boolean;
  has_viewport: boolean | null;
  has_horizontal_scroll: boolean | null;
  ttfb_ms: number | null;
  copyright_year: number | null;
  cms_or_builder: string | null;
  has_catalog_hints: boolean;
  has_cta_hints: boolean;
  tech_error: string | null;
  reasons: string[];
  cache_ttl_days: number;
  trigger: string;
}

export type LeadTier = 'A' | 'B' | 'C';

export interface OutreachLogRecord {
  id: number;
  lead_id: number;
  channel: string;
  message_text: string | null;
  status: string;
  sent_at: string;
}

export interface ScoreBreakdown {
  website_trigger: number;
  direct_channel: number;
  reviews_freshness: number;
  niche_city_priority: number;
  local_scale: number;
  total: number;
  tier: LeadTier;
  recommended_channel: string;
  outreach_hook: string;
  reasons: string[];
}

export interface ScoredBatchItem {
  id: number;
  score: number;
  tier: LeadTier;
  score_breakdown: {
    website_trigger: number;
    direct_channel: number;
    reviews_freshness: number;
    niche_city_priority: number;
    local_scale: number;
  };
  name: string;
  city: string;
  niche: string;
  segment: SegmentType;
  website_status: WebsiteStatus;
  recommended_channel: string;
  outreach_hook: string;
  trigger: string | null;
  website: string | null;
  contacts: {
    phone: string | null;
    telegram: string | null;
    whatsapp: string | null;
    vk: string | null;
    instagram: string | null;
  };
  metrics: {
    rating: number | null;
    reviews: number;
  };
  source: {
    name: string;
    id: string | null;
  };
}

export interface BatchExportDocument {
  generated_at: string;
  filters: {
    city: string;
    niche: string;
    segment: string;
    min_score: number;
    exclude_tech: boolean;
    limit: number;
  };
  total_exported: number;
  tier_counts: Record<LeadTier, number>;
  items: ScoredBatchItem[];
}

export interface ScoreSummaryResponse {
  scored_total: number;
  passed_scored: number;
  avg_passed_score: number;
  tiers: Record<LeadTier, number>;
  sent_total: number;
  items: ScoredBatchItem[];
}
