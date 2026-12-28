// Генератор маршрутизации Aegis (index.html). Отдельным файлом: CSP страницы запрещает встроенные скрипты.
'use strict';
// Списки и профили живут в репозитории anten-ka/aegis, страница — отдельно (aegis-routing.github.io).
// Файлы — с raw.githubusercontent.com: он отдаёт свежий коммит сразу; так же и при локальном просмотре.
// Всё на странице строится через createElement и textContent: строк HTML нет.
const PUB = 'https://raw.githubusercontent.com/anten-ka/aegis/main/';
const RAW = PUB;
const IS_LOCAL = typeof location !== 'undefined' && (location.hostname === '127.0.0.1' || location.hostname === 'localhost');
// Порядок — как в сборке: из него складываются имена файлов наборов (yandex_ru-services_vk_whitelist).
const LISTS = { yandex: 'Яндекс', 'ru-services': 'Другие сервисы рунета', vk: 'ВК', whitelist: 'RoscomVPN (рунет и банки)' };
const NOM = { yandex: 'Яндекс', 'ru-services': 'другие сервисы рунета', vk: 'ВК', whitelist: 'RoscomVPN (рунет и банки)' };
const GEN = { yandex: 'Яндекса', 'ru-services': 'других сервисов рунета', vk: 'ВК', whitelist: 'RoscomVPN (рунета и банков)' };
const DNS_PROVIDERS = {
  cf: { label: 'Cloudflare', v4: ['1.1.1.1', '1.0.0.1'], doh: 'https://cloudflare-dns.com/dns-query' },
  gg: { label: 'Google', v4: ['8.8.8.8', '8.8.4.4'], doh: 'https://dns.google/dns-query' },
};
const RU_DNS = ['77.88.8.8', '77.88.8.1'];
const SPLIT_DNS_APPS = ['xray', 'mihomo', 'happ', 'incy', 'hiddify', 'karing'];
const hasSplitDns = () => SPLIT_DNS_APPS.includes(st.app) && (!DOMIP.includes(st.app) || st.dom);
const STATIC_ANCHORS = new Set(['page', 'head', 'left', 'right', 's1', 's2', 's3', 'res', 'out', 'stats', 'flow', 'lookup', 'dog', 'jump']);
const LOOKUP_SAMPLES = ['ya.ru', 'gosuslugi.ru', 'tbank.ru', 'vk.com', 'youtube.com'];
const ACTS = {
  direct: { label: 'Напрямую', hint: 'мимо VPN' },
  block: { label: 'Блокировать', hint: 'не открывать' },
};
// Где официальной документации нет, ссылаемся на код приложения на закреплённом коммите.
const SRC = {
  v2rayNBin: 'https://github.com/2dust/v2rayN/blob/e3457fa4b4776d380d3bac271e63eeb42847ebaa/v2rayN/ServiceLib/Manager/CoreInfoManager.cs#L168',
  v2rayNGAsset: 'https://github.com/2dust/v2rayNG/blob/1fa257fab9f6eacd1b05b50b49834d5bbe5a6980/V2rayNG/app/src/main/java/com/v2ray/ang/ui/userasset/UserAssetViewModel.kt#L114-L115',
  v2rayNGTag: 'https://github.com/2dust/v2rayNG/blob/1fa257fab9f6eacd1b05b50b49834d5bbe5a6980/V2rayNG/app/src/main/java/com/v2ray/ang/AppConfig.kt#L113-L114',
  karingLines: 'https://github.com/KaringX/karing/blob/02df19a29007e727fd53d2e041282bbef6134f04/lib/screens/diversion_group_custom_edit_screen.dart#L1397-L1401',
  karingDay: 'https://github.com/KaringX/karing/blob/02df19a29007e727fd53d2e041282bbef6134f04/lib/app/modules/setting_manager.dart#L1410',
};
const SRV_WHY = 'На сервере «напрямую» — это и есть выход через VPN-сервер. Мимо VPN — настройте приложение на устройстве.';
// Docs links are listed under the «Документация» heading, so labels no longer repeat the word.
const APPS = {
  xray: { side: 'c', label: 'Xray', hint: 'v2rayN, v2rayNG и др.', acts: ['direct', 'block'],
    docs: [['Xray: маршрутизация', 'https://xtls.github.io/ru/config/routing.html'],
      ['каталог ресурсов', 'https://xtls.github.io/ru/config/env.html'],
      ['вики v2rayN: свои правила', 'https://github.com/2dust/v2rayN/wiki/Description-of-custom-routing-rules']] },
  mihomo: { side: 'c', label: 'mihomo', hint: 'Clash Verge, FlClash и др.', acts: ['direct', 'block'],
    docs: [['mihomo: rule-providers', 'https://wiki.metacubex.one/config/rule-providers/']] },
  happ: { side: 'c', label: 'Happ', hint: 'профиль маршрутизации', acts: ['direct', 'block'],
    docs: [['Happ: маршрутизация', 'https://www.happ.su/main/ru/dev-docs/routing'],
      ['на английском', 'https://www.happ.su/main/dev-docs/routing']] },
  incy: { side: 'c', label: 'INCY', hint: 'обновляется сам', acts: ['direct', 'block'],
    docs: [['INCY: автомаршрутизация', 'https://incy.gitbook.io/docs/docs-en/autorouting.en'],
      ['маршрутизация', 'https://incy.gitbook.io/docs/docs-en/routing']] },
  hiddify: { side: 'c', label: 'Hiddify', hint: 'правила sing-box', acts: ['direct', 'block'],
    docs: [['Hiddify на GitHub', 'https://github.com/hiddify/hiddify-app'],
      ['история версий', 'https://github.com/hiddify/hiddify-app/blob/main/HISTORY.md']] },
  karing: { side: 'c', label: 'Karing', hint: 'правила sing-box', acts: ['direct', 'block'],
    docs: [['Karing: свои правила', 'https://karing.app/en/tutorial/custom-diversion'],
      ['поле Rule Set', 'https://karing.app/en/app-manual/diversion-rule-edit'],
      ['действия группы', 'https://karing.app/en/app-manual/diversion-rule']] },
  shadowrocket: { side: 'c', label: 'Shadowrocket', hint: 'iPhone, iPad, Mac', acts: ['direct', 'block'],
    docs: [['Shadowrocket в App Store', 'https://apps.apple.com/us/app/shadowrocket/id932747118'],
      ['руководство сообщества (неофициальное)', 'https://github.com/LOWERTOP/Shadowrocket']] },
  amnezia: { side: 'c', label: 'AmneziaVPN', hint: 'приложение', acts: ['direct'],
    why: { block: 'В AmneziaVPN список только пускает сайты мимо VPN или только через VPN — блокировки нет.' },
    docs: [['AmneziaVPN: раздельное туннелирование', 'https://docs.amnezia.org/ru/documentation/instructions/vpn-split-tunneling']] },
  wg: { side: 'c', label: 'WireGuard / AmneziaWG', hint: 'файл .conf', acts: ['direct'],
    why: { block: 'WireGuard решает только, что пускать в туннель, — блокировать он не умеет.' },
    docs: [['WireGuard', 'https://www.wireguard.com/quickstart/'], ['AmneziaWG', 'https://docs.amnezia.org/documentation/amnezia-wg'],
      ['man wg-quick', 'https://git.zx2c4.com/wireguard-tools/about/src/man/wg-quick.8'],
      ['код wg-quick', 'https://github.com/WireGuard/wireguard-tools/blob/ba8556ce45c230906041a1a04450b7b638057917/src/wg-quick/linux.bash#L168-L180']] },
  '3xui': { side: 's', label: '3X-UI', hint: 'панель', acts: ['block'], why: { direct: SRV_WHY },
    docs: [['3X-UI на GitHub', 'https://github.com/MHSanaei/3x-ui'], ['маршрутизация Xray', 'https://xtls.github.io/ru/config/routing.html']] },
  'xray-s': { side: 's', label: 'Xray', hint: 'config.json', acts: ['block'], why: { direct: SRV_WHY },
    docs: [['Xray: маршрутизация', 'https://xtls.github.io/ru/config/routing.html']] },
  goinst: { side: 's', label: 'goInstaller', hint: 'готовится', acts: ['block'], why: { direct: SRV_WHY }, docs: [] },
};
// Apps whose rules can match by domains and/or by networks (the two checkboxes in step 3).
const DOMIP = ['xray', 'mihomo', '3xui', 'xray-s'];
const APP_SHORT = {
  xray: 'x', mihomo: 'm', happ: 'h', incy: 'i', hiddify: 'd', karing: 'k',
  shadowrocket: 'r', amnezia: 'a', wg: 'w', '3xui': '3', 'xray-s': 's', goinst: 'g',
};
const SHORT_APP = Object.fromEntries(Object.entries(APP_SHORT).map(([k, v]) => [v, k]));
const QUICK_PRESETS = [
  { code: 'fh', label: 'Happ · весь рунет' },
  { code: 'fi', label: 'INCY · весь рунет' },
  { code: 'fx', label: 'Xray · весь рунет' },
  { code: 'fm', label: 'mihomo · весь рунет' },
  { code: 'fw', label: 'WireGuard · весь рунет' },
  { code: '43', label: '3X-UI · закрыть ВК' },
];
const LEGACY_KEYS = ['lists', 'app', 'act', 'dom', 'ip', 'xray', 'wg', 'dns'];
// Club dog: the cat stickers (ch-*) link to the hosting partner, the dog-only sticker (fi-top) to the club.
const CLUB = 'https://boosty.to/anten-ka/purchase/3134076?ssource=DIRECT&share=subscription_link';
const HOST = 'https://my.adminvps.ru/aff.php?aff=27997';
const STICKERS = ['fi-top', 'ch-letaet', 'ch-tashchit', 'ch-sladka', 'ch-stabilna', 'ch-online', 'ch-tochna', 'ch-na_stile'];
const defaultState = () => ({ lists: ['yandex'], app: 'xray', act: 'direct', dom: true, ip: true, wg: 'compact', xray: 'ext', dns: 'cf' });
const st = defaultState();
// Время обновления на сервере — случайное, один раз на открытие страницы: чтобы не все
// серверы шли за файлами в одну минуту.
const CRON = { m: Math.floor(Math.random() * 60), h: 4 + Math.floor(Math.random() * 3) };
const LIST_KEYS = Object.keys(LISTS);
const APP_KEYS = Object.keys(APPS);
const SITE_RE = /^[a-z0-9@._*-]{1,80}$/;
const HOST_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/;
const PUBLIC_2LD = new Set(['com.ru', 'net.ru', 'org.ru', 'gov.ru', 'msk.ru', 'spb.ru', 'co.il', 'com.ua', 'com.tr', 'com.ge', 'com.am', 'co.uk', 'pp.ru', 'ac.ru', 'edu.ru']);
const CACHE_TTL = 5 * 60 * 1000;
const textCache = new Map();
let stats = null;
let statsDone = false;  // stats.json answered (or failed): only then the stats card is redrawn
let statsLoading = false;
let gen = 0;  // номер отрисовки: ответ от прежней не должен лечь в новую
let resEmpty = false, resBelow = false;  // for the phone bar «Правила готовы»
let incomingCode = null, loadedFromSearch = false;
let lookupIdx = null, lookupIdxPromise = null, lookupGen = 0, lookupTimer = 0;

const $ = (id) => document.getElementById(id);
const MQ = {
  phone: matchMedia('(max-width: 767.98px)'),
  laptop: matchMedia('(min-width: 1024px) and (max-width: 1199.98px)'),
  full: matchMedia('(min-width: 1436px)'),
  calm: matchMedia('(prefers-reduced-motion: reduce)'),
};
const isPhone = () => MQ.phone.matches;

