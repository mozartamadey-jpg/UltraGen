import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOverpassQuery,
  parseOverpassElements,
  parseTwoGisPayload,
  parseYmapsPayload,
} from './collectors';

test('builds fast nw Overpass query and parses OSM kitchen businesses', () => {
  const query = buildOverpassQuery('Екатеринбург', 'Кухни на заказ', 25);
  assert.ok(query.includes('nw["shop"="kitchen"]'));
  assert.ok(query.includes('56.71,60.41,56.95,60.81'));

  const parsed = parseOverpassElements(
    [
      {
        type: 'node',
        id: 101,
        tags: {
          name: 'Глянец Кухни',
          shop: 'kitchen',
          'addr:street': 'ул. Малышева',
          'addr:housenumber': '19',
          'contact:phone': '+7 343 200-11-22; +7 343 200-11-23',
          'contact:vk': 'https://vk.com/glyanec_ekb',
        },
      },
      {
        type: 'way',
        id: 202,
        tags: { name: 'Диваны и кресла', shop: 'furniture' },
      },
    ],
    'Екатеринбург',
    'Кухни на заказ'
  );
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].source_id, 'osm:node/101');
  assert.equal(parsed[0].phone, '+7 343 200-11-22');
});

test('parses 2GIS semicolon CSV dump and extracts contacts and rating', () => {
  const csv = [
    'Наименование;Адрес;Телефон;Веб-сайт;Telegram;Рейтинг;Количество отзывов;last_review_date',
    'Кухни Урал-Лофт;ул. Ленина, 40;8 (343) 209-11-22;https://taplink.cc/ural_loft;@ural_loft_ekb;4,8;24;2026-11-25',
  ].join('\n');
  const items = parseTwoGisPayload(csv, 'Екатеринбург', 'Кухни на заказ');
  assert.equal(items.length, 1);
  assert.equal(items[0].rating, 4.8);
  assert.equal(items[0].reviews_count, 24);
  assert.equal(items[0].telegram, '@ural_loft_ekb');
});

test('parses Yandex Maps XHR JSON payload including review dates and social links', () => {
  const xhr = JSON.stringify({
    data: {
      items: [
        {
          id: '551122',
          title: 'Норд Студия Кухонь',
          phones: [{ formatted: '+7 (922) 111-22-33' }],
          urls: ['https://t.me/nord_studio_ekb', 'https://vk.com/nord_studio'],
          ratingData: { ratingValue: 4.9, reviewCount: 7 },
          reviews: [
            { updatedTime: '2026-11-29T12:00:00Z' },
            { updatedTime: '2026-10-18T08:00:00Z' },
          ],
        },
      ],
    },
  });
  const items = parseYmapsPayload(xhr, 'Екатеринбург', 'Кухни на заказ');
  assert.equal(items.length, 1);
  assert.equal(items[0].telegram, 'https://t.me/nord_studio_ekb');
  assert.equal(items[0].first_review_date, '2026-10-18');
  assert.equal(items[0].last_review_date, '2026-11-29');
});
