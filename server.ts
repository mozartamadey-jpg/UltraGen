import express from 'express';
import { execFile } from 'node:child_process';
import dns from 'node:dns/promises';
import { promisify } from 'node:util';
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import * as yaml from 'js-yaml';
import { createServer as createViteServer } from 'vite';
import {
  VALID_PIPELINE_STATUSES,
  VALID_WEBSITE_STATUSES,
  buildDedupKeys,
  classifyWebsiteUrl,
  evaluatePrefilterDecision,
  normalizeDomain,
  normalizeName,
  normalizePhone,
  normalizeSocialHandle,
} from './src/lib/leadLogic';
import {
  buildOverpassQuery,
  parseOverpassElements,
  parseTwoGisPayload,
  parseYmapsPayload,
} from './src/lib/collectors';
import {
  assessBusinessFreshness,
  evaluateOutdatedAudit,
  isPrivateIpAddress,
  isSafeHttpUrl,
} from './src/lib/siteAuditor';
import { calculateLeadScore } from './src/lib/leadScorer';
import type {
  AuditAnalyzeInput,
  AuditAnalyzeResult,
  AuditQueueItem,
  BatchExportDocument,
  CacheEntry,
  CollectionRun,
  CollectorStatusItem,
  CompactStats,
  LeadGenConfig,
  LeadInput,
  LeadRecord,
  LeadTier,
  OutreachLogRecord,
  PipelineStatus,
  ScoredBatchItem,
  SiteAuditRecord,
  WebsiteStatus,
} from './src/types/leadgen';

const execFileAsync = promisify(execFile);
const WORKSPACE_ROOT = process.cwd();
const LEADGEN_DIR = path.resolve(WORKSPACE_ROOT, 'leadgen');
const CONFIG_PATH = path.resolve(LEADGEN_DIR, 'config.yaml');
const DB_PATH = path.resolve(LEADGEN_DIR, 'leads.db');
const EXPORT_PATH = path.resolve(LEADGEN_DIR, 'batch_ready.json');

function assertInsideLeadgen(targetPath: string): void {
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(LEADGEN_DIR + path.sep)) {
    throw new Error('Path escapes leadgen directory');
  }
}

assertInsideLeadgen(CONFIG_PATH);
assertInsideLeadgen(DB_PATH);
assertInsideLeadgen(EXPORT_PATH);

function utcNowIso(date: Date = new Date()): string {
  return date.toISOString().replace(/\.\d{3}Z$/, '+00:00');
}

function addDaysIso(date: Date, days: number): string {
  const next = new Date(date.getTime() + days * 86400_000);
  return utcNowIso(next);
}

function loadConfigFile(): { config: LeadGenConfig; rawYaml: string } {
  const rawYaml = fs.readFileSync(CONFIG_PATH, 'utf-8');
  const parsed = yaml.load(rawYaml, { schema: yaml.JSON_SCHEMA }) as LeadGenConfig;
  if (!parsed || typeof parsed !== 'object' || !parsed.thresholds || !parsed.pseudo_sites) {
    throw new Error('Invalid config.yaml structure');
  }
  return { config: parsed, rawYaml };
}