async function fetchWithTimeout(url, ms = 15000) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const t = ctrl ? setTimeout(() => ctrl.abort(), ms) : 0;
  try {
    return await fetch(url, ctrl ? { cache: 'no-store', signal: ctrl.signal } : { cache: 'no-store' });
  } finally {
    clearTimeout(t);
  }
}
async function fetchData(rel, ms = 15000) {
  if (IS_LOCAL) {
    try {
      const r = await fetchWithTimeout('_local_aegis/' + rel, ms);
      if (r && r.ok) return r;
    } catch (e) { /* fall back to RAW */ }
  }
  return fetchWithTimeout(RAW + rel, ms);
}
function evictText(f) {
  textCache.delete(f);
}
function getText(f, fresh = false) {
  const now = Date.now();
  if (fresh) textCache.delete(f);
  const hit = textCache.get(f);
  if (hit && now - hit.ts < CACHE_TTL) return hit.promise;
  let entry;
  const promise = fetchData(f).then((r) => {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.text();
  }).catch((err) => {
    if (textCache.get(f) === entry) textCache.delete(f);
    throw err;
  });
  entry = { ts: now, promise };
  textCache.set(f, entry);
  return promise;
}
function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else e.setAttribute(k, v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== '' && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
const iconCls = (name, sm) => 'gm gm--' + name + (sm ? ' gm--sm' : '');
const icon = (name, sm) => el('i', { class: iconCls(name, sm), 'aria-hidden': 'true' });
function retryBtn(onClick) {
  const b = el('button', { class: 'ga-btn ga-btn--tertiary ga-btn--sm', type: 'button' }, icon('refresh', true), 'Повторить');
  b.addEventListener('click', onClick);
  return b;
}
function copyBtn(label, getValue, cls, opts = {}) {
  const sm = cls.includes('ga-btn--copy') || cls.includes('ga-btn--sm');
  const baseIcon = opts.icon || 'copy';
  const ic = icon(baseIcon, sm), t = el('span', {}, label);
  const b = el('button', { class: cls, type: 'button' }, ic, t);
  let timer = 0, busy = false;
  const show = (done, text) => { b.classList.toggle('is-done', done); ic.className = iconCls(done ? 'check' : baseIcon, sm); t.textContent = text; };
  b.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    clearTimeout(timer);
    let busyTimer = 0;
    let got = null, fetchErr = null;
    try {
      const res = getValue();
      if (res && typeof res.then === 'function') {
        busyTimer = setTimeout(() => b.setAttribute('aria-busy', 'true'), 120);
        const textPromise = res.then(
          (v) => { got = String(v); return got; },
          (err) => { fetchErr = err; throw err; }
        );
        textPromise.catch(() => {});
        if (typeof ClipboardItem === 'function' && navigator.clipboard && typeof navigator.clipboard.write === 'function') {
          const p = textPromise.then((s) => new Blob([s], { type: 'text/plain' }));
          p.catch(() => {});
          try {
            await navigator.clipboard.write([new ClipboardItem({ 'text/plain': p })]);
            if (got == null && !fetchErr) await textPromise;
            if (fetchErr) throw fetchErr;
            show(true, 'Скопировано');
          } catch (clipErr) {
            if (got == null && !fetchErr) {
              try { await textPromise; } catch (_) { /* fetchErr already recorded */ }
            }
            if (!fetchErr && got != null) {
              if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                await navigator.clipboard.writeText(got);
                show(true, 'Скопировано');
              } else {
                throw clipErr;
              }
            } else {
              throw fetchErr || clipErr;
            }
          }
        } else {
          await textPromise;
          if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') throw new Error('clipboard unavailable');
          await navigator.clipboard.writeText(got);
          show(true, 'Скопировано');
        }
      } else {
        got = String(res);
        if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') throw new Error('clipboard unavailable');
        await navigator.clipboard.writeText(got);
        show(true, 'Скопировано');
      }
    } catch (e) {
      if (fetchErr) show(false, 'Ошибка сети — повторите');
      else if (got != null && typeof opts.onFallback === 'function') { opts.onFallback(got); show(false, 'Показано ниже — скопируйте'); }
      else show(false, 'Не вышло — выделите и скопируйте');
    } finally {
      clearTimeout(busyTimer);
      b.removeAttribute('aria-busy');
      busy = false;
      timer = setTimeout(() => show(false, label), 2000);
    }
  });
  return b;
}
function code(text) {
  return el('div', { class: 'gx-code' }, el('code', {}, text), copyBtn('Копировать', () => text, 'ga-btn ga-btn--copy'));
}
function fmtBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return Math.round(bytes) + ' Б';
  if (bytes < 1048576) return Math.max(1, Math.round(bytes / 1024)) + ' КБ';
  return (bytes / 1048576).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' МБ';
}
// Скачивание: raw.githubusercontent.com — другой адрес, там атрибут download не работает, и
// вместо файла открывался текст. Поэтому файл берём fetch и отдаём как Blob; не вышло — ссылка.
function dl(file, label) {
  const name = file.split('/').pop();
  const sz = !label && stats && stats.files && stats.files[file] && Number.isFinite(stats.files[file].size) && stats.files[file].size >= 0
    ? ' (' + fmtBytes(stats.files[file].size) + ')' : '';
  const a = el('a', { class: 'ga-btn ga-btn--tertiary', href: PUB + file, download: name }, icon('download'), label || ('Скачать ' + name + sz));
  let busy = false;
  a.addEventListener('click', async (e) => {
    if ((e.button != null && e.button !== 0) || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (busy) return;
    busy = true;
    a.setAttribute('aria-busy', 'true');
    try {
      const r = await fetchData(file);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const u = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'application/octet-stream' }));
      const t = el('a', { href: u, download: name });
      document.body.append(t); t.click(); t.remove();
      setTimeout(() => URL.revokeObjectURL(u), 30000);
    } catch (err) {
      window.open(PUB + file, '_blank', 'noopener');
    } finally {
      a.removeAttribute('aria-busy');
      busy = false;
    }
  });
  return a;
}
const link = (text, href) => el('a', { href, target: '_blank', rel: 'noopener' }, text);
const linkBtn = (text, href) => el('a', { class: 'ga-btn ga-btn--link', href, target: '_blank', rel: 'noopener' }, text, icon('external', true));
const linksRow = (list) => el('div', { class: 'ae-links' }, list.map(([t, h]) => linkBtn(t, h)));
// go DS alert: tone success | warning | plain, b = bold lead (may be empty), rest = text and nodes.
function al(tone, ic, b, ...rest) {
  return el('div', { class: 'gx-al gx-al--' + tone },
    el('span', { class: 'gx-al__icon' }, icon(ic, true)),
    el('div', { class: 'gx-al__body' }, el('p', { class: 'gx-al__text' }, b ? el('b', {}, b) : null, b && rest.length ? ' ' : null, rest)));
}
function alBtns(tone, ic, b, btns, ...rest) {
  return el('div', { class: 'gx-al gx-al--' + tone },
    el('span', { class: 'gx-al__icon' }, icon(ic, true)),
    el('div', { class: 'gx-al__body' },
      el('p', { class: 'gx-al__text' }, b ? el('b', {}, b) : null, b && rest.length ? ' ' : null, rest),
      btns && btns.length ? el('div', { class: 'gx-al__btns' }, btns) : null));
}
const note = (...t) => al('plain', 'info', '', ...t);
function kvCopyBtn(k, v) {
  const ic = icon('copy', true);
  const b = el('button', { type: 'button', class: 'gx-kv__copy', 'aria-label': 'Копировать ' + k, title: 'Копировать' }, ic);
  let timer = 0;
  const show = (done) => {
    b.classList.toggle('is-done', done);
    ic.className = iconCls(done ? 'check' : 'copy', true);
    b.title = done ? 'Скопировано' : 'Копировать';
  };
  b.addEventListener('click', async () => {
    clearTimeout(timer);
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(String(v));
      show(true);
    } catch (e) {
      show(false);
    }
    timer = setTimeout(() => show(false), 2000);
  });
  return b;
}
const kv = (rows) => el('div', { class: 'gx-kv ae-kv' }, rows.map(([k, v, copyable]) => el('div', { class: 'gx-kv__row' },
  el('div', { class: 'gx-kv__k' }, k),
  el('div', { class: 'gx-kv__v gx-kv__v--mono gx-kv__v--wrap' }, el('span', { class: 'gx-kv__text' }, v)),
  el('div', { class: 'gx-kv__end' }, copyable ? kvCopyBtn(k, v) : null))));
// С какими подключениями (WireGuard, AmneziaWG) действуют правила — по документации и коду приложений,
// проверено на устройстве только INCY (iPhone, 12.11.2026). Текст и источники для каждой карточки.
const PROTO = {
  xray: ['По документации правила Xray действуют на все его подключения, включая WireGuard. AmneziaWG в Xray нет: файл AmneziaWG ' +
    'v2rayN и v2rayNG откроют как обычный WireGuard без маскировки — подключится ли он, мы не проверяли.',
    [['Xray: WireGuard', 'https://github.com/XTLS/Xray-docs-next/blob/44ed2e81cce3e0d134b901907aba75503abd82df/docs/en/config/outbounds/wireguard.md?plain=1#L3'],
      ['v2rayN', 'https://github.com/2dust/v2rayN/blob/e3457fa4b4776d380d3bac271e63eeb42847ebaa/v2rayN/ServiceLib/Handler/Fmt/WireguardFmt.cs#L103-L162'],
      ['v2rayNG', 'https://github.com/2dust/v2rayNG/blob/1fa257fab9f6eacd1b05b50b49834d5bbe5a6980/V2rayNG/app/src/main/java/com/v2ray/ang/fmt/WireguardFmt.kt#L48-L89']]],
  mihomo: ['В mihomo это такие же прокси, как VLESS, и правила действуют и на них (по документации; на устройстве ' +
    'не проверяли). AmneziaWG задаётся только в профиле YAML (amnezia-wg-option).',
    [['mihomo: WireGuard', 'https://wiki.metacubex.one/en/config/proxies/wg/'],
      ['код', 'https://github.com/MetaCubeX/mihomo/blob/0455d0d28c4526937380505153e65a843d8612e8/adapter/outbound/wireguard.go#L105-L143']]],
  happ: ['В документации Happ нет ни WireGuard, ни AmneziaWG, а на устройстве Happ мы не проверяли; в INCY такой же профиль ' +
    'с подключением AmneziaWG не действует.',
    [['Happ: протоколы', 'https://www.happ.su/main/faq/adding-configuration-subscription']]],
  incy: ['На iPhone с действием «Напрямую» профиль сработал с подключением VLESS и не сработал с AmneziaWG — для AmneziaWG берите ' +
    'карточки «AmneziaVPN» или «WireGuard / AmneziaWG». WireGuard, «Блокировать» и другие устройства мы не проверяли.',
    [['INCY: протоколы', 'https://github.com/INCY-DEV/incy-platforms/blob/cc03fd036deb272191bb3c23aacf67a6dbc1a092/README.md?plain=1#L72']]],
  hiddify: ['Hiddify запускает их в том же ядре sing-box, что и VLESS, поэтому правила должны действовать и для них — ' +
    'так по коду, на устройстве не проверяли.',
    [['код', 'https://github.com/hiddify/hiddify-core/blob/b32da5d975a3ffab6ed706173839b5d0ffc55c6c/v2/config/parser.go#L158-L206'],
      ['код', 'https://github.com/hiddify/hiddify-core/blob/b32da5d975a3ffab6ed706173839b5d0ffc55c6c/v2/config/builder.go#L234-L284']]],
  karing: ['По заметкам к выпускам Karing запускает их в своём ядре sing-box, поэтому правила должны действовать ' +
    'и для них — на устройстве не проверяли.',
    [['выпуск 2906', 'https://github.com/KaringX/karing/releases/tag/v1.2.26.2906'],
      ['выпуск 2916', 'https://github.com/KaringX/karing/releases/tag/v1.2.26.2916']]],
  shadowrocket: ['По истории версий Shadowrocket их умеет (какие версии AmneziaWG — неизвестно); действуют ли с ними ' +
    'правила, мы не проверяли.',
    [['история версий', 'https://apps.apple.com/us/app/shadowrocket/id932747118']]],
  amnezia: ['С WireGuard и AmneziaWG список действует, только если в конфигурации AllowedIPs = 0.0.0.0/0, ::/0; иначе приложение ' +
    'показывает «Раздельное туннелирование на сервере» и список не применяет (по коду приложения, на устройстве не проверяли).',
    [['документация', 'https://docs.amnezia.org/documentation/instructions/vpn-split-tunneling'],
      ['код', 'https://github.com/amnezia-vpn/amnezia-client/blob/864c1faab81166579a43a06fde9dbc9076b0be92/client/vpnConnection.cpp#L412-L458']]],
  wg: ['Строка AllowedIPs работает и с WireGuard, и с AmneziaWG. Конфигурацию AmneziaWG открывайте в приложении AmneziaWG: ' +
    'приложение WireGuard её не примет (iOS, macOS и Android — по коду).',
    [['AmneziaWG', 'https://docs.amnezia.org/documentation/amnezia-wg'],
      ['WireGuard для iOS и macOS', 'https://github.com/WireGuard/wireguard-apple/blob/2fec12a6e1f6e3460b6ee483aa00ad29cddadab1/Sources/Shared/Model/TunnelConfiguration%2BWgQuickConfig.swift#L74-L83'],
      ['для Android', 'https://github.com/WireGuard/wireguard-android/blob/e7b3a3c118836e112620b1302a8ba1873ad4daac/tunnel/src/main/java/com/wireguard/config/Interface.java#L98-L100']]],
};
const protoNote = (app) => {
  const p = PROTO[app];
  if (!p) return null;
  const refs = [];
  p[1].forEach(([t, u], i) => { if (i) refs.push(', '); refs.push(link(t, u)); });
  return note(el('b', {}, 'WireGuard и AmneziaWG.'), ' ', p[0], ' Источники: ', refs, '.');
};
const count = (f) => (stats && stats.files && stats.files[f] && Number.isFinite(Number(stats.files[f].count))) ? Number(stats.files[f].count) : null;
const n = (x) => (x == null || x === '' || !Number.isFinite(Number(x)) ? '—' : Number(x).toLocaleString('ru-RU'));
const sel = () => LIST_KEYS.filter((k) => st.lists.includes(k));
const combo = () => sel().join('_');
const joinRu = (a) => (a.length < 3 ? a.join(' и ') : a.slice(0, -1).join(', ') + ' и ' + a[a.length - 1]);
const plural = (x, one, few, many) => {
  const m10 = x % 10, m100 = x % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? few : many;
};

