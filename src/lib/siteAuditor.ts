import { normalizeDomain } from './leadLogic';
import type {
  AuditAnalyzeInput,
  AuditAnalyzeResult,
  LeadGenConfig,
  PipelineStatus,
  SegmentType,
  WebsiteStatus,
} from '../types/leadgen';

const VIEWPORT_RE = /<meta[^>]+name\s*=\s*['"]?viewport['"]?/i;
const COPYRIGHT_RE = /(?:©|&copy;|copyright)\s*(?:20\d{2}\s*[-–—]\s*)?(20\d{2})/gi;
const YEAR_FOOTER_RE = /<footer[\s\S]{0,4000}?(20[0-2]\d)/gi;

const CAPTCHA_WALL_MARKERS = [
  'yandex.ru/showcaptcha',
  'cf-browser-verification',
  'just a moment',
  'ddos-guard',
  'подтвердите, что вы не робот',
  'вы не робот',
];

const CAPTCHA_FORM_MARKERS = [
  'smartcaptcha',
  'recaptcha',
  'g-recaptcha',
  'hcaptcha',
];

function isCaptchaWall(html: string): boolean {
  if (!html) return false;
  const low = html.slice(0, 60000).toLowerCase();
  if (CAPTCHA_WALL_MARKERS.some((m) => low.includes(m))) return true;
  if (CAPTCHA_FORM_MARKERS.some((m) => low.includes(m))) {
    if (html.length < 25000) return true;
    if (
      html.length < 40000 &&
      !['<main', 'каталог', 'товар', 'цена', 'услуг'].some((tok) => low.includes(tok))
    ) {
      return true;
    }
  }
  return false;
}

const PARKED_MARKERS = [
  'срок регистрации домена истёк',
  'срок регистрации домена истек',
  'домен не продлён',
  'домен не продлен',
  'domain has expired',
  'domain is expired',
  'buy this domain',
  'парковочная страница',
  'reg.ru/domain/expired',
];

const CMS_SIGNATURES: Array<[string, string[]]> = [
  ['uCoz', ['ucoz', 'u-site']],
  ['Nethouse', ['nethouse']],
  ['Wix', ['wixsite.com', 'wix-warmup-data', 'x-wix-']],
  ['Tilda', ['tilda.ws', 'tildacdn', 't-records']],
  ['Blizko', ['blizko.ru']],
  ['Pulscen', ['pulscen.ru']],
  ['Tiu', ['tiu.ru']],
  ['Setup.ru', ['setup.ru']],
  ['Jimdo', ['jimdo']],
  ['Joomla (legacy)', ['joomla! 1.', 'joomla! 2.', 'joomla! 3.']],
  ['1C-Битрикс', ['bitrix/js', 'bitrix/templates', 'bx-core']],
  ['WordPress', ['wp-content', 'wp-includes']],
];

export function isPrivateIpAddress(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  if (!ip) return true;

  // IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1
  if (ip.startsWith('::ffff:')) {
    return isPrivateIpAddress(ip.slice(7));
  }

  // IPv6 private / loopback / link-local / unspecified
  if (ip.includes(':')) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // ULA fc00::/7
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
      return true; // fe80::/10 link-local
    }
    if (ip.startsWith('ff')) return true; // multicast
    return false;
  }

  const parts = ip.split('.');
  if (parts.length !== 4) return true;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;

  const [a, b] = nums;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

export function isSafeHttpUrl(rawUrl: string): { safe: boolean; normalized: string | null; reason: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { safe: false, normalized: null, reason: 'empty_url' };
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    const scheme = trimmed.split(':', 1)[0].toLowerCase();
    return { safe: false, normalized: null, reason: `unsupported_scheme:${scheme}` };
  }
  const candidate = trimmed.includes('://') ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { safe: false, normalized: null, reason: 'invalid_url' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { safe: false, normalized: null, reason: `unsupported_scheme:${parsed.protocol}` };
  }
  const host = parsed.hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host === 'localhost.localdomain' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return { safe: false, normalized: null, reason: 'blocked_local_host' };
  }

  const isIpLiteral = /^[\d.]+$/.test(host) || host.includes(':');
  if (isIpLiteral && isPrivateIpAddress(host)) {
    return { safe: false, normalized: null, reason: 'blocked_private_ip' };
  }

  return { safe: true, normalized: parsed.toString(), reason: 'ok' };
}

