import type { LeadInput } from '../types/leadgen';

export const CITY_BBOXES: Record<string, [number, number, number, number]> = {
  Екатеринбург: [56.71, 60.41, 56.95, 60.81],
  Челябинск: [55.05, 61.22, 55.28, 61.55],
  Казань: [55.69, 48.94, 55.89, 49.30],
  Уфа: [54.65, 55.85, 54.86, 56.15],
  Пермь: [57.93, 56.08, 58.10, 56.40],
  Самара: [53.15, 50.05, 53.30, 50.32],
  Новосибирск: [54.88, 82.75, 55.12, 83.12],
  'Нижний Новгород': [56.22, 43.80, 56.38, 44.12],
  Краснодар: [44.98, 38.88, 45.14, 39.12],
  'Ростов-на-Дону': [47.18, 39.58, 47.32, 39.85],
  Москва: [55.55, 37.35, 55.92, 37.86],
  'Санкт-Петербург': [59.78, 30.10, 60.08, 30.55],
};

interface OsmNicheRule {
  tags: Array<[string, string]>;
  nameRegex: string;
}

export const NICHE_OSM_RULES: Record<string, OsmNicheRule> = {
  'Кухни на заказ': {
    tags: [
      ['shop', 'kitchen'],
      ['shop', 'furniture'],
    ],
    nameRegex: 'кухн|kitchen',
  },
  'Мебельные производства': {
    tags: [
      ['shop', 'furniture'],
      ['craft', 'carpenter'],
    ],
    nameRegex: 'мебел|фабрик|производств|столяр',
  },
  'Шкафы-купе и гардеробные': {
    tags: [['shop', 'furniture']],
    nameRegex: 'шкаф|купе|гардероб',
  },
  'Дизайнеры интерьеров': {
    tags: [
      ['shop', 'interior_decoration'],
      ['office', 'architect'],
    ],
    nameRegex: 'дизайн|интерьер|студи',
  },
  'Двери и окна': {
    tags: [
      ['shop', 'doors'],
      ['shop', 'window_blind'],
    ],
    nameRegex: 'двер|окн|окон',
  },
  'Плитка и сантехника': {
    tags: [
      ['shop', 'tiles'],
      ['shop', 'bathroom_furnishing'],
    ],
    nameRegex: 'плитк|сантех|керамо|ванн',
  },
  Освещение: {
    tags: [['shop', 'lighting']],
    nameRegex: 'свет|люстр|освещ',
  },
  'Жалюзи и шторы': {
    tags: [
      ['shop', 'curtain'],
      ['shop', 'window_blind'],
    ],
    nameRegex: 'штор|жалюз|карниз',
  },
  'Напольные покрытия': {
    tags: [
      ['shop', 'flooring'],
      ['shop', 'carpet'],
    ],
    nameRegex: 'пол|ламинат|паркет|покрыт',
  },
  Стройматериалы: {
    tags: [
      ['shop', 'doityourself'],
      ['shop', 'hardware'],
    ],
    nameRegex: 'строй|материал|кровл',
  },
};

export function buildOverpassQuery(city: string, niche: string, limit = 40): string {
  const bbox = CITY_BBOXES[city] ?? CITY_BBOXES['Екатеринбург'];
  const bboxStr = bbox.join(',');
  const rule = NICHE_OSM_RULES[niche] ?? {
    tags: [['shop', 'kitchen']],
    nameRegex: '',
  };
  const clauses = rule.tags.slice(0, 2).map(([k, v], idx) => {
    if (idx === 0 || !rule.nameRegex) {
      return `  nw["${k}"="${v}"]["name"](${bboxStr});`;
    }
    return `  nw["${k}"="${v}"]["name"~"${rule.nameRegex}",i](${bboxStr});`;
  });
  const capped = Math.max(10, Math.min(limit * 2, 200));
  return `[out:json][timeout:15];\n(\n${clauses.join('\n')}\n);\nout tags center ${capped};`;
}

