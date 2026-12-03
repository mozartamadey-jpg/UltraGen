import { assessBusinessFreshness } from './siteAuditor';
import type {
  LeadGenConfig,
  LeadRecord,
  LeadTier,
  ScoreBreakdown,
  SiteAuditRecord,
} from '../types/leadgen';

function pickRecommendedChannel(lead: Partial<LeadRecord>): {
  channel: string;
  points: number;
  reason: string;
} {
  if (lead.telegram) return { channel: 'telegram', points: 5, reason: 'прямой Telegram (+5)' };
  if (lead.whatsapp) return { channel: 'whatsapp', points: 4, reason: 'прямой WhatsApp (+4)' };
  if (lead.vk_url) return { channel: 'vk', points: 3, reason: 'открытая группа VK (+3)' };
  if (lead.instagram_url || lead.social_handle) {
    return { channel: 'social', points: 3, reason: 'прямая соцсеть (+3)' };
  }
  if (lead.normalized_phone) return { channel: 'phone', points: 1, reason: 'только телефон (+1)' };
  return { channel: 'none', points: 0, reason: 'нет прямого контакта (0)' };
}

function getNicheCityPoints(
  city: string,
  niche: string,
  config: LeadGenConfig
): { points: number; reasons: string[] } {
  let points = 0;
  const reasons: string[] = [];

  const p1 = new Set((config.niches.priority_1 ?? []).map((x) => x.toLowerCase().trim()));
  const p2 = new Set((config.niches.priority_2 ?? []).map((x) => x.toLowerCase().trim()));
  const nLow = (niche || '').toLowerCase().trim();
  if (p1.has(nLow)) {
    points += 2;
    reasons.push('ниша приоритет 1 (+2)');
  } else if (p2.has(nLow)) {
    points += 1;
    reasons.push('ниша приоритет 2 (+1)');
  }

  const waveCities = new Set(
    [...(config.cities.wave_1 ?? []), ...(config.cities.wave_2 ?? [])].map((x) =>
      x.toLowerCase().trim()
    )
  );
  if (waveCities.has((city || '').toLowerCase().trim())) {
    points += 1;
    reasons.push('город волны 1–2 (+1)');
  }

  return { points, reasons };
}

function buildOutreachHook(
  lead: Partial<LeadRecord>,
  audit?: Partial<SiteAuditRecord> | null
): string {
  const ws = String(lead.website_status || 'UNKNOWN');
  const domain = lead.domain || lead.website_raw || '';
  const reviews = Number(lead.reviews_count ?? 0);
  const ratingStr =
    lead.rating !== null && lead.rating !== undefined
      ? `${Number(lead.rating).toFixed(1)}★`
      : 'активная карточка';

  if (ws === 'BROKEN_WEBSITE') {
    const codeHint = audit?.http_status
      ? `отдаёт HTTP ${audit.http_status}`
      : 'не открывается корректно';
    return `Сайт ${domain || 'компании'} ${codeHint} — при рейтинге ${ratingStr} (${reviews} отз.) часть обращений теряется до заявки.`;
  }
  if (ws === 'OUTDATED_WEBSITE') {
    const cmsHint = audit?.cms_or_builder ? ` на ${audit.cms_or_builder}` : '';
    return `Текущий сайт ${domain}${cmsHint} устарел и теряет мобильный трафик при живом спросе (${ratingStr}, ${reviews} отз.).`;
  }
  if (lead.segment === 'NEW_BUSINESS') {
    return `Недавно открылись (${reviews} отз., ${ratingStr}) и пока без полноценного сайта — можно быстро забрать локальный поиск.`;
  }
  if (
    ws === 'NO_WEBSITE_CONFIRMED' ||
    ws === 'SOCIAL_ONLY' ||
    ws === 'LINK_AGGREGATOR_ONLY' ||
    ws === 'MARKETPLACE_ONLY'
  ) {
    return `Высокий рейтинг ${ratingStr} (${reviews} отз.), но заявки идут только через соцсети/карты без собственного сайта с каталогом и расчётом.`;
  }
  if (ws.startsWith('TECH_')) {
    return `Сайт ${domain} ограничил автопроверку (${ws}) — проверить вручную перед отправкой.`;
  }
  return (
    lead.trigger_summary ||
    `Локальный бизнес (${ratingStr}, ${reviews} отз.) — проверить актуальность сайта.`
  );
}

