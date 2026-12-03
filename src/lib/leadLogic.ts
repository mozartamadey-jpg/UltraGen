import type {
  LeadGenConfig,
  PipelineStatus,
  SegmentType,
  WebsiteStatus,
} from '../types/leadgen';

const LEGAL_PREFIX_RE =
  /(?:^|\s)(ооо|ип|ао|зао|пао|оао|тд|торговый дом|студия|салон|фабрика|компания|магазин|мастерская)(?=\s|$)/gi;
const NON_ALNUM_RE = /[^a-zа-яё0-9]+/gi;

export const VALID_PIPELINE_STATUSES: readonly PipelineStatus[] = [
  'NEW',
  'PASSED',
  'SKIP_GOOD_SITE',
  'SKIP_DEAD',
  'SKIP_CHAIN',
  'SKIP_NO_CONTACT',
  'SENT',
];

export const VALID_WEBSITE_STATUSES: readonly WebsiteStatus[] = [
  'NO_WEBSITE_CONFIRMED',
  'SOCIAL_ONLY',
  'LINK_AGGREGATOR_ONLY',
  'MARKETPLACE_ONLY',
  'BROKEN_WEBSITE',
  'OUTDATED_WEBSITE',
  'GOOD_WEBSITE',
  'UNKNOWN',
  'TECH_HTTP_403',
  'TECH_CAPTCHA',
  'TECH_TIMEOUT',
  'TECH_ACCESS_ERROR',
];

export function normalizePhone(raw?: string | null): string | null {
  if (!raw) return null;
  let digits = raw.replace(/\D+/g, '');
  if (!digits) return null;
  if (digits.length === 11 && digits.startsWith('8')) {
    digits = '7' + digits.slice(1);
  } else if (digits.length === 10 && ['3', '4', '8', '9'].includes(digits[0])) {
    digits = '7' + digits;
  }
  if (digits.length === 11 && digits.startsWith('7')) {
    return `+${digits}`;
  }
  if (digits.length >= 7 && digits.length <= 15) {
    return `+${digits}`;
  }
  return null;
}

export function normalizeName(raw?: string | null): string {
  if (!raw) return '';
  let cleaned = raw.toLowerCase().replace(/ё/g, 'е');
  cleaned = cleaned.replace(NON_ALNUM_RE, ' ');
  cleaned = cleaned.replace(LEGAL_PREFIX_RE, ' ');
  return cleaned.replace(/\s+/g, ' ').trim();
}

export function normalizeDomain(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  let val = rawUrl.trim();
  if (!val) return null;
  if (!val.includes('://')) {
    val = `https://${val}`;
  }
  try {
    const parsed = new URL(val);
    let host = (parsed.hostname || '').toLowerCase().replace(/^\.+|\.+$/g, '');
    if (!host || !host.includes('.')) return null;
    if (host.startsWith('www.')) host = host.slice(4);
    const pathClean = parsed.pathname.replace(/^\/+|\/+$/g, '');
    if (host === 'yandex.ru' && pathClean.startsWith('maps')) {
      return 'yandex.ru/maps';
    }
    return host;
  } catch {
    return null;
  }
}