export function parseOverpassElements(
  elements: Array<{ type?: string; id?: number | string; tags?: Record<string, string> }>,
  city: string,
  niche: string,
  limit = 100
): LeadInput[] {
  const rule = NICHE_OSM_RULES[niche];
  const regex = rule?.nameRegex ? new RegExp(rule.nameRegex, 'i') : null;
  const items: LeadInput[] = [];

  for (const el of elements) {
    if (items.length >= limit) break;
    const tags = el.tags;
    if (!tags) continue;
    const name = (tags.name ?? '').trim();
    if (!name) continue;

    const exactTag =
      (niche === 'Кухни на заказ' && tags.shop === 'kitchen') ||
      (niche === 'Освещение' && tags.shop === 'lighting') ||
      (niche === 'Двери и окна' && (tags.shop === 'doors' || tags.shop === 'window_blind'));
    if (regex && !exactTag && !regex.test(name)) continue;

    const address = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(', ') || undefined;
    const rawPhone = tags['contact:phone'] || tags.phone;
    const phone = rawPhone ? rawPhone.split(';')[0].trim() : undefined;

    items.push({
      source: 'osm_overture',
      source_id: `osm:${el.type ?? 'node'}/${el.id ?? items.length}`,
      name,
      city,
      niche,
      address,
      phone,
      website: tags['contact:website'] || tags.website || tags.url,
      telegram: tags['contact:telegram'],
      whatsapp: tags['contact:whatsapp'],
      vk_url: tags['contact:vk'],
      instagram_url: tags['contact:instagram'],
      rating: null,
      reviews_count: 0,
    });
  }
  return items;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function pickField(record: Record<string, unknown>, keys: string[]): string | undefined {
  const map = new Map<string, unknown>();
  for (const [k, v] of Object.entries(record)) {
    map.set(k.trim().toLowerCase(), v);
  }
  for (const key of keys) {
    const v = map.get(key.toLowerCase());
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      return String(v).trim();
    }
  }
  return undefined;
}

function extractContactsFromUrl(raw?: string): {
  website?: string;
  telegram?: string;
  whatsapp?: string;
  vk_url?: string;
  instagram_url?: string;
} {
  if (!raw) return {};
  const parts = raw.replace(/;/g, ',').split(',').map((s) => s.trim()).filter(Boolean);
  const out: {
    website?: string;
    telegram?: string;
    whatsapp?: string;
    vk_url?: string;
    instagram_url?: string;
  } = {};
  for (const p of parts) {
    const low = p.toLowerCase();
    if (low.includes('t.me/') || low.includes('telegram.me/') || p.startsWith('@')) {
      out.telegram ??= p;
    } else if (low.includes('wa.me/') || low.includes('whatsapp.com')) {
      out.whatsapp ??= p;
    } else if (low.includes('vk.com/') || low.includes('vk.ru/')) {
      out.vk_url ??= p;
    } else if (low.includes('instagram.com/')) {
      out.instagram_url ??= p;
    } else {
      out.website ??= p;
    }
  }
  return out;
}

export function parseTwoGisPayload(rawText: string, city: string, niche: string, limit = 200): LeadInput[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];
  let records: Array<Record<string, unknown>> = [];

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsed)) {
      records = parsed.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      const arr = obj.items ?? obj.results;
      if (Array.isArray(arr)) {
        records = arr.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
      }
    }
  } else {
    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return [];
    const headerLine = lines[0];
    const delimiter =
      (headerLine.match(/;/g)?.length ?? 0) >= (headerLine.match(/,/g)?.length ?? 0) ? ';' : ',';
    const headers = splitCsvLine(headerLine, delimiter);
    for (const line of lines.slice(1)) {
      const cols = splitCsvLine(line, delimiter);
      const row: Record<string, unknown> = {};
      headers.forEach((h, idx) => {
        row[h] = cols[idx] ?? '';
      });
      records.push(row);
    }
  }

  const out: LeadInput[] = [];
  records.forEach((rec, idx) => {
    if (out.length >= limit) return;
    const name = pickField(rec, ['наименование', 'название', 'name', 'title', 'company']);
    if (!name) return;
    const rawWebsite = pickField(rec, ['веб-сайт', 'сайт', 'website', 'site']);
    const inferred = extractContactsFromUrl(rawWebsite);
    const website =
      inferred.website ??
      (rawWebsite && (rawWebsite.includes(',') || rawWebsite.includes(';'))
        ? inferred.vk_url ?? inferred.telegram ?? inferred.whatsapp ?? inferred.instagram_url
        : rawWebsite);
    const rawRating = pickField(rec, ['рейтинг', 'rating']);
    const ratingNum = rawRating ? Number(rawRating.replace(',', '.')) : null;
    const rawReviews = pickField(rec, ['количество отзывов', 'отзывы', 'reviews', 'reviews_count']);
    const reviewsNum = rawReviews ? Number(rawReviews.replace(/\D+/g, '')) || 0 : 0;

    out.push({
      source: 'twogis',
      source_id: pickField(rec, ['id', 'source_id', '2gis_id', 'url']) ?? `2gis_${city}_${idx}`,
      name,
      city: pickField(rec, ['город', 'city']) ?? city,
      niche,
      address: pickField(rec, ['адрес', 'address']),
      phone: pickField(rec, ['телефон', 'телефоны', 'phone'])?.split(',')[0]?.trim(),
      website,
      telegram: pickField(rec, ['telegram', 'телеграм', 'tg']) ?? inferred.telegram,
      whatsapp: pickField(rec, ['whatsapp', 'ватсап', 'wa']) ?? inferred.whatsapp,
      vk_url: pickField(rec, ['vkontakte', 'вконтакте', 'vk', 'vk_url']) ?? inferred.vk_url,
      instagram_url: pickField(rec, ['instagram', 'инстаграм', 'ig', 'instagram_url']) ?? inferred.instagram_url,
      rating: ratingNum !== null && Number.isFinite(ratingNum) ? ratingNum : null,
      reviews_count: reviewsNum,
      first_review_date: pickField(rec, ['first_review_date', 'дата первого отзыва']),
      last_review_date: pickField(rec, ['last_review_date', 'дата последнего отзыва']),
    });
  });

  return out;
}