function openDatabase(): DatabaseSync {
  fs.mkdirSync(LEADGEN_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT NOT NULL DEFAULT 'manual',
      source_id TEXT,
      name TEXT NOT NULL,
      normalized_name TEXT NOT NULL,
      city TEXT NOT NULL,
      niche TEXT NOT NULL,
      address TEXT,
      raw_phone TEXT,
      normalized_phone TEXT,
      website_raw TEXT,
      domain TEXT,
      website_status TEXT NOT NULL DEFAULT 'UNKNOWN',
      social_handle TEXT,
      telegram TEXT,
      whatsapp TEXT,
      vk_url TEXT,
      instagram_url TEXT,
      rating REAL,
      reviews_count INTEGER DEFAULT 0,
      first_review_date TEXT,
      last_review_date TEXT,
      segment TEXT,
      pipeline_status TEXT NOT NULL DEFAULT 'NEW',
      skip_reason TEXT,
      score INTEGER NOT NULL DEFAULT 0,
      trigger_summary TEXT,
      branch_count INTEGER NOT NULL DEFAULT 1,
      raw_json TEXT,
      created_at TEXT NOT NULL,
      checked_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS site_audits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER NOT NULL,
      domain TEXT,
      http_status INTEGER,
      has_https INTEGER,
      ssl_valid INTEGER,
      has_viewport INTEGER,
      has_horizontal_scroll INTEGER,
      ttfb_ms INTEGER,
      copyright_year INTEGER,
      cms_or_builder TEXT,
      outdated_score INTEGER NOT NULL DEFAULT 0,
      website_status TEXT NOT NULL DEFAULT 'UNKNOWN',
      tech_error TEXT,
      details_json TEXT,
      audited_at TEXT NOT NULL,
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS cache (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cache_key TEXT NOT NULL UNIQUE,
      key_type TEXT NOT NULL,
      entity_status TEXT NOT NULL,
      website_status TEXT NOT NULL DEFAULT 'UNKNOWN',
      lead_id INTEGER,
      checked_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS outreach_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER NOT NULL,
      channel TEXT NOT NULL,
      message_text TEXT,
      status TEXT NOT NULL DEFAULT 'DRAFT',
      sent_at TEXT NOT NULL,
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS collection_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT NOT NULL,
      city TEXT NOT NULL,
      niche TEXT NOT NULL,
      status TEXT NOT NULL,
      collected INTEGER NOT NULL DEFAULT 0,
      inserted INTEGER NOT NULL DEFAULT 0,
      cached INTEGER NOT NULL DEFAULT 0,
      passed INTEGER NOT NULL DEFAULT 0,
      note TEXT,
      ran_at TEXT NOT NULL
    );
  `);
  return db;
}

const OVERPASS_ENDPOINTS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass-api.de/api/interpreter',
] as const;

async function verifyPublicHostDns(rawUrl: string): Promise<{ safe: boolean; normalized: string | null; reason: string }> {
  const check = isSafeHttpUrl(rawUrl);
  if (!check.safe || !check.normalized) return check;

  const parsed = new URL(check.normalized);
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (/^[\d.]+$/.test(host) || host.includes(':')) {
    return isPrivateIpAddress(host)
      ? { safe: false, normalized: null, reason: 'blocked_private_ip' }
      : check;
  }

  try {
    const records = await dns.lookup(host, { all: true });
    for (const rec of records) {
      if (isPrivateIpAddress(rec.address)) {
        return { safe: false, normalized: null, reason: `blocked_resolved_private_ip:${rec.address}` };
      }
    }
  } catch {
    return { safe: true, normalized: check.normalized, reason: 'dns_unresolved' };
  }
  return check;
}

async function safePublicHttpFetch(
  rawUrl: string,
  timeoutMs: number
): Promise<{
  finalUrl: string;
  httpStatus: number | null;
  hasHttps: boolean;
  sslValid: boolean;
  ttfbMs: number | null;
  html: string;
  techError: string | null;
}> {
  let currentCheck = await verifyPublicHostDns(rawUrl);
  if (!currentCheck.safe || !currentCheck.normalized) {
    return {
      finalUrl: rawUrl,
      httpStatus: null,
      hasHttps: false,
      sslValid: false,
      ttfbMs: null,
      html: '',
      techError: `blocked_url:${currentCheck.reason}`,
    };
  }

  let currentUrl = currentCheck.normalized;
  const maxRedirects = 4;
  const started = Date.now();

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    try {
      const resp = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 LeadGenAudit/0.3',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'ru-RU,ru;q=0.9',
        },
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers.get('location');
        if (!loc || hop === maxRedirects) {
          const ttfbMs = Date.now() - started;
          return {
            finalUrl: currentUrl,
            httpStatus: resp.status,
            hasHttps: currentUrl.startsWith('https://'),
            sslValid: currentUrl.startsWith('https://'),
            ttfbMs,
            html: '',
            techError: hop === maxRedirects ? 'too_many_redirects' : null,
          };
        }
        const resolvedNext = new URL(loc, currentUrl).toString();
        currentCheck = await verifyPublicHostDns(resolvedNext);
        if (!currentCheck.safe || !currentCheck.normalized) {
          return {
            finalUrl: currentUrl,
            httpStatus: null,
            hasHttps: false,
            sslValid: false,
            ttfbMs: Date.now() - started,
            html: '',
            techError: `blocked_redirect:${currentCheck.reason}`,
          };
        }
        currentUrl = currentCheck.normalized;
        continue;
      }

      const ttfbMs = Date.now() - started;
      let text = (await resp.text()).slice(0, 160_000);
      if (text.length < 2048 && text.includes('beget=begetok')) {
        const retryResp = await fetch(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent': 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 LeadGenAudit/0.3',
            Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'ru-RU,ru;q=0.9',
            Cookie: 'beget=begetok',
          },
          signal: AbortSignal.timeout(timeoutMs),
        });
        text = (await retryResp.text()).slice(0, 160_000);
      }
      const isHttps = currentUrl.startsWith('https://');
      return {
        finalUrl: currentUrl,
        httpStatus: resp.status,
        hasHttps: isHttps,
        sslValid: isHttps,
        ttfbMs,
        html: text,
        techError: null,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const causeMsg =
        err instanceof Error && err.cause instanceof Error ? err.cause.message : '';
      const combined = [msg, causeMsg].filter(Boolean).join(': ');
      return {
        finalUrl: currentUrl,
        httpStatus: null,
        hasHttps: currentUrl.startsWith('https://'),
        sslValid: false,
        ttfbMs: null,
        html: '',
        techError: combined || 'network_error',
      };
    }
  }

  return {
    finalUrl: currentUrl,
    httpStatus: null,
    hasHttps: currentUrl.startsWith('https://'),
    sslValid: false,
    ttfbMs: null,
    html: '',
    techError: 'too_many_redirects',
  };
}

function saveSiteAuditToDb(
  db: DatabaseSync,
  lead: LeadRecord,
  audit: AuditAnalyzeResult,
  config: LeadGenConfig,
  now: Date
): void {
  const nowIso = utcNowIso(now);
  db.prepare(
    `INSERT INTO site_audits (
      lead_id, domain, http_status, has_https, ssl_valid, has_viewport,
      has_horizontal_scroll, ttfb_ms, copyright_year, cms_or_builder,
      outdated_score, website_status, tech_error, details_json, audited_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    lead.id,
    audit.domain,
    audit.http_status,
    audit.has_https ? 1 : 0,
    audit.ssl_valid ? 1 : 0,
    audit.has_viewport === null ? null : audit.has_viewport ? 1 : 0,
    audit.has_horizontal_scroll === null ? null : audit.has_horizontal_scroll ? 1 : 0,
    audit.ttfb_ms,
    audit.copyright_year,
    audit.cms_or_builder,
    audit.outdated_score,
    audit.website_status,
    audit.tech_error,
    JSON.stringify({
      reasons: audit.reasons,
      has_catalog_hints: audit.has_catalog_hints,
      has_cta_hints: audit.has_cta_hints,
    }),
    nowIso
  );

  const skipReason = audit.pipeline_status === 'SKIP_GOOD_SITE' ? 'good_website_confirmed' : null;
  const refreshedLead: LeadRecord = {
    ...lead,
    website_status: audit.website_status,
    pipeline_status: audit.pipeline_status,
    skip_reason: skipReason,
    segment: audit.segment,
    trigger_summary: audit.trigger,
  };
  const breakdown = calculateLeadScore(refreshedLead, config, null, now);
  db.prepare(
    `UPDATE leads
     SET website_status = ?, pipeline_status = ?, skip_reason = ?, segment = ?,
         trigger_summary = ?, score = ?, checked_at = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    audit.website_status,
    audit.pipeline_status,
    skipReason,
    audit.segment,
    audit.trigger,
    breakdown.total,
    nowIso,
    nowIso,
    lead.id
  );

  const expiresIso = addDaysIso(now, audit.cache_ttl_days);
  db.prepare(
    `UPDATE cache
     SET entity_status = ?, website_status = ?, checked_at = ?, expires_at = ?
     WHERE lead_id = ?`
  ).run(
    audit.pipeline_status,
    audit.website_status,
    nowIso,
    expiresIso,
    lead.id
  );
}

const ALLOWED_OUTREACH_CHANNELS = new Set([
  'telegram',
  'whatsapp',
  'vk',
  'instagram',
  'social',
  'phone',
  'email',
]);

function getLatestAuditsMap(db: DatabaseSync, leadIds: number[]): Map<number, SiteAuditRecord> {
  const result = new Map<number, SiteAuditRecord>();
  if (!leadIds.length) return result;
  const placeholders = leadIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT sa.*
       FROM site_audits sa
       INNER JOIN (
         SELECT lead_id, MAX(id) AS max_id
         FROM site_audits
         WHERE lead_id IN (${placeholders})
         GROUP BY lead_id
       ) latest ON latest.max_id = sa.id`
    )
    .all(...leadIds) as unknown as SiteAuditRecord[];
  for (const row of rows) {
    result.set(Number(row.lead_id), row);
  }
  return result;
}

function scoreLeadsInDatabase(db: DatabaseSync, config: LeadGenConfig, now: Date = new Date()) {
  const nowIso = utcNowIso(now);
  const rows = db.prepare('SELECT * FROM leads ORDER BY id ASC').all() as unknown as LeadRecord[];
  const auditsMap = getLatestAuditsMap(
    db,
    rows.map((r) => r.id)
  );
  const updateStmt = db.prepare('UPDATE leads SET score = ?, updated_at = ? WHERE id = ?');

  const tiers: Record<LeadTier, number> = { A: 0, B: 0, C: 0 };
  let passedCount = 0;
  let passedSum = 0;

  for (const row of rows) {
    const bd = calculateLeadScore(row, config, auditsMap.get(row.id) ?? null, now);
    updateStmt.run(bd.total, nowIso, row.id);
    if (row.pipeline_status === 'PASSED') {
      passedCount += 1;
      passedSum += bd.total;
      tiers[bd.tier] += 1;
    }
  }

  return {
    scored_total: rows.length,
    passed_scored: passedCount,
    avg_passed_score: passedCount > 0 ? Math.round((passedSum / passedCount) * 10) / 10 : 0,
    tiers,
  };
}

function buildScoredBatchDocument(
  db: DatabaseSync,
  config: LeadGenConfig,
  opts: {
    limit: number;
    minScore: number;
    segment?: string;
    excludeTech?: boolean;
    city?: string;
    niche?: string;
  },
  now: Date = new Date()
): BatchExportDocument {
  const clauses = ["pipeline_status = 'PASSED'", 'score >= ?'];
  const params: Array<string | number> = [opts.minScore];
  if (opts.city && opts.city !== 'ALL') {
    clauses.push('city = ?');
    params.push(opts.city);
  }
  if (opts.niche && opts.niche !== 'ALL') {
    clauses.push('niche = ?');
    params.push(opts.niche);
  }
  if (opts.segment && opts.segment !== 'ALL') {
    clauses.push('segment = ?');
    params.push(opts.segment);
  }
  if (opts.excludeTech) {
    clauses.push("website_status NOT LIKE 'TECH_%'");
  }
  params.push(opts.limit);

  const rows = db
    .prepare(
      `SELECT * FROM leads
       WHERE ${clauses.join(' AND ')}
       ORDER BY score DESC, reviews_count DESC, id ASC
       LIMIT ?`
    )
    .all(...params) as unknown as LeadRecord[];

  const auditsMap = getLatestAuditsMap(
    db,
    rows.map((r) => r.id)
  );
  const tierCounts: Record<LeadTier, number> = { A: 0, B: 0, C: 0 };
  const items: ScoredBatchItem[] = rows.map((r) => {
    const bd = calculateLeadScore(r, config, auditsMap.get(r.id) ?? null, now);
    tierCounts[bd.tier] += 1;
    return {
      id: r.id,
      score: bd.total,
      tier: bd.tier,
      score_breakdown: {
        website_trigger: bd.website_trigger,
        direct_channel: bd.direct_channel,
        reviews_freshness: bd.reviews_freshness,
        niche_city_priority: bd.niche_city_priority,
        local_scale: bd.local_scale,
      },
      name: r.name,
      city: r.city,
      niche: r.niche,
      segment: r.segment,
      website_status: r.website_status,
      recommended_channel: bd.recommended_channel,
      outreach_hook: bd.outreach_hook,
      trigger: r.trigger_summary,
      website: r.website_raw,
      contacts: {
        phone: r.normalized_phone,
        telegram: r.telegram,
        whatsapp: r.whatsapp,
        vk: r.vk_url,
        instagram: r.instagram_url,
      },
      metrics: {
        rating: r.rating,
        reviews: r.reviews_count,
      },
      source: { name: r.source, id: r.source_id },
    };
  });

  return {
    generated_at: utcNowIso(now),
    filters: {
      city: opts.city || 'ALL',
      niche: opts.niche || 'ALL',
      segment: opts.segment || 'ALL',
      min_score: opts.minScore,
      exclude_tech: Boolean(opts.excludeTech),
      limit: opts.limit,
    },
    total_exported: items.length,
    tier_counts: tierCounts,
    items,
  };
}

const GENERIC_NORM_NAMES = new Set([
  'кухни',
  'кухня',
  'мебель',
  'двери',
  'окна',
  'шторы',
  'жалюзи',
  'плитка',
  'сантехника',
  'свет',
  'освещение',
  'ремонт',
  'дизайн',
  'интерьер',
  'стройматериалы',
]);

function ingestLeadBatchItem(
  db: DatabaseSync,
  body: Partial<LeadInput>,
  config: LeadGenConfig,
  now: Date
): 'INSERTED' | 'CACHED' | 'SKIPPED' {
  const name = String(body.name ?? '').trim();
  const city = String(body.city ?? '').trim();
  const niche = String(body.niche ?? '').trim();
  if (!name || !city || !niche) return 'SKIPPED';

  const nowIso = utcNowIso(now);
  const source = String(body.source || 'manual').trim().slice(0, 40);
  const sourceId = body.source_id ? String(body.source_id).trim().slice(0, 120) : null;
  const normName = normalizeName(name);
  const normPhone = normalizePhone(body.phone);
  const websiteRaw = body.website ? String(body.website).trim() : null;
  const domain = normalizeDomain(websiteRaw);
  const classified = classifyWebsiteUrl(websiteRaw, config);
  let websiteStatus: WebsiteStatus = classified.websiteStatus;
  if (body.website_status && VALID_WEBSITE_STATUSES.includes(body.website_status)) {
    websiteStatus = body.website_status;
  }

  const telegram = body.telegram ? String(body.telegram).trim() : null;
  const whatsapp = body.whatsapp ? String(body.whatsapp).trim() : null;
  const vkUrl = body.vk_url ? String(body.vk_url).trim() : null;
  const instagramUrl = body.instagram_url ? String(body.instagram_url).trim() : null;
  const socialHandle = normalizeSocialHandle({
    telegram,
    whatsapp,
    vk_url: vkUrl,
    instagram_url: instagramUrl,
    website_raw: websiteRaw,
  });

  const keys = buildDedupKeys({
    source,
    sourceId,
    normalizedPhone: normPhone,
    domain,
    socialHandle,
    websiteStatus,
  });

  const rating =
    body.rating !== undefined && body.rating !== null && String(body.rating) !== ''
      ? Number(body.rating)
      : null;
  const reviewsCount = Number.isFinite(Number(body.reviews_count))
    ? Math.max(0, Math.floor(Number(body.reviews_count)))
    : 0;
  const firstReviewDate = body.first_review_date ? String(body.first_review_date).trim() : null;
  const lastReviewDate = body.last_review_date ? String(body.last_review_date).trim() : null;
  const address = body.address ? String(body.address).trim() : null;

  const hit = findCacheHit(db, keys, now);
  if (hit) {
    if (hit.lead_id) {
      const existing = db.prepare('SELECT * FROM leads WHERE id = ?').get(hit.lead_id) as
        | LeadRecord
        | undefined;
      if (existing) {
        db.prepare(
          `UPDATE leads
           SET telegram = COALESCE(telegram, ?),
               whatsapp = COALESCE(whatsapp, ?),
               vk_url = COALESCE(vk_url, ?),
               instagram_url = COALESCE(instagram_url, ?),
               address = COALESCE(address, ?),
               rating = COALESCE(rating, ?),
               reviews_count = CASE WHEN COALESCE(reviews_count, 0) = 0 AND ? > 0 THEN ? ELSE reviews_count END,
               first_review_date = COALESCE(first_review_date, ?),
               last_review_date = COALESCE(last_review_date, ?),
               website_raw = COALESCE(website_raw, ?),
               domain = COALESCE(domain, ?),
               updated_at = ?
           WHERE id = ?`
        ).run(
          telegram,
          whatsapp,
          vkUrl,
          instagramUrl,
          address,
          rating !== null && Number.isFinite(rating) ? rating : null,
          reviewsCount,
          reviewsCount,
          firstReviewDate,
          lastReviewDate,
          websiteRaw,
          domain,
          nowIso,
          hit.lead_id
        );
      }
    }
    return 'CACHED';
  }

  let branchCount = 1;
  if (normName && !GENERIC_NORM_NAMES.has(normName)) {
    const existingBranches = db
      .prepare('SELECT COUNT(*) AS c FROM leads WHERE normalized_name = ? AND city = ?')
      .get(normName, city) as { c: number };
    branchCount = Number(existingBranches.c) + 1;
  }

  const insertResult = db
    .prepare(
      `INSERT INTO leads (
        source, source_id, name, normalized_name, city, niche, address,
        raw_phone, normalized_phone, website_raw, domain, website_status,
        social_handle, telegram, whatsapp, vk_url, instagram_url,
        rating, reviews_count, first_review_date, last_review_date,
        pipeline_status, trigger_summary, branch_count, raw_json,
        created_at, checked_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NEW', ?, ?, ?, ?, ?, ?)`
    )
    .run(
      source,
      sourceId,
      name,
      normName,
      city,
      niche,
      address,
      body.phone ? String(body.phone).trim() : null,
      normPhone,
      websiteRaw,
      domain,
      websiteStatus,
      socialHandle,
      telegram,
      whatsapp,
      vkUrl,
      instagramUrl,
      rating !== null && Number.isFinite(rating) ? rating : null,
      reviewsCount,
      firstReviewDate,
      lastReviewDate,
      classified.signal,
      branchCount,
      JSON.stringify(body),
      nowIso,
      nowIso,
      nowIso
    );

  const leadId = Number(insertResult.lastInsertRowid);
  if (branchCount > 1) {
    db.prepare(
      'UPDATE leads SET branch_count = ?, updated_at = ? WHERE normalized_name = ? AND city = ?'
    ).run(branchCount, nowIso, normName, city);
  }

  const expiresIso = addDaysIso(now, config.thresholds.cache_ttl_days);
  const upsertCacheStmt = db.prepare(
    `INSERT INTO cache (cache_key, key_type, entity_status, website_status, lead_id, checked_at, expires_at)
     VALUES (?, ?, 'NEW', ?, ?, ?, ?)
     ON CONFLICT(cache_key) DO UPDATE SET
       entity_status = excluded.entity_status,
       website_status = excluded.website_status,
       lead_id = excluded.lead_id,
       checked_at = excluded.checked_at,
       expires_at = excluded.expires_at`
  );
  for (const k of keys) {
    upsertCacheStmt.run(k.cacheKey, k.keyType, websiteStatus, leadId, nowIso, expiresIso);
  }
  return 'INSERTED';
}

function logCollectionRun(
  db: DatabaseSync,
  params: {
    source: string;
    city: string;
    niche: string;
    status: string;
    collected: number;
    inserted: number;
    cached: number;
    passed: number;
    note: string;
  }
): void {
  db.prepare(
    `INSERT INTO collection_runs (source, city, niche, status, collected, inserted, cached, passed, note, ran_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.source,
    params.city,
    params.niche,
    params.status,
    params.collected,
    params.inserted,
    params.cached,
    params.passed,
    params.note,
    utcNowIso()
  );
}

function computeStats(db: DatabaseSync, city?: string, niche?: string): CompactStats {
  const clauses: string[] = [];
  const params: string[] = [];
  if (city) {
    clauses.push('city = ?');
    params.push(city);
  }
  if (niche) {
    clauses.push('niche = ?');
    params.push(niche);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';

  const totalRow = db.prepare(`SELECT COUNT(*) AS c FROM leads ${where}`).get(...params) as {
    c: number;
  };
  const statusRows = db
    .prepare(`SELECT pipeline_status, COUNT(*) AS c FROM leads ${where} GROUP BY pipeline_status`)
    .all(...params) as Array<{ pipeline_status: string; c: number }>;
  const wsRows = db
    .prepare(`SELECT website_status, COUNT(*) AS c FROM leads ${where} GROUP BY website_status`)
    .all(...params) as Array<{ website_status: string; c: number }>;
  const segRows = db
    .prepare(
      `SELECT COALESCE(segment, 'UNASSIGNED') AS seg, COUNT(*) AS c FROM leads ${where} GROUP BY seg`
    )
    .all(...params) as Array<{ seg: string; c: number }>;

  const nowIso = utcNowIso();
  const cacheRow = db
    .prepare('SELECT COUNT(*) AS c FROM cache WHERE expires_at > ?')
    .get(nowIso) as { c: number };

  const byStatus: Record<string, number> = {};
  for (const r of statusRows) byStatus[r.pipeline_status] = Number(r.c);

  const skippedByReason: Record<string, number> = {};
  let skippedTotal = 0;
  for (const [k, v] of Object.entries(byStatus)) {
    if (k.startsWith('SKIP_')) {
      skippedByReason[k] = v;
      skippedTotal += v;
    }
  }

  const byWebsiteStatus: Record<string, number> = {};
  for (const r of wsRows) byWebsiteStatus[r.website_status] = Number(r.c);

  const bySegment: Record<string, number> = {};
  for (const r of segRows) bySegment[r.seg] = Number(r.c);

  return {
    total: Number(totalRow.c),
    cached_keys: Number(cacheRow.c),
    passed: byStatus.PASSED ?? 0,
    new: byStatus.NEW ?? 0,
    sent: byStatus.SENT ?? 0,
    skipped_total: skippedTotal,
    skipped_by_reason: skippedByReason,
    by_website_status: byWebsiteStatus,
    by_segment: bySegment,
  };
}

function findCacheHit(
  db: DatabaseSync,
  keys: Array<{ keyType: string; cacheKey: string }>,
  now: Date
): CacheEntry | null {
  if (!keys.length) return null;
  const nowIso = utcNowIso(now);
  const placeholders = keys.map(() => '?').join(',');
  const row = db
    .prepare(
      `SELECT id, cache_key, key_type, entity_status, website_status, lead_id, checked_at, expires_at
       FROM cache
       WHERE cache_key IN (${placeholders}) AND expires_at > ?
       ORDER BY checked_at DESC
       LIMIT 1`
    )
    .get(...keys.map((k) => k.cacheKey), nowIso) as CacheEntry | undefined;
  return row ?? null;
}

function runSqlPrefilter(db: DatabaseSync, config: LeadGenConfig, city?: string, niche?: string) {
  const now = new Date();
  const nowIso = utcNowIso(now);
  const clauses = ["pipeline_status != 'SENT'"];
  const params: string[] = [];
  if (city) {
    clauses.push('city = ?');
    params.push(city);
  }
  if (niche) {
    clauses.push('niche = ?');
    params.push(niche);
  }

  const rows = db
    .prepare(`SELECT * FROM leads WHERE ${clauses.join(' AND ')} ORDER BY id ASC`)
    .all(...params) as unknown as LeadRecord[];

  const skippedByReason: Record<string, number> = {};
  let passed = 0;

  const updateLeadStmt = db.prepare(
    `UPDATE leads
     SET pipeline_status = ?, skip_reason = ?, segment = ?, trigger_summary = ?, checked_at = ?, updated_at = ?
     WHERE id = ?`
  );
  const updateCacheStmt = db.prepare(
    `UPDATE cache
     SET entity_status = ?, website_status = ?, checked_at = ?, expires_at = ?
     WHERE lead_id = ?`
  );

  for (const row of rows) {
    const decision = evaluatePrefilterDecision(row, config.thresholds, now);
    updateLeadStmt.run(
      decision.status,
      decision.skipReason,
      decision.segment,
      decision.trigger,
      nowIso,
      nowIso,
      row.id
    );
    updateCacheStmt.run(
      decision.status,
      row.website_status,
      nowIso,
      addDaysIso(now, decision.ttlDays),
      row.id
    );
    if (decision.status === 'PASSED') {
      passed += 1;
    } else {
      skippedByReason[decision.status] = (skippedByReason[decision.status] ?? 0) + 1;
    }
  }

  return {
    total: rows.length,
    passed,
    skipped_by_reason: skippedByReason,
  };
}

function validateConfigPayload(input: unknown): LeadGenConfig {
  if (!input || typeof input !== 'object') {
    throw new Error('Конфигурация должна быть JSON-объектом');
  }
  const cfg = input as LeadGenConfig;
  if (!cfg.project || !cfg.pilot || !cfg.cities || !cfg.niches || !cfg.thresholds || !cfg.pseudo_sites || !cfg.outdated_builders) {
    throw new Error('Отсутствуют обязательные секции конфигурации');
  }
  const th = cfg.thresholds;
  if (typeof th.min_rating !== 'number' || th.min_rating < 0 || th.min_rating > 5) {
    throw new Error('Порог рейтинга должен быть в диапазоне 0–5');
  }
  if (typeof th.cache_ttl_days !== 'number' || th.cache_ttl_days < 1 || th.cache_ttl_days > 365) {
    throw new Error('TTL кэша должен быть в диапазоне 1–365 дней');
  }
  if (typeof th.good_site_cache_ttl_days !== 'number' || th.good_site_cache_ttl_days < 1 || th.good_site_cache_ttl_days > 365) {
    throw new Error('TTL кэша для хороших сайтов должен быть в диапазоне 1–365 дней');
  }
  if (typeof th.max_chain_branches !== 'number' || th.max_chain_branches < 1 || th.max_chain_branches > 50) {
    throw new Error('Лимит филиалов сети должен быть в диапазоне 1–50');
  }
  return cfg;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const db = openDatabase();

  app.get('/api/overview', (req, res) => {
    try {
      const { config } = loadConfigFile();
      const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
      const segment = typeof req.query.segment === 'string' ? req.query.segment.trim() : '';
      const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
      const niche = typeof req.query.niche === 'string' ? req.query.niche.trim() : '';
      const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

      const clauses: string[] = [];
      const params: string[] = [];
      if (status && status !== 'ALL') {
        if (status === 'SKIPPED') {
          clauses.push("pipeline_status LIKE 'SKIP_%'");
        } else if (VALID_PIPELINE_STATUSES.includes(status as PipelineStatus)) {
          clauses.push('pipeline_status = ?');
          params.push(status);
        }
      }
      if (segment && segment !== 'ALL') {
        clauses.push('segment = ?');
        params.push(segment);
      }
      if (city && city !== 'ALL') {
        clauses.push('city = ?');
        params.push(city);
      }
      if (niche && niche !== 'ALL') {
        clauses.push('niche = ?');
        params.push(niche);
      }
      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      let leads = db
        .prepare(
          `SELECT * FROM leads ${where} ORDER BY CASE pipeline_status WHEN 'PASSED' THEN 1 WHEN 'NEW' THEN 2 WHEN 'SENT' THEN 3 ELSE 4 END, score DESC, id DESC LIMIT 500`
        )
        .all(...params) as unknown as LeadRecord[];

      if (q) {
        const needle = q.replace(/ё/g, 'е');
        leads = leads
          .filter((row) => {
            const haystack = [
              row.name,
              row.normalized_name,
              row.domain,
              row.normalized_phone,
              row.social_handle,
              row.trigger_summary,
              row.city,
              row.niche,
            ]
              .filter(Boolean)
              .join(' ')
              .toLowerCase()
              .replace(/ё/g, 'е');
            return haystack.includes(needle);
          })
          .slice(0, 200);
      } else {
        leads = leads.slice(0, 200);
      }

      const cacheEntries = db
        .prepare('SELECT * FROM cache ORDER BY checked_at DESC LIMIT 60')
        .all() as unknown as CacheEntry[];

      const migrations = db
        .prepare('SELECT version, name, applied_at FROM schema_migrations ORDER BY version ASC')
        .all();

      const stats = computeStats(db, city && city !== 'ALL' ? city : undefined, niche && niche !== 'ALL' ? niche : undefined);

      res.json({
        stats,
        leads,
        cacheEntries,
        migrations,
        pilot: config.pilot,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка чтения БД' });
    }
  });

  app.get('/api/leads/:id', (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Некорректный ID лида' });
        return;
      }
      const lead = db.prepare('SELECT * FROM leads WHERE id = ?').get(id) as LeadRecord | undefined;
      if (!lead) {
        res.status(404).json({ error: 'Лид не найден' });
        return;
      }
      const cacheKeys = db
        .prepare('SELECT * FROM cache WHERE lead_id = ? ORDER BY key_type ASC')
        .all(id) as unknown as CacheEntry[];
      const audits = db
        .prepare('SELECT * FROM site_audits WHERE lead_id = ? ORDER BY audited_at DESC')
        .all(id);
      const outreach = db
        .prepare('SELECT * FROM outreach_log WHERE lead_id = ? ORDER BY sent_at DESC')
        .all(id);

      res.json({ lead, cacheKeys, audits, outreach });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка чтения карточки' });
    }
  });

  app.post('/api/leads/check-cache', (req, res) => {
    try {
      const { config } = loadConfigFile();
      const body = (req.body ?? {}) as Partial<LeadInput>;
      const normName = normalizeName(body.name);
      const normPhone = normalizePhone(body.phone);
      const domain = normalizeDomain(body.website);
      const { websiteStatus, signal } = classifyWebsiteUrl(body.website, config);
      const socialHandle = normalizeSocialHandle({
        telegram: body.telegram,
        whatsapp: body.whatsapp,
        vk_url: body.vk_url,
        instagram_url: body.instagram_url,
        website_raw: body.website,
      });
      const keys = buildDedupKeys({
        source: body.source || 'manual',
        sourceId: body.source_id,
        normalizedPhone: normPhone,
        domain,
        socialHandle,
        websiteStatus,
      });
      const hit = findCacheHit(db, keys, new Date());
      res.json({
        cached: Boolean(hit),
        normalized: {
          name: normName,
          phone: normPhone,
          domain,
          website_status: websiteStatus,
          signal,
          social_handle: socialHandle,
        },
        hit,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Ошибка проверки кэша' });
    }
  });

  app.post('/api/leads', (req, res) => {
    try {
      const { config } = loadConfigFile();
      const body = (req.body ?? {}) as Partial<LeadInput>;
      const name = String(body.name ?? '').trim();
      const city = String(body.city ?? '').trim();
      const niche = String(body.niche ?? '').trim();

      if (!name || !city || !niche) {
        res.status(400).json({ error: 'Заполните обязательные поля: название, город и ниша.' });
        return;
      }

      const now = new Date();
      const nowIso = utcNowIso(now);
      const source = String(body.source || 'manual').trim().slice(0, 40);
      const sourceId = body.source_id ? String(body.source_id).trim().slice(0, 120) : null;
      const normName = normalizeName(name);
      const normPhone = normalizePhone(body.phone);
      const websiteRaw = body.website ? String(body.website).trim() : null;
      const domain = normalizeDomain(websiteRaw);
      const classified = classifyWebsiteUrl(websiteRaw, config);
      let websiteStatus: WebsiteStatus = classified.websiteStatus;
      if (body.website_status && VALID_WEBSITE_STATUSES.includes(body.website_status)) {
        websiteStatus = body.website_status;
      }

      const telegram = body.telegram ? String(body.telegram).trim() : null;
      const whatsapp = body.whatsapp ? String(body.whatsapp).trim() : null;
      const vkUrl = body.vk_url ? String(body.vk_url).trim() : null;
      const instagramUrl = body.instagram_url ? String(body.instagram_url).trim() : null;
      const socialHandle = normalizeSocialHandle({
        telegram,
        whatsapp,
        vk_url: vkUrl,
        instagram_url: instagramUrl,
        website_raw: websiteRaw,
      });

      const keys = buildDedupKeys({
        source,
        sourceId,
        normalizedPhone: normPhone,
        domain,
        socialHandle,
        websiteStatus,
      });

      const hit = findCacheHit(db, keys, now);
      if (hit) {
        res.status(200).json({
          action: 'CACHED',
          matched_key: hit.cache_key,
          hit,
          stats: computeStats(db),
        });
        return;
      }

      const existingBranches = db
        .prepare('SELECT COUNT(*) AS c FROM leads WHERE normalized_name = ? AND city = ?')
        .get(normName, city) as { c: number };
      const branchCount = Number(existingBranches.c) + 1;

      const rating =
        body.rating !== undefined && body.rating !== null && String(body.rating) !== ''
          ? Number(body.rating)
          : null;
      const reviewsCount = Number.isFinite(Number(body.reviews_count))
        ? Math.max(0, Math.floor(Number(body.reviews_count)))
        : 0;
      const firstReviewDate = body.first_review_date ? String(body.first_review_date).trim() : null;
      const lastReviewDate = body.last_review_date ? String(body.last_review_date).trim() : null;
      const address = body.address ? String(body.address).trim() : null;

      const decision = evaluatePrefilterDecision(
        {
          website_status: websiteStatus,
          domain,
          telegram,
          whatsapp,
          vk_url: vkUrl,
          instagram_url: instagramUrl,
          social_handle: socialHandle,
          rating: rating !== null && Number.isFinite(rating) ? rating : null,
          reviews_count: reviewsCount,
          branch_count: branchCount,
          first_review_date: firstReviewDate,
          last_review_date: lastReviewDate,
        },
        config.thresholds,
        now
      );

      const insertResult = db
        .prepare(
          `INSERT INTO leads (
            source, source_id, name, normalized_name, city, niche, address,
            raw_phone, normalized_phone, website_raw, domain, website_status,
            social_handle, telegram, whatsapp, vk_url, instagram_url,
            rating, reviews_count, first_review_date, last_review_date,
            segment, pipeline_status, skip_reason, score, trigger_summary,
            branch_count, raw_json, created_at, checked_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          source,
          sourceId,
          name,
          normName,
          city,
          niche,
          address,
          body.phone ? String(body.phone).trim() : null,
          normPhone,
          websiteRaw,
          domain,
          websiteStatus,
          socialHandle,
          telegram,
          whatsapp,
          vkUrl,
          instagramUrl,
          rating !== null && Number.isFinite(rating) ? rating : null,
          reviewsCount,
          firstReviewDate,
          lastReviewDate,
          decision.segment,
          decision.status,
          decision.skipReason,
          decision.trigger,
          branchCount,
          JSON.stringify(body),
          nowIso,
          nowIso,
          nowIso
        );

      const leadId = Number(insertResult.lastInsertRowid);

      if (branchCount > 1) {
        db.prepare(
          'UPDATE leads SET branch_count = ?, updated_at = ? WHERE normalized_name = ? AND city = ?'
        ).run(branchCount, nowIso, normName, city);
        if (branchCount > config.thresholds.max_chain_branches) {
          db.prepare(
            `UPDATE leads SET pipeline_status = 'SKIP_CHAIN', skip_reason = ?, segment = NULL, updated_at = ?
             WHERE normalized_name = ? AND city = ? AND pipeline_status != 'SENT'`
          ).run(
            `chain_branches:${branchCount}>${config.thresholds.max_chain_branches}`,
            nowIso,
            normName,
            city
          );
        }
      }

      const expiresIso = addDaysIso(now, decision.ttlDays);
      const upsertCacheStmt = db.prepare(
        `INSERT INTO cache (cache_key, key_type, entity_status, website_status, lead_id, checked_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(cache_key) DO UPDATE SET
           entity_status = excluded.entity_status,
           website_status = excluded.website_status,
           lead_id = excluded.lead_id,
           checked_at = excluded.checked_at,
           expires_at = excluded.expires_at`
      );
      for (const k of keys) {
        upsertCacheStmt.run(
          k.cacheKey,
          k.keyType,
          decision.status,
          websiteStatus,
          leadId,
          nowIso,
          expiresIso
        );
      }

      const createdLead = db.prepare('SELECT * FROM leads WHERE id = ?').get(leadId) as unknown as LeadRecord;
      res.status(201).json({
        action: 'INSERTED',
        lead: createdLead,
        decision,
        stats: computeStats(db),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Ошибка добавления лида' });
    }
  });

  app.patch('/api/leads/:id/status', (req, res) => {
    try {
      const { config } = loadConfigFile();
      const id = Number(req.params.id);
      const nextStatus = String(req.body?.pipeline_status ?? '').trim() as PipelineStatus;
      if (!Number.isInteger(id) || id <= 0 || !VALID_PIPELINE_STATUSES.includes(nextStatus)) {
        res.status(400).json({ error: 'Некорректный ID или статус' });
        return;
      }
      const existing = db.prepare('SELECT * FROM leads WHERE id = ?').get(id) as LeadRecord | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Лид не найден' });
        return;
      }
      const now = new Date();
      const nowIso = utcNowIso(now);
      const ttl =
        nextStatus === 'SKIP_GOOD_SITE'
          ? config.thresholds.good_site_cache_ttl_days
          : config.thresholds.cache_ttl_days;
      db.prepare(
        'UPDATE leads SET pipeline_status = ?, checked_at = ?, updated_at = ? WHERE id = ?'
      ).run(nextStatus, nowIso, nowIso, id);
      db.prepare(
        'UPDATE cache SET entity_status = ?, checked_at = ?, expires_at = ? WHERE lead_id = ?'
      ).run(nextStatus, nowIso, addDaysIso(now, ttl), id);

      const updated = db.prepare('SELECT * FROM leads WHERE id = ?').get(id) as unknown as LeadRecord;
      res.json({ lead: updated, stats: computeStats(db) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка обновления статуса' });
    }
  });

  app.post('/api/prefilter', (req, res) => {
    try {
      const { config } = loadConfigFile();
      const city = typeof req.body?.city === 'string' && req.body.city !== 'ALL' ? req.body.city : undefined;
      const niche = typeof req.body?.niche === 'string' && req.body.niche !== 'ALL' ? req.body.niche : undefined;
      const summary = runSqlPrefilter(db, config, city, niche);
      res.json({
        summary,
        stats: computeStats(db),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка префильтра' });
    }
  });

  app.get('/api/score/summary', (req, res) => {
    try {
      const { config } = loadConfigFile();
      const rawMin = Number(req.query.min_score ?? 0);
      const minScore = Math.min(20, Math.max(0, Number.isFinite(rawMin) ? Math.floor(rawMin) : 0));
      const rawLimit = Number(req.query.limit ?? config.thresholds.export_default_limit ?? 20);
      const limit = Math.min(100, Math.max(1, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 20));
      const segment = typeof req.query.segment === 'string' ? req.query.segment.trim() : 'ALL';
      const excludeTech = req.query.exclude_tech === 'true' || req.query.exclude_tech === '1';

      const now = new Date();
      const scoreStats = scoreLeadsInDatabase(db, config, now);
      const doc = buildScoredBatchDocument(
        db,
        config,
        { limit, minScore, segment, excludeTech },
        now
      );
      const sentRow = db
        .prepare("SELECT COUNT(*) AS c FROM leads WHERE pipeline_status = 'SENT'")
        .get() as { c: number };

      res.json({
        ...scoreStats,
        sent_total: Number(sentRow.c ?? 0),
        items: doc.items,
        document: doc,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка расчёта скоринга' });
    }
  });

  app.post('/api/score/run', (_req, res) => {
    try {
      const { config } = loadConfigFile();
      const summary = scoreLeadsInDatabase(db, config, new Date());
      res.json({
        summary,
        stats: computeStats(db),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка пересчёта скоринга' });
    }
  });

  app.post('/api/export', (req, res) => {
    try {
      const { config } = loadConfigFile();
      const rawLimit = Number(req.body?.limit ?? config.thresholds.export_default_limit ?? 20);
      const limit = Math.min(100, Math.max(1, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 20));
      const rawMin = Number(req.body?.min_score ?? 0);
      const minScore = Math.min(20, Math.max(0, Number.isFinite(rawMin) ? Math.floor(rawMin) : 0));
      const segment = typeof req.body?.segment === 'string' ? req.body.segment.trim() : 'ALL';
      const excludeTech = Boolean(req.body?.exclude_tech);
      const city = typeof req.body?.city === 'string' ? req.body.city.trim() : undefined;
      const niche = typeof req.body?.niche === 'string' ? req.body.niche.trim() : undefined;

      const now = new Date();
      scoreLeadsInDatabase(db, config, now);
      const doc = buildScoredBatchDocument(
        db,
        config,
        { limit, minScore, segment, excludeTech, city, niche },
        now
      );

      fs.writeFileSync(EXPORT_PATH, JSON.stringify(doc, null, 2), 'utf-8');
      res.json({
        exported: doc.total_exported,
        tiers: doc.tier_counts,
        out_path: 'leadgen/batch_ready.json',
        document: doc,
        items: doc.items,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка экспорта' });
    }
  });

  app.post('/api/outreach/mark-sent', (req, res) => {
    try {
      const { config } = loadConfigFile();
      const leadId = Number(req.body?.lead_id);
      const channel = String(req.body?.channel ?? '').trim().toLowerCase();
      const messageText = req.body?.message_text ? String(req.body.message_text).trim().slice(0, 1000) : null;

      if (!Number.isInteger(leadId) || leadId <= 0) {
        res.status(400).json({ error: 'Некорректный ID лида.' });
        return;
      }
      if (!ALLOWED_OUTREACH_CHANNELS.has(channel)) {
        res.status(400).json({ error: 'Укажите допустимый канал: telegram, whatsapp, vk, instagram, social, phone.' });
        return;
      }
      const existing = db.prepare('SELECT id, name FROM leads WHERE id = ?').get(leadId) as
        | { id: number; name: string }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Лид не найден.' });
        return;
      }

      const now = new Date();
      const nowIso = utcNowIso(now);
      const expiresIso = addDaysIso(now, config.thresholds.cache_ttl_days);

      db.prepare(
        `INSERT INTO outreach_log (lead_id, channel, message_text, status, sent_at)
         VALUES (?, ?, ?, 'SENT', ?)`
      ).run(leadId, channel, messageText, nowIso);

      db.prepare(
        "UPDATE leads SET pipeline_status = 'SENT', checked_at = ?, updated_at = ? WHERE id = ?"
      ).run(nowIso, nowIso, leadId);

      db.prepare(
        "UPDATE cache SET entity_status = 'SENT', checked_at = ?, expires_at = ? WHERE lead_id = ?"
      ).run(nowIso, expiresIso, leadId);

      const logRow = db
        .prepare('SELECT * FROM outreach_log WHERE lead_id = ? ORDER BY id DESC LIMIT 1')
        .get(leadId) as unknown as OutreachLogRecord;

      res.json({
        sent: {
          lead_id: leadId,
          name: existing.name,
          channel,
          pipeline_status: 'SENT',
          cache_expires_at: expiresIso,
          log: logRow,
        },
        stats: computeStats(db),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка фиксации отправки' });
    }
  });

  app.get('/api/config', (_req, res) => {
    try {
      const { config, rawYaml } = loadConfigFile();
      res.json({ config, rawYaml });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка чтения config.yaml' });
    }
  });

  app.put('/api/config', (req, res) => {
    try {
      const validated = validateConfigPayload(req.body?.config);
      const serialized = yaml.dump(validated, {
        indent: 2,
        lineWidth: 100,
        noRefs: true,
        sortKeys: false,
      });
      fs.writeFileSync(CONFIG_PATH, serialized, 'utf-8');
      res.json({ config: validated, rawYaml: serialized });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Ошибка сохранения config.yaml' });
    }
  });

  app.get('/api/collectors/status', (_req, res) => {
    try {
      const collectors: CollectorStatusItem[] = [
        {
          id: 'osm',
          title: 'OpenStreetMap (Overpass API)',
          mode: 'Живой сбор без API-ключей',
          ready: true,
          detail: 'maps.mail.ru + overpass.private.coffee + overpass-api.de',
        },
        {
          id: 'twogis',
          title: '2ГИС (parser-2gis-new / CSV / JSON)',
          mode: 'CLI-обёртка + импорт выгрузок с дедупом франшиз',
          ready: true,
          detail: 'Поддерживает CSV (; или ,) и JSON в UI и Python CLI',
        },
        {
          id: 'ymaps',
          title: 'Яндекс Карты (Playwright XHR/JSON)',
          mode: 'Перехват сетевых JSON-ответов + импорт XHR',
          ready: true,
          detail: 'Извлекает даты отзывов, соцсети и плашку «Новое место»',
        },
        {
          id: 'vk',
          title: 'ВКонтакте (бесплатный VK API)',
          mode: 'Поиск локальных сообществ и свежести стены',
          ready: Boolean(process.env.VK_TOKEN?.trim()),
          detail: process.env.VK_TOKEN?.trim()
            ? 'VK_TOKEN задан в окружении сервера'
            : 'Задайте VK_TOKEN в .env для запуска через Python CLI',
        },
        {
          id: 'searxng',
          title: 'SearXNG (дорки и перепроверка сайта)',
          mode: 'Поиск site:*.tilda.ws / blizko.ru / открытий',
          ready: Boolean(process.env.SEARXNG_URL?.trim()),
          detail: process.env.SEARXNG_URL?.trim()
            ? `URL задан: ${process.env.SEARXNG_URL}`
            : 'Задайте локальный SEARXNG_URL в .env (например http://localhost:8888)',
        },
      ];

      const runs = db
        .prepare('SELECT * FROM collection_runs ORDER BY id DESC LIMIT 20')
        .all() as unknown as CollectionRun[];

      res.json({ collectors, runs });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка чтения статуса коллекторов' });
    }
  });

  app.post('/api/collect/osm', async (req, res) => {
    try {
      const { config } = loadConfigFile();
      const city = String(req.body?.city ?? config.pilot.city).trim() || config.pilot.city;
      const niche = String(req.body?.niche ?? config.pilot.niche).trim() || config.pilot.niche;
      const rawLimit = Number(req.body?.limit ?? 25);
      const limit = Math.min(100, Math.max(5, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 25));

      const query = buildOverpassQuery(city, niche, limit);
      const bodyParams = new URLSearchParams({ data: query }).toString();
      let elements: Array<{ type?: string; id?: number | string; tags?: Record<string, string> }> | null = null;
      let lastError = '';

      for (const endpoint of OVERPASS_ENDPOINTS) {
        try {
          const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8',
              'User-Agent': 'LeadGen-Local-Stage2/0.2 (+https://openstreetmap.org)',
            },
            body: bodyParams,
            signal: AbortSignal.timeout(16_000),
          });
          if (!response.ok) {
            lastError = `HTTP ${response.status}`;
            continue;
          }
          const data = (await response.json()) as { elements?: unknown };
          if (Array.isArray(data.elements)) {
            elements = data.elements as Array<{
              type?: string;
              id?: number | string;
              tags?: Record<string, string>;
            }>;
            break;
          }
        } catch (err) {
          lastError = err instanceof Error ? err.message : 'Network error';
        }
      }

      if (!elements) {
        const note = `Overpass API временно недоступен (${lastError})`;
        logCollectionRun(db, {
          source: 'osm_overture',
          city,
          niche,
          status: 'NETWORK_ERROR',
          collected: 0,
          inserted: 0,
          cached: 0,
          passed: 0,
          note,
        });
        res.status(502).json({ error: note });
        return;
      }

      const items = parseOverpassElements(elements, city, niche, limit);
      const now = new Date();
      let inserted = 0;
      let cached = 0;
      for (const item of items) {
        const action = ingestLeadBatchItem(db, item, config, now);
        if (action === 'INSERTED') inserted += 1;
        else if (action === 'CACHED') cached += 1;
      }

      const prefilter = runSqlPrefilter(db, config, city, niche);
      const note = `Получено ${items.length} организаций из OpenStreetMap (${city} · ${niche})`;
      logCollectionRun(db, {
        source: 'osm_overture',
        city,
        niche,
        status: 'OK',
        collected: items.length,
        inserted,
        cached,
        passed: prefilter.passed,
        note,
      });

      res.json({
        source: 'osm_overture',
        status: 'OK',
        city,
        niche,
        collected: items.length,
        inserted,
        cached,
        passed: prefilter.passed,
        skipped_by_reason: prefilter.skipped_by_reason,
        note,
        stats: computeStats(db),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка сбора из OSM' });
    }
  });

  app.post('/api/collect/import', (req, res) => {
    try {
      const { config } = loadConfigFile();
      const source = String(req.body?.source ?? '').trim();
      const city = String(req.body?.city ?? config.pilot.city).trim();
      const niche = String(req.body?.niche ?? config.pilot.niche).trim();
      const rawText = String(req.body?.payload ?? '').trim();

      if (source !== 'twogis' && source !== 'ymaps') {
        res.status(400).json({ error: 'Поддерживается импорт только для источников twogis или ymaps.' });
        return;
      }
      if (!rawText) {
        res.status(400).json({ error: 'Вставьте CSV или JSON выгрузку для импорта.' });
        return;
      }
      if (rawText.length > 500_000) {
        res.status(400).json({ error: 'Размер выгрузки превышает 500 КБ — используйте Python CLI.' });
        return;
      }

      let items: LeadInput[];
      try {
        items =
          source === 'twogis'
            ? parseTwoGisPayload(rawText, city, niche, 200)
            : parseYmapsPayload(rawText, city, niche, 200);
      } catch {
        res.status(400).json({
          error:
            source === 'ymaps'
              ? 'Некорректный JSON Яндекс Карт. Проверьте синтаксис XHR-ответа.'
              : 'Не удалось разобрать выгрузку 2ГИС (ожидается CSV с заголовками или JSON).',
        });
        return;
      }

      if (items.length === 0) {
        res.status(400).json({ error: 'В переданной выгрузке не найдено карточек с названием компании.' });
        return;
      }

      const now = new Date();
      let inserted = 0;
      let cached = 0;
      for (const item of items) {
        const action = ingestLeadBatchItem(db, item, config, now);
        if (action === 'INSERTED') inserted += 1;
        else if (action === 'CACHED') cached += 1;
      }

      const prefilter = runSqlPrefilter(db, config, city, niche);
      const note = `Импорт ${source}: разобрано ${items.length}, новых ${inserted}, из кэша ${cached}`;
      logCollectionRun(db, {
        source,
        city,
        niche,
        status: 'OK',
        collected: items.length,
        inserted,
        cached,
        passed: prefilter.passed,
        note,
      });

      res.json({
        source,
        status: 'OK',
        city,
        niche,
        collected: items.length,
        inserted,
        cached,
        passed: prefilter.passed,
        skipped_by_reason: prefilter.skipped_by_reason,
        note,
        stats: computeStats(db),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка импорта выгрузки' });
    }
  });

  app.get('/api/audits', (_req, res) => {
    try {
      const audits = db
        .prepare(
          `SELECT sa.*, l.name AS lead_name, l.city AS lead_city, l.niche AS lead_niche
           FROM site_audits sa
           LEFT JOIN leads l ON l.id = sa.lead_id
           ORDER BY sa.id DESC
           LIMIT 60`
        )
        .all() as unknown as SiteAuditRecord[];

      const queue = db
        .prepare(
          `SELECT id, name, city, niche, website_raw, domain, website_status, pipeline_status, reviews_count, rating
           FROM leads
           WHERE website_raw IS NOT NULL AND TRIM(website_raw) != ''
             AND website_status NOT IN ('SOCIAL_ONLY', 'LINK_AGGREGATOR_ONLY', 'MARKETPLACE_ONLY', 'GOOD_WEBSITE')
           ORDER BY
             CASE WHEN website_status = 'UNKNOWN' THEN 0 ELSE 1 END,
             CASE WHEN pipeline_status IN ('PASSED', 'NEW') THEN 0 ELSE 1 END,
             id DESC
           LIMIT 30`
        )
        .all() as unknown as AuditQueueItem[];

      const totals = db
        .prepare(
          `SELECT
             COUNT(*) AS audited,
             SUM(CASE WHEN website_status = 'OUTDATED_WEBSITE' THEN 1 ELSE 0 END) AS outdated,
             SUM(CASE WHEN website_status = 'BROKEN_WEBSITE' THEN 1 ELSE 0 END) AS broken,
             SUM(CASE WHEN website_status = 'GOOD_WEBSITE' THEN 1 ELSE 0 END) AS good_site,
             SUM(CASE WHEN website_status LIKE 'TECH_%' THEN 1 ELSE 0 END) AS tech_errors
           FROM site_audits`
        )
        .get() as {
        audited: number;
        outdated: number | null;
        broken: number | null;
        good_site: number | null;
        tech_errors: number | null;
      };

      const pendingRow = db
        .prepare(
          `SELECT COUNT(*) AS c
           FROM leads
           WHERE website_raw IS NOT NULL AND TRIM(website_raw) != ''
             AND website_status NOT IN ('SOCIAL_ONLY', 'LINK_AGGREGATOR_ONLY', 'MARKETPLACE_ONLY', 'GOOD_WEBSITE')
             AND id NOT IN (SELECT DISTINCT lead_id FROM site_audits)`
        )
        .get() as { c: number };

      res.json({
        audits,
        queue,
        summary: {
          audited: Number(totals.audited ?? 0),
          outdated: Number(totals.outdated ?? 0),
          broken: Number(totals.broken ?? 0),
          good_site: Number(totals.good_site ?? 0),
          tech_errors: Number(totals.tech_errors ?? 0),
          pending: Number(pendingRow.c ?? 0),
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка чтения аудитов' });
    }
  });

  app.post('/api/audit/run', async (req, res) => {
    try {
      const { config } = loadConfigFile();
      const leadId = req.body?.lead_id !== undefined ? Number(req.body.lead_id) : null;
      const rawLimit = Number(req.body?.limit ?? 10);
      const limit = Math.min(20, Math.max(1, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 10));
      const timeoutMs = Math.max(2000, Math.min(12000, Math.round((config.thresholds.httpx_timeout_sec || 6) * 1000)));

      let targets: LeadRecord[] = [];
      if (leadId !== null && Number.isInteger(leadId) && leadId > 0) {
        const single = db.prepare('SELECT * FROM leads WHERE id = ?').get(leadId) as LeadRecord | undefined;
        if (!single) {
          res.status(404).json({ error: 'Лид для аудита не найден.' });
          return;
        }
        if (!single.website_raw || !single.website_raw.trim()) {
          res.status(400).json({ error: 'У выбранного лида не указан сайт для проверки.' });
          return;
        }
        targets = [single];
      } else {
        targets = db
          .prepare(
            `SELECT * FROM leads
             WHERE website_raw IS NOT NULL AND TRIM(website_raw) != ''
               AND website_status NOT IN ('SOCIAL_ONLY', 'LINK_AGGREGATOR_ONLY', 'MARKETPLACE_ONLY', 'GOOD_WEBSITE')
             ORDER BY
               CASE WHEN id NOT IN (SELECT DISTINCT lead_id FROM site_audits) THEN 0 ELSE 1 END,
               CASE WHEN pipeline_status IN ('PASSED', 'NEW') THEN 0 ELSE 1 END,
               id DESC
             LIMIT ?`
          )
          .all(limit) as unknown as LeadRecord[];
      }

      const summary = {
        audited: 0,
        outdated: 0,
        broken: 0,
        good_site_cached_90d: 0,
        tech_errors: 0,
      };

      const now = new Date();
      const results = await Promise.all(
        targets.map(async (lead) => {
          const fetched = await safePublicHttpFetch(lead.website_raw || '', timeoutMs);
          const freshness = assessBusinessFreshness(lead, config.thresholds, now);
          const analyzed = evaluateOutdatedAudit(
            {
              url: fetched.finalUrl || lead.website_raw || '',
              html: fetched.html,
              http_status: fetched.httpStatus,
              has_https: fetched.hasHttps,
              ssl_valid: fetched.sslValid,
              ttfb_ms: fetched.ttfbMs,
              is_active_business: freshness.isActiveBusiness || lead.reviews_count > 0,
              tech_error: fetched.techError,
            },
            config,
            { isNewBusiness: freshness.isNewBusiness }
          );
          return { lead, analyzed };
        })
      );

      for (const { lead, analyzed } of results) {
        saveSiteAuditToDb(db, lead, analyzed, config, now);
        summary.audited += 1;
        if (analyzed.website_status === 'OUTDATED_WEBSITE') summary.outdated += 1;
        else if (analyzed.website_status === 'BROKEN_WEBSITE') summary.broken += 1;
        else if (analyzed.website_status === 'GOOD_WEBSITE') summary.good_site_cached_90d += 1;
        else if (analyzed.website_status.startsWith('TECH_')) summary.tech_errors += 1;
      }

      res.json({
        summary,
        stats: computeStats(db),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ошибка выполнения аудита сайтов' });
    }
  });

  app.post('/api/audit/discover', async (req, res) => {
    try {
      const args = ['-m', 'leadgen.cli', 'discover-sites'];
      if (req.body?.lead_id !== undefined) {
        const lid = Number(req.body.lead_id);
        if (Number.isInteger(lid) && lid > 0) args.push('--lead-id', String(lid));
      }
      if (req.body?.city) args.push('--city', String(req.body.city));
      if (req.body?.niche) args.push('--niche', String(req.body.niche));
      const rawLimit = Number(req.body?.limit ?? 15);
      const limit = Math.min(40, Math.max(1, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 15));
      args.push('--limit', String(limit));

      const pythonBin = process.env.PYTHON_BIN || 'python';
      const { stdout } = await execFileAsync(pythonBin, args, {
        cwd: WORKSPACE_ROOT,
        timeout: 90_000,
      });
      const parsed = JSON.parse(stdout.trim()) as Record<string, unknown>;
      res.json({
        summary: parsed,
        stats: computeStats(db),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Ошибка поиска других сайтов компаний',
      });
    }
  });

  app.post('/api/audit/analyze', (req, res) => {
    try {
      const { config } = loadConfigFile();
      const body = (req.body ?? {}) as Partial<AuditAnalyzeInput>;
      const url = String(body.url ?? '').trim();
      if (!url) {
        res.status(400).json({ error: 'Укажите URL сайта для симуляции аудита.' });
        return;
      }
      const result = evaluateOutdatedAudit(
        {
          url,
          html: String(body.html ?? ''),
          http_status:
            body.http_status === null || body.http_status === undefined
              ? 200
              : Number(body.http_status),
          has_https: Boolean(body.has_https),
          ssl_valid: Boolean(body.ssl_valid),
          ttfb_ms:
            body.ttfb_ms === null || body.ttfb_ms === undefined
              ? null
              : Number(body.ttfb_ms),
          is_active_business: body.is_active_business !== false,
          has_horizontal_scroll:
            body.has_horizontal_scroll === undefined ? null : Boolean(body.has_horizontal_scroll),
          tech_error: body.tech_error ? String(body.tech_error) : null,
        },
        config
      );
      res.json({ result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Ошибка анализа сигналов' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(WORKSPACE_ROOT, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LeadGen console listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