// ── Ultra-short bijective preset keys (#<0..f><app>[<mods>]), legacy hash fallback & Share QR ──
function encodePreset(state = st) {
  let mask = 0;
  LIST_KEYS.forEach((k, idx) => {
    if (state.lists.includes(k)) mask |= (1 << idx);
  });
  let mods = '';
  if (APPS[state.app].acts.length > 1 && state.act === 'block') mods += 'b';
  if (DOMIP.includes(state.app)) {
    if (state.dom && !state.ip) mods += 'd';
    else if (!state.dom && state.ip) mods += 'n';
    else if (!state.dom && !state.ip) mods += '0';
  }
  if (state.app === 'xray' && state.xray === 'inline') mods += 'i';
  else if (state.app === 'wg' && state.wg === 'full') mods += 'f';
  if (state.app !== 'goinst') {
    if (state.dns === 'gg') mods += 'g';
    else if (state.dns === 'off') mods += 'o';
  }
  return mask.toString(16) + APP_SHORT[state.app] + mods;
}
function decodeShortPreset(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.toLowerCase();
  if (STATIC_ANCHORS.has(s)) return null;
  const m = s.match(/^([0-9a-f])([xmhidkraw3sg])([bdn0ifgo]{0,4})$/);
  if (!m) return null;
  const mask = parseInt(m[1], 16);
  const app = SHORT_APP[m[2]];
  const mods = m[3];
  if (!app) return null;
  if (new Set(mods).size !== mods.length) return null;
  let domIpCount = 0;
  let modeCount = 0;
  let dnsCount = 0;
  for (const ch of mods) {
    if (ch === 'd' || ch === 'n' || ch === '0') domIpCount++;
    else if (ch === 'i' || ch === 'f') modeCount++;
    else if (ch === 'g' || ch === 'o') dnsCount++;
  }
  if (domIpCount > 1 || modeCount > 1 || dnsCount > 1) return null;
  const lists = LIST_KEYS.filter((_, idx) => (mask >> idx) & 1);
  const act = (mods.includes('b') && APPS[app].acts.includes('block')) ? 'block' : APPS[app].acts[0];
  const isDomIp = DOMIP.includes(app);
  const dom = isDomIp ? (mods.includes('d') ? true : (mods.includes('n') || mods.includes('0') ? false : true)) : true;
  const ip = isDomIp ? (mods.includes('n') ? true : (mods.includes('d') || mods.includes('0') ? false : true)) : true;
  const xray = (app === 'xray' && mods.includes('i')) ? 'inline' : 'ext';
  const wg = (app === 'wg' && mods.includes('f')) ? 'full' : 'compact';
  const dns = app === 'goinst' ? 'cf' : (mods.includes('g') ? 'gg' : mods.includes('o') ? 'off' : 'cf');
  return { lists, app, act, dom, ip, wg, xray, dns };
}
function parsePresetToken(raw) {
  const s = String(raw || '').trim().replace(/^[#?]/, '').trim();
  if (!s) return null;
  const short = decodeShortPreset(s);
  if (short) return short;
  if (!s.includes('=')) return null;
  const p = new URLSearchParams(s);
  if (p.has('p')) {
    const fromP = decodeShortPreset((p.get('p') || '').trim());
    if (fromP) return fromP;
  }
  if (!LEGACY_KEYS.some((k) => p.has(k))) return null;
  const next = defaultState();
  if (p.has('lists')) {
    const lv = p.get('lists').trim();
    if (lv === 'none') {
      next.lists = [];
    } else {
      const picked = [];
      for (const item of lv.split(',')) {
        if (LIST_KEYS.includes(item) && !picked.includes(item)) picked.push(item);
      }
      if (picked.length) next.lists = picked;
    }
  }
  if (p.has('app')) {
    const a = p.get('app');
    if (APP_KEYS.includes(a)) next.app = a;
  }
  const acts = APPS[next.app].acts;
  if (p.has('act') && acts.includes(p.get('act'))) next.act = p.get('act');
  else if (!acts.includes(next.act)) next.act = acts[0];
  if (p.has('dom')) {
    const d = p.get('dom');
    if (d === '0' || d === '1') next.dom = d === '1';
  }
  if (p.has('ip')) {
    const i = p.get('ip');
    if (i === '0' || i === '1') next.ip = i === '1';
  }
  if (p.has('xray')) {
    const x = p.get('xray');
    if (x === 'ext' || x === 'inline') next.xray = x;
  }
  if (p.has('wg')) {
    const w = p.get('wg');
    if (w === 'compact' || w === 'full') next.wg = w;
  }
  if (p.has('dns')) {
    const dn = p.get('dns');
    if (dn === 'cf' || dn === 'gg' || dn === 'off') next.dns = next.app === 'goinst' ? 'cf' : dn;
  }
  return next;
}
function isDefaultState() {
  return encodePreset() === '1x';
}
function buildHash(explicit = false) {
  return (!explicit && isDefaultState()) ? '' : encodePreset();
}
function getShareUrl() {
  const base = (location.origin && location.origin !== 'null')
    ? location.origin + (location.pathname || '/')
    : (location.href ? location.href.split(/[?#]/)[0] : (location.pathname || '/'));
  return base + '#' + encodePreset();
}
function syncHash(clearSearch = false) {
  try {
    if (typeof history === 'undefined' || typeof history.replaceState !== 'function' || typeof location === 'undefined') return;
    const h = buildHash(false);
    const base = (location.pathname || '') + (clearSearch ? '' : (location.search || ''));
    history.replaceState(null, '', h ? base + '#' + h : base);
  } catch (e) { /* history may be restricted */ }
}
function readHash(fromEvent = false) {
  const hash = (typeof location !== 'undefined' && location.hash) ? location.hash : '';
  if (!hash.replace(/^#/, '').trim()) {
    if (fromEvent) {
      Object.assign(st, defaultState());
      incomingCode = null;
      return true;
    }
  } else {
    const fromHash = parsePresetToken(hash);
    if (fromHash) {
      Object.assign(st, fromHash);
      incomingCode = fromEvent ? null : encodePreset();
      return true;
    }
  }
  if (!fromEvent) {
    const search = (typeof location !== 'undefined' && location.search) ? location.search : '';
    const fromSearch = parsePresetToken(search);
    if (fromSearch) {
      Object.assign(st, fromSearch);
      incomingCode = encodePreset();
      loadedFromSearch = true;
      return true;
    }
  }
  return false;
}
function scrollToEl(target, focusTarget) {
  if (!target) return;
  if (typeof window.scrollTo === 'function') {
    const top = Math.max(0, target.getBoundingClientRect().top + (window.scrollY || 0) - 12);
    window.scrollTo({ top, behavior: MQ.calm.matches ? 'auto' : 'smooth' });
  }
  const f = focusTarget === undefined ? target : focusTarget;
  if (f && typeof f.focus === 'function') {
    try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); }
  }
}
function buildPresets() {
  const box = $('presets');
  if (!box) return;
  box.replaceChildren(
    el('span', { class: 'ae-presets__l' }, 'Готовые пресеты:'),
    ...QUICK_PRESETS.map((p) => {
      const b = el('button', {
        type: 'button',
        class: 'gx-chip gx-chip--tag',
        'data-preset': p.code,
        'aria-pressed': 'false',
      }, p.label);
      b.addEventListener('click', () => {
        const next = decodeShortPreset(p.code);
        if (!next) return;
        const changed = encodePreset() !== p.code;
        const hadIncoming = incomingCode !== null;
        incomingCode = null;
        if (changed) {
          Object.assign(st, next);
          render();
        } else if (hadIncoming) {
          renderPresetBanner();
        }
        if (isPhone()) scrollToEl($('res'));
      });
      return b;
    }),
  );
}
function syncPresets() {
  const box = $('presets');
  if (!box) return;
  const cur = encodePreset();
  for (const b of box.querySelectorAll('[data-preset]')) {
    const on = b.dataset.preset === cur;
    b.setAttribute('aria-pressed', String(on));
    b.classList.toggle('gx-chip--accent', on);
  }
}
function renderPresetBanner() {
  const box = $('preset-in');
  if (!box) return;
  if (incomingCode === null || resEmpty) {
    box.hidden = true;
    box.replaceChildren();
    return;
  }
  const btn = el('button', { type: 'button', class: 'ga-btn ga-btn--ghost ga-btn--sm' }, 'Изменить фильтры');
  btn.addEventListener('click', () => {
    const firstList = $('lists') ? $('lists').querySelector('button') : null;
    scrollToEl($('s1'), firstList || $('s1'));
  });
  box.hidden = false;
  box.removeAttribute('hidden');
  box.replaceChildren(
    icon('ok', true),
    el('span', { class: 'ae-preset-in__t' }, 'Открыт готовый пресет'),
    el('span', { class: 'gx-chip gx-chip--accent gx-chip--mono' }, '#' + incomingCode),
    btn,
  );
}
function refreshShare() {
  const code = encodePreset();
  const url = getShareUrl();
  const app = APPS[st.app];
  if ($('share-code')) $('share-code').textContent = '#' + code;
  if ($('share-desc')) $('share-desc').textContent = app.label + (app.side === 's' ? ' на сервере' : '') + ' · ' + ($('res-sub') ? $('res-sub').textContent : '');
  if ($('share-url')) $('share-url').textContent = url;
  const qrBox = $('share-qr');
  if (qrBox) {
    let node;
    try {
      node = typeof qrcode === 'function' ? qrSvg(url, 'M', 'QR-код ссылки на пресет') : el('span', {}, 'QR недоступен');
    } catch (e) {
      node = el('span', {}, 'QR недоступен');
    }
    qrBox.replaceChildren(node);
  }
}
function openShare() {
  const back = $('share-back');
  if (!back) return;
  refreshShare();
  back.hidden = false;
  back.removeAttribute('hidden');
  const qrBtn = $('qr-btn');
  if (qrBtn) qrBtn.setAttribute('aria-expanded', 'true');
  const target = $('share-copy') || $('share-close') || $('share-sheet');
  if (target && typeof target.focus === 'function') target.focus();
}
function closeShare() {
  const back = $('share-back');
  if (!back || back.hidden) return;
  back.hidden = true;
  const qrBtn = $('qr-btn');
  if (qrBtn) {
    qrBtn.setAttribute('aria-expanded', 'false');
    if (typeof qrBtn.focus === 'function') qrBtn.focus();
  }
}
function buildShare() {
  const acts = $('res-acts');
  if (acts) {
    const shareBtn = copyBtn('Ссылка', getShareUrl, 'ga-btn ga-btn--tertiary ga-btn--sm', { icon: 'link' });
    shareBtn.id = 'share-btn';
    shareBtn.title = 'Скопировать короткую ссылку на пресет';
    const qrBtn = el('button', {
      type: 'button',
      class: 'ga-btn ga-btn--tertiary ga-btn--sm',
      id: 'qr-btn',
      'aria-haspopup': 'dialog',
      'aria-expanded': 'false',
      title: 'Показать QR-код пресета',
    }, icon('qr', true), 'QR');
    qrBtn.addEventListener('click', openShare);
    acts.replaceChildren(shareBtn, qrBtn);
  }
  const back = $('share-back');
  if (!back) return;
  const btnsBox = $('share-btns');
  if (btnsBox) {
    const copyLinkBtn = copyBtn('Копировать ссылку', getShareUrl, 'ga-btn ga-btn--primary');
    copyLinkBtn.id = 'share-copy';
    const dlQrBtn = el('button', { type: 'button', class: 'ga-btn ga-btn--tertiary', id: 'share-dl-qr' }, icon('download'), 'Скачать QR (.svg)');
    dlQrBtn.addEventListener('click', () => {
      try {
        if (typeof qrcode !== 'function' || typeof XMLSerializer !== 'function') return;
        const code = encodePreset();
        const svg = qrSvg(getShareUrl(), 'M', 'Aegis #' + code, '#ffffff', '#111114');
        let xml = new XMLSerializer().serializeToString(svg);
        if (!/\bxmlns=/.test(xml)) xml = xml.replace('<svg', '<svg xmlns="' + NS + '"');
        const blob = new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + xml], { type: 'image/svg+xml;charset=utf-8' });
        const u = URL.createObjectURL(blob);
        const a = el('a', { href: u, download: 'aegis-' + code + '.svg' });
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(u), 30000);
      } catch (e) { /* ignore download errors */ }
    });
    const shareBtns = [copyLinkBtn, dlQrBtn];
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      const nativeBtn = el('button', { type: 'button', class: 'ga-btn ga-btn--tertiary', id: 'share-native' }, icon('external'), 'Отправить…');
      nativeBtn.addEventListener('click', () => {
        navigator.share({
          title: ($('res-h') ? $('res-h').textContent : 'Правила') + ' — Aegis',
          text: $('share-desc') ? $('share-desc').textContent : '',
          url: getShareUrl(),
        }).catch(() => {});
      });
      shareBtns.push(nativeBtn);
    }
    btnsBox.replaceChildren(...shareBtns);
  }
  if ($('share-close')) $('share-close').addEventListener('click', closeShare);
  back.addEventListener('click', (e) => {
    if (e.target === back) closeShare();
  });
  document.addEventListener('keydown', (e) => {
    if (back.hidden) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeShare();
      return;
    }
    if (e.key === 'Tab') {
      const sheet = $('share-sheet');
      if (!sheet) return;
      const focusable = [...sheet.querySelectorAll('button, a[href], input, [tabindex]')].filter((node) => {
        if (node === sheet) return false;
        if (node.disabled || node.hidden || node.getAttribute('aria-disabled') === 'true') return false;
        if (node.hasAttribute('tabindex') && Number(node.getAttribute('tabindex')) < 0) return false;
        return !node.closest('[hidden]');
      });
      if (!focusable.length) {
        e.preventDefault();
        if (typeof sheet.focus === 'function') sheet.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || active === sheet || !sheet.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || !sheet.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    }
  });
}

// ── Step tiles: built once, render() only updates their state, so focus never jumps. ──────
function buildTiles() {
  $('lists').replaceChildren(...Object.entries(LISTS).map(([k, v]) => {
    const b = el('button', { type: 'button', class: 'ae-pick ae-pick--list', role: 'checkbox', 'data-k': k },
      el('span', { class: 'ae-pick__box', 'aria-hidden': 'true' }, icon('check', true)),
      el('span', { class: 'ae-pick__txt' }, el('span', { class: 'ae-pick__t' }, v), el('span', { class: 'ae-pick__h', hidden: '' })));
    b.addEventListener('click', () => {
      st.lists = st.lists.includes(k) ? st.lists.filter((x) => x !== k) : [...st.lists, k];
      render();
    });
    return b;
  }));
  for (const side of ['c', 's']) {
    $('apps-' + side).replaceChildren(...Object.entries(APPS).filter(([, v]) => v.side === side).map(([k, v]) => {
      const b = el('button', { type: 'button', class: 'ae-pick', role: 'radio', 'data-k': k },
        el('span', { class: 'ae-pick__t' }, v.label), el('span', { class: 'ae-pick__h' }, v.hint));
      b.addEventListener('click', () => chooseApp(k));
      return b;
    }));
  }
  $('action').replaceChildren(...Object.entries(ACTS).map(([k, v]) => {
    const b = el('button', { type: 'button', class: 'ae-pick', role: 'radio', 'data-k': k },
      el('span', { class: 'ae-pick__t' }, v.label), el('span', { class: 'ae-pick__h' }, v.hint));
    b.addEventListener('click', () => chooseAct(k));
    return b;
  }));
  radioKeys($('apps'), chooseApp);
  radioKeys($('action'), chooseAct);
}
function chooseApp(k) {
  if (st.app === k) return;
  st.app = k;
  if (!APPS[k].acts.includes(st.act)) st.act = APPS[k].acts[0];
  render();
}
function chooseAct(k) {
  if (!APPS[st.app].acts.includes(k) || st.act === k) return;
  st.act = k;
  render();
}
// Radio groups behave like native radios: arrows move and select, disabled tiles are skipped.
function radioKeys(group, choose) {
  group.addEventListener('keydown', (e) => {
    const all = [...group.querySelectorAll('[role="radio"]')];
    const i = all.indexOf(e.target);
    if (i < 0) return;
    const dir = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const ok = (b) => b.getAttribute('aria-disabled') !== 'true';
    let next = null;
    if (e.key === 'Home') next = all.find(ok);
    else if (e.key === 'End') next = [...all].reverse().find(ok);
    else if (dir) for (let s = 1; s <= all.length; s++) { const b = all[(i + dir * s + all.length * s) % all.length]; if (ok(b)) { next = b; break; } }
    if (!next || next === e.target) return;
    e.preventDefault();
    choose(next.dataset.k);
    next.focus();
  });
}

// ── Step 3 extras: checkboxes and segmented choices, also built once. ─────────────────────
const X = {};
function buildExtra() {
  const chk = (key, label, hint) => {
    const i = el('input', { type: 'checkbox' });
    i.addEventListener('change', () => { st[key] = i.checked; render(); });
    X[key] = i;
    return el('label', { class: 'gx-check' }, i, el('span', {}, label, el('small', {}, hint)));
  };
  const seg = (key, label, opts) => {
    const hint = el('span', { class: 'gx-hint', id: 'seg-' + key + '-h' });
    const btns = opts.map(([v, t]) => {
      const b = el('button', { type: 'button', 'data-v': v }, t);
      b.addEventListener('click', () => { if (st[key] === v) return; st[key] = v; render(); });
      return b;
    });
    X[key] = { btns, hint, opts };
    return el('div', { class: 'ae-segbox' }, el('span', { class: 'ae-seglabel', id: 'seg-' + key }, label),
      el('div', { class: 'gx-seg', role: 'group', 'aria-labelledby': 'seg-' + key, 'aria-describedby': 'seg-' + key + '-h' }, btns), hint);
  };
  X.domip = el('div', { class: 'ae-checks' }, chk('dom', 'По доменам', 'точнее, нужен sniffing'), chk('ip', 'По сетям', 'подключения по адресу'));
  X.xrayBox = seg('xray', 'Как подключить списки', [['ext', 'Файлы geo', 'ext:aegis-*.dat — файлы в каталоге ресурсов Xray'],
    ['inline', 'Правило целиком', 'если приложение не берёт свои .dat']]);
  X.wgBox = seg('wg', 'Вариант строки AllowedIPs', [['compact', 'Короткий', 'для телефона'], ['full', 'Полный', 'для компьютера и роутера']]);
  X.dnsBox = seg('dns', 'DNS-серверы', [
    ['cf', 'Cloudflare 1.1.1.1', ''],
    ['gg', 'Google 8.8.8.8', ''],
    ['off', 'Не менять', 'оставить текущие настройки DNS'],
  ]);
  $('extra').replaceChildren(X.domip, X.xrayBox, X.wgBox, X.dnsBox);
}