export function detectCmsOrBuilder(url: string, html: string): string | null {
  const haystack = `${url}\n${html.slice(0, 40000)}`.toLowerCase();
  for (const [label, markers] of CMS_SIGNATURES) {
    if (markers.some((m) => haystack.includes(m))) {
      return label;
    }
  }
  return null;
}

export function extractCopyrightYear(html: string): number | null {
  const tail = html.length > 30000 ? html.slice(-30000) : html;
  const years: number[] = [];

  for (const match of tail.matchAll(COPYRIGHT_RE)) {
    const yr = Number(match[1]);
    if (yr >= 2005 && yr <= 2030) years.push(yr);
  }
  if (!years.length) {
    for (const match of tail.matchAll(YEAR_FOOTER_RE)) {
      const yr = Number(match[1]);
      if (yr >= 2005 && yr <= 2030) years.push(yr);
    }
  }
  return years.length ? Math.max(...years) : null;
}

export function assessBusinessFreshness(
  input: {
    first_review_date?: string | null;
    last_review_date?: string | null;
    reviews_count?: number | null;
  },
  thresholds: LeadGenConfig['thresholds'],
  now: Date = new Date()
): { isNewBusiness: boolean; isActiveBusiness: boolean } {
  const reviewsCount = Math.max(0, Number(input.reviews_count ?? 0));
  const parseDays = (raw?: string | null): number | null => {
    if (!raw) return null;
    const t = Date.parse(raw.length === 10 ? `${raw}T00:00:00Z` : raw);
    if (Number.isNaN(t)) return null;
    return Math.max(0, Math.floor((now.getTime() - t) / 86400_000));
  };
  const firstDays = parseDays(input.first_review_date);
  const lastDays = parseDays(input.last_review_date);
  const isNewBusiness =
    reviewsCount >= thresholds.new_business_min_reviews &&
    reviewsCount <= thresholds.new_business_max_reviews &&
    firstDays !== null &&
    firstDays <= thresholds.new_business_first_review_max_days;
  const isActiveBusiness =
    lastDays !== null && lastDays <= thresholds.active_last_review_max_days;

  return { isNewBusiness, isActiveBusiness };
}