export function parseYmapsPayload(rawText: string, city: string, niche: string, limit = 200): LeadInput[] {
  const parsed = JSON.parse(rawText.trim()) as unknown;
  let rawItems: Array<Record<string, unknown>> = [];

  if (Array.isArray(parsed)) {
    rawItems = parsed.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const data = obj.data as Record<string, unknown> | undefined;
    if (data && Array.isArray(data.items)) {
      rawItems = data.items as Array<Record<string, unknown>>;
    } else if (Array.isArray(obj.items)) {
      rawItems = obj.items as Array<Record<string, unknown>>;
    } else if (Array.isArray(obj.features)) {
      for (const feat of obj.features as Array<Record<string, unknown>>) {
        const props = (feat.properties ?? {}) as Record<string, unknown>;
        const meta = (props.CompanyMetaData ?? props) as Record<string, unknown>;
        rawItems.push(meta);
      }
    }
  }

  const out: LeadInput[] = [];
  rawItems.forEach((item, idx) => {
    if (out.length >= limit) return;
    const name = String(item.title ?? item.name ?? '').trim();
    if (!name) return;

    const urls: string[] = [];
    for (const key of ['url', 'urls', 'website', 'links', 'socialLinks']) {
      const val = item[key];
      if (typeof val === 'string') urls.push(val);
      else if (Array.isArray(val)) {
        for (const entry of val) {
          if (typeof entry === 'string') urls.push(entry);
          else if (entry && typeof entry === 'object') {
            const href = (entry as Record<string, unknown>).href ?? (entry as Record<string, unknown>).url;
            if (typeof href === 'string') urls.push(href);
          }
        }
      }
    }

    let website: string | undefined;
    let telegram: string | undefined;
    let whatsapp: string | undefined;
    let vk_url: string | undefined;
    let instagram_url: string | undefined;

    for (const u of urls) {
      const low = u.toLowerCase();
      if (low.includes('t.me/') || low.includes('telegram.me/')) telegram ??= u;
      else if (low.includes('wa.me/') || low.includes('whatsapp.com')) whatsapp ??= u;
      else if (low.includes('vk.com/') || low.includes('vk.ru/')) vk_url ??= u;
      else if (low.includes('instagram.com/')) instagram_url ??= u;
      else if (!low.includes('yandex.ru')) website ??= u;
    }
    website ??= vk_url ?? telegram ?? whatsapp ?? instagram_url;

    let phone: string | undefined;
    if (typeof item.phone === 'string') phone = item.phone;
    else if (Array.isArray(item.phones) && item.phones.length > 0) {
      const first = item.phones[0] as Record<string, unknown> | string;
      phone =
        typeof first === 'string'
          ? first
          : String(first.formatted ?? first.number ?? '');
    }

    const ratingData = (item.ratingData ?? {}) as Record<string, unknown>;
    const rawRating = ratingData.ratingValue ?? item.rating;
    const rating = rawRating !== undefined && rawRating !== null ? Number(rawRating) : null;
    const reviewsCount = Number(ratingData.reviewCount ?? item.reviewsCount ?? item.reviews_count ?? 0) || 0;

    const reviewDates: string[] = [];
    if (Array.isArray(item.reviews)) {
      for (const rev of item.reviews as Array<Record<string, unknown>>) {
        const dt = String(rev.updatedTime ?? rev.createdAt ?? rev.date ?? '').slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(dt)) reviewDates.push(dt);
      }
      reviewDates.sort();
    }

    out.push({
      source: 'ymaps',
      source_id: String(item.id ?? item.oid ?? `ym_${city}_${idx}`),
      name,
      city,
      niche,
      address: typeof item.address === 'string' ? item.address : undefined,
      phone: phone || undefined,
      website,
      telegram,
      whatsapp,
      vk_url,
      instagram_url,
      rating: rating !== null && Number.isFinite(rating) ? rating : null,
      reviews_count: reviewsCount,
      first_review_date:
        typeof item.first_review_date === 'string' ? item.first_review_date : reviewDates[0],
      last_review_date:
        typeof item.last_review_date === 'string'
          ? item.last_review_date
          : reviewDates[reviewDates.length - 1],
    });
  });

  return out;
}