function render(opts = {}) {
  const sync = opts.sync !== false;
  const announce = opts.announce !== false;
  if (incomingCode !== null && encodePreset() !== incomingCode) incomingCode = null;
  const app = APPS[st.app];
  for (const b of $('lists').querySelectorAll('[data-k]')) b.setAttribute('aria-checked', String(st.lists.includes(b.dataset.k)));
  for (const b of $('apps').querySelectorAll('[data-k]')) {
    const on = b.dataset.k === st.app;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  }
  for (const b of $('action').querySelectorAll('[data-k]')) {
    const k = b.dataset.k, ok = app.acts.includes(k), on = st.act === k;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
    if (ok) { b.removeAttribute('aria-disabled'); b.removeAttribute('aria-describedby'); }
    else { b.setAttribute('aria-disabled', 'true'); b.setAttribute('aria-describedby', 'why-' + k); }
    b.querySelector('.ae-pick__h').textContent = ok ? ACTS[k].hint : 'недоступно';
  }
  const off = Object.keys(ACTS).filter((k) => !app.acts.includes(k));
  $('whys').hidden = !off.length;
  $('whys').replaceChildren(...off.map((k) => el('p', { class: 'ae-why', id: 'why-' + k }, icon('info', true),
    el('span', {}, el('b', {}, ACTS[k].label + ' недоступно.'), ' ', (app.why && app.why[k]) || ''))));

  const domip = DOMIP.includes(st.app);
  X.domip.hidden = !domip;
  X.xrayBox.hidden = st.app !== 'xray';
  X.wgBox.hidden = st.app !== 'wg';
  X.dnsBox.hidden = st.app === 'goinst';
  $('extra').hidden = st.app === 'goinst';
  X.dom.checked = st.dom;
  X.ip.checked = st.ip;
  for (const key of ['xray', 'wg']) {
    for (const b of X[key].btns) b.setAttribute('aria-pressed', String(b.dataset.v === st[key]));
    X[key].hint.textContent = X[key].opts.find((o) => o[0] === st[key])[2];
  }
  for (const b of X.dns.btns) b.setAttribute('aria-pressed', String(b.dataset.v === st.dns));
  X.dns.hint.textContent = st.dns === 'off'
    ? 'оставить текущие настройки DNS'
    : (hasSplitDns() && st.act === 'direct')
      ? 'списки → Яндекс 77.88.8.8, остальное → ' + DNS_PROVIDERS[st.dns].v4.join(' и ')
      : app.side === 's'
        ? 'исходящий DNS сервера → ' + DNS_PROVIDERS[st.dns].v4.join(' и ')
        : 'через VPN → ' + DNS_PROVIDERS[st.dns].v4.join(' и ');
  syncPresets();
  renderOut();
  renderFlow(null, null);
  renderPresetBanner();
  if ($('share-back') && !$('share-back').hidden) refreshShare();
  if (sync) syncHash();
  if (announce && $('sr-live')) $('sr-live').textContent = $('res-h').textContent + '. ' + $('res-sub').textContent;
  refreshLookup();
}

// One step = li.gx-step; parts go in a fixed order: text, links, kv, text2, buttons, note, code, node, note2.
function steps(...list) {
  return el('ol', { class: 'ae-steps' }, list.filter(Boolean).map((s, i) => el('li', { class: 'gx-step' },
    el('span', { class: 'gx-step__n' }, String(i + 1)),
    el('div', { class: 'gx-step__b' },
      el('p', {}, s.t),
      s.links ? linksRow(s.links) : null,
      s.kv ? kv(s.kv) : null,
      s.t2 ? el('p', {}, s.t2) : null,
      s.btns ? el('div', { class: 'ae-btns' }, s.btns) : null,
      s.note ? el('p', { class: 'ae-note' }, s.note) : null,
      s.code != null ? code(s.code) : null,
      s.node || null,
      s.note2 ? el('p', { class: 'ae-note' }, s.note2) : null))));
}

const happSuffix = () => (st.dns === 'gg' ? '-gg' : st.dns === 'off' ? '-nodns' : '');
const dnsInfo = () => (st.dns === 'off' ? null : DNS_PROVIDERS[st.dns]);
function xrayRules(outbound) {
  const r = [];
  if (st.dom) r.push({ type: 'field', domain: sel().map((t) => 'ext:aegis-site.dat:' + t), outboundTag: outbound });
  if (st.ip) r.push({ type: 'field', ip: sel().map((t) => 'ext:aegis-ip.dat:' + t), outboundTag: outbound });
  return r.map((o) => JSON.stringify(o)).join(',\n');
}
function xrayDnsJson(direct) {
  const d = dnsInfo();
  if (!d) return '';
  const servers = [];
  if (direct && st.dom && st.xray === 'ext') {
    servers.push({ address: RU_DNS[0], domains: sel().map((t) => 'ext:aegis-site.dat:' + t) });
  }
  servers.push(...d.v4);
  return JSON.stringify({ dns: { servers } }, null, 2);
}
function mihomoYaml(action) {
  const direct = action === 'DIRECT';
  const d = dnsInfo();
  const blocks = [];
  if (d) {
    const dnsLines = [
      'dns:',
      '  enable: true',
      '  nameserver:',
      ...d.v4.map((ip) => '    - ' + ip),
    ];
    if (direct && st.dom) {
      dnsLines.push('  nameserver-policy:');
      for (const t of sel()) {
        dnsLines.push("    'rule-set:aegis-" + t + "-domain': [" + RU_DNS.join(', ') + ']');
      }
    }
    blocks.push(dnsLines.join('\n'));
  }
  const prov = [], rules = [];
  for (const t of sel()) {
    for (const [kind, beh] of [['domain', 'domain'], ['ip', 'ipcidr']]) {
      if ((kind === 'domain' && !st.dom) || (kind === 'ip' && !st.ip)) continue;
      const name = 'aegis-' + t + '-' + kind;
      prov.push('  ' + name + ':\n    type: http\n    behavior: ' + beh + '\n    format: text\n    url: ' + PUB + 'mihomo/' + t + '-' + kind +
        '.txt\n    path: ./rule-set/' + name + '.txt\n    interval: 86400');
      rules.push('  - RULE-SET,' + name + ',' + action + (kind === 'ip' ? ',no-resolve' : ''));
    }
  }
  blocks.push('rule-providers:\n' + prov.join('\n'));
  blocks.push('rules:\n' + rules.join('\n') + '\n  # ...дальше ваши правила');
  return blocks.join('\n\n');
}
// Async parts go into a display:contents box, so they line up in the step like its other parts.
const asyncBox = () => el('div', { class: 'ae-contents' });
async function inlineXray(box, outbound, my, fresh = false) {
  const lists = sel(), useDom = st.dom, useIp = st.ip;
  const domFiles = useDom ? lists.map((t) => 'mihomo/' + t + '-domain.txt') : [];
  const ipFiles = useIp ? lists.map((t) => 'mihomo/' + t + '-ip.txt') : [];
  box.replaceChildren(el('p', { class: 'ae-loading' }, 'Собираю правило из свежих списков…'));
  try {
    const [domTexts, ipTexts] = await Promise.all([
      Promise.all(domFiles.map((f) => getText(f, fresh))),
      Promise.all(ipFiles.map((f) => getText(f, fresh))),
    ]);
    if (my !== gen) return;
    const dom = domTexts.flatMap((t) => t.split(/\r?\n/).filter(Boolean).map((d) => 'domain:' + d.replace(/^\+\./, '')));
    const ip = ipTexts.flatMap((t) => t.split(/\r?\n/).filter(Boolean));
    const r = [];
    if (dom.length) r.push(JSON.stringify({ type: 'field', domain: dom, outboundTag: outbound }));
    if (ip.length) r.push(JSON.stringify({ type: 'field', ip, outboundTag: outbound }));
    box.replaceChildren(code(r.join(',\n')),
      el('p', { class: 'ae-note' }, 'В правиле ' + n(dom.length) + ' доменов и ' + n(ip.length) + ' сетей. Оно не обновляется само — пересоберите раз в неделю-две.'));
  } catch (e) {
    if (my !== gen) return;
    const retry = retryBtn(() => {
      if (my !== gen) return;
      for (const f of [...domFiles, ...ipFiles]) evictText(f);
      inlineXray(box, outbound, my, true);
    });
    box.replaceChildren(alBtns('plain', 'info', '', [retry], 'Не удалось скачать списки. Повторите попытку или возьмите файлы geo.'));
  }
}

// QR — библиотекой qrcode-generator (vendor/, MIT) и своим SVG: только модули, без строк HTML.
// Paper and ink are hex inside the SVG: the QR stays dark on light even where the page's colour tokens
// (oklch, color-mix) are unknown. Default = go DS --qr-paper / --qr-ink as Chrome resolves them; club: white / purple.
const NS = 'http://www.w3.org/2000/svg';
function qrSvg(text, ecl, label, paper = '#cfdade', ink = '#111114') {
  const q = qrcode(0, ecl);
  q.addData(text, 'Byte');
  q.make();
  const m = q.getModuleCount(), pad = 4, size = m + pad * 2;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 ' + size + ' ' + size);
  svg.setAttribute('shape-rendering', 'crispEdges');
  if (label) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', label); } else svg.setAttribute('aria-hidden', 'true');
  const bg = document.createElementNS(NS, 'rect');
  bg.setAttribute('width', String(size)); bg.setAttribute('height', String(size)); bg.setAttribute('fill', paper);
  const d = [];
  for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) if (q.isDark(r, c)) d.push('M' + (c + pad) + ' ' + (r + pad) + 'h1v1h-1z');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', d.join(''));
  p.setAttribute('fill', ink);
  svg.append(bg, p);
  return svg;
}
function linkBlock(box, url, appName, ecl, my) {
  if (my !== gen) return;
  let qr = null;
  try { qr = typeof qrcode === 'function' ? qrSvg(url, ecl, 'QR-код ссылки') : null; } catch (e) { qr = null; }
  box.replaceChildren(
    el('div', { class: 'ae-link' },
      el('div', { class: 'ae-link__btns' },
        el('a', { class: 'ga-btn ga-btn--primary ga-btn--full', href: url }, icon('phone'), 'Открыть в ' + appName),
        copyBtn('Копировать ссылку', () => url, 'ga-btn ga-btn--tertiary ga-btn--full')),
      qr ? el('div', { class: 'ae-link__qr' }, el('div', { class: 'gx-qr' }, qr)) : null,
      el('p', { class: 'gx-hint ae-link__cap' }, qr ? 'На другом устройстве: отсканируйте камерой или сканером в ' + appName + '.'
        : 'QR не построился — откройте ссылку или скопируйте её.')),
    el('details', { class: 'ae-full' }, el('summary', {}, 'Ссылка целиком'), el('div', { class: 'gx-code' }, el('code', {}, url))));
}
async function happBlock(box, file, my, fresh = false) {
  box.replaceChildren(el('p', { class: 'ae-loading' }, 'Готовлю ссылку…'));
  try {
    const t = await getText(file, fresh);
    JSON.parse(t);
    let bin = '';
    for (const b of new TextEncoder().encode(t)) bin += String.fromCharCode(b);
    linkBlock(box, 'happ://routing/onadd/' + btoa(bin), 'Happ', 'L', my);
  } catch (e) {
    evictText(file);
    if (my !== gen) return;
    const retry = retryBtn(() => {
      if (my !== gen) return;
      evictText(file);
      happBlock(box, file, my, true);
    });
    box.replaceChildren(alBtns('plain', 'info', '', [retry], 'Не удалось скачать профиль.'));
  }
}
// «Откуда эти шаги» (what the steps rest on, with a chip if not checked on a device) and «Документация».
function srcFoot(src) {
  const d = APPS[st.app].docs;
  if (!src && !d.length) return null;
  return el('div', { class: 'ae-src' },
    src ? [el('div', { class: 'ae-src__h' }, el('span', { class: 'ae-src__t' }, 'Откуда эти шаги'),
      src.chip ? el('span', { class: 'gx-chip gx-chip--none' }, src.chip) : null),
    el('p', { class: 'ae-note' }, src.t), src.links ? linksRow(src.links) : null] : null,
    d.length ? [el('span', { class: 'ae-src__t ae-src__docs' }, 'Документация'), linksRow(d)] : null);
}
function updater(dir, svc, where) {
  return {
    install: {
      t: 'По SSH скачайте скрипт обновления и загрузите списки ' + where + ':',
      links: [['прочитать скрипт', 'https://github.com/anten-ka/aegis/blob/main/scripts/aegis-update.sh']],
      code: 'curl -fsSL -o /usr/local/bin/aegis-update ' + PUB + 'scripts/aegis-update.sh\nchmod 755 /usr/local/bin/aegis-update\naegis-update ' + dir + ' ' + svc,
    },
    cron: {
      t: 'Автообновление раз в сутки — добавьте строку в crontab -e:',
      code: CRON.m + ' ' + CRON.h + ' * * * /usr/local/bin/aegis-update ' + dir + ' ' + svc,
    },
    note: note('Скрипт сверяет SHA-256 и перезапускает ' + svc + ', только когда списки изменились (открытые подключения переподключаются). ' +
      'Код 1 («SHA-256 не совпал») сразу после публикации проходит на следующем запуске, когда обновится кеш GitHub. ' +
      'Время в cron выбрано случайно, чтобы серверы не шли за файлами одновременно.'),
  };
}
const ipNote = () => (st.ip
  ? note('Правило по сетям срабатывает на подключения по адресу. Клиенты VPN обычно передают имя сайта; чтобы сверять с сетями и их, ' +
    'поставьте в routing "domainStrategy": "IPIfNonMatch" — тогда Xray сам спрашивает DNS для имён, которых нет в правиле по доменам.')
  : null);
const REALITY_WARN = () => al('warning', 'warn', 'Reality:', 'не закрывайте эти сети файрволом сервера, если сервер маскируется под сайт из списка — иначе Reality перестанет работать.');
const REALITY = { chip: 'не проверено на сервере', t: 'Reality: маскировочный сайт (dest) Xray открывает сам, мимо правил маршрутизации, — правило выше его не трогает ' +
  '(по устройству Xray; на живом сервере мы это не проверяли). А вот закрывать эти сети файрволом сервера нельзя, если сервер маскируется под сайт из списка: ' +
  'тогда Reality перестанет работать у всех.' };