export function normalizeSocialHandle(input: {
  telegram?: string | null;
  whatsapp?: string | null;
  vk_url?: string | null;
  instagram_url?: string | null;
  website_raw?: string | null;
}): string | null {
  if (input.telegram?.trim()) {
    const handle = input.telegram
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\/(www\.)?(t\.me|telegram\.me)\//, '')
      .replace(/^[@/]+|\/+$/g, '')
      .split('?')[0]
      .split('/')[0];
    if (handle) return `tg:${handle}`;
  }

  if (input.whatsapp?.trim()) {
    const phone = normalizePhone(input.whatsapp);
    if (phone) return `wa:${phone}`;
    const handle = input.whatsapp
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\/(www\.)?(wa\.me|api\.whatsapp\.com)\//, '')
      .replace(/^\/+|\/+$/g, '')
      .split('?')[0];
    if (handle) return `wa:${handle}`;
  }

  if (input.vk_url?.trim()) {
    const handle = input.vk_url
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\/(www\.)?(vk\.com|vk\.ru)\//, '')
      .replace(/^\/+|\/+$/g, '')
      .split('?')[0]
      .split('/')[0];
    if (handle) return `vk:${handle}`;
  }

  if (input.instagram_url?.trim()) {
    const handle = input.instagram_url
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\/(www\.)?instagram\.com\//, '')
      .replace(/^[@/]+|\/+$/g, '')
      .split('?')[0]
      .split('/')[0];
    if (handle) return `ig:${handle}`;
  }

  if (input.website_raw?.trim()) {
    const dom = normalizeDomain(input.website_raw);
    if (dom === 'vk.com' || dom === 'vk.ru') {
      return normalizeSocialHandle({ vk_url: input.website_raw });
    }
    if (dom === 't.me' || dom === 'telegram.me') {
      return normalizeSocialHandle({ telegram: input.website_raw });
    }
    if (dom === 'wa.me' || dom === 'api.whatsapp.com') {
      return normalizeSocialHandle({ whatsapp: input.website_raw });
    }
    if (dom === 'instagram.com') {
      return normalizeSocialHandle({ instagram_url: input.website_raw });
    }
  }

  return null;
}

function matchesDomainList(domain: string, patterns: string[] = []): boolean {
  for (const rawPattern of patterns) {
    const p = rawPattern.toLowerCase().trim();
    if (!p) continue;
    if (p.includes('/')) {
      if (domain === p || domain.startsWith(`${p}/`)) return true;
    } else if (domain === p || domain.endsWith(`.${p}`)) {
      return true;
    }
  }
  return false;
}

export function classifyWebsiteUrl(
  rawUrl: string | null | undefined,
  config: Pick<LeadGenConfig, 'pseudo_sites' | 'outdated_builders'>
): { websiteStatus: WebsiteStatus; signal: string | null } {
  const domain = normalizeDomain(rawUrl);
  if (!domain) {
    return { websiteStatus: 'UNKNOWN', signal: null };
  }

  if (matchesDomainList(domain, config.pseudo_sites.social)) {
    return { websiteStatus: 'SOCIAL_ONLY', signal: `social:${domain}` };
  }
  if (matchesDomainList(domain, config.pseudo_sites.link_aggregator)) {
    return { websiteStatus: 'LINK_AGGREGATOR_ONLY', signal: `aggregator:${domain}` };
  }
  if (matchesDomainList(domain, config.pseudo_sites.marketplace_or_booking)) {
    return { websiteStatus: 'MARKETPLACE_ONLY', signal: `marketplace:${domain}` };
  }
  if (matchesDomainList(domain, config.outdated_builders.domains)) {
    return { websiteStatus: 'OUTDATED_WEBSITE', signal: `builder_subdomain:${domain}` };
  }
  return { websiteStatus: 'UNKNOWN', signal: `own_domain:${domain}` };
}

export function buildDedupKeys(params: {
  source: string;
  sourceId?: string | null;
  normalizedPhone?: string | null;
  domain?: string | null;
  socialHandle?: string | null;
  websiteStatus: WebsiteStatus;
}): Array<{ keyType: string; cacheKey: string }> {
  const keys: Array<{ keyType: string; cacheKey: string }> = [];
  if (params.sourceId?.trim()) {
    keys.push({
      keyType: 'source_id',
      cacheKey: `src:${params.source.toLowerCase()}:${params.sourceId.trim()}`,
    });
  }
  if (params.normalizedPhone) {
    keys.push({
      keyType: 'phone',
      cacheKey: `phone:${params.normalizedPhone}`,
    });
  }
  if (
    params.domain &&
    !['SOCIAL_ONLY', 'LINK_AGGREGATOR_ONLY', 'MARKETPLACE_ONLY'].includes(params.websiteStatus)
  ) {
    keys.push({
      keyType: 'domain',
      cacheKey: `domain:${params.domain}`,
    });
  }
  if (params.socialHandle) {
    keys.push({
      keyType: 'social_handle',
      cacheKey: `social:${params.socialHandle}`,
    });
  }
  return keys;
}