export function evaluateOutdatedAudit(
  input: AuditAnalyzeInput,
  config: LeadGenConfig,
  options?: { isNewBusiness?: boolean }
): AuditAnalyzeResult {
  const domain = normalizeDomain(input.url) || input.url.trim();
  const th = config.thresholds;
  const threshold = th.outdated_score_threshold ?? 5;
  const ttfbSlowMs = th.ttfb_slow_ms ?? 2500;
  const cacheTtl = th.cache_ttl_days ?? 60;
  const goodTtl = th.good_site_cache_ttl_days ?? 90;
  const html = input.html ?? '';
  const htmlLow = html.slice(0, 60000).toLowerCase();
  const isNewBusiness = Boolean(options?.isNewBusiness);

  const buildResult = (params: {
    website_status: WebsiteStatus;
    outdated_score: number;
    has_https: boolean;
    ssl_valid: boolean;
    has_viewport: boolean | null;
    copyright_year: number | null;
    cms_or_builder: string | null;
    has_catalog_hints: boolean;
    has_cta_hints: boolean;
    tech_error: string | null;
    reasons: string[];
  }): AuditAnalyzeResult => {
    let pipeline_status: PipelineStatus = 'PASSED';
    let segment: SegmentType = null;
    let trigger = '';
    let cache_ttl_days = cacheTtl;

    if (params.website_status === 'GOOD_WEBSITE') {
      pipeline_status = 'SKIP_GOOD_SITE';
      cache_ttl_days = goodTtl;
      trigger = `Хороший сайт (${domain}), кэш на ${goodTtl} дней`;
    } else if (params.website_status.startsWith('TECH_')) {
      pipeline_status = 'NEW';
      trigger = `Техническая ошибка проверки (${params.website_status}) — не считать отсутствием сайта`;
    } else if (
      params.website_status === 'OUTDATED_WEBSITE' ||
      params.website_status === 'BROKEN_WEBSITE'
    ) {
      pipeline_status = 'PASSED';
      segment = isNewBusiness ? 'NEW_BUSINESS' : 'OUTDATED_SITE';
      trigger =
        params.reasons.length > 0
          ? `Сайт ${domain}: ${params.reasons.slice(0, 3).join('; ')}`
          : `Устаревший/битый сайт ${domain} (score=${params.outdated_score}/${threshold})`;
    } else {
      pipeline_status = 'PASSED';
      segment = isNewBusiness ? 'NEW_BUSINESS' : 'NO_SITE_SOCIALS';
      trigger = `Подтверждено отсутствие сайта (${domain})`;
    }

    return {
      domain,
      website_status: params.website_status,
      pipeline_status,
      segment,
      outdated_score: params.outdated_score,
      http_status: input.http_status,
      has_https: params.has_https,
      ssl_valid: params.ssl_valid,
      has_viewport: params.has_viewport,
      has_horizontal_scroll: input.has_horizontal_scroll ?? null,
      ttfb_ms: input.ttfb_ms,
      copyright_year: params.copyright_year,
      cms_or_builder: params.cms_or_builder,
      has_catalog_hints: params.has_catalog_hints,
      has_cta_hints: params.has_cta_hints,
      tech_error: params.tech_error,
      reasons: params.reasons,
      cache_ttl_days,
      trigger,
    };
  };

  // 1. Технические ошибки доступа — строго отделяем от NO_WEBSITE_CONFIRMED
  if (input.tech_error) {
    const errLow = input.tech_error.toLowerCase();
    if (errLow.includes('timeout') || errLow.includes('timed out') || errLow.includes('abort')) {
      return buildResult({
        website_status: 'TECH_TIMEOUT',
        outdated_score: 0,
        has_https: input.has_https,
        ssl_valid: input.ssl_valid,
        has_viewport: null,
        copyright_year: null,
        cms_or_builder: null,
        has_catalog_hints: false,
        has_cta_hints: false,
        tech_error: input.tech_error,
        reasons: ['таймаут ответа сервера'],
      });
    }
    if (errLow.includes('ssl') || errLow.includes('certificate') || errLow.includes('cert_')) {
      return buildResult({
        website_status: 'BROKEN_WEBSITE',
        outdated_score: 3,
        has_https: false,
        ssl_valid: false,
        has_viewport: null,
        copyright_year: null,
        cms_or_builder: null,
        has_catalog_hints: false,
        has_cta_hints: false,
        tech_error: input.tech_error,
        reasons: ['просроченный или невалидный SSL (+3)'],
      });
    }
    return buildResult({
      website_status: 'TECH_ACCESS_ERROR',
      outdated_score: 0,
      has_https: input.has_https,
      ssl_valid: input.ssl_valid,
      has_viewport: null,
      copyright_year: null,
      cms_or_builder: null,
      has_catalog_hints: false,
      has_cta_hints: false,
      tech_error: input.tech_error,
      reasons: [`ошибка доступа: ${input.tech_error}`],
    });
  }

  if (input.http_status === 403) {
    return buildResult({
      website_status: 'TECH_HTTP_403',
      outdated_score: 0,
      has_https: input.has_https,
      ssl_valid: input.ssl_valid,
      has_viewport: null,
      copyright_year: null,
      cms_or_builder: null,
      has_catalog_hints: false,
      has_cta_hints: false,
      tech_error: 'HTTP 403 Forbidden',
      reasons: ['сервер вернул HTTP 403 (ограничение доступа)'],
    });
  }

  if (input.http_status === 429) {
    return buildResult({
      website_status: 'TECH_ACCESS_ERROR',
      outdated_score: 0,
      has_https: input.has_https,
      ssl_valid: input.ssl_valid,
      has_viewport: null,
      copyright_year: null,
      cms_or_builder: null,
      has_catalog_hints: false,
      has_cta_hints: false,
      tech_error: 'HTTP 429 Too Many Requests',
      reasons: ['ограничение частоты запросов (HTTP 429)'],
    });
  }

  if (isCaptchaWall(html)) {
    return buildResult({
      website_status: 'TECH_CAPTCHA',
      outdated_score: 0,
      has_https: input.has_https,
      ssl_valid: input.ssl_valid,
      has_viewport: null,
      copyright_year: null,
      cms_or_builder: null,
      has_catalog_hints: false,
      has_cta_hints: false,
      tech_error: 'CAPTCHA / anti-bot wall',
      reasons: ['страница закрыта капчей / защитой от ботов'],
    });
  }

  let score = 0;
  const reasons: string[] = [];
  let isBroken = false;

  // 2. HTTP 404 / 5xx, истёкший домен или нет HTTPS (+3)
  if (input.http_status !== null && (input.http_status === 404 || input.http_status >= 500)) {
    score += 3;
    isBroken = true;
    reasons.push(`ошибка HTTP ${input.http_status} (+3)`);
  } else if (PARKED_MARKERS.some((marker) => htmlLow.includes(marker))) {
    score += 3;
    isBroken = true;
    reasons.push('домен истёк или припаркован (+3)');
  } else if (!input.has_https || !input.ssl_valid) {
    score += 3;
    reasons.push('нет HTTPS или проблема с SSL (+3)');
  }

  // 3. Старые конструкторы / бесплатные поддомены (+4)
  let matchedBuilder: string | null = null;
  for (const bdom of config.outdated_builders.domains) {
    const b = bdom.toLowerCase().trim();
    if (b && (domain === b || domain.endsWith(`.${b}`))) {
      matchedBuilder = b;
      break;
    }
  }
  if (!matchedBuilder) {
    for (const sig of config.outdated_builders.html_signatures) {
      const s = sig.toLowerCase().trim();
      if (s && htmlLow.includes(s)) {
        matchedBuilder = s;
        break;
      }
    }
  }
  if (matchedBuilder) {
    score += 4;
    reasons.push(`старый конструктор/поддомен ${matchedBuilder} (+4)`);
  }

  // 4. Неадаптивность под мобильный (+3)
  const hasViewport = html ? VIEWPORT_RE.test(html.slice(0, 25000)) : null;
  if (hasViewport === false) {
    score += 3;
    reasons.push("нет <meta name='viewport'> (+3)");
  } else if (input.has_horizontal_scroll === true) {
    score += 3;
    reasons.push('горизонтальный скролл на 390×844 (+3)');
  }

  // 5. Копирайт <= 2023 при живом бизнесе (+2)
  const copyrightYear = html ? extractCopyrightYear(html) : null;
  if (copyrightYear !== null && copyrightYear <= 2023 && input.is_active_business) {
    score += 2;
    reasons.push(`копирайт ${copyrightYear} при живых отзывах (+2)`);
  }

  // 6. Медленный TTFB (+2)
  if (input.ttfb_ms !== null && input.ttfb_ms > ttfbSlowMs) {
    score += 2;
    reasons.push(`медленный TTFB ${input.ttfb_ms} мс (+2)`);
  }

  const cmsOrBuilder = detectCmsOrBuilder(input.url, html) || matchedBuilder;
  const hasCatalogHints = ['каталог', 'фильтр', 'характеристик', 'цена', 'товар'].some((tok) =>
    htmlLow.includes(tok)
  );
  const hasCtaHints = ['заявк', 'рассчит', 'заказ', 'wa.me', 't.me', 'tel:'].some((tok) =>
    htmlLow.includes(tok)
  );

  let websiteStatus: WebsiteStatus = 'GOOD_WEBSITE';
  if (isBroken) {
    websiteStatus = 'BROKEN_WEBSITE';
  } else if (score >= threshold) {
    websiteStatus = 'OUTDATED_WEBSITE';
  }

  return buildResult({
    website_status: websiteStatus,
    outdated_score: score,
    has_https: input.has_https,
    ssl_valid: input.ssl_valid,
    has_viewport: hasViewport,
    copyright_year: copyrightYear,
    cms_or_builder: cmsOrBuilder,
    has_catalog_hints: hasCatalogHints,
    has_cta_hints: hasCtaHints,
    tech_error: null,
    reasons,
  });
}