function renderOut() {
  const my = ++gen;
  const o = $('out');
  const app = APPS[st.app];
  const direct = st.act === 'direct';
  const d = dnsInfo();
  const names = joinRu(sel().map((t) => NOM[t]));
  const namesGen = joinRu(sel().map((t) => GEN[t]));
  const Names = names.charAt(0).toUpperCase() + names.slice(1);
  const dnsTag = st.app === 'goinst' ? '' : (d ? ' · DNS ' + d.label : ' · без смены DNS');
  $('res-h').textContent = 'Правила для ' + app.label + (app.side === 's' ? ' на сервере' : '');
  $('res-ic').className = iconCls(app.side === 's' ? 'server' : 'phone', true);
  $('res-sub').textContent = (sel().length ? Names : 'Списки не выбраны') + ' · ' + (direct ? 'напрямую, мимо VPN' : 'блокировать') + dnsTag;
  $('jump-sub').textContent = app.label + ' · ' + (sel().length ? Names : '—') + ' · ' + (direct ? 'напрямую' : 'блокировать');
  resEmpty = true;
  if (!st.lists.length) { o.replaceChildren(al('plain', 'info', 'Выберите хотя бы один список.')); updateJump(); return; }
  if (DOMIP.includes(st.app) && !st.dom && !st.ip) {
    o.replaceChildren(al('plain', 'info', 'Выберите доменами, сетями или и то и другое.')); updateJump(); return;
  }
  resEmpty = st.app === 'goinst';  // goInstaller has no rules yet («Готовится»): no «Правила готовы» bar
  const outcome = direct
    ? 'Сайты и подсети ' + namesGen + ' пойдут напрямую (мимо VPN), остальной интернет — через VPN.'
    : 'Сайты и подсети ' + namesGen + ' не откроются на этом устройстве вовсе — ни через VPN, ни мимо.';
  const ok = (t) => al('success', 'check', t);
  const srs = (t) => [PUB + 'sing-box/geosite-aegis-' + t + '.srs', PUB + 'sing-box/geoip-aegis-' + t + '.srs'];
  // В профиле по строке на список — люди принимают это за «мало доменов».
  const etc = sel().length > 1 ? ' и т. п.' : '';
  const CATS = 'В профиле — по строке на список в доменах (geosite:' + sel()[0] + etc + ') и в адресах (geoip:' + sel()[0] + etc +
    '): это не отдельные домены, а категории из наших файлов, в каждой — все домены или сети списка.';
  const replaceWarn = (what) => al('warning', 'warn', 'Импорт заменит ' + what + '.', 'Прежний профиль можно вернуть в списке профилей приложения.');
  const profileDnsNote = d
    ? (direct
      ? 'DNS уже в профиле: Яндекс ' + RU_DNS[0] + ' для выбранных списков и ' + d.label + ' ' + d.v4[0] + ' для остального трафика.'
      : 'DNS уже в профиле: ' + d.label + ' ' + d.v4[0] + ' через VPN.')
    : 'Текущие настройки DNS приложения не меняются.';
  const warns = [], notes = [], more = [];
  let list = null, src = null;

  switch (st.app) {
    case 'xray': {
      const ob = direct ? 'direct' : 'block';
      const xraySplit = direct && hasSplitDns();
      const dnsStep = d ? {
        t: 'Укажите DNS в настройках приложения (или добавьте блок "dns" в config.json):',
        kv: xraySplit
          ? [['Прямой DNS', RU_DNS[0], true], ['Удалённый DNS (VPN)', d.v4.join(', '), true]]
          : [['Удалённый DNS (VPN)', d.v4.join(', '), true]],
        node: el('details', { class: 'ae-full' },
          el('summary', {}, 'Блок "dns" для config.json'),
          code(xrayDnsJson(direct)),
          (xraySplit && st.xray === 'inline')
            ? el('p', { class: 'ae-note' }, 'Раздельный DNS по доменам через ext:aegis-site.dat:* работает с файлами geo; в режиме «Правило целиком» укажите прямой DNS (77.88.8.8) в настройках приложения.')
            : null),
      } : null;
      if (st.xray === 'ext') {
        const urlRows = [];
        if (st.ip) urlRows.push(['aegis-ip.dat', PUB + 'xray/aegis-ip.dat', true]);
        if (st.dom) urlRows.push(['aegis-site.dat', PUB + 'xray/aegis-site.dat', true]);
        list = steps(
          { t: 'Скачайте файлы в папку ресурсов Xray (v2rayN — bin; v2rayNG — «Файлы ресурсов» → «Добавить URL»):',
            btns: [st.ip ? dl('xray/aegis-ip.dat') : null, st.dom ? dl('xray/aegis-site.dat') : null],
            node: el('details', { class: 'ae-full' }, el('summary', {}, 'Ссылки на файлы (для v2rayNG)'), kv(urlRows)) },
          { t: 'Добавьте правило ' + (direct ? 'с выходом direct' : 'с выходом block (blackhole)') + ' выше правила «всё в прокси»:',
            code: xrayRules(ob),
            note2: 'Обновляйте файлы раз в 1–2 недели (в v2rayNG — «Загрузить файлы»): списки пересобираются ежедневно.' },
          dnsStep,
        );
      } else {
        const box = asyncBox();
        list = steps(
          { t: 'Вставьте правило в маршрутизацию выше правила «всё в прокси»' + (direct ? ':' : ' (выход-заглушка — block):'), node: box },
          dnsStep,
        );
        inlineXray(box, ob, my);
      }
      notes.push(ok(outcome));
      if (st.ip) more.push(note('Правило по сетям ловит подключения по имени, только если domainStrategy — IPOnDemand или IPIfNonMatch ' +
        '(при AsIs — только подключения по IP). Если выше стоит безусловное правило «всё в прокси», нужен IPOnDemand.'));
      src = { chip: 'не проверено на устройстве', t: 'Правило и каталог ресурсов — по документации Xray, тег block в v2rayN — по его вики. Где каталог ресурсов ' +
        'в v2rayN и v2rayNG и тег block в v2rayNG — по их коду; на устройстве мы это не проверяли.',
        links: [['код v2rayN', SRC.v2rayNBin], ['код v2rayNG', SRC.v2rayNGAsset], ['тег в v2rayNG', SRC.v2rayNGTag]] };
      break;
    }
    case 'mihomo': {
      const act = direct ? 'DIRECT' : 'REJECT';
      list = steps(
        { t: 'Добавьте в конфигурацию (если разделы уже есть — допишите внутрь):', code: mihomoYaml(act) },
        { t: 'Поставьте строки RULE-SET выше общего правила «всё в VPN». Списки обновятся сами раз в сутки.' },
      );
      notes.push(ok(outcome));
      if (st.ip) more.push(note('С no-resolve правило по сетям ловит только подключения по адресу, имена ловит правило по доменам. ' +
        'Уберите no-resolve, если mihomo должен сверять с сетями и адреса имён (ценой DNS-запроса).'));
      break;
    }
    case 'happ': {
      const box = asyncBox();
      warns.push(replaceWarn('активную маршрутизацию Happ'));
      list = steps(
        { t: 'Откройте ссылку на устройстве с Happ или отсканируйте QR:', node: box },
        { t: 'Happ скачает списки и включит профиль Aegis. ' + profileDnsNote },
      );
      notes.push(ok(outcome));
      more.push(note(CATS), note('О частоте обновления файлов две страницы документации Happ пишут по-разному: ' +
        'английская — не чаще раза в неделю, русская — по дате LastUpdated (у нас она меняется вместе со списками). ' +
        'Чтобы взять свежие раньше, откройте ссылку снова.'));
      src = { chip: 'не проверено на устройстве', t: 'Профиль собран по документации Happ. Что Happ принимает свои теги в чужих geo-файлах (geosite:' + sel()[0] +
        '), подтверждено только опытом сообщества — на устройстве мы это не проверяли.' };
      happBlock(box, 'happ/' + combo() + '-' + st.act + happSuffix() + '.json', my);
      break;
    }
    case 'incy': {
      const box = asyncBox();
      warns.push(replaceWarn('активную маршрутизацию INCY'));
      list = steps(
        { t: 'Откройте ссылку на устройстве с INCY или отсканируйте QR:', node: box },
        { t: 'INCY сам проверяет и обновляет профиль раз в 24 часа. ' + profileDnsNote },
      );
      notes.push(ok(outcome));
      more.push(note(CATS));
      // «Напрямую» was checked on an iPhone; «Блокировать» was not.
      src = { chip: direct ? null : 'не проверено на устройстве', t: 'Ссылка и профиль — по документации INCY. Проверено на iPhone 12.11.2026, действие «Напрямую»: ' +
        'yandex.ru/internet с подключением VLESS показал домашний адрес, с AmneziaWG — адрес VPN-сервера. «Блокировать» на устройстве не проверяли.' };
      linkBlock(box, 'incy://autorouting/onadd/' + PUB + 'happ/' + combo() + '-' + st.act + happSuffix() + '.json', 'INCY', 'M', my);
      break;
    }
    case 'hiddify':
      list = steps(
        { t: 'В Hiddify 5.2.0+ откройте Настройки → Маршрутизация (Routing) и добавьте правило.' },
        { t: 'Выберите выход ' + (direct ? 'Direct' : 'Block') + ' и вставьте ссылки в Rule-set:', code: sel().flatMap(srs).join('\n') },
        { t: 'Поставьте правило выше остальных — Hiddify обновляет списки сам (раз в 5 дней).' },
        d ? {
          t: 'Настройки → DNS: укажите ' + d.label + ' (' + d.v4[0] + ') для VPN' + (direct ? ' и Яндекс DNS для прямого маршрута:' : ':'),
          kv: direct
            ? [['Удалённый DNS (VPN)', d.doh, true], ['Прямой DNS (списки)', RU_DNS[0], true]]
            : [['Удалённый DNS (VPN)', d.doh, true]],
        } : null,
      );
      notes.push(ok(outcome));
      src = { chip: 'не проверено на устройстве', t: 'Отдельной страницы о правилах у Hiddify нет: шаги — по коду приложения и истории версий. На устройстве мы это не проверяли.' };
      break;
    case 'karing':
      list = steps(
        { t: 'Настройки → Diversion → Diversion rules → Edit → Custom diversion group → «+», имя — Aegis.' },
        { t: 'Откройте группу Aegis и вставьте ссылки в поле Rule Set:', code: sel().flatMap(srs).join('\n') },
        { t: 'Выберите для Aegis действие ' + (direct ? 'Direct (напрямую)' : 'Block (блокировать)') + ' и переподключитесь (обновляется раз в 24 часа).' },
        d ? {
          t: 'Настройки → DNS: укажите ' + d.label + ' (' + d.v4[0] + ') для VPN' + (direct ? ' и Яндекс DNS для прямого маршрута:' : ':'),
          kv: direct
            ? [['Удалённый DNS (VPN)', d.doh, true], ['Прямой DNS (списки)', RU_DNS[0], true]]
            : [['Удалённый DNS (VPN)', d.doh, true]],
        } : null,
      );
      notes.push(ok(outcome));
      src = { chip: 'не проверено на устройстве', t: 'Путь, поле Rule Set (ссылка кончается именем файла .srs) и действия Direct и Block — по документации Karing. ' +
        'По коду Karing, не проверено: несколько ссылок — по одной в строке, правила обновляются по умолчанию раз в 24 часа. ' +
        'Где группа стоит среди других правил, документация не говорит; на устройстве мы это не проверяли.',
        links: [['код: ссылки по строкам', SRC.karingLines], ['код: раз в 24 часа', SRC.karingDay]] };
      break;
    case 'shadowrocket': {
      const pol = direct ? 'DIRECT' : 'REJECT';
      warns.push(al('plain', 'info', 'По руководству сообщества:', 'официальной документации нет, на iPhone не проверяли.'));
      list = steps(
        { t: 'Конфигурация → ⓘ → Правило → «+» → RULE-SET, политика ' + pol + ', URL (для каждого списка):',
          code: sel().map((t) => PUB + 'shadowrocket/' + t + '.list').join('\n') },
        { t: 'Или допишите в раздел [Rule] выше FINAL:', code: sel().map((t) => 'RULE-SET,' + PUB + 'shadowrocket/' + t + '.list,' + pol).join('\n') },
        d ? { t: 'В разделе [General] конфигурации укажите DNS (' + d.label + '):', code: 'dns-server = ' + d.v4.join(', ') } : null,
      );
      notes.push(ok(outcome));
      break;
    }
    case 'amnezia':
      list = steps(
        { t: 'Скачайте список:', btns: sel().map((t) => dl('amnezia/' + t + '.json')) },
        { t: 'Откройте раздельное туннелирование сайтов → «Адреса из списка не должны открываться через VPN» и импортируйте файл' +
          (sel().length > 1 ? 'ы (меню ⋮).' : ' (меню ⋮).') },
        d ? {
          t: 'В настройках DNS приложения укажите ' + d.label + ':',
          kv: [['Основной DNS', d.v4[0], true], ['Альтернативный DNS', d.v4[1], true]],
        } : null,
        { t: 'Обновляйте файл вручную раз в 1–2 недели (в списке только адреса IPv4).' },
      );
      notes.push(ok(outcome));
      break;
    case 'wg': {
      const f = 'wireguard/' + combo() + '-allowedips-' + st.wg + '.txt';
      const c = count(f);
      const fb = el('div', { class: 'ae-wg-fb', hidden: '' });
      list = steps(
        { t: 'Откройте файл .conf и найдите строку AllowedIPs в разделе [Peer].' },
        { t: 'Замените её строкой из файла' + (c ? ' (записей: ' + n(c) + ')' : '') + ' и переподключитесь (подходит и для AmneziaWG):',
          btns: [dl(f), copyBtn('Копировать строку', () => getText(f), 'ga-btn ga-btn--primary', {
            onFallback: (val) => { fb.hidden = false; fb.removeAttribute('hidden'); fb.replaceChildren(code(val)); },
          })],
          node: fb },
        d ? { t: 'В разделе [Interface] укажите DNS (' + d.label + '):', code: 'DNS = ' + d.v4.join(', ') } : null,
        { t: 'Linux (wg-quick) и роутер: добавьте в [Interface] маршрут до VPN-сервера мимо туннеля (шлюз и интерфейс — из ip route show default):',
          code: 'PostUp = ip route add <адрес сервера>/32 via <шлюз> dev <сетевая карта>\nPostDown = ip route del <адрес сервера>/32' },
      );
      notes.push(ok(outcome));
      more.push(al('plain', 'info', 'У WireGuard нет правил «не пускать»:', 'строка — это «весь интернет, кроме ' + namesGen + ' и домашней сети». ' +
        (st.wg === 'full' ? 'Полный вариант — до десятков тысяч записей, на телефоне может тормозить.'
          : 'Короткий вариант не трогает адреса сервисов в облаках — только их собственные сети.')),
      note('На Linux wg-quick направляет в туннель каждую подсеть из AllowedIPs, включая адрес самого VPN-сервера — без PostUp соединение не поднимется. ' +
        'На роутере добавьте такой же статический маршрут его средствами. Прошивки роутеров, Windows и мобильные приложения мы не проверяли.'));
      break;
    }
    case '3xui': {
      const u = updater('/usr/local/x-ui/bin', 'x-ui', 'в папку Xray панели');
      const rows = [];
      if (st.dom) rows.push(['Домены', sel().map((t) => 'ext:aegis-site.dat:' + t).join(','), true]);
      if (st.ip) rows.push(['IP', sel().map((t) => 'ext:aegis-ip.dat:' + t).join(','), true]);
      rows.push(['Исходящее (Outbound Tag)', 'blocked', true]);
      warns.push(REALITY_WARN());
      list = steps(
        u.install,
        { t: 'Откройте Настройки Xray → Правила маршрутизации и добавьте правило выше остальных:', kv: rows,
          t2: 'Сохраните и перезапустите Xray.', note: 'То же в routing.rules шаблона:', code: xrayRules('blocked') },
        st.dom ? { t: 'Включите Sniffing (http, tls, quic) во входящих подключениях — без него правило по доменам не сработает.' } : null,
        d ? { t: 'В разделе dns шаблона Xray укажите исходящий DNS сервера (' + d.label + '):', code: '{ "servers": ' + JSON.stringify(d.v4) + ' }' } : null,
        u.cron,
      );
      notes.push(ok('Клиенты VPN не откроют ' + names + ' через этот сервер.'));
      more.push(ipNote(), u.note);
      src = REALITY;
      break;
    }
    case 'xray-s': {
      const u = updater('/usr/local/share/xray', 'xray', 'в каталог ресурсов Xray (обычно /usr/local/share/xray)');
      warns.push(REALITY_WARN());
      list = steps(
        u.install,
        { t: 'Добавьте выход-заглушку в outbounds (если ещё нет):', code: '{ "protocol": "blackhole", "tag": "blocked" }' },
        { t: 'Добавьте правило в начало routing.rules:', code: xrayRules('blocked') },
        st.dom ? { t: 'Включите Sniffing во входящих: "sniffing": { "enabled": true, "destOverride": ["http", "tls", "quic"] }.' } : null,
        d ? { t: 'В разделе dns config.json укажите исходящий DNS сервера (' + d.label + '):', code: '{ "servers": ' + JSON.stringify(d.v4) + ' }' } : null,
        u.cron,
      );
      notes.push(ok('Клиенты VPN не откроют ' + names + ' через этот сервер.'));
      more.push(ipNote(), u.note);
      src = REALITY;
      break;
    }
    case 'goinst':
      notes.push(note('Готовится: в меню goInstaller → «Защита» появятся переключатели для списков Aegis («Яндекс», «Другие сервисы рунета», «ВК», «RoscomVPN (рунет и банки)»). ' +
        'Пока можно настроить Xray или 3X-UI на сервере — выберите их выше.'));
      break;
  }
  more.push(protoNote(st.app), srcFoot(src));
  const moreItems = more.filter(Boolean);
  const moreBox = moreItems.length
    ? el('details', { class: 'ae-more' },
      el('summary', {}, 'Подробности, ограничения и источники'),
      el('div', { class: 'ae-more__body' }, moreItems))
    : null;
  o.replaceChildren(...warns, ...[list, ...notes, moreBox].filter(Boolean));
  updateJump();
}