export function parseDateDaysAgo(dateStr: string | null | undefined, now: Date): number | null {
  if (!dateStr?.trim()) return null;
  const normalized = dateStr.trim().length === 10 ? `${dateStr.trim()}T00:00:00Z` : dateStr.trim();
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return null;
  return Math.floor((now.getTime() - parsed.getTime()) / (1000 * 60 * 60 * 24));
}

export function evaluatePrefilterDecision(
  lead: {
    website_status: WebsiteStatus;
    domain: string | null;
    telegram: string | null;
    whatsapp: string | null;
    vk_url: string | null;
    instagram_url: string | null;
    social_handle: string | null;
    rating: number | null;
    reviews_count: number;
    branch_count: number;
    first_review_date: string | null;
    last_review_date: string | null;
  },
  thresholds: LeadGenConfig['thresholds'],
  now: Date = new Date()
): {
  status: PipelineStatus;
  skipReason: string | null;
  segment: SegmentType;
  trigger: string;
  ttlDays: number;
} {
  const hasContact = Boolean(
    lead.telegram || lead.whatsapp || lead.vk_url || lead.instagram_url || lead.social_handle
  );
  const daysSinceFirst = parseDateDaysAgo(lead.first_review_date, now);
  const daysSinceLast = parseDateDaysAgo(lead.last_review_date, now);

  const isNewBusiness =
    lead.reviews_count >= thresholds.new_business_min_reviews &&
    lead.reviews_count <= thresholds.new_business_max_reviews &&
    daysSinceFirst !== null &&
    daysSinceFirst <= thresholds.new_business_first_review_max_days;

  if (lead.branch_count > thresholds.max_chain_branches) {
    return {
      status: 'SKIP_CHAIN',
      skipReason: `chain_branches:${lead.branch_count}>${thresholds.max_chain_branches}`,
      segment: null,
      trigger: `Сеть (${lead.branch_count} филиала в городе)`,
      ttlDays: thresholds.cache_ttl_days,
    };
  }
  if (lead.website_status === 'GOOD_WEBSITE') {
    return {
      status: 'SKIP_GOOD_SITE',
      skipReason: 'good_website_confirmed',
      segment: null,
      trigger: 'Полноценный сайт подтверждён (кэш-игнор 90 дн.)',
      ttlDays: thresholds.good_site_cache_ttl_days,
    };
  }
  if (!hasContact) {
    return {
      status: 'SKIP_NO_CONTACT',
      skipReason: 'no_direct_messenger_or_social',
      segment: null,
      trigger: 'Нет прямого мессенджера или соцсети',
      ttlDays: thresholds.cache_ttl_days,
    };
  }
  if (lead.rating !== null && lead.rating < thresholds.min_rating) {
    return {
      status: 'SKIP_DEAD',
      skipReason: `low_rating:${lead.rating}<${thresholds.min_rating}`,
      segment: null,
      trigger: `Низкий рейтинг (${lead.rating})`,
      ttlDays: thresholds.cache_ttl_days,
    };
  }
  if (lead.reviews_count > thresholds.max_reviews) {
    return {
      status: 'SKIP_CHAIN',
      skipReason: `too_many_reviews:${lead.reviews_count}>${thresholds.max_reviews}`,
      segment: null,
      trigger: `Слишком крупный бизнес (${lead.reviews_count} отз.)`,
      ttlDays: thresholds.cache_ttl_days,
    };
  }
  if (daysSinceLast !== null && daysSinceLast > thresholds.active_last_review_max_days) {
    return {
      status: 'SKIP_DEAD',
      skipReason: `stale_reviews:${daysSinceLast}d>${thresholds.active_last_review_max_days}d`,
      segment: null,
      trigger: `Нет свежих отзывов (${daysSinceLast} дн.)`,
      ttlDays: thresholds.cache_ttl_days,
    };
  }
  if (!isNewBusiness && lead.reviews_count < thresholds.min_reviews) {
    return {
      status: 'SKIP_DEAD',
      skipReason: `too_few_reviews:${lead.reviews_count}<${thresholds.min_reviews}`,
      segment: null,
      trigger: `Мало отзывов (${lead.reviews_count})`,
      ttlDays: thresholds.cache_ttl_days,
    };
  }

  if (
    isNewBusiness &&
    ['UNKNOWN', 'NO_WEBSITE_CONFIRMED', 'SOCIAL_ONLY', 'LINK_AGGREGATOR_ONLY', 'MARKETPLACE_ONLY'].includes(
      lead.website_status
    )
  ) {
    return {
      status: 'PASSED',
      skipReason: null,
      segment: 'NEW_BUSINESS',
      trigger: `Новый бизнес (${lead.reviews_count} отз., первый ${daysSinceFirst} дн. назад), сайт: ${lead.website_status}`,
      ttlDays: thresholds.cache_ttl_days,
    };
  }
  if (lead.website_status === 'OUTDATED_WEBSITE' || lead.website_status === 'BROKEN_WEBSITE') {
    return {
      status: 'PASSED',
      skipReason: null,
      segment: 'OUTDATED_SITE',
      trigger: `Признак устаревшего/битого сайта (${lead.domain ?? lead.website_status})`,
      ttlDays: thresholds.cache_ttl_days,
    };
  }
  if (
    ['NO_WEBSITE_CONFIRMED', 'SOCIAL_ONLY', 'LINK_AGGREGATOR_ONLY', 'MARKETPLACE_ONLY'].includes(
      lead.website_status
    )
  ) {
    return {
      status: 'PASSED',
      skipReason: null,
      segment: 'NO_SITE_SOCIALS',
      trigger: `Без собственного сайта (${lead.website_status}), активные отзывы и прямой контакт`,
      ttlDays: thresholds.cache_ttl_days,
    };
  }
  return {
    status: 'PASSED',
    skipReason: null,
    segment: 'OUTDATED_SITE',
    trigger: `Собственный домен ${lead.domain ?? 'не указан'} — очередь на аудит (Этап 3)`,
    ttlDays: thresholds.cache_ttl_days,
  };
}