export function calculateLeadScore(
  lead: Partial<LeadRecord>,
  config: LeadGenConfig,
  latestAudit?: Partial<SiteAuditRecord> | null,
  now: Date = new Date()
): ScoreBreakdown {
  const reasons: string[] = [];
  const ws = String(lead.website_status || 'UNKNOWN');
  const segment = lead.segment ?? null;
  const freshness = assessBusinessFreshness(
    {
      first_review_date: lead.first_review_date,
      last_review_date: lead.last_review_date,
      reviews_count: lead.reviews_count,
    },
    config.thresholds,
    now
  );

  // 1. Сила триггера сайта / сегмента (0–6)
  let websiteTrigger = 0;
  if (ws === 'OUTDATED_WEBSITE' || ws === 'BROKEN_WEBSITE') {
    websiteTrigger = 6;
    reasons.push(`подтверждённый устаревший/битый сайт (${ws}, +6)`);
  } else if (
    ws === 'NO_WEBSITE_CONFIRMED' ||
    ws === 'SOCIAL_ONLY' ||
    ws === 'LINK_AGGREGATOR_ONLY' ||
    ws === 'MARKETPLACE_ONLY'
  ) {
    if (segment === 'NEW_BUSINESS' || freshness.isNewBusiness) {
      websiteTrigger = 5;
      reasons.push(`новый бизнес без сайта (${ws}, +5)`);
    } else {
      websiteTrigger = 4;
      reasons.push(`активный бизнес без сайта (${ws}, +4)`);
    }
  } else if (ws === 'GOOD_WEBSITE') {
    websiteTrigger = 0;
    reasons.push('современный сайт (0)');
  } else if (ws.startsWith('TECH_')) {
    websiteTrigger = 2;
    reasons.push(`тех. ограничение проверки (${ws}, +2)`);
  } else {
    websiteTrigger = segment === 'NEW_BUSINESS' || freshness.isNewBusiness ? 3 : 2;
    reasons.push(`статус сайта ${ws} (+${websiteTrigger})`);
  }

  // 2. Прямой канал связи (0–5)
  const chan = pickRecommendedChannel(lead);
  reasons.push(chan.reason);

  // 3. Платёжеспособность и свежесть отзывов (0–4)
  let reviewsFreshness = 0;
  if (lead.rating !== null && lead.rating !== undefined) {
    const rVal = Number(lead.rating);
    if (rVal >= 4.6) {
      reviewsFreshness += 2;
      reasons.push(`высокий рейтинг ${rVal.toFixed(1)} (+2)`);
    } else if (rVal >= config.thresholds.min_rating) {
      reviewsFreshness += 1;
      reasons.push(`рейтинг ${rVal.toFixed(1)} (+1)`);
    }
  }

  let daysSinceLast: number | null = null;
  if (lead.last_review_date) {
    const raw = lead.last_review_date;
    const t = Date.parse(raw.length === 10 ? `${raw}T00:00:00Z` : raw);
    if (!Number.isNaN(t)) {
      daysSinceLast = Math.max(0, Math.floor((now.getTime() - t) / 86400_000));
    }
  }
  if (daysSinceLast !== null && daysSinceLast <= 30) {
    reviewsFreshness += 2;
    reasons.push(`свежий отзыв ${daysSinceLast} дн. назад (+2)`);
  } else if (freshness.isActiveBusiness || freshness.isNewBusiness) {
    reviewsFreshness += 1;
    reasons.push('активные отзывы за 60–90 дн. (+1)');
  }

  // 4. Приоритет ниши и волны города (0–3)
  const nc = getNicheCityPoints(lead.city || '', lead.niche || '', config);
  reasons.push(...nc.reasons);

  // 5. Оптимальный размер локального бизнеса (0–2)
  let localScale = 0;
  const branches = Number(lead.branch_count ?? 1);
  const reviewsCount = Number(lead.reviews_count ?? 0);
  if (branches === 1) {
    localScale += 1;
    reasons.push('1 точка / прямой ЛПР (+1)');
  }
  if (
    (reviewsCount >= 10 && reviewsCount <= 100) ||
    ((segment === 'NEW_BUSINESS' || freshness.isNewBusiness) &&
      reviewsCount >= 3 &&
      reviewsCount <= 15)
  ) {
    localScale += 1;
    reasons.push(`оптимальный объём отзывов (${reviewsCount}, +1)`);
  }

  const total = Math.max(
    0,
    Math.min(20, websiteTrigger + chan.points + reviewsFreshness + nc.points + localScale)
  );
  const tier: LeadTier = total >= 15 ? 'A' : total >= 11 ? 'B' : 'C';

  return {
    website_trigger: websiteTrigger,
    direct_channel: chan.points,
    reviews_freshness: reviewsFreshness,
    niche_city_priority: nc.points,
    local_scale: localScale,
    total,
    tier,
    recommended_channel: chan.channel,
    outreach_hook: buildOutreachHook(lead, latestAudit),
    reasons,
  };
}

export const CHANNEL_LABELS: Record<string, string> = {
  telegram: 'Telegram',
  whatsapp: 'WhatsApp',
  vk: 'ВКонтакте',
  instagram: 'Instagram',
  social: 'Соцсеть',
  phone: 'Телефон',
  none: 'Нет канала',
};