// ── Kaskad-style live Traffic & DNS Flow Diagram (#flow) ───────────────────────────────
function svgEl(tag, attrs, ...kids) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    e.setAttribute(k, String(v));
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== '' && k !== false) e.append(k);
  return e;
}
function describeBranchDns(branch) {
  const app = APPS[st.app];
  if (branch === 'match') {
    if (st.act === 'block') {
      return app.side === 's' ? 'Сброс на сервере (blackhole)' : 'DNS не уходит (блок)';
    }
    if (st.dns === 'off') return 'DNS: настройки приложения';
    if (hasSplitDns()) return 'DNS: Яндекс ' + RU_DNS[0];
    return 'DNS: ' + DNS_PROVIDERS[st.dns].v4[0] + ' (туннель)';
  }
  if (st.dns === 'off') return 'DNS: настройки ' + (app.side === 's' ? 'сервера' : 'приложения');
  return 'DNS: ' + DNS_PROVIDERS[st.dns].label + ' ' + DNS_PROVIDERS[st.dns].v4[0];
}
function flowNode(cls, icoName, eyebrow, name, sub, dnsText) {
  return el('div', { class: cls },
    el('div', { class: 'ae-nd__head' },
      el('span', { class: 'ae-nd__ico' }, icon(icoName, true)),
      el('div', { class: 'ae-nd__txt' },
        el('span', { class: 'ae-nd__eb' }, eyebrow),
        el('span', { class: 'ae-nd__name' }, name),
        sub ? el('span', { class: 'ae-nd__sub' }, sub) : null)),
    dnsText ? el('div', { class: 'ae-nd__dns' }, dnsText) : null);
}
function renderFlow(activeBranch = null, queryLabel = null) {
  const box = $('flow');
  if (!box) return;
  if (resEmpty) {
    box.hidden = true;
    box.replaceChildren();
    return;
  }
  const app = APPS[st.app];
  const direct = st.act === 'direct';
  const names = joinRu(sel().map((t) => NOM[t]));
  const Names = names.charAt(0).toUpperCase() + names.slice(1);
  const matchModeSuffix = DOMIP.includes(st.app)
    ? (st.dom && st.ip ? ' · домены и IP' : st.dom ? ' · только домены' : ' · только IP')
    : '';
  const leftTone = direct ? 'direct' : 'block';
  const leftCls = 'ae-nd ae-nd--' + leftTone + (activeBranch === 'match' ? ' is-active' : activeBranch === 'rest' ? ' is-dim' : '');
  const rightCls = 'ae-nd ae-nd--vpn' + (activeBranch === 'rest' ? ' is-active' : activeBranch === 'match' ? ' is-dim' : '');
  const leftEdgeCls = 'ae-edge ae-edge--' + leftTone + (activeBranch === 'rest' ? ' is-dim' : '');
  const rightEdgeCls = 'ae-edge ae-edge--vpn' + (activeBranch === 'match' ? ' is-dim' : '');
  const dLeft = 'M 180 0 C 180 22, 90 20, 90 44';
  const dRight = 'M 180 0 C 180 22, 270 20, 270 44';
  const svg = svgEl('svg', {
    class: 'ae-flow__svg',
    viewBox: '0 0 360 44',
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
  },
    svgEl('g', { class: leftEdgeCls },
      svgEl('path', { class: 'ae-edge__base', d: dLeft, 'vector-effect': 'non-scaling-stroke' }),
      svgEl('path', { class: 'ae-edge__dots', d: dLeft, 'vector-effect': 'non-scaling-stroke' })),
    svgEl('g', { class: rightEdgeCls },
      svgEl('path', { class: 'ae-edge__base', d: dRight, 'vector-effect': 'non-scaling-stroke' }),
      svgEl('path', { class: 'ae-edge__dots', d: dRight, 'vector-effect': 'non-scaling-stroke' })));

  box.hidden = false;
  box.removeAttribute('hidden');
  box.replaceChildren(
    el('div', { class: 'ae-flow__h' },
      el('span', { class: 'ae-flow__t' }, 'Схема маршрута и DNS'),
      el('span', { class: 'gx-hint' }, queryLabel ? 'проверка: ' + queryLabel : 'как пойдёт трафик при этих настройках')),
    el('div', { class: 'ae-flow__stage' },
      flowNode(
        'ae-nd ae-nd--filter',
        app.side === 's' ? 'server' : 'shield',
        app.side === 's' ? 'ФИЛЬТР НА VPN-СЕРВЕРЕ' : 'ФИЛЬТР НА УСТРОЙСТВЕ',
        (queryLabel ? queryLabel + ' → ' : '') + app.label,
        'Списки: ' + Names + matchModeSuffix,
        null,
      ),
      svg,
      el('div', { class: 'ae-flow__cols' },
        flowNode(
          leftCls,
          direct ? 'ok' : 'error',
          'В ВЫБРАННЫХ СПИСКАХ',
          direct ? 'Напрямую' : (app.side === 's' ? 'Блок на сервере' : 'Заблокировано'),
          direct ? 'мимо VPN · ваш IP' : 'соединение сбрасывается',
          describeBranchDns('match'),
        ),
        flowNode(
          rightCls,
          'globe',
          'ОСТАЛЬНОЙ ИНТЕРНЕТ',
          app.side === 's' ? 'В интернет' : 'Через VPN',
          app.side === 's' ? 'выход с VPN-сервера' : 'через VPN-сервер',
          describeBranchDns('rest'),
        ),
      ),
    ),
  );
}

// ── «Что в списках» and the header chips ───────────────────────────────────────────────
const chip = (ic, ...kids) => el('span', { class: 'gx-chip gx-chip--tag' }, icon(ic, true), el('span', {}, kids));
function renderStats() {
  const meta = $('meta');
  const box = $('stats');
  if (!stats) {
    const retryChip = el('button', { type: 'button', class: 'gx-chip gx-chip--tag' }, icon('refresh', true), el('span', {}, 'Повторить'));
    retryChip.addEventListener('click', loadStats);
    meta.replaceChildren(chip('info', 'Сведения о списках не загрузились — файлы при этом доступны.'), retryChip);
    box.replaceChildren(alBtns('plain', 'info', '', [retryBtn(loadStats)], 'Не удалось загрузить сведения о списках.'));
    return;
  }
  const chips = [];
  if (Number.isFinite(stats.generated) && stats.generated > 0) {
    const d = new Date(stats.generated * 1000);
    if (!Number.isNaN(d.getTime())) {
      chips.push(chip('clock', 'Обновлено ', el('b', {}, d.toLocaleString('ru-RU', { dateStyle: 'long', timeStyle: 'short' }))));
      if (Date.now() / 1000 - stats.generated > 3 * 86400) {
        chips.push(el('span', { class: 'gx-chip gx-chip--warning' }, el('span', {}, 'Сборка старше 3 дней')));
      }
    }
  }
  chips.push(chip('refresh', 'Обновляется ', el('b', {}, 'раз в сутки')));
  meta.replaceChildren(...chips);
  const rows = Object.values((stats.lists && typeof stats.lists === 'object') ? stats.lists : {}).filter((v) => v && typeof v === 'object');
  if (isPhone()) {
    box.replaceChildren(el('div', { class: 'ae-rows' }, rows.map((v) => el('div', {}, el('b', {}, v.title || ''),
      el('span', {}, 'IPv4 ' + n(v.v4) + ' · IPv6 ' + n(v.v6) + ' · доменов ' + n(v.domains)),
      el('span', {}, 'своих сетей целиком ' + n(v.whole) + ' · адресов точечно ' + n(v.point))))));
    return;
  }
  const heads = ['', 'Своих сетей целиком', 'Адресов точечно', 'Строк IPv4', 'Строк IPv6', 'Доменов'];
  box.replaceChildren(el('table', { class: 'ae-tbl' },
    el('thead', {}, el('tr', {}, heads.map((h) => el('th', { scope: 'col' }, h)))),
    el('tbody', {}, rows.map((v) => el('tr', {}, el('th', { scope: 'row' }, v.title || ''),
      [v.whole, v.point, v.v4, v.v6, v.domains].map((c) => el('td', {}, n(c))))))));
}
// Сайты «ВК», которые не порталы VK, — из stats.json (lists.vk.outside), плюс источник «RoscomVPN (рунет и банки)».
function renderListsNote() {
  const out = stats && stats.lists && stats.lists.vk && stats.lists.vk.outside;
  if (!Array.isArray(out)) return;
  const names = out.filter((x) => typeof x === 'string' && SITE_RE.test(x));
  $('lists-note').hidden = false;
  $('lists-note').removeAttribute('hidden');
  const parts = [];
  if (names.length) parts.push('В «ВК» есть не только порталы VK (' + joinRu(names) + '). ');
  parts.push(
    '«RoscomVPN (рунет и банки)» собран из ',
    link('roscomvpn-geosite', 'https://github.com/hydraponique/roscomvpn-geosite'),
    ' (MIT) без сайтов проверки IP и общих зон, подсети проверены через RIPEstat.',
  );
  $('lists-note-t').replaceChildren(...parts);
}
// Подписи с числами у списков — без пересоздания плиток, чтобы не трогать фокус.
function refreshCounts() {
  for (const b of $('lists').querySelectorAll('[data-k]')) {
    const sl = stats && stats.lists && stats.lists[b.dataset.k];
    if (!sl) continue;
    const h = b.querySelector('.ae-pick__h');
    const tot = sl.v4 != null && sl.v6 != null && Number.isFinite(Number(sl.v4)) && Number.isFinite(Number(sl.v6))
      ? Number(sl.v4) + Number(sl.v6) : null;
    const domN = sl.domains != null && Number.isFinite(Number(sl.domains)) ? Number(sl.domains) : null;
    h.replaceChildren(el('span', {}, n(tot) + ' сетей и адресов'),
      el('span', {}, n(domN) + ' ' + (domN == null ? 'доменов' : plural(domN, 'домен', 'домена', 'доменов'))));
    h.hidden = false;
  }
}