export function isSafeExternalUrl(raw?: string | null): string | null {
  if (!raw?.trim()) return null;
  let candidate = raw.trim();
  if (!candidate.includes('://')) {
    candidate = `https://${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export const PIPELINE_STATUS_LABELS: Record<PipelineStatus, string> = {
  NEW: 'Новый',
  PASSED: 'Прошёл отбор',
  SKIP_GOOD_SITE: 'Отсев: хороший сайт',
  SKIP_DEAD: 'Отсев: неактивен',
  SKIP_CHAIN: 'Отсев: сеть',
  SKIP_NO_CONTACT: 'Отсев: нет контакта',
  SENT: 'Отправлен',
};

export const WEBSITE_STATUS_LABELS: Record<WebsiteStatus, string> = {
  NO_WEBSITE_CONFIRMED: 'Нет сайта (подтв.)',
  SOCIAL_ONLY: 'Только соцсети',
  LINK_AGGREGATOR_ONLY: 'Только Taplink/агрегатор',
  MARKETPLACE_ONLY: 'Только маркетплейс',
  BROKEN_WEBSITE: 'Сайт не работает',
  OUTDATED_WEBSITE: 'Устаревший сайт',
  GOOD_WEBSITE: 'Хороший сайт',
  UNKNOWN: 'Требует проверки',
  TECH_HTTP_403: 'Тех. ошибка 403',
  TECH_CAPTCHA: 'Тех. капча',
  TECH_TIMEOUT: 'Тех. таймаут',
  TECH_ACCESS_ERROR: 'Тех. ограничение',
};

export const SEGMENT_LABELS: Record<string, string> = {
  NO_SITE_SOCIALS: 'Сценарий A · Без сайта',
  OUTDATED_SITE: 'Сценарий B · Устаревший сайт',
  NEW_BUSINESS: 'Сценарий C · Новый бизнес',
  UNASSIGNED: 'Не сегментирован',
};