// ── Domain / IP lookup & Service Explorer inside #stats-card ──────────────────────────────
const MASK32 = (1n << 32n) - 1n;
const MASK128 = (1n << 128n) - 1n;
function cidrMask(bits, pre) {
  if (pre === 0) return 0n;
  const all = bits === 32 ? MASK32 : MASK128;
  return (all << BigInt(bits - pre)) & all;
}
function parseIPv4(s) {
  if (typeof s !== 'string') return null;
  const parts = s.split('.');
  if (parts.length !== 4) return null;
  let val = 0n;
  for (const p of parts) {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(p)) return null;
    const num = Number(p);
    if (num > 255) return null;
    val = (val << 8n) | BigInt(num);
  }
  return val;
}
function parseIPv6(s) {
  if (typeof s !== 'string' || !s.includes(':') || s.includes(':::') || s.includes('%')) return null;
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const parseSide = (part, allowV4) => {
    if (!part) return [];
    const segs = part.split(':');
    const out = [];
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      if (allowV4 && i === segs.length - 1 && seg.includes('.')) {
        const v4 = parseIPv4(seg);
        if (v4 === null) return null;
        out.push(Number((v4 >> 16n) & 0xffffn), Number(v4 & 0xffffn));
      } else {
        if (!/^[0-9a-fA-F]{1,4}$/.test(seg)) return null;
        out.push(parseInt(seg, 16));
      }
    }
    return out;
  };
  const left = parseSide(halves[0], halves.length === 1);
  if (!left) return null;
  let groups;
  if (halves.length === 2) {
    const right = parseSide(halves[1], true);
    if (!right) return null;
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    groups = [...left, ...new Array(missing).fill(0), ...right];
  } else {
    if (left.length !== 8) return null;
    groups = left;
  }
  let val = 0n;
  for (const g of groups) val = (val << 16n) | BigInt(g);
  return val;
}
function parseCidr(s) {
  const slash = s.indexOf('/');
  const addr = slash >= 0 ? s.slice(0, slash) : s;
  const preStr = slash >= 0 ? s.slice(slash + 1) : null;
  const v = addr.includes(':') ? 6 : 4;
  const ip = v === 6 ? parseIPv6(addr) : parseIPv4(addr);
  if (ip === null) return null;
  const bits = v === 4 ? 32 : 128;
  let pre = bits;
  if (preStr !== null) {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(preStr)) return null;
    pre = Number(preStr);
    if (pre < 0 || pre > bits) return null;
  }
  const mask = cidrMask(bits, pre);
  return { v, net: ip & mask, mask, pre, raw: s };
}
function parseHostIp(s) {
  const b6 = s.match(/^\[([^\]]+)\](?::(\d{1,5}))?$/);
  if (b6) {
    if (b6[2] !== undefined && Number(b6[2]) > 65535) return null;
    const ip = parseIPv6(b6[1]);
    return ip === null ? null : { kind: 'ip', v: 6, net: ip, pre: 128, norm: b6[1].toLowerCase() };
  }
  const p4 = s.match(/^(\d+\.\d+\.\d+\.\d+):(\d{1,5})$/);
  if (p4) {
    if (Number(p4[2]) > 65535) return null;
    const ip = parseIPv4(p4[1]);
    return ip === null ? null : { kind: 'ip', v: 4, net: ip, pre: 32, norm: p4[1] };
  }
  const c = parseCidr(s);
  return c ? { kind: 'ip', v: c.v, net: c.net, pre: c.pre, norm: s.toLowerCase() } : null;
}
function parseQuery(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (s.length > 2048) return { kind: 'invalid' };
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(s);
  if (!hasScheme) {
    const directIp = parseHostIp(s);
    if (directIp) return directIp;
    const slash = s.indexOf('/');
    if (slash > 0) {
      const before = s.slice(0, slash);
      if (parseIPv4(before) !== null || parseIPv6(before) !== null) return { kind: 'invalid' };
    }
  }
  let h = s.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').split(/[/?#]/)[0];
  if (!h || /\s/.test(h)) return { kind: 'invalid' };
  const strippedIp = parseHostIp(h);
  if (strippedIp) return strippedIp;
  const pm = h.match(/^([^:]+):(\d{1,5})$/);
  if (pm && Number(pm[2]) <= 65535) h = pm[1];
  h = h.replace(/^(?:\*\.|\+\.)+/, '').replace(/\.$/, '').trim();
  if (!h) return { kind: 'invalid' };
  let host;
  try {
    host = new URL('https://' + h).hostname.toLowerCase();
  } catch (e) {
    return { kind: 'invalid' };
  }
  const tld = host.split('.').pop();
  if (!HOST_RE.test(host) || /^\d+$/.test(tld) || tld.startsWith('-') || tld.endsWith('-')) return { kind: 'invalid' };
  return { kind: 'domain', host };
}
function siteToQuery(site) {
  const at = site.indexOf('@');
  if (at < 0) return site;
  const prefix = site.slice(0, at);
  const tail = site.slice(at + 1);
  if (tail.includes('.')) return tail;
  if (prefix === 'yandex') return 'yandex.ru';
  if (prefix === 'mailru') return 'mail.ru';
  if (prefix === 'vk') return 'vk.com';
  return tail;
}
function isVkOutsideDomain(host, ruleDomain) {
  const out = stats && stats.lists && stats.lists.vk && stats.lists.vk.outside;
  if (!Array.isArray(out)) return false;
  for (const item of out) {
    if (typeof item !== 'string' || !SITE_RE.test(item)) continue;
    const d = siteToQuery(item).toLowerCase();
    if (host === d || host.endsWith('.' + d) || ruleDomain === d || ruleDomain.endsWith('.' + d)) return true;
  }
  return false;
}
function ensureIndex(fresh = false) {
  if (fresh) { lookupIdx = null; lookupIdxPromise = null; }
  if (lookupIdx) return Promise.resolve(lookupIdx);
  if (lookupIdxPromise) return lookupIdxPromise;
  const p = Promise.all(LIST_KEYS.map(async (k) => {
    const [domTxt, ipTxt] = await Promise.all([
      getText('mihomo/' + k + '-domain.txt', fresh),
      getText('mihomo/' + k + '-ip.txt', fresh),
    ]);
    const domains = [];
    for (const line of domTxt.split(/\r?\n/)) {
      const raw = line.trim();
      if (!raw) continue;
      const d = raw.replace(/^\+\./, '').toLowerCase();
      if (d) domains.push({ d, raw: raw.startsWith('+.') ? raw : '+.' + d });
    }
    const v4 = [], v6 = [];
    for (const line of ipTxt.split(/\r?\n/)) {
      const raw = line.trim();
      if (!raw) continue;
      const c = parseCidr(raw);
      if (c) (c.v === 4 ? v4 : v6).push(c);
    }
    return [k, { domains, v4, v6 }];
  })).then((entries) => {
    const idx = Object.fromEntries(entries);
    if (lookupIdxPromise === p) lookupIdx = idx;
    return idx;
  }).catch((err) => {
    if (lookupIdxPromise === p) lookupIdxPromise = null;
    throw err;
  });
  lookupIdxPromise = p;
  return p;
}
function renderLookupMatch(res, q, idx) {
  const hits = [];
  if (q.kind === 'domain') {
    for (const k of LIST_KEYS) {
      let best = null;
      for (const r of idx[k].domains) {
        if (q.host === r.d || q.host.endsWith('.' + r.d)) {
          if (!best || r.d.length > best.d.length) best = r;
        }
      }
      if (best) hits.push({ k, rule: best.raw, isPoint: false, isVkOutside: k === 'vk' && isVkOutsideDomain(q.host, best.d) });
    }
  } else {
    for (const k of LIST_KEYS) {
      let best = null;
      const rules = q.v === 4 ? idx[k].v4 : idx[k].v6;
      for (const r of rules) {
        if ((q.net & r.mask) === r.net && q.pre >= r.pre) {
          if (!best || r.pre > best.pre) best = r;
        }
      }
      if (best) hits.push({ k, rule: best.raw, isPoint: (best.v === 4 && best.pre === 32) || (best.v === 6 && best.pre === 128), isVkOutside: false });
    }
  }
  const layerCovers = !DOMIP.includes(st.app) || (q.kind === 'domain' ? st.dom : st.ip);
  const selectedHits = hits.filter((h) => st.lists.includes(h.k));
  const activeHits = layerCovers ? selectedHits : [];
  const takesMatch = !resEmpty && activeHits.length > 0;
  const queryLabel = q.kind === 'domain' ? q.host : q.norm;
  renderFlow(resEmpty ? null : (takesMatch ? 'match' : 'rest'), queryLabel);

  let verdict = null;
  if (!resEmpty) {
    const branch = takesMatch ? 'match' : 'rest';
    const routeText = takesMatch
      ? (st.act === 'direct' ? 'Трафик пойдёт напрямую, мимо VPN' : 'Трафик будет заблокирован')
      : (APPS[st.app].side === 's' ? 'Трафик пройдёт через VPN-сервер' : 'Трафик пойдёт через VPN-сервер');
    const layerWarn = selectedHits.length > 0 && !layerCovers
      ? (q.kind === 'domain'
        ? 'Список выбран, но в шаге 3 выключено «По доменам» — доменное правило не сработает.'
        : 'Список выбран, но в шаге 3 выключено «По сетям» — правило по сетям не сработает.')
      : null;
    verdict = el('div', { class: 'ae-verdict' },
      el('div', {}, el('b', {}, 'При текущих настройках: '), routeText, ' · ', describeBranchDns(branch)),
      layerWarn ? el('div', {}, layerWarn) : null);
  }

  if (!hits.length) {
    const subNotes = [];
    if (q.kind === 'domain' && !PUBLIC_2LD.has(q.host)) {
      const suf = '.' + q.host;
      for (const k of LIST_KEYS) {
        const subs = idx[k].domains.filter((r) => r.d.endsWith(suf));
        if (!subs.length) continue;
        const sample = subs.find((r) => r.d === 'www' + suf) || subs.reduce((a, b) => (b.d.length < a.d.length ? b : a));
        subNotes.push(el('span', { class: 'gx-hint' },
          'Сам ' + q.host + ' не включён, но в списке «' + LISTS[k] + '» есть ' + n(subs.length) + ' ' +
          plural(subs.length, 'поддомен', 'поддомена', 'поддоменов') + ' (например, ',
          el('code', { class: 'ae-match__code' }, sample.raw), ').'));
      }
    }
    const nodes = [el('div', { class: 'ae-match' },
      el('div', { class: 'ae-match__row' }, el('b', {}, 'Нет ни в одном списке Aegis')),
      subNotes,
      q.kind === 'domain'
        ? el('span', { class: 'gx-hint' }, 'Проверены списки доменов. Если сайт открывается по IP-адресу, он может попасть под правило по сетям.')
        : null)];
    if (verdict) nodes.push(verdict);
    res.replaceChildren(...nodes);
    return;
  }
  const hitNodes = hits.map((h) => {
    const selected = st.lists.includes(h.k);
    let actNode;
    if (selected) {
      actNode = el('span', { class: 'gx-hint' }, 'Уже выбран в шаге 1');
    } else {
      actNode = el('button', { type: 'button', class: 'ga-btn ga-btn--tertiary ga-btn--sm' }, 'Выбрать «' + LISTS[h.k] + '» в шаге 1');
      actNode.addEventListener('click', () => {
        if (!st.lists.includes(h.k)) {
          st.lists = [...st.lists, h.k];
          render();
        }
      });
    }
    return el('div', { class: 'ae-match ae-match--hit' },
      el('div', { class: 'ae-match__row' },
        el('span', { class: 'gx-chip gx-chip--accent' }, el('span', {}, LISTS[h.k])),
        h.isVkOutside ? el('span', { class: 'gx-chip gx-chip--warning' }, el('span', {}, 'не портал VK')) : null,
        el('code', { class: 'ae-match__code' }, h.rule),
        h.isPoint ? el('span', { class: 'gx-hint' }, '(точечный адрес)') : null),
      el('div', { class: 'ae-match__row' }, actNode));
  });
  if (verdict) hitNodes.push(verdict);
  res.replaceChildren(...hitNodes);
}
function runLookup(fresh = false) {
  const inp = $('lookup-in'), res = $('lookup-res');
  if (!inp || !res) return;
  const my = ++lookupGen;
  const q = parseQuery(inp.value);
  if (!q) {
    res.hidden = true;
    res.replaceChildren();
    renderFlow(null, null);
    return;
  }
  res.hidden = false;
  res.removeAttribute('hidden');
  if (q.kind === 'invalid') {
    res.replaceChildren(el('div', { class: 'ae-match' }, 'Введите домен (например, tbank.ru), IPv4 или IPv6-адрес.'));
    renderFlow(null, null);
    return;
  }
  if (!fresh && lookupIdx) {
    renderLookupMatch(res, q, lookupIdx);
    return;
  }
  res.replaceChildren(el('div', { class: 'ae-match' }, el('span', { class: 'ae-loading' }, 'Загружаю списки для проверки…')));
  ensureIndex(fresh).then((idx) => {
    if (my !== lookupGen) return;
    renderLookupMatch(res, q, idx);
  }).catch(() => {
    if (my !== lookupGen) return;
    renderFlow(null, null);
    res.replaceChildren(el('div', { class: 'ae-match' },
      el('div', { class: 'ae-match__row' }, 'Не удалось загрузить списки для проверки.'),
      el('div', { class: 'ae-match__row' }, retryBtn(() => runLookup(true)))));
  });
}
function refreshLookup() {
  const inp = $('lookup-in'), res = $('lookup-res');
  if (!inp || !res || !lookupIdx) return;
  const q = parseQuery(inp.value);
  if (q && q.kind !== 'invalid') {
    res.hidden = false;
    res.removeAttribute('hidden');
    renderLookupMatch(res, q, lookupIdx);
  }
}
function buildLookup() {
  const box = $('lookup');
  if (!box) return;
  const inp = el('input', {
    type: 'search', id: 'lookup-in',
    placeholder: 'Например: tbank.ru, kinopoisk.ru, 77.88.55.242',
    autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
    'aria-label': 'Проверить сайт или IP-адрес по спискам Aegis',
  });
  const clr = el('button', { type: 'button', id: 'lookup-clear', class: 'ae-lookup__clear', hidden: '', 'aria-label': 'Очистить поиск' }, icon('xmark', true));
  const res = el('div', { class: 'ae-lookup__res', id: 'lookup-res', 'aria-live': 'polite', hidden: '' });
  const tryRow = el('div', { class: 'ae-lookup__try' },
    el('span', { class: 'ae-lookup__try-l' }, 'Примеры:'),
    ...LOOKUP_SAMPLES.map((sample) => {
      const b = el('button', { type: 'button', class: 'gx-chip gx-chip--tag gx-chip--tiny' }, sample);
      b.addEventListener('click', () => {
        inp.value = sample;
        clr.hidden = false;
        clr.removeAttribute('hidden');
        clearTimeout(lookupTimer);
        runLookup();
      });
      return b;
    }));
  inp.addEventListener('focus', () => { ensureIndex().catch(() => {}); });
  inp.addEventListener('input', () => {
    clr.hidden = !inp.value;
    if (inp.value) clr.removeAttribute('hidden');
    clearTimeout(lookupTimer);
    if (!inp.value.trim()) { runLookup(); return; }
    lookupTimer = setTimeout(() => runLookup(), 80);
  });
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); clearTimeout(lookupTimer); runLookup(); }
    else if (e.key === 'Escape' && inp.value) {
      e.preventDefault();
      inp.value = '';
      clr.hidden = true;
      clearTimeout(lookupTimer);
      runLookup();
    }
  });
  clr.addEventListener('click', () => {
    inp.value = '';
    clr.hidden = true;
    clearTimeout(lookupTimer);
    runLookup();
    inp.focus();
  });
  box.replaceChildren(
    el('div', { class: 'ae-lookup__head' },
      el('span', { class: 'ae-lookup__title' }, 'Проверить сайт или IP'),
      el('span', { class: 'gx-hint' }, 'покажет список, DNS и маршрут')),
    el('div', { class: 'gx-search-in' }, icon('search', true), inp, clr),
    tryRow,
    res);
}
const exp = { mode: 'sites', list: 'all', q: '', all: false };
let expGen = 0;

function testInLookup(val) {
  const inp = $('lookup-in');
  if (!inp) return;
  inp.value = val;
  const clr = $('lookup-clear');
  if (clr) {
    clr.hidden = !val;
    if (val) clr.removeAttribute('hidden');
  }
  clearTimeout(lookupTimer);
  runLookup();
  const target = ($('flow') && !$('flow').hidden) ? $('flow') : inp;
  if (target && typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ block: 'nearest', behavior: MQ.calm.matches ? 'auto' : 'smooth' });
  }
}

function renderExplorerResults(fresh = false) {
  const resBox = $('explorer-res');
  if (!resBox) return;
  const my = ++expGen;
  const keys = exp.list === 'all' ? LIST_KEYS : [exp.list];
  const q = exp.q;

  if (exp.mode === 'sites') {
    const vkOut = new Set(
      Array.isArray(stats && stats.lists && stats.lists.vk && stats.lists.vk.outside)
        ? stats.lists.vk.outside.filter((x) => typeof x === 'string' && SITE_RE.test(x))
        : []
    );
    const groups = [];
    for (const k of keys) {
      const sl = stats && stats.lists ? stats.lists[k] : null;
      const rawSites = sl && Array.isArray(sl.sites) ? sl.sites : [];
      const allSites = rawSites.filter((x) => typeof x === 'string' && SITE_RE.test(x));
      const sites = q ? allSites.filter((s) => s.toLowerCase().includes(q)) : allSites;
      if (!sites.length) continue;
      const cap = (exp.all || q) ? sites.length : 80;
      const chips = sites.slice(0, cap).map((site) => {
        const isOutside = k === 'vk' && vkOut.has(site);
        const b = el('button', {
          type: 'button',
          class: 'gx-chip gx-chip--tag gx-chip--tiny' + (isOutside ? ' gx-chip--warning' : ''),
          title: isOutside ? 'Не портал VK' : null,
        }, site);
        b.addEventListener('click', () => testInLookup(siteToQuery(site)));
        return b;
      });
      const moreBtn = sites.length > cap
        ? (() => {
          const mb = el('button', { type: 'button', class: 'ga-btn ga-btn--tertiary ga-btn--sm ae-insp__more' }, 'Показать все (' + n(sites.length) + ')');
          mb.addEventListener('click', () => { exp.all = true; renderExplorerResults(); });
          return mb;
        })()
        : null;
      groups.push(el('div', { class: 'ae-sites__grp' },
        el('span', { class: 'ae-sites__h' }, LISTS[k] + ' (' + n(sites.length) + ')'),
        el('div', { class: 'ae-sites__chips' }, chips),
        moreBtn));
    }
    if (!groups.length) {
      resBox.replaceChildren(el('p', { class: 'ae-muted' },
        q ? 'Ничего не найдено' : 'Отдельных групп сервисов нет — переключитесь на «Домены» или «Подсети IP».'));
      return;
    }
    resBox.replaceChildren(...groups);
    return;
  }

  if (fresh || !lookupIdx) {
    resBox.replaceChildren(el('p', { class: 'ae-loading' }, 'Загружаю домены и подсети…'));
    ensureIndex(fresh).then(() => {
      if (my !== expGen || exp.mode === 'sites') return;
      renderExplorerResults();
    }).catch(() => {
      if (my !== expGen || exp.mode === 'sites') return;
      resBox.replaceChildren(alBtns('plain', 'info', '', [retryBtn(() => renderExplorerResults(true))], 'Не удалось загрузить домены и подсети.'));
    });
    return;
  }

  const groups = [];
  for (const k of keys) {
    const bucket = lookupIdx[k];
    if (!bucket) continue;
    if (exp.mode === 'domains') {
      const items = q
        ? bucket.domains.filter((r) => r.d.includes(q) || r.raw.toLowerCase().includes(q))
        : bucket.domains;
      if (!items.length) continue;
      const cap = exp.all ? items.length : (q ? 200 : 120);
      const chips = items.slice(0, cap).map((r) => {
        const isOutside = k === 'vk' && isVkOutsideDomain(r.d, r.d);
        const b = el('button', {
          type: 'button',
          class: 'gx-chip gx-chip--tag gx-chip--tiny' + (isOutside ? ' gx-chip--warning' : ''),
          title: isOutside ? 'Не портал VK' : null,
        }, r.d);
        b.addEventListener('click', () => testInLookup(r.d));
        return b;
      });
      const moreBtn = items.length > cap
        ? (() => {
          const mb = el('button', { type: 'button', class: 'ga-btn ga-btn--tertiary ga-btn--sm ae-insp__more' }, 'Показать все (' + n(items.length) + ')');
          mb.addEventListener('click', () => { exp.all = true; renderExplorerResults(); });
          return mb;
        })()
        : null;
      groups.push(el('div', { class: 'ae-sites__grp' },
        el('span', { class: 'ae-sites__h' }, LISTS[k] + ' (' + n(items.length) + ')'),
        el('div', { class: 'ae-sites__chips' }, chips),
        moreBtn));
    } else {
      const allSubnets = [...bucket.v4, ...bucket.v6];
      const items = q
        ? allSubnets.filter((c) => c.raw.toLowerCase().includes(q))
        : allSubnets;
      if (!items.length) continue;
      const cap = exp.all ? items.length : (q ? 200 : 120);
      const chips = items.slice(0, cap).map((c) => {
        const b = el('button', {
          type: 'button',
          class: 'gx-chip gx-chip--tag gx-chip--tiny gx-chip--mono',
        }, c.raw);
        b.addEventListener('click', () => testInLookup(c.raw));
        return b;
      });
      const moreBtn = items.length > cap
        ? (() => {
          const mb = el('button', { type: 'button', class: 'ga-btn ga-btn--tertiary ga-btn--sm ae-insp__more' }, 'Показать все (' + n(items.length) + ')');
          mb.addEventListener('click', () => { exp.all = true; renderExplorerResults(); });
          return mb;
        })()
        : null;
      groups.push(el('div', { class: 'ae-sites__grp' },
        el('span', { class: 'ae-sites__h' }, LISTS[k] + ' (' + n(items.length) + ')'),
        el('div', { class: 'ae-sites__chips' }, chips),
        moreBtn));
    }
  }
  if (!groups.length) {
    resBox.replaceChildren(el('p', { class: 'ae-muted' }, 'Ничего не найдено'));
    return;
  }
  resBox.replaceChildren(...groups);
}

function renderExplorer() {
  const box = $('explorer');
  if (!box) return;
  if (!stats || !stats.lists || typeof stats.lists !== 'object' || !LIST_KEYS.some((k) => stats.lists[k])) {
    box.hidden = true;
    box.replaceChildren();
    return;
  }
  box.hidden = false;
  box.removeAttribute('hidden');
  if (!$('explorer-det')) {
    const modeBtns = [
      ['sites', 'Сервисы'],
      ['domains', 'Домены'],
      ['subnets', 'Подсети IP'],
    ].map(([m, label]) => {
      const b = el('button', {
        type: 'button',
        class: 'gx-seg__btn',
        'data-exp-mode': m,
        'aria-pressed': String(exp.mode === m),
      }, label);
      b.addEventListener('click', () => {
        if (exp.mode === m) return;
        exp.mode = m;
        exp.all = false;
        for (const mb of modeBtns) mb.setAttribute('aria-pressed', String(mb.dataset.expMode === exp.mode));
        renderExplorerResults();
      });
      return b;
    });
    const searchInp = el('input', {
      type: 'search',
      id: 'explorer-q',
      placeholder: 'Найти домен или подсеть…',
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      'aria-label': 'Фильтр по сайтам, доменам и подсетям',
    });
    searchInp.addEventListener('input', () => {
      exp.q = searchInp.value.trim().toLowerCase();
      exp.all = false;
      renderExplorerResults();
    });
    searchInp.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && searchInp.value) {
        e.preventDefault();
        searchInp.value = '';
        exp.q = '';
        exp.all = false;
        renderExplorerResults();
      }
    });
    const listBtns = [['all', 'Все списки'], ...LIST_KEYS.map((k) => [k, LISTS[k]])].map(([k, label]) => {
      const active = exp.list === k;
      const b = el('button', {
        type: 'button',
        class: 'gx-chip gx-chip--tiny ' + (active ? 'gx-chip--accent' : 'gx-chip--tag'),
        'data-exp-list': k,
        'aria-pressed': String(active),
      }, label);
      b.addEventListener('click', () => {
        if (exp.list === k) return;
        exp.list = k;
        exp.all = false;
        for (const lb of listBtns) {
          const on = lb.dataset.expList === exp.list;
          lb.setAttribute('aria-pressed', String(on));
          lb.classList.toggle('gx-chip--accent', on);
          lb.classList.toggle('gx-chip--tag', !on);
        }
        renderExplorerResults();
      });
      return b;
    });
    const insp = el('div', { class: 'ae-insp' },
      el('div', { class: 'ae-insp__top' },
        el('div', { class: 'gx-seg', role: 'group', 'aria-label': 'Что показать внутри списков' }, modeBtns),
        el('div', { class: 'gx-search-in ae-insp__search' }, icon('search', true), searchInp)),
      el('div', { class: 'ae-insp__lists', role: 'group', 'aria-label': 'Фильтр по списку' }, listBtns),
      el('p', { class: 'gx-hint ae-insp__hint' }, 'Нажмите на любой сайт, домен или подсеть — страница проверит маршрут и DNS на схеме.'),
      el('div', { class: 'ae-insp__res', id: 'explorer-res' }));
    box.replaceChildren(el('details', { class: 'ae-sites', id: 'explorer-det' },
      el('summary', {}, 'Что внутри: сайты, домены и подсети'),
      el('div', { class: 'ae-sites__body' }, insp)));
  }
  renderExplorerResults();
}
function loadStats() {
  if (statsLoading) return;
  statsLoading = true;
  if (statsDone && !stats) {
    $('meta').replaceChildren(chip('clock', 'Загружаю сведения о списках…'));
    $('stats').replaceChildren(el('p', { class: 'ae-muted' }, 'Загружаю…'));
  }
  fetchData('stats.json')
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => {
      stats = j && j.format === 1 ? j : null;
      statsDone = true;
      renderStats();
      renderExplorer();
      if (stats) { renderOut(); renderFlow(null, null); refreshCounts(); renderListsNote(); refreshLookup(); }
    })
    .catch(() => {
      stats = null;
      statsDone = true;
      renderStats();
      renderExplorer();
    })
    .finally(() => { statsLoading = false; });
}

// ── Layout by width: data-device for go DS, the stats card under the result at 1024–1199. ──
function layout() {
  document.documentElement.dataset.device = isPhone() ? 'phone' : 'desktop';
  const card = $('stats-card'), side = MQ.laptop.matches ? $('right') : $('left');
  if (card.parentNode !== side) side.append(card);
}
// Sticky columns (≥ 1024): one taller than the screen sticks by its bottom (aegis.css .is-tall), or its lower
// part would stay off-screen while the other column scrolls. Heights change with the result and the window.
function stickCols() {
  for (const c of [$('left'), $('right')]) c.classList.toggle('is-tall', c.offsetHeight > window.innerHeight - 48);
}
function initStick() {
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(stickCols);
    ro.observe($('left')); ro.observe($('right'));
  }
  window.addEventListener('resize', stickCols);
  stickCols();
}
// Phone bar «Правила готовы»: shown while the result is still below the screen.
function updateJump() {
  $('jump').hidden = !(isPhone() && resBelow && !resEmpty);
}
function initJump() {
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((es) => {
      for (const e of es) resBelow = !e.isIntersecting && e.boundingClientRect.top > 0;
      updateJump();
    }, { rootMargin: '0px 0px -60px 0px' }).observe($('res'));
  }
  $('jump-btn').addEventListener('click', () => scrollToEl($('res')));
}

// ── Club dog ───────────────────────────────────────────────────────────────────────────
// Sticker: random once per session. Hidden: remembered per viewer. Storage may be blocked —
// then a random sticker per load and the hidden state lives until reload.
const dog = { hidden: false, tucked: false, peek: false, peekY: 0, raf: 0 };
function pickSticker() {
  let s = STICKERS[Math.floor(Math.random() * STICKERS.length)];
  try {
    const v = sessionStorage.getItem('aegis-club-sticker');
    if (STICKERS.includes(v)) s = v; else sessionStorage.setItem('aegis-club-sticker', s);
  } catch (e) { /* storage blocked */ }
  return s;
}
function dogHidden(v) {
  try {
    if (v === undefined) return localStorage.getItem('aegis-club-dog') === 'hidden';
    if (v) localStorage.setItem('aegis-club-dog', 'hidden'); else localStorage.removeItem('aegis-club-dog');
  } catch (e) { /* storage blocked */ }
  return false;
}
function dogMode() {
  const d = $('dog'), tab = $('dog-tab'), phone = isPhone();
  document.documentElement.classList.toggle('ae-dog-off', phone && dog.hidden);
  $('dog-mini').hidden = !phone || dog.hidden;
  // Phone: the hidden 48 px link leaves the edge tab bottom-left (aegis.css), so a hide is always reversible.
  if (phone) { d.hidden = true; tab.hidden = !dog.hidden; return; }
  d.hidden = false;
  const full = MQ.full.matches;
  d.classList.toggle('ae-dog--full', full);
  // Compact dog stands in the header; once the cards reach it, it tucks into the edge tab.
  dog.tucked = !full && $('s1').getBoundingClientRect().top < 16 + d.offsetHeight + 8;
  if (!dog.tucked) dog.peek = false;
  const away = dog.hidden || (dog.tucked && !dog.peek);
  d.classList.toggle('is-away', away);
  d.inert = away;
  tab.hidden = !away;
}
function dogTick() {
  if (dog.raf) return;
  dog.raf = requestAnimationFrame(() => {
    dog.raf = 0;
    if (dog.peek && Math.abs(window.scrollY - dog.peekY) > 200) dog.peek = false;
    dogMode();
    if (isPhone()) {
      resBelow = $('res').getBoundingClientRect().top > window.innerHeight - 60;
      updateJump();
    }
  });
}
function initDog() {
  const s = pickSticker(), cat = s !== 'fi-top';
  const label = cat ? 'Хостинг-партнёр antenka' : 'Вступить в клуб';
  for (const a of [$('dog-pic'), $('dog-mini-pic')]) {
    a.href = cat ? HOST : CLUB;
    a.rel = cat ? 'noopener sponsored' : 'noopener';
    a.title = label;
    a.setAttribute('aria-label', label);
  }
  $('dog-img').src = 'club/' + s + '.webp';
  $('dog-mini-pic').dataset.sticker = s;
  $('dog-tab').querySelector('.ae-face').dataset.sticker = s;
  try { if (typeof qrcode === 'function') $('dog-qr').append(qrSvg(CLUB, 'M', '', '#fff', '#2A1B4A')); } catch (e) { /* the link still works without the picture */ }
  dog.hidden = dogHidden();
  $('dog-hide').addEventListener('click', () => {
    dog.hidden = true; dog.peek = false; dogHidden(true); dogMode();
    $('dog-tab').focus();
  });
  $('dog-tab').addEventListener('click', () => {
    dog.hidden = false; dogHidden(false);
    dog.peek = true; dog.peekY = window.scrollY;
    dogMode();
    (isPhone() ? $('dog-mini-pic') : $('dog-pic')).focus();
  });
  $('dog-mini-x').addEventListener('click', () => {
    dog.hidden = true; dogHidden(true); dogMode();
    $('dog-tab').focus();
  });
  window.addEventListener('scroll', dogTick, { passive: true });
  window.addEventListener('resize', dogTick);
  dogMode();
}

MQ.phone.addEventListener('change', () => { layout(); if (statsDone) renderStats(); dogMode(); updateJump(); });
MQ.laptop.addEventListener('change', layout);
window.addEventListener('hashchange', () => { if (readHash(true)) render({ sync: false, announce: true }); });
readHash(false);
buildPresets();
buildTiles();
buildExtra();
buildShare();
buildLookup();
layout();
render({ sync: false, announce: false });
if (loadedFromSearch) {
  loadedFromSearch = false;
  syncHash(true);
}
if (incomingCode !== null && isPhone() && !resEmpty) {
  requestAnimationFrame(() => {
    const r = $('res');
    if (r && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: Math.max(0, r.getBoundingClientRect().top + (window.scrollY || 0) - 12), behavior: 'auto' });
    }
  });
}
initJump();
initStick();
initDog();
loadStats();
