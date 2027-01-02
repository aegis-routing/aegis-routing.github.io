// Генератор маршрутизации Aegis (index.html). Отдельным файлом: CSP страницы запрещает встроенные скрипты.
'use strict';
// Списки и профили живут в репозитории anten-ka/aegis, страница — отдельно (aegis-routing.github.io).
// Файлы — с raw.githubusercontent.com: он отдаёт свежий коммит сразу; так же и при локальном просмотре.
// Всё на странице строится через createElement и textContent: строк HTML нет.
const PUB = 'https://raw.githubusercontent.com/anten-ka/aegis/main/';
const RAW = PUB;
const XKEEN_SETUP_REL = './scripts/aegis-xkeen-setup.sh';
const IS_LOCAL = typeof location !== 'undefined' && (location.hostname === '127.0.0.1' || location.hostname === 'localhost');
// Порядок — как в сборке: из него складываются имена файлов наборов (yandex_ru-services_vk_whitelist).
const LISTS = { yandex: 'Яндекс', 'ru-services': 'Другие сервисы рунета', vk: 'ВК', whitelist: 'RoscomVPN (рунет и банки)' };
const NOM = { yandex: 'Яндекс', 'ru-services': 'другие сервисы рунета', vk: 'ВК', whitelist: 'RoscomVPN (рунет и банки)' };
const GEN = { yandex: 'Яндекса', 'ru-services': 'других сервисов рунета', vk: 'ВК', whitelist: 'RoscomVPN (рунета и банков)' };
// Режим 2 («Только обход в VPN»): только выбранные списки через VPN, остальное и весь рунет — напрямую.
const BYPASS_LISTS = {
  geoblock: 'Популярные сервисы и ИИ',
  refilter: 'Расширенный список (Re:filter)',
};
const BYPASS_HINTS = {
  geoblock: 'YouTube, Discord, Telegram, ChatGPT/Claude/Gemini, соцсети, игры',
  refilter: 'Полная база доменов и сетей Re:filter (~75 тыс. доменов; для слабых роутеров лучше первый список)',
};
const BYPASS_NOM = {
  geoblock: 'популярные сервисы и ИИ',
  refilter: 'расширенный список (Re:filter)',
};
const BYPASS_GEN = {
  geoblock: 'популярных сервисов и ИИ',
  refilter: 'расширенного списка (Re:filter)',
};
const DNS_PROVIDERS = {
  cf: { label: 'Cloudflare', v4: ['1.1.1.1', '1.0.0.1'], doh: 'https://cloudflare-dns.com/dns-query' },
  gg: { label: 'Google', v4: ['8.8.8.8', '8.8.4.4'], doh: 'https://dns.google/dns-query' },
};
const RU_DNS = ['77.88.8.8', '77.88.8.1'];
const SPLIT_DNS_APPS = ['xray', 'mihomo', 'happ', 'incy', 'hiddify', 'karing', 'xkeen', 'xkeen-mihomo', 'openwrt-xray', 'v2raya', 'podkop'];
const hasSplitDns = () => SPLIT_DNS_APPS.includes(st.app)
  && (!DOMIP.includes(st.app) || st.dom)
  && (!(st.app === 'xray' || st.app === 'openwrt-xray') || st.xray === 'ext');
const STATIC_ANCHORS = new Set(['page', 'head', 'left', 'right', 's1', 's2', 's3', 'res', 'out', 'stats', 'flow', 'lookup', 'dog', 'jump', 'action', 'extra', 'presets-hub', 'presets-hub-slot']);
const LOOKUP_SAMPLES = ['ya.ru', 'gosuslugi.ru', 'tbank.ru', 'vk.com', 'youtube.com'];
const LOOKUP_SAMPLES_BYPASS = ['youtube.com', 'chatgpt.com', 'discord.com', 'ya.ru', 'gosuslugi.ru'];
const ACTS = {
  direct: { label: 'Напрямую', hint: 'отмеченное — мимо VPN, остальное — в VPN' },
  proxy: { label: 'Через VPN', hint: 'только отмеченное — в VPN, остальное — напрямую' },
  block: { label: 'Блокировать', hint: 'не открывать отмеченное' },
};
const WG_BYPASS_DIRECT_WHY = 'В WireGuard эти списки работают только в направлении «Через VPN» (в туннель идут только их адреса); чтобы пускать мимо VPN российские сайты, выберите «Списки Рунета» в шаге 1.';
const SRV_WHY_PROXY = 'Точечный обход настраивается на роутере или устройстве: VPN-сервер получает уже направленный в него трафик. На сервере доступна только блокировка списков.';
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
  xkeen: { side: 'r', label: 'XKeen (Xray)', hint: 'автоустановка в 1 клик или 03_inbounds, 04_outbounds, 05_routing, 02_dns, xkeen.json', acts: ['direct', 'block'],
    docs: [['XKeen GitHub', 'https://github.com/jameszeroX/XKeen'],
      ['XKeen: пути на роутере', 'https://github.com/jameszeroX/XKeen/blob/main/docs/runtime-paths.md'],
      ['XKeen: команды', 'https://github.com/jameszeroX/XKeen/blob/main/docs/commands.md']] },
  'xkeen-mihomo': { side: 'r', label: 'XKeen / OpenWrt (mihomo)', hint: 'автоустановка в 1 клик или config.yaml', acts: ['direct', 'block'],
    docs: [['XKeen GitHub', 'https://github.com/jameszeroX/XKeen'],
      ['Документация mihomo', 'https://wiki.metacubex.one/en/'],
      ['Nikki для OpenWrt', 'https://github.com/nikkinikki-org/OpenWrt-nikki']] },
  'openwrt-xray': { side: 'r', label: 'OpenWrt · Xray', hint: 'config.json, PassWall2 и автообновление .dat', acts: ['direct', 'block'],
    docs: [['PassWall2 на GitHub', 'https://github.com/xiaorouji/openwrt-passwall2'],
      ['Xray: маршрутизация', 'https://xtls.github.io/ru/config/routing.html'],
      ['OpenWrt: cron', 'https://openwrt.org/docs/guide-user/base-system/cron']] },
  v2raya: { side: 'c', label: 'v2rayA', hint: 'RoutingA по URL (24 ч) или .dat', acts: ['direct', 'block'],
    docs: [['v2rayA: OpenWrt', 'https://v2raya.org/en/docs/prologue/installation/openwrt/'],
      ['v2rayA: Linux', 'https://v2raya.org/en/docs/prologue/installation/linux/'],
      ['v2rayA: RoutingA', 'https://v2raya.org/en/docs/manual/routinga/']] },
  podkop: { side: 'r', label: 'Podkop / HomeProxy (sing-box)', hint: 'ссылки .srs (24 ч) + конфиг sing-box', acts: ['direct', 'block'],
    docs: [['Podkop: документация', 'https://podkop.net/'],
      ['HomeProxy на GitHub', 'https://github.com/immortalwrt/homeproxy'],
      ['sing-box: rule-set', 'https://sing-box.sagernet.org/configuration/route/rule_set/']] },
  '3xui': { side: 's', label: '3X-UI', hint: 'панель', acts: ['block'], why: { direct: SRV_WHY },
    docs: [['3X-UI на GitHub', 'https://github.com/MHSanaei/3x-ui'], ['маршрутизация Xray', 'https://xtls.github.io/ru/config/routing.html']] },
  'xray-s': { side: 's', label: 'Xray', hint: 'config.json', acts: ['block'], why: { direct: SRV_WHY },
    docs: [['Xray: маршрутизация', 'https://xtls.github.io/ru/config/routing.html']] },
  goinst: { side: 's', label: 'goInstaller', hint: 'готовится', acts: ['block'], why: { direct: SRV_WHY }, docs: [] },
};
// Apps whose rules can match by domains and/or by networks (the two checkboxes in step 3).
const DOMIP = ['xray', 'mihomo', 'xkeen', 'xkeen-mihomo', 'openwrt-xray', 'v2raya', 'podkop', '3xui', 'xray-s'];
const PLAT_KEYS = ['ios', 'android', 'windows', 'macos', 'linux', 'router', 'server'];
const PLAT_LABELS = {
  ios: 'iPhone и iPad',
  android: 'Android',
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
  router: 'Роутеры',
  server: 'Сервер',
};
const ROUTER_BRANDS = [
  ['all', 'Все'],
  ['keenetic', 'Keenetic / Netcraze'],
  ['openwrt', 'OpenWrt'],
  ['other', 'Другой (WireGuard)'],
];
const CATALOG = {
  ios: [
    { app: 'happ', title: 'Happ', fmt: 'профиль маршрутизации + QR', icon: 'assets/apps/happ.png', rec: true, extLabel: 'App Store', extUrl: 'https://apps.apple.com/us/app/happ-proxy-utility/id6504287215' },
    { app: 'incy', title: 'INCY', fmt: 'автомаршрутизация + QR (обновляется сам)', icon: 'assets/apps/incy.png', extLabel: 'App Store', extUrl: 'https://apps.apple.com/app/incy-vpn-client/id6743248292' },
    { app: 'shadowrocket', title: 'Shadowrocket', fmt: 'правила RULE-SET (.list)', icon: 'assets/apps/shadowrocket.png', extLabel: 'App Store', extUrl: 'https://apps.apple.com/us/app/shadowrocket/id932747118' },
    { app: 'karing', title: 'Karing', fmt: 'правила sing-box (.srs)', icon: 'assets/apps/karing.png', extLabel: 'App Store', extUrl: 'https://apps.apple.com/app/karing/id6472431552' },
    { app: 'hiddify', title: 'Hiddify', fmt: 'правила sing-box (.srs)', icon: 'assets/apps/hiddify.png', extLabel: 'App Store', extUrl: 'https://apps.apple.com/app/hiddify-proxy-vpn/id6596777532' },
    { app: 'wg', title: 'WireGuard / AmneziaWG', fmt: 'строка AllowedIPs или готовый .conf', icon: 'assets/apps/wireguard.png', extLabel: 'App Store', extUrl: 'https://apps.apple.com/app/wireguard/id1441195209' },
    { app: 'amnezia', title: 'AmneziaVPN', fmt: 'список адресов (.json)', icon: 'assets/apps/amneziavpn.png', extLabel: 'App Store', extUrl: 'https://apps.apple.com/app/amneziavpn/id1600529900' },
  ],
  android: [
    { app: 'happ', title: 'Happ', fmt: 'профиль маршрутизации + QR', icon: 'assets/apps/happ.png', rec: true, extLabel: 'Google Play', extUrl: 'https://play.google.com/store/apps/details?id=com.happproxy' },
    { app: 'incy', title: 'INCY', fmt: 'автомаршрутизация + QR (обновляется сам)', icon: 'assets/apps/incy.png', extLabel: 'GitHub', extUrl: 'https://github.com/INCY-DEV/incy-platforms/releases' },
    { app: 'xray', title: 'v2rayNG (Xray)', fmt: 'конфигуратор config.json по ключу + .dat', icon: 'assets/apps/v2rayng.png', extLabel: 'GitHub', extUrl: 'https://github.com/2dust/v2rayNG/releases' },
    { app: 'mihomo', title: 'FlClash / Clash Meta (mihomo)', fmt: 'конфигуратор config.yaml по ключу/подписке', monogram: 'MH', extLabel: 'GitHub', extUrl: 'https://github.com/chen08209/FlClash/releases' },
    { app: 'hiddify', title: 'Hiddify', fmt: 'правила sing-box (.srs)', icon: 'assets/apps/hiddify.png', extLabel: 'GitHub', extUrl: 'https://github.com/hiddify/hiddify-app/releases' },
    { app: 'karing', title: 'Karing', fmt: 'правила sing-box (.srs)', icon: 'assets/apps/karing.png', extLabel: 'GitHub', extUrl: 'https://github.com/KaringX/karing/releases' },
    { app: 'wg', title: 'WireGuard / AmneziaWG', fmt: 'строка AllowedIPs или готовый .conf', icon: 'assets/apps/wireguard.png', extLabel: 'Google Play', extUrl: 'https://play.google.com/store/apps/details?id=com.wireguard.android' },
    { app: 'amnezia', title: 'AmneziaVPN', fmt: 'список адресов (.json)', icon: 'assets/apps/amneziavpn.png', extLabel: 'GitHub', extUrl: 'https://github.com/amnezia-vpn/amnezia-client/releases' },
  ],
  windows: [
    { app: 'xray', title: 'v2rayN (Xray)', fmt: 'конфигуратор config.json по ключу + .dat', icon: 'assets/apps/v2rayn.png', rec: true, extLabel: 'GitHub', extUrl: 'https://github.com/2dust/v2rayN/releases' },
    { app: 'mihomo', title: 'Clash Verge / FlClash (mihomo)', fmt: 'конфигуратор config.yaml по ключу/подписке', monogram: 'MH', extLabel: 'GitHub', extUrl: 'https://github.com/clash-verge-rev/clash-verge-rev/releases' },
    { app: 'happ', title: 'Happ', fmt: 'профиль маршрутизации + QR', icon: 'assets/apps/happ.png', extLabel: 'GitHub', extUrl: 'https://github.com/Happ-proxy/happ-desktop/releases' },
    { app: 'hiddify', title: 'Hiddify', fmt: 'правила sing-box (.srs)', icon: 'assets/apps/hiddify.png', extLabel: 'GitHub', extUrl: 'https://github.com/hiddify/hiddify-app/releases' },
    { app: 'karing', title: 'Karing', fmt: 'правила sing-box (.srs)', icon: 'assets/apps/karing.png', extLabel: 'GitHub', extUrl: 'https://github.com/KaringX/karing/releases' },
    { app: 'incy', title: 'INCY', fmt: 'автомаршрутизация + QR (обновляется сам)', icon: 'assets/apps/incy.png', extLabel: 'GitHub', extUrl: 'https://github.com/INCY-DEV/incy-platforms/releases' },
    { app: 'wg', title: 'WireGuard / AmneziaWG', fmt: 'строка AllowedIPs или готовый .conf', icon: 'assets/apps/wireguard.png', extLabel: 'Сайт', extUrl: 'https://www.wireguard.com/install/' },
    { app: 'amnezia', title: 'AmneziaVPN', fmt: 'список адресов (.json)', icon: 'assets/apps/amneziavpn.png', extLabel: 'GitHub', extUrl: 'https://github.com/amnezia-vpn/amnezia-client/releases' },
  ],
  macos: [
    { app: 'happ', title: 'Happ', fmt: 'профиль маршрутизации + QR', icon: 'assets/apps/happ.png', rec: true, extLabel: 'App Store', extUrl: 'https://apps.apple.com/us/app/happ-proxy-utility/id6504287215' },
    { app: 'mihomo', title: 'Clash Verge / FlClash (mihomo)', fmt: 'конфигуратор config.yaml по ключу/подписке', monogram: 'MH', extLabel: 'GitHub', extUrl: 'https://github.com/clash-verge-rev/clash-verge-rev/releases' },
    { app: 'xray', title: 'Xray-core / V2RayU', fmt: 'конфигуратор config.json по ключу + .dat', icon: 'assets/apps/v2rayn.png', extLabel: 'GitHub', extUrl: 'https://github.com/XTLS/Xray-core/releases' },
    { app: 'karing', title: 'Karing', fmt: 'правила sing-box (.srs)', icon: 'assets/apps/karing.png', extLabel: 'App Store', extUrl: 'https://apps.apple.com/app/karing/id6472431552' },
    { app: 'hiddify', title: 'Hiddify', fmt: 'правила sing-box (.srs)', icon: 'assets/apps/hiddify.png', extLabel: 'GitHub', extUrl: 'https://github.com/hiddify/hiddify-app/releases' },
    { app: 'shadowrocket', title: 'Shadowrocket', fmt: 'правила RULE-SET (.list)', icon: 'assets/apps/shadowrocket.png', extLabel: 'App Store', extUrl: 'https://apps.apple.com/us/app/shadowrocket/id932747118' },
    { app: 'wg', title: 'WireGuard / AmneziaWG', fmt: 'строка AllowedIPs или готовый .conf', icon: 'assets/apps/wireguard.png', extLabel: 'App Store', extUrl: 'https://apps.apple.com/app/wireguard/id1451685025' },
    { app: 'amnezia', title: 'AmneziaVPN', fmt: 'список адресов (.json)', icon: 'assets/apps/amneziavpn.png', extLabel: 'GitHub', extUrl: 'https://github.com/amnezia-vpn/amnezia-client/releases' },
  ],
  linux: [
    { app: 'mihomo', title: 'mihomo / Clash Verge / FlClash', fmt: 'конфигуратор config.yaml по ключу/подписке', monogram: 'MH', rec: true, extLabel: 'GitHub', extUrl: 'https://github.com/MetaCubeX/mihomo/releases' },
    { app: 'xray', title: 'Xray-core / v2rayN', fmt: 'конфигуратор config.json по ключу + .dat', icon: 'assets/apps/v2rayn.png', extLabel: 'GitHub', extUrl: 'https://github.com/XTLS/Xray-core/releases' },
    { app: 'v2raya', title: 'v2rayA (RoutingA)', fmt: 'веб-панель Xray: автообновление по URL раз в 24 ч или .dat', icon: 'assets/apps/v2raya.png', extLabel: 'v2rayA', extUrl: 'https://v2raya.org/en/docs/prologue/installation/linux/' },
    { app: 'hiddify', title: 'Hiddify', fmt: 'правила sing-box (.srs)', icon: 'assets/apps/hiddify.png', extLabel: 'GitHub', extUrl: 'https://github.com/hiddify/hiddify-app/releases' },
    { app: 'wg', title: 'WireGuard / AmneziaWG', fmt: 'строка AllowedIPs или готовый .conf', icon: 'assets/apps/wireguard.png', extLabel: 'wg-quick', extUrl: 'https://www.wireguard.com/install/' },
    { app: 'amnezia', title: 'AmneziaVPN', fmt: 'список адресов (.json)', icon: 'assets/apps/amneziavpn.png', extLabel: 'GitHub', extUrl: 'https://github.com/amnezia-vpn/amnezia-client/releases' },
  ],
  router: [
    { app: 'xkeen', brand: 'keenetic', title: 'Keenetic / Netcraze · XKeen (Xray)', fmt: 'автоустановка в 1 клик или 03_inbounds, 04_outbounds, 05_routing, 02_dns + xkeen.json', icon: 'assets/apps/xkeen.png', rec: true, extLabel: 'GitHub', extUrl: 'https://github.com/jameszeroX/XKeen' },
    { app: 'xkeen-mihomo', brand: 'keenetic', flavor: 'xkeen', title: 'Keenetic / Netcraze · XKeen (mihomo)', fmt: 'автоустановка в 1 клик или config.yaml для /opt/etc/mihomo/', icon: 'assets/apps/xkeen.png', extLabel: 'GitHub', extUrl: 'https://github.com/jameszeroX/XKeen' },
    { app: 'xkeen-mihomo', brand: 'openwrt', flavor: 'openwrt', title: 'OpenWrt · Nikki / OpenClash (mihomo)', fmt: 'готовый файл config.yaml (TUN / TProxy)', icon: 'assets/apps/openwrt.png', extLabel: 'GitHub', extUrl: 'https://github.com/nikkinikki-org/OpenWrt-nikki' },
    { app: 'openwrt-xray', brand: 'openwrt', title: 'OpenWrt · Xray (PassWall2 / luci-app-xray)', fmt: 'конфигуратор config.json, правила PassWall2 + автообновление .dat', icon: 'assets/apps/openwrt.png', extLabel: 'PassWall2', extUrl: 'https://github.com/xiaorouji/openwrt-passwall2' },
    { app: 'v2raya', brand: 'openwrt', title: 'OpenWrt · v2rayA (RoutingA)', fmt: 'автообновление по URL раз в 24 ч или .dat + cron', icon: 'assets/apps/v2raya.png', extLabel: 'v2rayA', extUrl: 'https://v2raya.org/en/docs/prologue/installation/openwrt/' },
    { app: 'podkop', brand: 'openwrt', title: 'OpenWrt · Podkop / HomeProxy (sing-box)', fmt: 'постоянные ссылки .srs (обновление 24 ч) + конфиг sing-box', icon: 'assets/apps/singbox.png', extLabel: 'Podkop', extUrl: 'https://podkop.net/' },
    { app: 'wg', brand: 'other', title: 'WireGuard / AmneziaWG на роутере', fmt: 'готовый файл .conf по вашему конфигу или AllowedIPs', icon: 'assets/apps/wireguard.png', extLabel: 'WireGuard', extUrl: 'https://www.wireguard.com/quickstart/' },
  ],
  server: [
    { app: '3xui', title: '3X-UI', fmt: 'панель управления Xray (блокировка на сервере)', monogram: '3X', rec: true, extLabel: 'GitHub', extUrl: 'https://github.com/MHSanaei/3x-ui' },
    { app: 'xray-s', title: 'Xray на сервере', fmt: 'готовый aegis-server-routing.json + cron', monogram: 'XR', extLabel: 'GitHub', extUrl: 'https://github.com/XTLS/Xray-core' },
    { app: 'goinst', title: 'Защита goInstaller', fmt: 'переключатели списков Aegis (готовится)', monogram: 'GI' },
  ],
};
const platHasApp = (plat, app) => Boolean(CATALOG[plat] && CATALOG[plat].some((e) => e.app === app));
const APP_SHORT = {
  xray: 'x', mihomo: 'm', happ: 'h', incy: 'i', hiddify: 'd', karing: 'k',
  shadowrocket: 'r', amnezia: 'a', wg: 'w', xkeen: 'e', 'xkeen-mihomo': 'c',
  'openwrt-xray': 'u', v2raya: 'v', podkop: 'p',
  '3xui': '3', 'xray-s': 's', goinst: 'g',
};
const SHORT_APP = Object.fromEntries(Object.entries(APP_SHORT).map(([k, v]) => [v, k]));
const DEFAULT_PLAT = {
  happ: 'ios', incy: 'ios', shadowrocket: 'ios',
  hiddify: 'android', karing: 'android',
  xray: 'windows', mihomo: 'windows', amnezia: 'windows', wg: 'windows',
  xkeen: 'router', 'xkeen-mihomo': 'router', 'openwrt-xray': 'router', v2raya: 'router', podkop: 'router',
  '3xui': 'server', 'xray-s': 'server', goinst: 'server',
};
const PLAT_SHORT = { ios: 'p', android: 'a', windows: 'w', macos: 'm', linux: 'l', router: 't' };
const SHORT_PLAT = Object.fromEntries(Object.entries(PLAT_SHORT).map(([k, v]) => [v, k]));
const FRIENDLY_ALIASES = {
  xkeen: 'fe',
  'xkeen-tproxy': 'fey',
  'xkeen-redirect': 'fer',
  openwrt: 'fcf',
  nikki: 'fcf',
  'openwrt-xray': 'fu',
  passwall: 'fu',
  passwall2: 'fu',
  v2raya: 'fvi',
  podkop: 'fp',
  homeproxy: 'fp',
  singbox: 'fp',
  runet: 'fx',
  happ: 'fh',
  incy: 'fi',
  mihomo: 'fm',
  wg: 'fw',
  '3xui': '43',
  bypass: 'p1x',
  obhod: 'p1h',
  'xkeen-bypass': 'p1e',
  'mihomo-bypass': 'p1m',
  'happ-bypass': 'p1h',
};
const QUICK_PRESETS = [
  { code: 'fe', label: 'Keenetic · XKeen' },
  { code: 'p1x', label: 'Только выбранное в VPN' },
  { code: 'fh', label: 'Happ · весь рунет' },
  { code: 'fi', label: 'INCY · весь рунет' },
  { code: 'fx', label: 'Xray · весь рунет' },
  { code: 'fm', label: 'mihomo · весь рунет' },
  { code: 'fw', label: 'WireGuard · весь рунет' },
  { code: '43', label: '3X-UI · закрыть ВК' },
];
const LEGACY_KEYS = ['mode', 'lists', 'app', 'act', 'dom', 'ip', 'xray', 'wg', 'dns', 'plat', 'flavor', 'inb'];
// Club dog: the cat stickers (ch-*) link to the hosting partner, the dog-only sticker (fi-top) to the club.
const CLUB = 'https://boosty.to/anten-ka/purchase/3134076?ssource=DIRECT&share=subscription_link';
const HOST = 'https://my.adminvps.ru/aff.php?aff=27997';
const STICKERS = ['fi-top', 'ch-letaet', 'ch-tashchit', 'ch-sladka', 'ch-stabilna', 'ch-online', 'ch-tochna', 'ch-na_stile'];
const defaultState = () => ({
  mode: 'runet',
  lists: ['yandex'],
  plat: 'windows',
  routerBrand: 'all',
  app: 'xray',
  act: 'direct',
  dom: true,
  ip: true,
  wg: 'compact',
  xray: 'ext',
  xkeenMihomo: 'xkeen',
  xkeenInbound: 'hybrid',
  dns: 'cf',
});
const st = defaultState();
let renderedLookupMode = '';
// Pure userAgent check for Lazy Mode target terminal (safe fallback: 'mac').
function detectLazyOs() {
  try {
    const ua = (typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string')
      ? navigator.userAgent
      : '';
    if (!ua) return 'mac';
    if (/\b(?:Android|iPhone|iPad|iPod|IEMobile|Opera Mini|Mobile)\b/i.test(ua)) return 'ssh';
    if (/\bWindows\b/i.test(ua)) return 'win';
    return 'mac';
  } catch (e) {
    return 'mac';
  }
}
// Strictly RAM-only configurator state: NEVER persisted to hash, history, storage, #share-url, or network.
const cfgState = {
  rawKeys: '',
  masked: false,
  xkeenMode: 'lazy',
  xkeenMihomoMode: 'lazy',
  xkeenScope: 'device',
  xkeenOs: detectLazyOs(),
  xkeenHost: '192.168.1.1',
  xkeenPort: '222',
  xkeenConsent: false,
  xkeenCopied: false,
  openwrtXrayMode: 'full',
  openwrtXrayInbound: 'tproxy',
  podkopMode: 'rules',
  xrayMode: 'rules',
  mihomoMode: 'full',
  wgMode: 'auto',
  outboundTag: 'vless-reality',
  entwareMark: false,
  mihomoMark: true,
  customMark: '',
  openwrtTun: false,
  wgConf: '',
  activeTab: 0,
};
const inlineCache = new Map();
const wgAllowedCache = new Map();
let renderedCatKey = '';
const getCfg = () => (typeof window !== 'undefined' && window.AegisCfg) || (typeof globalThis !== 'undefined' && globalThis.AegisCfg) || null;
const effectiveWgMode = () => (cfgState.wgMode === 'auto' ? (st.plat === 'router' ? 'conf' : 'line') : cfgState.wgMode);
function activeCatalogEntry() {
  const entries = CATALOG[st.plat] || [];
  return entries.find((e) => e.app === st.app && (!e.flavor || e.flavor === st.xkeenMihomo))
    || entries.find((e) => e.app === st.app)
    || null;
}
function appHeadingLabel() {
  const app = APPS[st.app];
  if (st.app === 'xkeen-mihomo') return st.xkeenMihomo === 'openwrt' ? 'OpenWrt (mihomo)' : 'XKeen (mihomo)';
  if (st.app === 'openwrt-xray') return 'OpenWrt (Xray)';
  if (st.app === 'v2raya') return st.plat === 'router' ? 'OpenWrt · v2rayA' : 'v2rayA';
  if (st.app === 'podkop') return 'OpenWrt · Podkop / HomeProxy';
  if (st.app === 'wg' && st.plat === 'router') return 'WireGuard на роутере';
  return app.label + (app.side === 's' ? ' на сервере' : '');
}
function appFlowLabel() {
  if (st.app === 'xkeen-mihomo') return st.xkeenMihomo === 'openwrt' ? 'OpenWrt (mihomo)' : 'XKeen (mihomo)';
  if (st.app === 'openwrt-xray') return 'OpenWrt (Xray)';
  if (st.app === 'v2raya') return st.plat === 'router' ? 'OpenWrt · v2rayA' : 'v2rayA';
  if (st.app === 'podkop') return 'Podkop / HomeProxy';
  const entry = activeCatalogEntry();
  if (st.app === 'xray' && entry) return entry.title;
  if (st.app === 'wg' && st.plat === 'router') return 'WireGuard (роутер)';
  return APPS[st.app].label;
}
// Время обновления на сервере — случайное, один раз на открытие страницы: чтобы не все
// серверы шли за файлами в одну минуту.
const CRON = { m: Math.floor(Math.random() * 60), h: 4 + Math.floor(Math.random() * 3) };
const LIST_KEYS = Object.keys(LISTS);
const BYPASS_LIST_KEYS = Object.keys(BYPASS_LISTS);
const ALL_LISTS = { ...LISTS, ...BYPASS_LISTS };
const ALL_NOM = { ...NOM, ...BYPASS_NOM };
const ALL_GEN = { ...GEN, ...BYPASS_GEN };
const ALL_LIST_KEYS = [...LIST_KEYS, ...BYPASS_LIST_KEYS];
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
const listIdxCache = new Map();
const listIdxPending = new Map();
let lookupGen = 0, lookupTimer = 0;
let explorerKeysSig = '';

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
  const s = String(text);
  const cls = !s.includes('\n') && s.length <= 28 ? 'gx-code gx-code--1l' : 'gx-code';
  return el('div', { class: cls }, el('code', {}, text), copyBtn('Копировать', () => text, 'ga-btn ga-btn--copy'));
}
function fmtBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return Math.round(bytes) + ' Б';
  if (bytes < 1048576) return Math.max(1, Math.round(bytes / 1024)) + ' КБ';
  return (bytes / 1048576).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' МБ';
}
// Скачивание: raw.githubusercontent.com — другой адрес, там атрибут download не работает, и
// вместо файла открывался текст. Поэтому файл берём fetch и отдаём как Blob; не вышло — ссылка.
function dl(file, label, sm = false) {
  const name = file.split('/').pop();
  const sz = !label && stats && stats.files && stats.files[file] && Number.isFinite(stats.files[file].size) && stats.files[file].size >= 0
    ? ' (' + fmtBytes(stats.files[file].size) + ')' : '';
  const a = el('a', { class: 'ga-btn ga-btn--tertiary' + (sm ? ' ga-btn--sm' : ''), href: PUB + file, download: name }, icon('download', sm), label || ('Скачать ' + name + sz));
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
function downloadTextFile(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([String(content)], { type: mime });
  const u = URL.createObjectURL(blob);
  const t = el('a', { href: u, download: filename });
  document.body.append(t);
  t.click();
  t.remove();
  setTimeout(() => URL.revokeObjectURL(u), 30000);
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
  xkeen: ['Ядро Xray в XKeen работает с VLESS (TCP/Reality/XHTTP/WS/gRPC), VMess, Trojan, Shadowsocks, SOCKS и HTTP. ' +
    'Для Hysteria2, TUIC или URL-подписок переключитесь на «XKeen (mihomo)».',
    [['XKeen GitHub', 'https://github.com/jameszeroX/XKeen'],
      ['Xray: маршрутизация', 'https://xtls.github.io/ru/config/routing.html']],
    'Протоколы ядра.'],
  'xkeen-mihomo': ['Ядро mihomo поддерживает VLESS (TCP/WS/gRPC), VMess, Trojan, Shadowsocks, Hysteria2, TUIC и подписки (proxy-providers). ' +
    'Для транспорта XHTTP / SplitHTTP выберите «XKeen (Xray)».',
    [['Документация mihomo', 'https://wiki.metacubex.one/en/'],
      ['XKeen GitHub', 'https://github.com/jameszeroX/XKeen']],
    'Протоколы ядра.'],
  'openwrt-xray': ['Ядро Xray на OpenWrt поддерживает VLESS (TCP/Reality/XHTTP/WS/gRPC), VMess, Trojan, Shadowsocks, SOCKS5 и HTTP. ' +
    'Для Hysteria2, TUIC или URL-подписок переключитесь на «OpenWrt · Nikki (mihomo)» или «Podkop / HomeProxy (sing-box)».',
    [['Xray: маршрутизация', 'https://xtls.github.io/ru/config/routing.html'],
      ['PassWall2', 'https://github.com/xiaorouji/openwrt-passwall2']],
    'Протоколы ядра.'],
  v2raya: ['v2rayA управляет ядром Xray/V2Ray и применяет RoutingA ко всем поддерживаемым ядром подключениям (VLESS, VMess, Trojan, Shadowsocks и др.). ' +
    'WireGuard и AmneziaWG не входят в RoutingA — для них выберите «WireGuard / AmneziaWG».',
    [['v2rayA: RoutingA', 'https://v2raya.org/en/docs/manual/routinga/'],
      ['v2rayA: OpenWrt', 'https://v2raya.org/en/docs/prologue/installation/openwrt/']]],
  podkop: ['Ядро sing-box (Podkop / HomeProxy) поддерживает VLESS (TCP/WS/gRPC/HTTPUpgrade), VMess, Trojan, Shadowsocks, Hysteria2, TUIC, SOCKS5, HTTP и WireGuard. ' +
    'Для транспорта XHTTP/SplitHTTP выберите «OpenWrt · Xray», а для URL-подписок — «OpenWrt · Nikki (mihomo)».',
    [['Podkop', 'https://podkop.net/'],
      ['sing-box: outbound', 'https://sing-box.sagernet.org/configuration/outbound/']],
    'Протоколы ядра.'],
};
const protoNote = (app) => {
  const p = PROTO[app];
  if (!p) return null;
  const refs = [];
  p[1].forEach(([t, u], i) => { if (i) refs.push(', '); refs.push(link(t, u)); });
  return note(el('b', {}, p[2] || 'WireGuard и AmneziaWG.'), ' ', p[0], ' Источники: ', refs, '.');
};
const count = (f) => (stats && stats.files && stats.files[f] && Number.isFinite(Number(stats.files[f].count))) ? Number(stats.files[f].count) : null;
const n = (x) => (x == null || x === '' || !Number.isFinite(Number(x)) ? '—' : Number(x).toLocaleString('ru-RU'));
const isBypass = (state = st) => state.mode === 'bypass';
const activeListKeys = (mode = st.mode) => (mode === 'bypass' ? BYPASS_LIST_KEYS : LIST_KEYS);
const sel = (state = st) => activeListKeys(state.mode).filter((k) => state.lists.includes(k));
const combo = (state = st) => sel(state).join('_');
const bypassBundleSlug = (lists = sel()) => {
  const clean = BYPASS_LIST_KEYS.filter((k) => lists.includes(k));
  return clean.length === 2 ? 'bypass' : (clean[0] || '');
};
const joinRu = (a) => (a.length < 3 ? a.join(' и ') : a.slice(0, -1).join(', ') + ' и ' + a[a.length - 1]);
const plural = (x, one, few, many) => {
  const m10 = x % 10, m100 = x % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? few : many;
};
function appSupportedActs(appKey, listGroup = st.mode) {
  const app = APPS[appKey];
  if (!app) return ['direct'];
  if (app.side === 's') return ['block'];
  if (appKey === 'amnezia') return ['direct', 'proxy'];
  if (appKey === 'wg') return listGroup === 'bypass' ? ['proxy'] : ['direct', 'proxy'];
  return ['direct', 'proxy', 'block'];
}
function appWhyDisabled(appKey, actKey, listGroup = st.mode) {
  const app = APPS[appKey];
  if (!app) return '';
  if (appKey === 'wg' && actKey === 'direct' && listGroup === 'bypass') return WG_BYPASS_DIRECT_WHY;
  if (app.side === 's' && actKey === 'proxy') return SRV_WHY_PROXY;
  return (app.why && app.why[actKey]) || '';
}
function defaultActFor(appKey, listGroup = st.mode) {
  const acts = appSupportedActs(appKey, listGroup);
  if (APPS[appKey] && APPS[appKey].side === 's') return 'block';
  if (listGroup === 'bypass' && acts.includes('proxy')) return 'proxy';
  if (listGroup === 'runet' && acts.includes('direct')) return 'direct';
  return acts[0];
}
function applyState(next) {
  const mode = next && next.mode === 'bypass' ? 'bypass' : 'runet';
  const validKeys = activeListKeys(mode);
  const cleanLists = validKeys.filter((k) => Array.isArray(next.lists) && next.lists.includes(k));
  const app = APP_KEYS.includes(next.app) ? next.app : 'xray';
  const supported = appSupportedActs(app, mode);
  const act = supported.includes(next.act) ? next.act : defaultActFor(app, mode);
  const wg = (app === 'wg' && act === 'proxy') ? 'compact' : (next.wg === 'full' ? 'full' : 'compact');
  Object.assign(st, next, { mode, lists: cleanLists, app, act, wg });
}

// ── Ultra-short bijective preset keys (#<0..f><app>[<mods>] & #p<0..3><app>[<mods>]), legacy hash fallback & Share QR ──
function encodePreset(state = st) {
  if (state.mode === 'bypass') {
    let mask = 0;
    BYPASS_LIST_KEYS.forEach((k, idx) => {
      if (state.lists.includes(k)) mask |= (1 << idx);
    });
    let mods = '';
    const defAct = defaultActFor(state.app, 'bypass');
    const sup = appSupportedActs(state.app, 'bypass');
    if (state.act === 'block' && defAct !== 'block' && sup.includes('block')) mods += 'b';
    else if (state.act === 'direct' && defAct !== 'direct' && sup.includes('direct')) mods += 'e';
    if (DOMIP.includes(state.app)) {
      if (state.dom && !state.ip) mods += 'd';
      else if (!state.dom && state.ip) mods += 'n';
      else if (!state.dom && !state.ip) mods += '0';
    }
    if ((state.app === 'xray' || state.app === 'xkeen' || state.app === 'openwrt-xray' || state.app === 'v2raya') && state.xray === 'inline') mods += 'i';
    else if (state.app === 'xkeen-mihomo' && state.xkeenMihomo === 'openwrt') mods += 'f';
    if (state.app !== 'goinst') {
      if (state.dns === 'gg') mods += 'g';
      else if (state.dns === 'off') mods += 'o';
    }
    if (state.app === 'xkeen') {
      if (state.xkeenInbound === 'tproxy') mods += 'y';
      else if (state.xkeenInbound === 'redirect') mods += 'r';
    }
    if (state.plat && state.plat !== DEFAULT_PLAT[state.app] && PLAT_SHORT[state.plat] && platHasApp(state.plat, state.app)) {
      mods += PLAT_SHORT[state.plat];
    }
    return 'p' + mask.toString(16) + APP_SHORT[state.app] + mods;
  }
  let mask = 0;
  LIST_KEYS.forEach((k, idx) => {
    if (state.lists.includes(k)) mask |= (1 << idx);
  });
  let mods = '';
  const sup = appSupportedActs(state.app, 'runet');
  if (APPS[state.app].acts.length > 1 && state.act === 'block') mods += 'b';
  else if (state.act === 'proxy' && sup.includes('proxy')) mods += 'v';
  if (DOMIP.includes(state.app)) {
    if (state.dom && !state.ip) mods += 'd';
    else if (!state.dom && state.ip) mods += 'n';
    else if (!state.dom && !state.ip) mods += '0';
  }
  if ((state.app === 'xray' || state.app === 'xkeen' || state.app === 'openwrt-xray' || state.app === 'v2raya') && state.xray === 'inline') mods += 'i';
  else if ((state.app === 'wg' && state.act !== 'proxy' && state.wg === 'full') || (state.app === 'xkeen-mihomo' && state.xkeenMihomo === 'openwrt')) mods += 'f';
  if (state.app !== 'goinst') {
    if (state.dns === 'gg') mods += 'g';
    else if (state.dns === 'off') mods += 'o';
  }
  if (state.app === 'xkeen') {
    if (state.xkeenInbound === 'tproxy') mods += 'y';
    else if (state.xkeenInbound === 'redirect') mods += 'r';
  }
  if (state.plat && state.plat !== DEFAULT_PLAT[state.app] && PLAT_SHORT[state.plat] && platHasApp(state.plat, state.app)) {
    mods += PLAT_SHORT[state.plat];
  }
  return mask.toString(16) + APP_SHORT[state.app] + mods;
}
function decodeShortPreset(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.toLowerCase();
  if (STATIC_ANCHORS.has(s)) return null;
  const pm = s.match(/^p([0-3])([xmhidkrawec3sguvp])([bedn0ifgoyrpawmlt]{0,6})$/);
  if (pm) {
    const mask = parseInt(pm[1], 16);
    const app = SHORT_APP[pm[2]];
    const mods = pm[3];
    if (!app) return null;
    if (new Set(mods).size !== mods.length) return null;
    let actCount = 0;
    let domIpCount = 0;
    let modeCount = 0;
    let dnsCount = 0;
    let inboundCount = 0;
    let platCount = 0;
    let platMod = null;
    for (const ch of mods) {
      if (ch === 'b' || ch === 'e') actCount++;
      else if (ch === 'd' || ch === 'n' || ch === '0') domIpCount++;
      else if (ch === 'i' || ch === 'f') modeCount++;
      else if (ch === 'g' || ch === 'o') dnsCount++;
      else if (ch === 'y' || ch === 'r') inboundCount++;
      else if (SHORT_PLAT[ch]) { platCount++; platMod = SHORT_PLAT[ch]; }
    }
    if (actCount > 1 || domIpCount > 1 || modeCount > 1 || dnsCount > 1 || inboundCount > 1 || platCount > 1) return null;
    const sup = appSupportedActs(app, 'bypass');
    const defAct = defaultActFor(app, 'bypass');
    if (mods.includes('b') && (defAct === 'block' || !sup.includes('block'))) return null;
    if (mods.includes('e') && (defAct === 'direct' || !sup.includes('direct'))) return null;
    if (inboundCount > 0 && app !== 'xkeen') return null;
    if (domIpCount > 0 && !DOMIP.includes(app)) return null;
    if (mods.includes('i') && !(app === 'xray' || app === 'xkeen' || app === 'openwrt-xray' || app === 'v2raya')) return null;
    if (mods.includes('f') && app !== 'xkeen-mihomo') return null;
    if (dnsCount > 0 && app === 'goinst') return null;
    let plat = DEFAULT_PLAT[app];
    if (platMod) {
      if (!platHasApp(platMod, app) || platMod === DEFAULT_PLAT[app]) return null;
      plat = platMod;
    }
    const lists = BYPASS_LIST_KEYS.filter((_, idx) => (mask >> idx) & 1);
    const act = mods.includes('b') ? 'block' : (mods.includes('e') ? 'direct' : defAct);
    const isDomIp = DOMIP.includes(app);
    const dom = isDomIp ? (mods.includes('d') ? true : (mods.includes('n') || mods.includes('0') ? false : true)) : true;
    const ip = isDomIp ? (mods.includes('n') ? true : (mods.includes('d') || mods.includes('0') ? false : true)) : true;
    const xray = ((app === 'xray' || app === 'xkeen' || app === 'openwrt-xray' || app === 'v2raya') && mods.includes('i')) ? 'inline' : 'ext';
    const xkeenMihomo = (app === 'xkeen-mihomo' && mods.includes('f')) ? 'openwrt' : 'xkeen';
    const xkeenInbound = app === 'xkeen'
      ? (mods.includes('y') ? 'tproxy' : mods.includes('r') ? 'redirect' : 'hybrid')
      : 'hybrid';
    const dns = app === 'goinst' ? 'cf' : (mods.includes('g') ? 'gg' : mods.includes('o') ? 'off' : 'cf');
    return { mode: 'bypass', lists, plat, routerBrand: 'all', app, act, dom, ip, wg: 'compact', xray, xkeenMihomo, xkeenInbound, dns };
  }
  const m = s.match(/^([0-9a-f])([xmhidkrawec3sguvp])([bvdn0ifgoyrpawmlt]{0,6})$/);
  if (!m) return null;
  const mask = parseInt(m[1], 16);
  const app = SHORT_APP[m[2]];
  const mods = m[3];
  if (!app) return null;
  if (new Set(mods).size !== mods.length) return null;
  let actCount = 0;
  let domIpCount = 0;
  let modeCount = 0;
  let dnsCount = 0;
  let inboundCount = 0;
  let platCount = 0;
  let platMod = null;
  for (const ch of mods) {
    if (ch === 'b' || ch === 'v') actCount++;
    else if (ch === 'd' || ch === 'n' || ch === '0') domIpCount++;
    else if (ch === 'i' || ch === 'f') modeCount++;
    else if (ch === 'g' || ch === 'o') dnsCount++;
    else if (ch === 'y' || ch === 'r') inboundCount++;
    else if (SHORT_PLAT[ch]) { platCount++; platMod = SHORT_PLAT[ch]; }
  }
  if (actCount > 1 || domIpCount > 1 || modeCount > 1 || dnsCount > 1 || inboundCount > 1 || platCount > 1) return null;
  const supRunet = appSupportedActs(app, 'runet');
  if (mods.includes('v') && !supRunet.includes('proxy')) return null;
  if (mods.includes('v') && app === 'wg' && mods.includes('f')) return null;
  if (inboundCount > 0 && app !== 'xkeen') return null;
  let plat = DEFAULT_PLAT[app];
  if (platMod) {
    if (!platHasApp(platMod, app)) return null;
    plat = platMod;
  }
  const lists = LIST_KEYS.filter((_, idx) => (mask >> idx) & 1);
  const act = mods.includes('v')
    ? 'proxy'
    : ((mods.includes('b') && APPS[app].acts.includes('block')) ? 'block' : APPS[app].acts[0]);
  const isDomIp = DOMIP.includes(app);
  const dom = isDomIp ? (mods.includes('d') ? true : (mods.includes('n') || mods.includes('0') ? false : true)) : true;
  const ip = isDomIp ? (mods.includes('n') ? true : (mods.includes('d') || mods.includes('0') ? false : true)) : true;
  const xray = ((app === 'xray' || app === 'xkeen' || app === 'openwrt-xray' || app === 'v2raya') && mods.includes('i')) ? 'inline' : 'ext';
  const wg = (app === 'wg' && act !== 'proxy' && mods.includes('f')) ? 'full' : 'compact';
  const xkeenMihomo = (app === 'xkeen-mihomo' && mods.includes('f')) ? 'openwrt' : 'xkeen';
  const xkeenInbound = app === 'xkeen'
    ? (mods.includes('y') ? 'tproxy' : mods.includes('r') ? 'redirect' : 'hybrid')
    : 'hybrid';
  const dns = app === 'goinst' ? 'cf' : (mods.includes('g') ? 'gg' : mods.includes('o') ? 'off' : 'cf');
  return { mode: 'runet', lists, plat, routerBrand: 'all', app, act, dom, ip, wg, xray, xkeenMihomo, xkeenInbound, dns };
}
function decodeFriendlyAlias(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.toLowerCase();
  if (STATIC_ANCHORS.has(s)) return null;
  if (!Object.prototype.hasOwnProperty.call(FRIENDLY_ALIASES, s)) return null;
  return decodeShortPreset(FRIENDLY_ALIASES[s]);
}
function parsePresetToken(raw) {
  const s = String(raw || '').trim().replace(/^[#?]/, '').trim();
  if (!s) return null;
  const short = decodeShortPreset(s);
  if (short) return short;
  const alias = decodeFriendlyAlias(s);
  if (alias) return alias;
  if (!s.includes('=')) return null;
  const p = new URLSearchParams(s);
  if (p.has('p')) {
    const pv = (p.get('p') || '').trim();
    const fromP = decodeShortPreset(pv) || decodeFriendlyAlias(pv);
    if (fromP) return fromP;
  }
  if (!LEGACY_KEYS.some((k) => p.has(k))) return null;
  const next = defaultState();
  const rawMode = (p.get('mode') || '').trim().toLowerCase();
  if (rawMode === 'bypass') {
    next.mode = 'bypass';
    next.lists = ['geoblock'];
    next.act = 'proxy';
  }
  if (p.has('lists')) {
    const lv = p.get('lists').trim();
    if (lv === 'none') {
      next.lists = [];
    } else {
      const items = lv.split(',').map((item) => item.trim()).filter(Boolean);
      if (rawMode !== 'runet' && next.mode !== 'bypass') {
        const hasBypass = items.some((item) => BYPASS_LIST_KEYS.includes(item));
        const hasRunet = items.some((item) => LIST_KEYS.includes(item));
        if (hasBypass && !hasRunet) {
          next.mode = 'bypass';
          next.act = 'proxy';
        }
      }
      const allowed = activeListKeys(next.mode);
      const picked = [];
      for (const item of items) {
        if (allowed.includes(item) && !picked.includes(item)) picked.push(item);
      }
      if (picked.length) next.lists = picked;
    }
  }
  if (p.has('app')) {
    const a = p.get('app');
    if (APP_KEYS.includes(a)) next.app = a;
  }
  next.plat = DEFAULT_PLAT[next.app] || 'windows';
  if (p.has('plat')) {
    const pl = p.get('plat');
    if (PLAT_KEYS.includes(pl) && platHasApp(pl, next.app)) next.plat = pl;
  }
  if (p.has('flavor')) {
    const fl = p.get('flavor');
    if (fl === 'xkeen' || fl === 'openwrt') next.xkeenMihomo = fl;
  }
  if (p.has('inb')) {
    const inb = p.get('inb');
    if (inb === 'hybrid' || inb === 'tproxy' || inb === 'redirect') next.xkeenInbound = inb;
  }
  const acts = appSupportedActs(next.app, next.mode);
  if (p.has('act') && acts.includes(p.get('act'))) next.act = p.get('act');
  else next.act = defaultActFor(next.app, next.mode);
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
  if (p.has('wg') && !(next.app === 'wg' && next.act === 'proxy')) {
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
      applyState(defaultState());
      incomingCode = null;
      return true;
    }
  } else {
    const fromHash = parsePresetToken(hash);
    if (fromHash) {
      applyState(fromHash);
      incomingCode = fromEvent ? null : encodePreset();
      return true;
    }
  }
  if (!fromEvent) {
    const search = (typeof location !== 'undefined' && location.search) ? location.search : '';
    const fromSearch = parsePresetToken(search);
    if (fromSearch) {
      applyState(fromSearch);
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
          applyState(next);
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
  if ($('share-code')) $('share-code').textContent = '#' + code;
  if ($('share-desc')) $('share-desc').textContent = appHeadingLabel() + ' · ' + ($('res-sub') ? $('res-sub').textContent : '');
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
const SHARE_BG_IDS = ['page', 'jump', 'dog', 'dog-tab', 'dog-mini'];
function setShareBgInert(locked) {
  for (const id of SHARE_BG_IDS) {
    const node = $(id);
    if (node) node.inert = locked;
  }
  if (!locked && $('dog') && $('dog-tab') && $('dog-mini') && $('s1')) dogMode();
}
function openShare() {
  const back = $('share-back');
  if (!back) return;
  refreshShare();
  back.hidden = false;
  back.removeAttribute('hidden');
  setShareBgInert(true);
  const qrBtn = $('qr-btn');
  if (qrBtn) qrBtn.setAttribute('aria-expanded', 'true');
  const target = $('share-copy') || $('share-close') || $('share-sheet');
  if (target && typeof target.focus === 'function') target.focus();
}
function closeShare() {
  const back = $('share-back');
  if (!back || back.hidden) return;
  back.hidden = true;
  setShareBgInert(false);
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

// ── Step tiles & Kaskad K-3 Platform -> App Catalog: built cleanly without focus jumps. ───
function toggleListKey(k, group) {
  if (st.mode !== group) {
    st.mode = group;
    st.lists = [k];
    st.act = defaultActFor(st.app, group);
    if (st.app === 'wg' && st.act === 'proxy') st.wg = 'compact';
    render();
    return;
  }
  const cur = sel();
  st.lists = cur.includes(k)
    ? cur.filter((x) => x !== k)
    : activeListKeys(group).filter((x) => cur.includes(x) || x === k);
  render();
}
const LIST_GROUP_DEFAULT_LOGIC = {
  runet: 'отмеченное — мимо VPN, остальное — через VPN',
  bypass: 'только отмеченное — через VPN, остальное — напрямую',
};
function logicCaptionForAct(act) {
  if (act === 'proxy') return 'только отмеченное — через VPN, остальное — напрямую';
  if (act === 'block') return 'отмеченное не открывается';
  return 'отмеченное — мимо VPN, остальное — через VPN';
}
function renderLists() {
  const box = $('lists');
  if (!box) return;
  for (const b of box.querySelectorAll('[data-k]')) {
    b.setAttribute('aria-checked', String(b.dataset.group === st.mode && st.lists.includes(b.dataset.k)));
  }
  for (const grp of box.querySelectorAll('[data-list-group]')) {
    const g = grp.dataset.listGroup;
    const active = g === st.mode;
    grp.classList.toggle('is-active', active);
    const lbl = grp.querySelector('[data-group-logic]');
    if (lbl) lbl.textContent = logicCaptionForAct(active ? st.act : defaultActFor(st.app, g));
  }
}
function renderAction() {
  const box = $('action');
  if (!box) return;
  const supported = appSupportedActs(st.app, st.mode);
  if (!supported.includes(st.act)) st.act = defaultActFor(st.app, st.mode);
  for (const b of box.querySelectorAll('[data-k]')) {
    const k = b.dataset.k, ok = supported.includes(k), on = st.act === k;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
    if (ok) { b.removeAttribute('aria-disabled'); b.removeAttribute('aria-describedby'); }
    else { b.setAttribute('aria-disabled', 'true'); b.setAttribute('aria-describedby', 'why-' + k); }
    b.querySelector('.ae-pick__h').textContent = ok ? ACTS[k].hint : 'недоступно';
  }
  const off = Object.keys(ACTS).filter((k) => !supported.includes(k));
  $('whys').hidden = !off.length;
  $('whys').replaceChildren(...off.map((k) => el('p', { class: 'ae-why', id: 'why-' + k }, icon('info', true),
    el('span', {}, el('b', {}, ACTS[k].label + ' недоступно.'), ' ', appWhyDisabled(st.app, k, st.mode)))));
}
function buildListGroup(group, heading, defaultLogic, entries, hints) {
  const tiles = Object.entries(entries).map(([k, v]) => {
    const desc = hints && hints[k] ? el('span', { class: 'ae-pick__desc' }, hints[k]) : null;
    const b = el('button', {
      type: 'button',
      class: 'ae-pick ae-pick--list' + (desc ? ' ae-pick--desc' : ''),
      role: 'checkbox',
      'data-k': k,
      'data-group': group,
      'aria-checked': String(st.mode === group && st.lists.includes(k)),
    },
    el('span', { class: 'ae-pick__box', 'aria-hidden': 'true' }, icon('check', true)),
    el('span', { class: 'ae-pick__txt' },
      el('span', { class: 'ae-pick__t' }, v),
      desc,
      el('span', { class: 'ae-pick__h', hidden: '' })));
    b.addEventListener('click', () => toggleListKey(k, group));
    return b;
  });
  return el('div', { class: 'ae-list-grp' + (st.mode === group ? ' is-active' : ''), 'data-list-group': group },
    el('div', { class: 'ae-list-grp__head' },
      el('span', { class: 'ae-list-grp__h' }, heading),
      el('span', { class: 'ae-list-grp__logic', 'data-group-logic': group }, defaultLogic)),
    el('div', { class: 'ae-grid ae-grid--lists' }, tiles));
}
function buildTiles() {
  const listsBox = $('lists');
  if (listsBox) {
    listsBox.replaceChildren(
      buildListGroup('runet', 'Списки Рунета', LIST_GROUP_DEFAULT_LOGIC.runet, LISTS, null),
      buildListGroup('bypass', 'Зарубежные сервисы и ИИ', LIST_GROUP_DEFAULT_LOGIC.bypass, BYPASS_LISTS, BYPASS_HINTS),
    );
  }
  const platBar = $('plat-bar');
  if (platBar) {
    platBar.replaceChildren(...PLAT_KEYS.map((p) => {
      const b = el('button', { type: 'button', class: 'ae-plat-chip', role: 'radio', 'data-plat': p, 'aria-checked': 'false' }, PLAT_LABELS[p]);
      b.addEventListener('click', () => choosePlat(p));
      return b;
    }));
    radioKeys(platBar, (b) => choosePlat(b.dataset.plat));
  }
  const routerBar = $('router-bar');
  if (routerBar) {
    routerBar.replaceChildren(...ROUTER_BRANDS.map(([brand, label]) => {
      const b = el('button', { type: 'button', class: 'ae-plat-chip', role: 'radio', 'data-brand': brand, 'aria-checked': 'false' }, label);
      b.addEventListener('click', () => chooseRouterBrand(brand));
      return b;
    }));
    radioKeys(routerBar, (b) => chooseRouterBrand(b.dataset.brand));
  }
  const appList = $('app-list');
  if (appList) {
    radioKeys(appList, (b) => chooseCatalogRow(b.dataset.k, b.dataset.flavor || ''));
  }
  $('action').replaceChildren(...Object.entries(ACTS).map(([k, v]) => {
    const b = el('button', { type: 'button', class: 'ae-pick', role: 'radio', 'data-k': k },
      el('span', { class: 'ae-pick__t' }, v.label), el('span', { class: 'ae-pick__h' }, v.hint));
    b.addEventListener('click', () => chooseAct(k));
    return b;
  }));
  renderAction();
  radioKeys($('action'), (b) => chooseAct(b.dataset.k));
}
function isCatalogEntryActive(entry) {
  return entry.app === st.app && (!entry.flavor || entry.flavor === st.xkeenMihomo);
}
function choosePlat(plat) {
  if (!PLAT_KEYS.includes(plat) || st.plat === plat) return;
  st.plat = plat;
  st.routerBrand = 'all';
  const entries = CATALOG[plat] || [];
  const keep = entries.find((e) => e.app === st.app && (!e.flavor || e.flavor === st.xkeenMihomo))
    || entries.find((e) => e.app === st.app);
  if (keep) {
    if (keep.flavor) st.xkeenMihomo = keep.flavor;
  } else {
    const pick = entries.find((e) => e.rec) || entries[0];
    if (pick) {
      st.app = pick.app;
      if (pick.flavor) st.xkeenMihomo = pick.flavor;
    }
  }
  if (!appSupportedActs(st.app, st.mode).includes(st.act)) st.act = defaultActFor(st.app, st.mode);
  if (st.app === 'wg' && st.act === 'proxy') st.wg = 'compact';
  render();
}
function chooseRouterBrand(brand) {
  if (st.plat !== 'router' || st.routerBrand === brand) return;
  st.routerBrand = brand;
  if (brand !== 'all') {
    const entries = CATALOG.router || [];
    const cur = entries.find(isCatalogEntryActive);
    if (!cur || cur.brand !== brand) {
      const match = entries.find((e) => e.brand === brand);
      if (match) {
        st.app = match.app;
        if (match.flavor) st.xkeenMihomo = match.flavor;
        if (!appSupportedActs(st.app, st.mode).includes(st.act)) st.act = defaultActFor(st.app, st.mode);
        if (st.app === 'wg' && st.act === 'proxy') st.wg = 'compact';
      }
    }
  }
  render();
}
function chooseCatalogRow(appKey, flavor) {
  if (!APPS[appKey]) return;
  const sameApp = st.app === appKey;
  const sameFlavor = !flavor || st.xkeenMihomo === flavor;
  if (sameApp && sameFlavor) return;
  st.app = appKey;
  if (flavor) st.xkeenMihomo = flavor;
  if (!appSupportedActs(st.app, st.mode).includes(st.act)) st.act = defaultActFor(st.app, st.mode);
  if (st.app === 'wg' && st.act === 'proxy') st.wg = 'compact';
  render();
}
function renderCatalog() {
  const platBar = $('plat-bar');
  const routerWrap = $('router-bar-wrap');
  const routerBar = $('router-bar');
  const appList = $('app-list');
  if (!platBar || !appList) return;
  if (!PLAT_KEYS.includes(st.plat) || !platHasApp(st.plat, st.app)) {
    st.plat = DEFAULT_PLAT[st.app] || 'windows';
  }
  if (st.plat === 'router') {
    const cur = (CATALOG.router || []).find(isCatalogEntryActive);
    if (st.routerBrand !== 'all' && (!cur || cur.brand !== st.routerBrand)) {
      st.routerBrand = 'all';
    }
  } else {
    st.routerBrand = 'all';
  }
  for (const b of platBar.querySelectorAll('[data-plat]')) {
    const on = b.dataset.plat === st.plat;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  }
  if (routerWrap) {
    const showRouter = st.plat === 'router';
    routerWrap.hidden = !showRouter;
    if (showRouter) routerWrap.removeAttribute('hidden');
  }
  if (routerBar) {
    for (const b of routerBar.querySelectorAll('[data-brand]')) {
      const on = b.dataset.brand === st.routerBrand;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
  }
  const entries = (CATALOG[st.plat] || []).filter((e) => st.plat !== 'router' || st.routerBrand === 'all' || e.brand === st.routerBrand);
  const catKey = st.plat + '|' + st.routerBrand;
  if (renderedCatKey !== catKey) {
    renderedCatKey = catKey;
    appList.replaceChildren(...entries.map((entry) => {
      const on = isCatalogEntryActive(entry);
      const ic = entry.icon
        ? el('img', { class: 'ae-cat__ic', src: entry.icon, alt: '', width: '36', height: '36', decoding: 'async' })
        : el('span', { class: 'ae-cat__ic ae-cat__ic--txt', 'aria-hidden': 'true' }, entry.monogram || entry.title.slice(0, 2).toUpperCase());
      const mainBtn = el('button', {
        type: 'button',
        class: 'ae-cat__main',
        role: 'radio',
        'data-k': entry.app,
        'data-flavor': entry.flavor || null,
        'data-brand': entry.brand || null,
        'aria-checked': String(on),
        tabindex: on ? '0' : '-1',
      },
        el('span', { class: 'ae-cat__radio', 'aria-hidden': 'true' }),
        ic,
        el('span', { class: 'ae-cat__tx' },
          el('span', { class: 'ae-cat__n' },
            el('b', {}, entry.title),
            entry.rec ? el('span', { class: 'ae-cat__rec' }, 'Рекомендуем') : null),
          el('span', { class: 'ae-cat__fmt' }, entry.fmt)));
      mainBtn.addEventListener('click', () => chooseCatalogRow(entry.app, entry.flavor || ''));
      const extLabel = entry.extLabel || 'Сайт';
      const extTitle = extLabel + ': ' + entry.title;
      const ext = entry.extUrl
        ? el('div', { class: 'ae-cat__acts' },
          el('a', {
            class: 'ae-cat__ext',
            href: entry.extUrl,
            target: '_blank',
            rel: 'noopener',
            title: extTitle,
            'aria-label': extTitle,
          },
          el('span', { class: 'ae-cat__ext-t' }, extLabel), icon('external', true)))
        : null;
      return el('div', { class: 'ae-cat__row' + (on ? ' is-on' : '') }, mainBtn, ext);
    }));
  } else {
    const rows = appList.querySelectorAll('.ae-cat__row');
    for (const row of rows) {
      const b = row.querySelector('[role="radio"]');
      if (!b) continue;
      const fl = b.dataset.flavor || '';
      const on = b.dataset.k === st.app && (!fl || fl === st.xkeenMihomo);
      row.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
  }
}
function chooseAct(k) {
  if (!appSupportedActs(st.app, st.mode).includes(k) || st.act === k) return;
  st.act = k;
  if (st.app === 'wg' && st.act === 'proxy') st.wg = 'compact';
  render();
}
// Radio groups behave like native radios: arrows move and select, disabled tiles are skipped.
function radioKeys(group, chooseEl) {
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
    chooseEl(next);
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
  renderAction();
  renderLists();
  renderListsNote();
  renderCatalog();

  const proxy = st.act === 'proxy';
  const domip = DOMIP.includes(st.app);
  X.domip.hidden = !domip;
  const hasXrayMode = st.app === 'xray' || st.app === 'xkeen' || st.app === 'openwrt-xray';
  X.xrayBox.hidden = !hasXrayMode;
  X.wgBox.hidden = st.app !== 'wg' || proxy;
  X.dnsBox.hidden = st.app === 'goinst';
  $('extra').hidden = st.app === 'goinst';
  X.dom.checked = st.dom;
  X.ip.checked = st.ip;
  for (const b of X.xray.btns) b.setAttribute('aria-pressed', String(b.dataset.v === st.xray));
  X.xray.hint.textContent = X.xray.opts.find((o) => o[0] === st.xray)[2];
  for (const b of X.wg.btns) b.setAttribute('aria-pressed', String(b.dataset.v === st.wg));
  X.wg.hint.textContent = X.wg.opts.find((o) => o[0] === st.wg)[2];
  for (const b of X.dns.btns) b.setAttribute('aria-pressed', String(b.dataset.v === st.dns));
  X.dns.hint.textContent = st.dns === 'off'
    ? 'оставить текущие настройки DNS'
    : proxy
      ? (hasSplitDns()
        ? 'выбранные списки → ' + DNS_PROVIDERS[st.dns].v4.join(' и ') + ' (через VPN), остальное → Яндекс 77.88.8.8'
        : SPLIT_DNS_APPS.includes(st.app)
          ? 'напрямую → Яндекс ' + RU_DNS.join(' и ') + ' (раздельный DNS по доменам выключен)'
          : 'через VPN → ' + DNS_PROVIDERS[st.dns].v4.join(' и '))
      : (hasSplitDns() && st.act === 'direct')
        ? 'списки → Яндекс 77.88.8.8, остальное → ' + DNS_PROVIDERS[st.dns].v4.join(' и ')
        : app.side === 's'
          ? 'исходящий DNS сервера → ' + DNS_PROVIDERS[st.dns].v4.join(' и ')
          : 'через VPN → ' + DNS_PROVIDERS[st.dns].v4.join(' и ');
  syncPresets();
  syncLookupChrome();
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
function xrayRules(outbound, opts = {}) {
  const r = [];
  const d = dnsInfo();
  const lists = sel();
  const server = Boolean(opts.server);
  if (server) {
    if (d && lists.length && (st.dom || st.ip)) {
      r.push({ type: 'field', ip: d.v4.slice(), outboundTag: 'direct' });
    }
  } else if (outbound === 'proxy') {
    if (RU_DNS.length) r.push({ type: 'field', ip: RU_DNS.slice(), outboundTag: 'direct' });
    if (d) r.push({ type: 'field', ip: d.v4.slice(), outboundTag: 'proxy' });
  } else {
    if (outbound === 'direct' && d && st.dom && lists.length && RU_DNS[0]) {
      r.push({ type: 'field', ip: [RU_DNS[0]], outboundTag: 'direct' });
    }
    if (d) r.push({ type: 'field', ip: d.v4.slice(), outboundTag: 'proxy' });
  }
  if (st.dom && lists.length) r.push({ type: 'field', domain: lists.map((t) => 'ext:aegis-site.dat:' + t), outboundTag: outbound });
  if (st.ip && lists.length) r.push({ type: 'field', ip: lists.map((t) => 'ext:aegis-ip.dat:' + t), outboundTag: outbound });
  if (!server && outbound === 'proxy') {
    r.push({ type: 'field', network: 'tcp,udp', outboundTag: 'direct' });
  }
  return r.map((o) => JSON.stringify(o)).join(',\n');
}
function xrayDnsJson(direct, proxy = false) {
  const d = dnsInfo();
  if (!d) return '';
  if (proxy) {
    const servers = [];
    if (st.dom && st.xray === 'ext' && sel().length) {
      servers.push({ address: d.v4[0], domains: sel().map((t) => 'ext:aegis-site.dat:' + t), skipFallback: true });
    }
    servers.push(...RU_DNS);
    return JSON.stringify({ dns: { servers } }, null, 2);
  }
  const servers = [];
  if (direct && st.dom && st.xray === 'ext' && sel().length) {
    servers.push({ address: RU_DNS[0], domains: sel().map((t) => 'ext:aegis-site.dat:' + t), skipFallback: true });
  }
  servers.push(...d.v4);
  return JSON.stringify({ dns: { servers } }, null, 2);
}
function mihomoYaml(action) {
  const direct = action === 'DIRECT';
  const proxy = action === 'PROXY';
  const d = dnsInfo();
  const blocks = [];
  const cur = sel();
  const slugs = (cur.length === 2 && cur.includes('geoblock') && cur.includes('refilter')) ? ['bypass'] : cur;
  if (d) {
    if (proxy) {
      const dnsLines = [
        'dns:',
        '  enable: true',
        '  respect-rules: true',
        '  default-nameserver:',
        ...RU_DNS.map((ip) => '    - ' + ip),
        '  proxy-server-nameserver:',
        ...RU_DNS.map((ip) => '    - ' + ip),
        '  nameserver:',
        ...RU_DNS.map((ip) => '    - ' + ip),
      ];
      if (st.dom && slugs.length) {
        dnsLines.push('  nameserver-policy:');
        for (const t of slugs) {
          dnsLines.push("    'rule-set:aegis-" + t + "-domain': [" + d.doh + ']');
        }
      }
      blocks.push(dnsLines.join('\n'));
    } else {
      const dnsLines = [
        'dns:',
        '  enable: true',
        '  nameserver:',
        ...d.v4.map((ip) => '    - ' + ip),
      ];
      if (direct && st.dom && slugs.length) {
        dnsLines.push('  nameserver-policy:');
        for (const t of slugs) {
          dnsLines.push("    'rule-set:aegis-" + t + "-domain': [" + RU_DNS.join(', ') + ']');
        }
      }
      blocks.push(dnsLines.join('\n'));
    }
  }
  const prov = [], rules = [];
  if (proxy) {
    for (const ip of RU_DNS) rules.push('  - IP-CIDR,' + ip + '/32,DIRECT,no-resolve');
  } else if (direct && d && st.dom && slugs.length) {
    for (const ip of RU_DNS) rules.push('  - IP-CIDR,' + ip + '/32,DIRECT,no-resolve');
  }
  if (d) {
    for (const ip of d.v4) rules.push('  - IP-CIDR,' + ip + '/32,PROXY,no-resolve');
    try {
      const dohHost = new URL(d.doh).hostname;
      if (dohHost) rules.push('  - DOMAIN,' + dohHost + ',PROXY');
    } catch (e) { /* ignore */ }
  }
  for (const t of slugs) {
    for (const [kind, beh] of [['domain', 'domain'], ['ip', 'ipcidr']]) {
      if ((kind === 'domain' && !st.dom) || (kind === 'ip' && !st.ip)) continue;
      const name = 'aegis-' + t + '-' + kind;
      prov.push('  ' + name + ':\n    type: http\n    behavior: ' + beh + '\n    format: text\n    url: ' + PUB + 'mihomo/' + t + '-' + kind +
        '.txt\n    path: ./rule-set/' + name + '.txt\n    interval: 86400');
      rules.push('  - RULE-SET,' + name + ',' + action + (kind === 'ip' ? ',no-resolve' : ''));
    }
  }
  blocks.push('rule-providers:\n' + prov.join('\n'));
  blocks.push('rules:\n' + rules.join('\n') + (proxy ? '\n  - MATCH,DIRECT' : '\n  # ...дальше ваши правила'));
  return blocks.join('\n\n');
}
// Async parts go into a display:contents box, so they line up in the step like its other parts.
const asyncBox = () => el('div', { class: 'ae-contents' });
async function inlineXray(box, outbound, my, fresh = false) {
  const lists = sel(), useDom = st.dom, useIp = st.ip, d = dnsInfo();
  const domFiles = useDom ? lists.map((t) => 'mihomo/' + t + '-domain.txt') : [];
  const ipFiles = useIp ? lists.map((t) => 'mihomo/' + t + '-ip.txt') : [];
  box.replaceChildren(el('p', { class: 'ae-loading' }, 'Собираю правило из свежих списков…'));
  try {
    const [domTexts, ipTexts] = await Promise.all([
      Promise.all(domFiles.map((f) => getText(f, fresh))),
      Promise.all(ipFiles.map((f) => getText(f, fresh))),
    ]);
    if (my !== gen) return;
    const dom = domTexts.flatMap((t) => t.split(/\r?\n/).filter(Boolean).map((dName) => 'domain:' + dName.replace(/^\+\./, '')));
    const ip = ipTexts.flatMap((t) => t.split(/\r?\n/).filter(Boolean));
    const r = [];
    if (outbound === 'proxy') {
      if (RU_DNS.length) r.push(JSON.stringify({ type: 'field', ip: RU_DNS.slice(), outboundTag: 'direct' }));
      if (d) r.push(JSON.stringify({ type: 'field', ip: d.v4.slice(), outboundTag: 'proxy' }));
    } else {
      if (outbound === 'direct' && d && dom.length && RU_DNS[0]) {
        r.push(JSON.stringify({ type: 'field', ip: [RU_DNS[0]], outboundTag: 'direct' }));
      }
      if (d) r.push(JSON.stringify({ type: 'field', ip: d.v4.slice(), outboundTag: 'proxy' }));
    }
    if (dom.length) r.push(JSON.stringify({ type: 'field', domain: dom, outboundTag: outbound }));
    if (ip.length) r.push(JSON.stringify({ type: 'field', ip, outboundTag: outbound }));
    if (outbound === 'proxy') {
      r.push(JSON.stringify({ type: 'field', network: 'tcp,udp', outboundTag: 'direct' }));
    }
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

// ── Interactive Client-Side File Configurator (strictly RAM-only, zero URL/network leaks) ──
async function loadInlineData(lists, useDom, useIp, fresh = false) {
  const key = lists.join(',') + '|' + (useDom ? 1 : 0) + '|' + (useIp ? 1 : 0);
  if (!fresh && inlineCache.has(key)) return inlineCache.get(key);
  const domFiles = useDom ? lists.map((t) => 'mihomo/' + t + '-domain.txt') : [];
  const ipFiles = useIp ? lists.map((t) => 'mihomo/' + t + '-ip.txt') : [];
  const [domTexts, ipTexts] = await Promise.all([
    Promise.all(domFiles.map((f) => getText(f, fresh))),
    Promise.all(ipFiles.map((f) => getText(f, fresh))),
  ]);
  const domains = domTexts.flatMap((t) => t.split(/\r?\n/).filter(Boolean).map((d) => 'domain:' + d.replace(/^\+\./, '')));
  const ips = ipTexts.flatMap((t) => t.split(/\r?\n/).filter(Boolean));
  const data = { domains, ips, files: [...domFiles, ...ipFiles] };
  inlineCache.set(key, data);
  return data;
}
function cfgSeg(label, opts, currentVal, onSelect) {
  const btns = opts.map(([val, text]) => {
    const b = el('button', { type: 'button', 'data-cfg-v': val, 'aria-pressed': String(val === currentVal) }, text);
    b.addEventListener('click', () => {
      if (val === currentVal) return;
      onSelect(val);
    });
    return b;
  });
  return el('div', { class: 'gx-seg ae-cfg__mode', role: 'group', 'aria-label': label }, btns);
}
function cfgDownloadBtn(filename, content, mime, primary) {
  const b = el('button', {
    type: 'button',
    class: 'ga-btn ' + (primary ? 'ga-btn--primary' : 'ga-btn--tertiary'),
  }, icon('download'), 'Скачать ' + filename);
  b.addEventListener('click', () => downloadTextFile(filename, content, mime || 'text/plain;charset=utf-8'));
  return b;
}
function cfgMaskControls(ta, onClear, extraStart, lockText) {
  const maskIc = icon(cfgState.masked ? 'eye' : 'eye-off', true);
  const maskTxt = el('span', {}, cfgState.masked ? 'Показать' : 'Скрыть');
  const maskBtn = el('button', {
    type: 'button',
    id: 'cfg-mask',
    class: 'ga-btn ga-btn--tertiary ga-btn--sm',
    'aria-pressed': String(cfgState.masked),
  }, maskIc, maskTxt);
  maskBtn.addEventListener('click', () => {
    cfgState.masked = !cfgState.masked;
    ta.classList.toggle('is-masked', cfgState.masked);
    maskBtn.setAttribute('aria-pressed', String(cfgState.masked));
    maskIc.className = iconCls(cfgState.masked ? 'eye' : 'eye-off', true);
    maskTxt.textContent = cfgState.masked ? 'Показать' : 'Скрыть';
  });
  const clearBtn = el('button', {
    type: 'button',
    id: 'cfg-clear',
    class: 'ga-btn ga-btn--ghost ga-btn--sm',
  }, icon('xmark', true), 'Очистить');
  clearBtn.addEventListener('click', () => {
    onClear();
    if (typeof ta.focus === 'function') ta.focus();
  });
  return el('div', { class: 'ae-cfg__bar' },
    el('span', { class: 'ae-cfg__lock' }, icon('shield', true), el('span', {}, lockText || 'Ключ остаётся в браузере')),
    el('div', { class: 'ae-cfg__bar-acts' }, extraStart || null, maskBtn, clearBtn));
}
function cfgNodeChips(cfg, nodes, subs = []) {
  const nodeList = Array.isArray(nodes) ? nodes : [];
  const subList = Array.isArray(subs) ? subs : [];
  if (!nodeList.length && !subList.length) return null;
  const multiNodes = nodeList.length > 1;
  const multiSubs = subList.length > 1;
  const chips = [
    ...nodeList.map((node, i) => {
      const prefix = multiNodes ? 'proxy-' + (i + 1) : '';
      return el('span', { class: 'gx-chip gx-chip--accent' }, el('span', {}, cfg.maskSecretSummary(node, prefix)));
    }),
    ...subList.map((sub, i) => {
      const prefix = multiSubs ? 'sub-' + (i + 1) : '';
      return el('span', { class: 'gx-chip gx-chip--accent' }, el('span', {}, cfg.maskSecretSummary(sub, prefix)));
    }),
  ];
  return el('div', { class: 'ae-cfg__nodes' }, chips);
}
function cfgDiagBlocks(parseErrors, coreErrors, warnings, switchSpec) {
  const blocks = [];
  const parseMsgs = [];
  for (const e of (parseErrors || [])) {
    const msg = typeof e === 'string' ? e : (e && e.reason ? e.reason : '');
    if (msg && !parseMsgs.includes(msg)) parseMsgs.push(msg);
  }
  const coreMsgs = [];
  for (const e of (coreErrors || [])) {
    const msg = typeof e === 'string' ? e : (e && e.reason ? e.reason : '');
    if (msg && !coreMsgs.includes(msg) && !parseMsgs.includes(msg)) coreMsgs.push(msg);
  }
  const warnMsgs = [];
  for (const w of (warnings || [])) {
    const msg = String(w || '').trim();
    if (msg && !warnMsgs.includes(msg) && !parseMsgs.includes(msg) && !coreMsgs.includes(msg)) warnMsgs.push(msg);
  }
  if (switchSpec) {
    const btn = el('button', { type: 'button', class: 'ga-btn ga-btn--primary ga-btn--sm' }, switchSpec.btnLabel);
    btn.addEventListener('click', switchSpec.onSwitch);
    blocks.push(alBtns('warning', 'warn', switchSpec.lead, [btn], switchSpec.body));
  } else {
    for (const msg of coreMsgs) {
      blocks.push(al('warning', 'warn', 'Несовместимо с выбранным ядром:', msg));
    }
  }
  for (const msg of parseMsgs) {
    blocks.push(al('warning', 'warn', 'Не удалось разобрать ключ:', msg));
  }
  for (const msg of warnMsgs) {
    blocks.push(al('plain', 'info', '', msg));
  }
  return blocks;
}
function pathCodeNodes(p) {
  const parts = String(p).split('/');
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    const last = i === parts.length - 1;
    const chunk = last ? parts[i] : parts[i] + '/';
    if (chunk) out.push(chunk);
    if (!last && (i > 0 || parts[i] !== '') && parts[i + 1] !== '') out.push(el('wbr'));
  }
  return out;
}
function fillCfgPath(pathEl, p) {
  pathEl.replaceChildren(icon('file', true), el('code', {}, pathCodeNodes(p)), kvCopyBtn('путь', p));
}
function cfgPathEl(p) {
  const box = el('div', { class: 'ae-cfg__path gx-hint' });
  fillCfgPath(box, p);
  return box;
}
function cfgFileTabs(files) {
  if (!files || !files.length) return null;
  if (cfgState.activeTab < 0 || cfgState.activeTab >= files.length) cfgState.activeTab = 0;
  const labelEl = el('span', { class: 'ae-seglabel ae-cfg__preview-h', id: 'cfg-tabs-h' }, 'Предпросмотр файлов');
  const pathEl = el('div', { class: 'ae-cfg__path gx-hint' });
  const prevEl = el('div', {
    class: 'ae-cfg__preview',
    id: 'cfg-tabpanel',
    role: 'tabpanel',
    'aria-labelledby': 'cfg-tab-' + cfgState.activeTab,
  });
  const tabBtns = files.map((f, idx) => {
    const b = el('button', {
      type: 'button',
      id: 'cfg-tab-' + idx,
      role: 'tab',
      class: 'gx-chip ' + (idx === cfgState.activeTab ? 'gx-chip--accent' : 'gx-chip--tag'),
      'aria-selected': String(idx === cfgState.activeTab),
      'aria-controls': 'cfg-tabpanel',
      tabindex: idx === cfgState.activeTab ? '0' : '-1',
    }, f.filename);
    b.addEventListener('click', () => activate(idx));
    return b;
  });
  const tabList = el('div', { class: 'ae-cfg__tabs', role: 'tablist', 'aria-labelledby': 'cfg-tabs-h' }, tabBtns);
  tabList.addEventListener('keydown', (e) => {
    const i = tabBtns.indexOf(e.target);
    if (i < 0) return;
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % tabBtns.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + tabBtns.length) % tabBtns.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabBtns.length - 1;
    if (next < 0 || next === i) return;
    e.preventDefault();
    activate(next);
    tabBtns[next].focus();
  });
  function activate(idx) {
    cfgState.activeTab = idx;
    const f = files[idx];
    tabBtns.forEach((b, bi) => {
      const on = bi === idx;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      b.classList.toggle('gx-chip--accent', on);
      b.classList.toggle('gx-chip--tag', !on);
    });
    prevEl.setAttribute('aria-labelledby', 'cfg-tab-' + idx);
    pathEl.hidden = !f.path;
    if (f.path) {
      pathEl.removeAttribute('hidden');
      fillCfgPath(pathEl, f.path);
    } else {
      pathEl.replaceChildren();
    }
    prevEl.replaceChildren(code(f.content));
  }
  activate(cfgState.activeTab);
  return el('div', { class: 'ae-contents' }, labelEl, tabList, pathEl, prevEl);
}
function switchCorePreserveKeys(targetPlat, targetApp, targetFlavor, targetModeKey) {
  if (targetPlat && platHasApp(targetPlat, targetApp)) st.plat = targetPlat;
  else if (!platHasApp(st.plat, targetApp)) st.plat = DEFAULT_PLAT[targetApp] || 'windows';
  st.app = targetApp;
  st.routerBrand = 'all';
  if (targetFlavor) st.xkeenMihomo = targetFlavor;
  if (targetModeKey === 'xray') cfgState.xrayMode = 'full';
  else if (targetModeKey === 'mihomo') cfgState.mihomoMode = 'full';
  else if (targetModeKey === 'xkeen') cfgState.xkeenMode = 'lazy';
  else if (targetModeKey === 'xkeen-mihomo' || targetApp === 'xkeen-mihomo') {
    if ((targetFlavor || st.xkeenMihomo) === 'xkeen') cfgState.xkeenMihomoMode = 'lazy';
  }
  else if (targetModeKey === 'openwrt-xray') cfgState.openwrtXrayMode = 'full';
  else if (targetModeKey === 'podkop') cfgState.podkopMode = 'full';
  if (!appSupportedActs(st.app, st.mode).includes(st.act)) st.act = defaultActFor(st.app, st.mode);
  if (st.app === 'wg' && st.act === 'proxy') st.wg = 'compact';
  cfgState.activeTab = 0;
  render();
}
function getLocalSetupUrl() {
  if (!IS_LOCAL || typeof location === 'undefined' || !location.href) return '';
  try {
    return new URL('scripts/aegis-xkeen-setup.sh', location.href).href;
  } catch (e) {
    return '';
  }
}
function getLocalPs1Url() {
  if (!IS_LOCAL || typeof location === 'undefined' || !location.href) return '';
  try {
    return new URL('scripts/aegis-opkg-bootstrap.ps1', location.href).href;
  } catch (e) {
    return '';
  }
}
function cfgSubopt(label, attrName, opts, currentVal, hint, onSelect) {
  const lblId = 'subopt-' + attrName;
  const hintId = lblId + '-h';
  const btns = opts.map(([val, text]) => {
    const b = el('button', {
      type: 'button',
      ['data-' + attrName]: val,
      'aria-pressed': String(val === currentVal),
    }, text);
    b.addEventListener('click', () => {
      if (b.getAttribute('aria-pressed') === 'true') return;
      onSelect(val);
    });
    return b;
  });
  let hintEl = null;
  if (hint && hint.nodeType) {
    hint.setAttribute('id', hintId);
    hintEl = hint;
  } else if (hint) {
    hintEl = el('span', { class: 'gx-hint', id: hintId }, hint);
  }
  return el('div', { class: 'ae-cfg__subopt' },
    el('span', { class: 'ae-seglabel', id: lblId }, label),
    el('div', { class: 'gx-seg', role: 'group', 'aria-labelledby': lblId, 'aria-describedby': hintEl ? hintId : null }, btns),
    hintEl);
}
function buildGuidedWizardDetails(guidedRes) {
  const guidedBoot = guidedRes && typeof guidedRes.guidedBootstrapCmd === 'string' ? guidedRes.guidedBootstrapCmd : '';
  const guidedBdl = guidedRes && typeof guidedRes.guidedBundle === 'string'
    ? guidedRes.guidedBundle
    : (guidedRes && guidedRes.guidedBundle && typeof guidedRes.guidedBundle.text === 'string' ? guidedRes.guidedBundle.text : '');
  if (!guidedRes || !guidedRes.ok || !guidedBoot || !guidedBdl) return null;
  return el('details', { class: 'ae-full' },
    el('summary', {}, 'Пошаговый мастер по SSH (2 кнопки с подтверждением шагов)'),
    el('div', { class: 'ae-cfg__lazy-det' },
      el('p', { class: 'ae-cfg__lazy-note' }, 'Шаг 1 — запустите мастер на роутере по SSH; шаг 2 — вставьте скрытый пакет конфига по запросу мастера.'),
      el('div', { class: 'ae-cfg__lazy-acts' },
        copyBtn('1. Команда запуска мастера', () => guidedBoot, 'ga-btn ga-btn--tertiary ga-btn--sm'),
        copyBtn('2. Пакет конфига', () => guidedBdl, 'ga-btn ga-btn--tertiary ga-btn--sm'))));
}
function buildXkeenLazyPanel(cfg, core, head, lists, my) {
  const isMihomo = core === 'mihomo';
  const xkeenCron = CRON.m + ' ' + CRON.h + ' * * *';
  const localSetupUrl = getLocalSetupUrl();
  const localPs1Url = getLocalPs1Url();
  const outBox = el('div', { class: 'ae-cfg__out' });

  // Lazy Mode always uses Hybrid (TCP+UDP) and entwareMark 0 so router Web UI port 443 is never touched.
  const lazyPill = el('div', { class: 'ae-cfg__lazy-pill' },
    icon('shield', true),
    el('span', {}, isMihomo
      ? 'Hybrid (TCP+UDP · 1181/1182) · порт 443 админки не трогается'
      : 'Hybrid (TCP+UDP) · порт 443 админки не трогается'));

  let inlineAlert = null;
  if (!isMihomo && st.xray === 'inline') {
    const swGeoBtn = el('button', {
      type: 'button',
      id: 'cfg-xk-switch-ext',
      class: 'ga-btn ga-btn--primary ga-btn--sm',
    }, 'Переключить на «Файлы geo (.dat)»');
    swGeoBtn.addEventListener('click', () => {
      st.xray = 'ext';
      render();
    });
    inlineAlert = alBtns(
      'warning',
      'warn',
      'Режим «Правило целиком» не подходит для быстрой вставки:',
      [swGeoBtn],
      'inline-списки слишком велики для вставки в терминал. Переключитесь на «Файлы geo (.dat)» — или ниже доступен офлайн-скрипт .sh.',
    );
  }

  const ta = el('textarea', {
    id: 'cfg-keys',
    class: 'ae-cfg__in' + (cfgState.masked ? ' is-masked' : ''),
    rows: '3',
    placeholder: isMihomo
      ? 'Вставьте VPN-ключ (vless://, hy2://, ss://…) или подписку https://'
      : 'Вставьте VPN-ключ (vless://, trojan://, ss://…) — можно несколько',
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    'aria-label': isMihomo
      ? 'Ключи VPN или подписка для автоустановки XKeen (mihomo)'
      : 'Ключи VPN для автоустановки XKeen',
  });
  ta.value = cfgState.rawKeys;
  ta.addEventListener('input', () => {
    cfgState.rawKeys = ta.value;
    updateXkeenLazy(false);
  });
  const fieldBlock = el('div', { class: 'ae-cfg__field' }, ta);
  const barBlock = cfgMaskControls(ta, () => {
    cfgState.rawKeys = '';
    ta.value = '';
    updateXkeenLazy(false);
  });

  const makeScopeHint = (scope) => {
    const h = scope === 'all'
      ? al('warning', 'warn', '', 'Весь домашний трафик пойдёт через XKeen (без политики xkeen).')
      : el('span', { class: 'gx-hint' }, 'Определит ваше устройство по SSH и добавит его в политику xkeen.');
    h.setAttribute('id', 'subopt-xk-scope-h');
    return h;
  };
  let scopeHintNode = makeScopeHint(cfgState.xkeenScope);
  const scopeSubopt = cfgSubopt('Кого пускать через VPN', 'xk-scope', [
    ['device', 'Только это устройство'],
    ['all', 'Весь дом'],
  ], cfgState.xkeenScope, scopeHintNode, (v) => {
    cfgState.xkeenScope = v;
    for (const b of scopeSubopt.querySelectorAll('[data-xk-scope]')) {
      b.setAttribute('aria-pressed', String(b.dataset.xkScope === v));
    }
    scopeHintNode.remove();
    scopeHintNode = makeScopeHint(v);
    scopeSubopt.append(scopeHintNode);
    updateXkeenLazy(false);
  });

  const hostInp = el('input', {
    type: 'text',
    id: 'cfg-xk-host',
    class: 'gx-input gx-input--mono ae-cfg__txtin',
    placeholder: '192.168.1.1',
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    'aria-label': 'IP роутера',
  });
  hostInp.value = cfgState.xkeenHost;
  hostInp.addEventListener('input', () => {
    cfgState.xkeenHost = hostInp.value;
    updateXkeenLazy(false);
  });

  const portInp = el('input', {
    type: 'text',
    id: 'cfg-xk-port',
    class: 'gx-input gx-input--mono ae-cfg__txtin',
    placeholder: '222',
    inputmode: 'numeric',
    maxlength: '5',
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    'aria-label': 'SSH-порт роутера',
  });
  portInp.value = cfgState.xkeenPort;
  portInp.addEventListener('input', () => {
    cfgState.xkeenPort = portInp.value;
    updateXkeenLazy(false);
  });

  const connRow = el('div', { class: 'ae-cfg__lazy-conn', hidden: cfgState.xkeenOs === 'ssh' ? '' : null },
    el('label', { class: 'ae-cfg__lazy-field', for: 'cfg-xk-host' },
      el('span', { class: 'ae-cfg__opt-lbl' }, 'IP роутера'),
      hostInp),
    el('label', { class: 'ae-cfg__lazy-field', for: 'cfg-xk-port' },
      el('span', { class: 'ae-cfg__opt-lbl' }, 'SSH-порт'),
      portInp));

  const osSubopt = cfgSubopt('Где запускаете', 'xk-os', [
    ['mac', 'Терминал Mac\u00a0/ Linux'],
    ['win', 'Windows (PowerShell)'],
    ['ssh', 'Уже в SSH роутера\u00a0/ телефон'],
  ], cfgState.xkeenOs, null, (v) => {
    cfgState.xkeenOs = v;
    for (const b of osSubopt.querySelectorAll('[data-xk-os]')) {
      b.setAttribute('aria-pressed', String(b.dataset.xkOs === v));
    }
    connRow.hidden = v === 'ssh';
    if (v !== 'ssh') connRow.removeAttribute('hidden');
    updateXkeenLazy(false);
  });

  let activeCopyBtn = null;
  let activeDlBtn = null;
  let activeClearClipBtn = null;
  let activeConsentHint = null;
  const syncConsentUi = () => {
    const okConsent = Boolean(cfgState.xkeenConsent);
    if (okConsent) consentChk.removeAttribute('aria-invalid');
    for (const btn of [activeCopyBtn, activeDlBtn]) {
      if (!btn) continue;
      if (okConsent) {
        btn.removeAttribute('aria-disabled');
        btn.removeAttribute('title');
        btn.removeAttribute('aria-describedby');
      } else {
        btn.setAttribute('aria-disabled', 'true');
        btn.setAttribute('title', 'Отметьте согласие выше');
        btn.setAttribute('aria-describedby', 'cfg-xk-consent-hint');
      }
    }
    if (activeClearClipBtn) {
      const strongClear = okConsent || Boolean(cfgState.xkeenCopied);
      activeClearClipBtn.classList.toggle('ga-btn--tertiary', strongClear);
      activeClearClipBtn.classList.toggle('ga-btn--ghost', !strongClear);
    }
    if (activeConsentHint) {
      activeConsentHint.hidden = okConsent;
      if (!okConsent) activeConsentHint.removeAttribute('hidden');
    }
  };

  const consentChk = el('input', { type: 'checkbox', id: 'cfg-xk-consent' });
  consentChk.checked = Boolean(cfgState.xkeenConsent);
  consentChk.addEventListener('change', () => {
    cfgState.xkeenConsent = consentChk.checked;
    syncConsentUi();
  });
  const consentRow = el('label', { class: 'gx-check' },
    consentChk,
    el('span', {}, isMihomo
      ? 'Установить XKeen (mihomo) и правила Aegis на роутер, включить автозапуск и автообновление (с автооткатом при сбое)'
      : 'Установить XKeen и правила Aegis на роутер, включить автозапуск и автообновление (с автооткатом при сбое)'));

  const lazyOpts = el('div', { class: 'ae-cfg__lazy-opts' }, scopeSubopt, osSubopt, connRow, consentRow);

  function updateXkeenLazy(freshInline) {
    if (my !== gen) return;
    activeCopyBtn = null;
    activeDlBtn = null;
    activeClearClipBtn = null;
    activeConsentHint = null;

    const sshErrors = [];
    const needConn = cfgState.xkeenOs !== 'ssh';
    if (needConn && typeof cfg.normalizeRouterHost === 'function') {
      const hCheck = cfg.normalizeRouterHost(cfgState.xkeenHost);
      hostInp.setAttribute('aria-invalid', String(!hCheck.ok));
      if (!hCheck.ok && hCheck.error) sshErrors.push(hCheck.error);
    } else {
      hostInp.removeAttribute('aria-invalid');
    }
    if (needConn && typeof cfg.normalizeRouterPort === 'function') {
      const pCheck = cfg.normalizeRouterPort(cfgState.xkeenPort);
      portInp.setAttribute('aria-invalid', String(!pCheck.ok));
      if (!pCheck.ok && pCheck.error) sshErrors.push(pCheck.error);
    } else {
      portInp.removeAttribute('aria-invalid');
    }

    if (!cfgState.rawKeys.trim()) {
      const blocks = [
        el('div', { class: 'ae-cfg__lazy-empty' },
          icon('info', true),
          el('span', {}, isMihomo
            ? '1. Вставьте ключ или подписку выше → 2. Отметьте согласие → 3. Скачайте файл или скопируйте команду.'
            : '1. Вставьте ключ выше → 2. Отметьте согласие → 3. Скачайте файл или скопируйте команду.')),
        sshErrors.length ? al('warning', 'warn', 'Проверьте SSH:', sshErrors.join(' ')) : null,
      ];
      outBox.replaceChildren(...blocks.filter(Boolean));
      return;
    }

    const isInline = !isMihomo && st.xray === 'inline';
    const inlineKey = lists.join(',') + '|' + (st.dom ? 1 : 0) + '|' + (st.ip ? 1 : 0);
    let inlineData = null;
    if (isInline) {
      if (!freshInline && inlineCache.has(inlineKey)) {
        inlineData = inlineCache.get(inlineKey);
      } else {
        outBox.replaceChildren(el('p', { class: 'ae-loading' }, 'Собираю inline-списки для офлайн-скрипта XKeen…'));
        loadInlineData(lists, st.dom, st.ip, freshInline).then(() => {
          if (my !== gen) return;
          updateXkeenLazy(false);
        }).catch(() => {
          if (my !== gen) return;
          const retry = retryBtn(() => {
            if (my !== gen) return;
            inlineCache.delete(inlineKey);
            updateXkeenLazy(true);
          });
          outBox.replaceChildren(alBtns('plain', 'info', '', [retry], 'Не удалось скачать списки для inline-режима. Повторите попытку или выберите «Файлы geo».'));
        });
        return;
      }
    }

    const extracted = cfg.extractInputs(cfgState.rawKeys);
    const oneshotOpts = {
      core,
      nodes: extracted.nodes,
      subs: extracted.subs,
      lists,
      act: st.act,
      dom: st.dom,
      ip: st.ip,
      dns: st.dns,
      dnsProviders: DNS_PROVIDERS,
      ruDns: RU_DNS,
      entwareMark: 0,
      pubBase: PUB,
      scope: cfgState.xkeenScope,
      routerHost: needConn ? cfgState.xkeenHost : '192.168.1.1',
      routerPort: needConn ? cfgState.xkeenPort : '222',
      autoUpdate: true,
      autoStart: true,
      cron: xkeenCron,
      localSetupUrl,
      localPs1Url,
    };
    if (!isMihomo) {
      oneshotOpts.inlineData = inlineData;
      oneshotOpts.inboundMode = 'hybrid';
      oneshotOpts.outboundTagFallback = cfgState.outboundTag.trim() || 'vless-reality';
    }
    const oneshot = cfg.buildXkeenOneshot(oneshotOpts);

    let switchSpec = null;
    if (isMihomo) {
      if (oneshot.suggestCore === 'xray') {
        switchSpec = {
          lead: 'Нужно ядро Xray.',
          body: 'mihomo не поддерживает транспорт XHTTP/SplitHTTP — переключитесь в один клик, ваш ключ сохранится.',
          btnLabel: 'Переключить на XKeen (Xray)',
          onSwitch: () => switchCorePreserveKeys('router', 'xkeen', null, 'xkeen'),
        };
      }
    } else if (oneshot.suggestCore === 'mihomo' || extracted.subs.length > 0) {
      switchSpec = {
        lead: 'Нужно ядро mihomo.',
        body: 'Xray не поддерживает Hysteria2, TUIC, h2 и URL-подписки — переключитесь в один клик, ваш ключ сохранится.',
        btnLabel: 'Переключить на XKeen (mihomo)',
        onSwitch: () => switchCorePreserveKeys('router', 'xkeen-mihomo', 'xkeen'),
      };
    }

    const sshErrBlock = sshErrors.length ? al('warning', 'warn', 'Проверьте SSH:', sshErrors.join(' ')) : null;
    const suppressEmptyFallback = isMihomo && extracted.nodes.length === 0 && extracted.subs.length === 0 && extracted.errors.length > 0;
    const coreErrors = suppressEmptyFallback
      ? []
      : (oneshot.errors || []).filter((e) => {
        const msg = typeof e === 'string' ? e : (e && e.reason ? e.reason : '');
        return msg && !sshErrors.includes(msg);
      });

    const ready = isMihomo
      ? Boolean(oneshot.ok && oneshot.hasProxies)
      : Boolean(oneshot.ok && Array.isArray(oneshot.validNodes) && oneshot.validNodes.length > 0);
    const oneshotWarns = (ready || !extracted.errors.length) ? (oneshot.warnings || []) : [];
    const blocks = [
      cfgNodeChips(cfg, oneshot.validNodes, isMihomo ? oneshot.validSubs : []),
      sshErrBlock,
      ...cfgDiagBlocks(extracted.errors, coreErrors, [...extracted.warnings, ...oneshotWarns], switchSpec),
    ];

    if (ready) {
      const selectedCmd = cfgState.xkeenOs === 'win'
        ? (oneshot.windowsPsCmd || '')
        : (cfgState.xkeenOs === 'ssh' ? (oneshot.routerSshCmd || '') : (oneshot.macosLinuxCmd || ''));

      let previewDetails = null;
      if (!isInline) {
        previewDetails = el('details', { class: 'ae-full' },
          el('summary', {}, 'Показать содержимое команды (вставить вручную)'),
          el('div', { class: 'gx-code' }, el('code', {}, selectedCmd)));

        const copyIc = icon('copy', false);
        const copyTxt = el('span', {}, 'Скопировать команду');
        const copyLazyBtn = el('button', {
          type: 'button',
          id: 'cfg-xk-copy',
          class: 'ga-btn ga-btn--primary',
        }, copyIc, copyTxt);
        let copyTimer = 0;
        let copyBusy = false;
        copyLazyBtn.addEventListener('click', () => {
          if (!cfgState.xkeenConsent) {
            clearTimeout(copyTimer);
            consentChk.setAttribute('aria-invalid', 'true');
            copyIc.className = iconCls('warn', false);
            copyTxt.textContent = 'Отметьте согласие выше';
            if (typeof consentRow.scrollIntoView === 'function') {
              consentRow.scrollIntoView({ block: 'nearest' });
            }
            if (typeof consentChk.focus === 'function') consentChk.focus();
            copyTimer = setTimeout(() => {
              copyIc.className = iconCls('copy', false);
              copyTxt.textContent = 'Скопировать команду';
            }, 2000);
            return;
          }
          if (copyBusy) return;
          copyBusy = true;
          clearTimeout(copyTimer);
          const cmdText = String(selectedCmd || '');
          if (!cmdText || !navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
            copyBusy = false;
            if (previewDetails) previewDetails.open = true;
            copyTxt.textContent = 'Не вышло — откройте команду ниже';
            copyTimer = setTimeout(() => {
              copyIc.className = iconCls('copy', false);
              copyTxt.textContent = 'Скопировать команду';
            }, 2400);
            return;
          }
          // Call navigator.clipboard.writeText synchronously inside click handler for Safari activation.
          Promise.resolve(navigator.clipboard.writeText(cmdText)).then(() => {
            cfgState.xkeenCopied = true;
            syncConsentUi();
            copyLazyBtn.classList.add('is-done');
            copyIc.className = iconCls('check', false);
            copyTxt.textContent = 'Скопировано';
          }, () => {
            copyLazyBtn.classList.remove('is-done');
            if (previewDetails) previewDetails.open = true;
            copyTxt.textContent = 'Не вышло — откройте команду ниже';
          }).finally(() => {
            copyBusy = false;
            copyTimer = setTimeout(() => {
              copyLazyBtn.classList.remove('is-done');
              copyIc.className = iconCls('copy', false);
              copyTxt.textContent = 'Скопировать команду';
            }, 2000);
          });
        });

        const dlLabel = cfgState.xkeenOs === 'win' ? 'Скачать файл (.cmd)' : 'Скачать файл (.sh)';
        const dlIc = icon('download', false);
        const dlTxt = el('span', {}, dlLabel);
        const dlLazyBtn = el('button', {
          type: 'button',
          id: 'cfg-xk-dl-lazy',
          class: 'ga-btn ga-btn--tertiary ae-cfg__lazy-dl',
        }, dlIc, dlTxt);
        let dlTimer = 0;
        dlLazyBtn.addEventListener('click', () => {
          if (!cfgState.xkeenConsent) {
            clearTimeout(dlTimer);
            consentChk.setAttribute('aria-invalid', 'true');
            dlIc.className = iconCls('warn', false);
            dlTxt.textContent = 'Отметьте согласие выше';
            if (typeof consentRow.scrollIntoView === 'function') {
              consentRow.scrollIntoView({ block: 'nearest' });
            }
            if (typeof consentChk.focus === 'function') consentChk.focus();
            dlTimer = setTimeout(() => {
              dlIc.className = iconCls('download', false);
              dlTxt.textContent = dlLabel;
            }, 2000);
            return;
          }
          clearTimeout(dlTimer);
          const launcher = typeof oneshot.buildLazyLauncherFile === 'function'
            ? oneshot.buildLazyLauncherFile(cfgState.xkeenOs)
            : null;
          if (!launcher || !launcher.filename || !launcher.content) {
            if (previewDetails) previewDetails.open = true;
            dlIc.className = iconCls('warn', false);
            dlTxt.textContent = 'Не вышло — откройте команду ниже';
            dlTimer = setTimeout(() => {
              dlIc.className = iconCls('download', false);
              dlTxt.textContent = dlLabel;
            }, 2400);
            return;
          }
          downloadTextFile(launcher.filename, launcher.content, launcher.mime || 'text/plain;charset=utf-8');
          dlLazyBtn.classList.add('is-done');
          dlIc.className = iconCls('check', false);
          dlTxt.textContent = 'Скачано: ' + launcher.filename;
          dlTimer = setTimeout(() => {
            dlLazyBtn.classList.remove('is-done');
            dlIc.className = iconCls('download', false);
            dlTxt.textContent = dlLabel;
          }, 2200);
        });

        const clearIc = icon('xmark', false);
        const clearTxt = el('span', {}, 'Очистить буфер');
        const clearClipBtn = el('button', {
          type: 'button',
          id: 'cfg-xk-clear-clip',
          class: 'ga-btn ' + ((cfgState.xkeenConsent || cfgState.xkeenCopied) ? 'ga-btn--tertiary' : 'ga-btn--ghost'),
        }, clearIc, clearTxt);
        let clearTimer = 0;
        clearClipBtn.addEventListener('click', () => {
          clearTimeout(clearTimer);
          if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
            clearTxt.textContent = 'Не удалось очистить';
            clearTimer = setTimeout(() => {
              clearIc.className = iconCls('xmark', false);
              clearTxt.textContent = 'Очистить буфер';
            }, 2000);
            return;
          }
          Promise.resolve(navigator.clipboard.writeText(' ')).then(() => {
            clearClipBtn.classList.add('is-done');
            clearIc.className = iconCls('check', false);
            clearTxt.textContent = 'Буфер очищен';
          }, () => {
            clearClipBtn.classList.remove('is-done');
            clearTxt.textContent = 'Не удалось очистить';
          }).finally(() => {
            clearTimer = setTimeout(() => {
              clearClipBtn.classList.remove('is-done');
              clearIc.className = iconCls('xmark', false);
              clearTxt.textContent = 'Очистить буфер';
            }, 2000);
          });
        });

        const consentHint = el('p', {
          id: 'cfg-xk-consent-hint',
          class: 'ae-cfg__lazy-note ae-cfg__lazy-note--warn',
        }, 'Отметьте согласие выше, чтобы скачать файл или скопировать команду.');
        activeCopyBtn = copyLazyBtn;
        activeDlBtn = dlLazyBtn;
        activeClearClipBtn = clearClipBtn;
        activeConsentHint = consentHint;
        syncConsentUi();

        const actsRow = el('div', { class: 'ae-cfg__lazy-acts' }, copyLazyBtn, dlLazyBtn, clearClipBtn);
        const clipNote = el('p', { class: 'ae-cfg__lazy-note' }, 'Файл с VPN-ключом сам очистится после успешной установки. Историю буфера ОС (Win+V, Maccy) очистите отдельно.');
        const prereqLead = cfgState.xkeenOs === 'ssh'
          ? 'До запуска (1 раз в роутере): '
          : 'Запускается на этом ПК: ';
        const prereqBody = cfgState.xkeenOs === 'ssh'
          ? 'включены OPKG, SSH (порт 222), модули Netfilter и IPv6.'
          : 'нужен диск ext4 (или встроенная память ≥ 90 МБ). Если OPKG на роутере ещё нет — скрипт сам зайдёт в веб-панель роутера и развернёт всё с нуля.';
        const step1Text = cfgState.xkeenOs === 'win'
          ? '1. Запустите скачанный install-aegis-xkeen.cmd (двойной клик; если Windows покажет SmartScreen → «Подробнее → Выполнить») или вставьте команду в PowerShell: сначала скрипт проверит пароли роутера (admin) и SSH/OPKG (root, по умолчанию keenetic) до установки, затем настроит роутер без повторных запросов пароля.'
          : (cfgState.xkeenOs === 'ssh'
            ? '1. Войдите на роутер по SSH (root, порт 222) в Termius / терминале и вставьте команду — либо перенесите install-aegis-xkeen-router.sh на роутер и выполните sh install-aegis-xkeen-router.sh.'
            : '1. Запустите скачанный файл в Терминале (sh ~/Downloads/install-aegis-xkeen.sh) или вставьте команду в Терминал на ПК (не входя заранее в SSH роутера): сначала скрипт проверит пароли роутера (admin) и SSH/OPKG (root, по умолчанию keenetic) до установки, затем настроит роутер без повторных запросов пароля.');
        const needRuCheck = st.act === 'direct' && lists.some((t) => t === 'yandex' || t === 'whitelist');
        const step2Text = cfgState.xkeenOs === 'ssh'
          ? '2. Скрипт проверит ключ, настроит XKeen и откатит изменения при сбое (таймер 180 сек).'
          : (st.act === 'proxy'
            ? '2. Скрипт проверит ключ, настроит роутер и сверит прямой канал + обход с этого ПК (автооткат за 180 сек).'
            : needRuCheck
              ? '2. Скрипт проверит ключ, настроит роутер и сверит VPN + Рунет с этого ПК (автооткат за 180 сек).'
              : '2. Скрипт проверит ключ, настроит роутер и сверит VPN-туннель с этого ПК (автооткат за 180 сек).');
        const microSteps = el('div', { class: 'ae-cfg__lazy-steps' },
          el('p', { class: 'ae-cfg__lazy-prereq' },
            el('b', {}, prereqLead),
            prereqBody),
          el('ul', { class: 'ae-cfg__lazy-list' },
            el('li', {}, step1Text),
            el('li', {}, step2Text)));

        blocks.push(actsRow, consentHint, clipNote, microSteps, previewDetails);
      }

      // Details #2: Offline PC script fallback (auto-opened when Xray st.xray === 'inline').
      const offName = oneshot.offlineScriptName || 'aegis-xkeen-oneshot.sh';
      const offStatus = el('div', { class: 'ae-contents' });
      const offBtn = el('button', {
        type: 'button',
        id: 'cfg-xk-offline-dl',
        class: 'ga-btn ga-btn--tertiary ga-btn--sm',
      }, icon('download', true), 'Скачать ' + offName);
      let offBusy = false;
      const runOfflineDownload = async () => {
        if (offBusy) return;
        offBusy = true;
        offBtn.setAttribute('aria-busy', 'true');
        offStatus.replaceChildren();
        try {
          const r = await fetchWithTimeout(XKEEN_SETUP_REL);
          if (!r || !r.ok) throw new Error('HTTP ' + (r ? r.status : 'network'));
          const setupText = await r.text();
          if (typeof oneshot.buildOfflineScript !== 'function') throw new Error('offline builder unavailable');
          const offlineScript = oneshot.buildOfflineScript(setupText);
          if (!offlineScript) throw new Error('SHA-256 mismatch for aegis-xkeen-setup.sh');
          downloadTextFile(offName, offlineScript, 'text/x-shellscript;charset=utf-8');
        } catch (e) {
          if (my !== gen) return;
          const retry = retryBtn(() => runOfflineDownload());
          const errMsg = e && /SHA-256/i.test(String(e.message || ''))
            ? 'Контрольная сумма SHA-256 шаблона ./scripts/aegis-xkeen-setup.sh не совпала (подмена или устаревший кэш). Обновите страницу и повторите.'
            : 'Не удалось скачать шаблон ./scripts/aegis-xkeen-setup.sh. Проверьте сеть и повторите.';
          offStatus.replaceChildren(alBtns('plain', 'info', '', [retry], errMsg));
        } finally {
          offBtn.removeAttribute('aria-busy');
          offBusy = false;
        }
      };
      offBtn.addEventListener('click', () => { runOfflineDownload(); });

      const pNormOff = typeof cfg.normalizeRouterPort === 'function' ? cfg.normalizeRouterPort(cfgState.xkeenPort) : null;
      const offPortDisp = (pNormOff && pNormOff.ok && pNormOff.port) ? pNormOff.port : '222';
      const offCmdNodes = [];
      let showsWinOffline = false;
      if (cfgState.xkeenOs === 'win') {
        if (oneshot.offlineWinCmd) {
          showsWinOffline = true;
          offCmdNodes.push(el('div', { class: 'ae-cfg__lazy-cmd' },
            el('span', { class: 'ae-cfg__opt-lbl' }, 'Windows (PowerShell):'),
            code(oneshot.offlineWinCmd)));
        }
      } else if (cfgState.xkeenOs === 'mac') {
        if (oneshot.offlineMacCmd) {
          offCmdNodes.push(el('div', { class: 'ae-cfg__lazy-cmd' },
            el('span', { class: 'ae-cfg__opt-lbl' }, 'macOS / Linux:'),
            code(oneshot.offlineMacCmd)));
        }
      } else {
        if (oneshot.offlineMacCmd) {
          offCmdNodes.push(el('div', { class: 'ae-cfg__lazy-cmd' },
            el('span', { class: 'ae-cfg__opt-lbl' }, 'macOS / Linux (с ПК):'),
            code(oneshot.offlineMacCmd)));
        }
        if (oneshot.offlineWinCmd) {
          showsWinOffline = true;
          offCmdNodes.push(el('div', { class: 'ae-cfg__lazy-cmd' },
            el('span', { class: 'ae-cfg__opt-lbl' }, 'Windows (PowerShell, с ПК):'),
            code(oneshot.offlineWinCmd)));
        }
      }

      const offlineDetails = el('details', { class: 'ae-full', open: isInline ? '' : null },
        el('summary', {}, 'Если на роутере заблокирован GitHub (офлайн-скрипт для ПК)'),
        el('div', { class: 'ae-cfg__lazy-det' },
          offBtn,
          offStatus,
          ...offCmdNodes,
          showsWinOffline
            ? el('p', { class: 'ae-cfg__lazy-note' }, 'Для Windows в офлайн-режиме OPKG и SSH (порт ' + offPortDisp + ') должны быть уже включены на роутере.')
            : null,
          el('p', { class: 'ae-cfg__lazy-note' }, 'Не оставляйте файл в «Загрузках» iCloud / OneDrive — внутри ваш VPN-ключ (команда выше удаляет его после переноса).')));

      blocks.push(offlineDetails);
    }

    // Details #3: ChatGPT / routing diagnostics and 1-command rollback (kept mounted while editing host/port).
    if (extracted.nodes.length > 0 || (isMihomo && extracted.subs.length > 0)) {
      const hNormDiag = typeof cfg.normalizeRouterHost === 'function' ? cfg.normalizeRouterHost(cfgState.xkeenHost) : null;
      const pNormDiag = typeof cfg.normalizeRouterPort === 'function' ? cfg.normalizeRouterPort(cfgState.xkeenPort) : null;
      const diagHost = (hNormDiag && hNormDiag.ok && hNormDiag.host) ? hNormDiag.host : '192.168.1.1';
      const diagPort = (pNormDiag && pNormDiag.ok && pNormDiag.port) ? pNormDiag.port : '222';
      const isDirectSsh = cfgState.xkeenOs === 'ssh';
      const diagCmd = isDirectSsh ? 'aegis-xkeen-diag' : ('ssh -p ' + diagPort + ' root@' + diagHost + ' aegis-xkeen-diag');
      const rbCmd = isDirectSsh ? 'aegis-xkeen-rollback' : ('ssh -p ' + diagPort + ' root@' + diagHost + ' aegis-xkeen-rollback');
      const diagDetails = el('details', { class: 'ae-full' },
        el('summary', {}, 'Диагностика ChatGPT / маршрутов и откат'),
        el('div', { class: 'ae-cfg__lazy-det' },
          el('div', { class: 'ae-cfg__lazy-cmd' },
            el('span', { class: 'ae-cfg__opt-lbl' }, isDirectSsh
              ? 'Безопасный отчёт без секретов и IP сервера (в SSH роутера):'
              : 'Безопасный отчёт без секретов и IP сервера (с ПК по SSH или в SSH роутера: aegis-xkeen-diag):'),
            code(diagCmd)),
          el('div', { class: 'ae-cfg__lazy-cmd' },
            el('span', { class: 'ae-cfg__opt-lbl' }, isDirectSsh
              ? 'Полный откат в 1 команду (в SSH роутера):'
              : 'Полный откат в 1 команду (с ПК по SSH или в SSH роутера: aegis-xkeen-rollback):'),
            code(rbCmd))));
      blocks.push(diagDetails);
    }

    outBox.replaceChildren(...blocks.filter(Boolean));
  }

  updateXkeenLazy(false);
  return el('div', { class: 'ae-cfg' }, head, lazyPill, inlineAlert, fieldBlock, barBlock, lazyOpts, outBox);
}
function buildConfiguratorPanel(kind, my) {
  const cfg = getCfg();
  if (!cfg) return null;
  const lists = sel();
  const d = dnsInfo();
  const outBox = el('div', { class: 'ae-cfg__out' });

  if (kind === 'xkeen') {
    const hasOneshot = typeof cfg.buildXkeenOneshot === 'function';
    const xkeenMode = (cfgState.xkeenMode === 'lazy' && !hasOneshot) ? 'full' : cfgState.xkeenMode;
    const xkeenCron = CRON.m + ' ' + CRON.h + ' * * *';
    const localSetupUrl = getLocalSetupUrl();
    const localPs1Url = getLocalPs1Url();
    const modeOpts = hasOneshot
      ? [['lazy', 'Lazy mode'], ['full', 'Файлы'], ['rules', 'Без ключа']]
      : [['full', 'Файлы'], ['rules', 'Без ключа']];
    const modeSeg = cfgSeg('Режим сборки XKeen', modeOpts, xkeenMode, (v) => {
      cfgState.xkeenMode = v;
      cfgState.activeTab = 0;
      renderOut();
    });
    const head = el('div', { class: 'ae-cfg__head' },
      el('span', { class: 'ae-cfg__title' }, icon('key', true), el('span', {}, xkeenMode === 'lazy' ? 'Lazy mode (режим ленивого) · XKeen (Xray)' : 'Конфигуратор файлов XKeen (Xray)')),
      modeSeg);

    if (xkeenMode === 'lazy') {
      return buildXkeenLazyPanel(cfg, 'xray', head, lists, my);
    }

    const inbHints = {
      hybrid: 'Рекомендуется: TCP через Redirect, UDP/QUIC через TProxy (порты 1181 / 1191).',
      redirect: 'Только TCP (без UDP/QUIC) — если прошивка роутера не поддерживает TProxy.',
    };
    const inbHint = st.xkeenInbound === 'tproxy'
      ? al('warning', 'warn', 'Освободите порт 443:', 'в веб-панели Keenetic («Пользователи и доступ») смените HTTPS-порт, например на 8443.')
      : (inbHints[st.xkeenInbound] || inbHints.hybrid);
    const inbSubopt = cfgSubopt('Режим перехвата (03_inbounds.json)', 'inb', [
      ['hybrid', 'Hybrid (TCP+UDP)'],
      ['tproxy', 'TProxy (порт 443)'],
      ['redirect', 'Redirect (только TCP)'],
    ], st.xkeenInbound, inbHint, (v) => {
      st.xkeenInbound = v;
      render();
    });
    let fieldBlock = null;
    let barBlock = null;
    let optsBlock = null;

    if (xkeenMode === 'full') {
      const ta = el('textarea', {
        id: 'cfg-keys',
        class: 'ae-cfg__in' + (cfgState.masked ? ' is-masked' : ''),
        rows: '3',
        placeholder: 'Вставьте VPN-ключ (vless://, trojan://, ss://…) — можно несколько',
        autocomplete: 'off',
        autocapitalize: 'off',
        spellcheck: 'false',
        'aria-label': 'Ключи VPN для сборки файлов XKeen',
      });
      ta.value = cfgState.rawKeys;
      ta.addEventListener('input', () => {
        cfgState.rawKeys = ta.value;
        updateXkeen(false);
      });
      fieldBlock = el('div', { class: 'ae-cfg__field' }, ta);
      barBlock = cfgMaskControls(ta, () => {
        cfgState.rawKeys = '';
        ta.value = '';
        updateXkeen(false);
      });
      const markChk = el('input', { type: 'checkbox', id: 'cfg-mark-chk' });
      markChk.checked = Boolean(cfgState.entwareMark);
      markChk.addEventListener('change', () => {
        cfgState.entwareMark = markChk.checked;
        updateXkeen(false);
      });
      optsBlock = el('div', { class: 'ae-cfg__opts' },
        el('label', { class: 'gx-check' }, markChk, el('span', {}, 'Добавить sockopt.mark: 255', el('small', {}, 'нужен для xkeen -pr; выключите при xkeen -pbr'))));
    } else {
      const tagInp = el('input', {
        type: 'text',
        id: 'cfg-tag-in',
        class: 'gx-input gx-input--mono ae-cfg__txtin',
        placeholder: 'vless-reality',
        autocomplete: 'off',
        autocapitalize: 'off',
        spellcheck: 'false',
        'aria-label': 'Тег VPN-выхода outboundTag',
      });
      tagInp.value = cfgState.outboundTag;
      tagInp.addEventListener('input', () => {
        cfgState.outboundTag = tagInp.value;
        updateXkeen(false);
      });
      optsBlock = el('div', { class: 'ae-cfg__opts' },
        el('label', { class: 'ae-cfg__opt-row' },
          el('span', { class: 'ae-cfg__opt-lbl' }, 'Тег VPN-выхода (outboundTag):'),
          tagInp));
    }

    function updateXkeen(freshInline) {
      if (my !== gen) return;
      const inlineKey = lists.join(',') + '|' + (st.dom ? 1 : 0) + '|' + (st.ip ? 1 : 0);
      let inlineData = null;
      if (st.xray === 'inline') {
        if (!freshInline && inlineCache.has(inlineKey)) {
          inlineData = inlineCache.get(inlineKey);
        } else {
          outBox.replaceChildren(el('p', { class: 'ae-loading' }, 'Собираю inline-списки для файлов XKeen…'));
          loadInlineData(lists, st.dom, st.ip, freshInline).then(() => {
            if (my !== gen) return;
            updateXkeen(false);
          }).catch(() => {
            if (my !== gen) return;
            const retry = retryBtn(() => {
              if (my !== gen) return;
              inlineCache.delete(inlineKey);
              updateXkeen(true);
            });
            outBox.replaceChildren(alBtns('plain', 'info', '', [retry], 'Не удалось скачать списки для inline-режима. Повторите попытку или выберите «Файлы geo».'));
          });
          return;
        }
      }
      const extracted = xkeenMode === 'full'
        ? cfg.extractInputs(cfgState.rawKeys)
        : { nodes: [], subs: [], errors: [], warnings: [] };
      const res = cfg.buildXkeenFiles({
        nodes: extracted.nodes,
        subs: extracted.subs,
        lists,
        act: st.act,
        dom: st.dom,
        ip: st.ip,
        dns: st.dns,
        dnsProviders: DNS_PROVIDERS,
        ruDns: RU_DNS,
        inlineData,
        inboundMode: st.xkeenInbound,
        outboundTagFallback: cfgState.outboundTag.trim() || 'vless-reality',
        entwareMark: xkeenMode === 'full' && cfgState.entwareMark ? 255 : 0,
        pubBase: PUB,
      });
      const wantMihomo = res.suggestCore === 'mihomo' || extracted.subs.length > 0;
      const switchSpec = wantMihomo ? {
        lead: 'Нужно ядро mihomo.',
        body: 'Xray не поддерживает Hysteria2, TUIC, h2 и URL-подписки — переключитесь в один клик, ваш ключ сохранится.',
        btnLabel: 'Переключить на XKeen (mihomo)',
        onSwitch: () => switchCorePreserveKeys('router', 'xkeen-mihomo', 'xkeen'),
      } : null;
      const hasFiles = Boolean(res.ok && Array.isArray(res.files) && (xkeenMode !== 'full' || (Array.isArray(res.validNodes) && res.validNodes.length > 0) || !extracted.errors.length));
      const files = hasFiles ? res.files : [];
      const dlSections = [];
      if (files.length > 1) {
        const allBtn = el('button', {
          type: 'button',
          class: 'ga-btn ga-btn--primary',
        }, icon('download'), 'Скачать все файлы (' + files.length + ')');
        allBtn.addEventListener('click', () => {
          files.forEach((f, idx) => {
            const trigger = () => downloadTextFile(f.filename, f.content, f.mime || 'text/plain;charset=utf-8');
            if (idx === 0) trigger();
            else setTimeout(trigger, idx * 160);
          });
        });
        dlSections.push(el('div', { class: 'ae-cfg__dl-main' }, allBtn));
        dlSections.push(el('div', { class: 'ae-cfg__dl-grid' }, files.map((f) => {
          const b = el('button', {
            type: 'button',
            class: 'ga-btn ga-btn--tertiary ga-btn--sm',
            title: 'Скачать ' + f.filename,
            'aria-label': 'Скачать ' + f.filename,
          }, icon('download', true), f.filename);
          b.addEventListener('click', () => downloadTextFile(f.filename, f.content, f.mime || 'text/plain;charset=utf-8'));
          return b;
        })));
      } else if (files.length === 1) {
        dlSections.push(el('div', { class: 'ae-cfg__dl-main' }, cfgDownloadBtn(files[0].filename, files[0].content, files[0].mime, true)));
      }
      if (files.length > 0 && st.xray === 'ext') {
        const datBtns = [
          st.dom ? dl('xray/aegis-site.dat', null, true) : null,
          st.ip ? dl('xray/aegis-ip.dat', null, true) : null,
        ].filter(Boolean);
        if (datBtns.length) dlSections.push(el('div', { class: 'ae-cfg__dl-dat' }, datBtns));
      }
      const dlBlock = dlSections.length ? el('div', { class: 'ae-cfg__dl' }, dlSections) : null;
      const readyList = st.xray === 'ext'
        ? (st.dns !== 'off' ? '03_inbounds, 05_routing, 02_dns и xkeen.json' : '03_inbounds, 05_routing и xkeen.json')
        : (st.dns !== 'off' ? '03_inbounds, 05_routing и 02_dns' : '03_inbounds и 05_routing');
      const emptyHint = (xkeenMode === 'full' && !cfgState.rawKeys.trim())
        ? el('p', { class: 'gx-hint' }, 'Без ключа готовы ' + readyList + '; вставьте ключ для 04_outbounds.')
        : null;

      let guidedDetails = null;
      if (xkeenMode === 'full' && st.xray === 'ext' && hasOneshot && res.ok && Array.isArray(res.validNodes) && res.validNodes.length > 0) {
        const guidedRes = cfg.buildXkeenOneshot({
          nodes: extracted.nodes,
          subs: extracted.subs,
          lists,
          act: st.act,
          dom: st.dom,
          ip: st.ip,
          dns: st.dns,
          dnsProviders: DNS_PROVIDERS,
          ruDns: RU_DNS,
          inlineData: null,
          inboundMode: st.xkeenInbound,
          outboundTagFallback: cfgState.outboundTag.trim() || 'vless-reality',
          entwareMark: cfgState.entwareMark ? 255 : 0,
          pubBase: PUB,
          scope: cfgState.xkeenScope,
          routerHost: '192.168.1.1',
          routerPort: '222',
          autoUpdate: true,
          autoStart: true,
          cron: xkeenCron,
          localSetupUrl,
          localPs1Url,
        });
        guidedDetails = buildGuidedWizardDetails(guidedRes);
      }

      outBox.replaceChildren(
        ...[
          cfgNodeChips(cfg, res.validNodes),
          emptyHint,
          ...cfgDiagBlocks(extracted.errors, res.errors, [...extracted.warnings, ...(res.warnings || [])], switchSpec),
          dlBlock,
          guidedDetails,
          cfgFileTabs(files),
        ].filter(Boolean),
      );
    }
    updateXkeen(false);
    return el('div', { class: 'ae-cfg' }, head, inbSubopt, fieldBlock, barBlock, optsBlock, outBox);
  }

  if (kind === 'xkeen-mihomo') {
    const hasOneshot = typeof cfg.buildXkeenOneshot === 'function';
    const isXkeenFlavor = st.xkeenMihomo === 'xkeen';
    const mihomoMode = isXkeenFlavor
      ? ((cfgState.xkeenMihomoMode === 'lazy' && !hasOneshot) ? 'full' : cfgState.xkeenMihomoMode)
      : 'full';
    const xkeenCron = CRON.m + ' ' + CRON.h + ' * * *';
    const localSetupUrl = getLocalSetupUrl();
    const localPs1Url = getLocalPs1Url();
    const flavorSeg = cfgSeg('Прошивка роутера для mihomo', [
      ['xkeen', 'Keenetic\u00a0· XKeen'],
      ['openwrt', 'OpenWrt · Nikki / OpenClash'],
    ], st.xkeenMihomo, (v) => {
      st.xkeenMihomo = v;
      st.routerBrand = 'all';
      render();
    });
    const modeSeg = (isXkeenFlavor && hasOneshot)
      ? cfgSeg('Режим сборки XKeen (mihomo)', [
        ['lazy', 'Lazy mode'],
        ['full', 'Файл config.yaml'],
      ], mihomoMode, (v) => {
        cfgState.xkeenMihomoMode = v;
        cfgState.activeTab = 0;
        renderOut();
      })
      : null;
    const head = el('div', { class: 'ae-cfg__head' },
      el('span', { class: 'ae-cfg__title' }, icon('key', true), el('span', {}, (isXkeenFlavor && mihomoMode === 'lazy') ? 'Lazy mode (режим ленивого) · XKeen (mihomo)' : 'Конфигуратор config.yaml (mihomo)')),
      flavorSeg,
      modeSeg);

    if (isXkeenFlavor && mihomoMode === 'lazy') {
      return buildXkeenLazyPanel(cfg, 'mihomo', head, lists, my);
    }

    const ta = el('textarea', {
      id: 'cfg-keys',
      class: 'ae-cfg__in' + (cfgState.masked ? ' is-masked' : ''),
      rows: '3',
      placeholder: 'Вставьте VPN-ключ (vless://, hy2://, ss://…), подписку https:// или текст из Telegram',
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      'aria-label': 'Ключи VPN или ссылка подписки для mihomo',
    });
    ta.value = cfgState.rawKeys;
    ta.addEventListener('input', () => {
      cfgState.rawKeys = ta.value;
      updateRouterMihomo();
    });
    const barBlock = cfgMaskControls(ta, () => {
      cfgState.rawKeys = '';
      ta.value = '';
      updateRouterMihomo();
    });
    let optNode;
    if (isXkeenFlavor) {
      const markChk = el('input', { type: 'checkbox', id: 'cfg-mark-chk' });
      markChk.checked = Boolean(cfgState.mihomoMark);
      markChk.addEventListener('change', () => {
        cfgState.mihomoMark = markChk.checked;
        updateRouterMihomo();
      });
      optNode = el('label', { class: 'gx-check' }, markChk, el('span', {}, 'Entware routing-mark: 255', el('small', {}, 'нужен для xkeen -pr; выключите при xkeen -pbr')));
    } else {
      const tunChk = el('input', { type: 'checkbox', id: 'cfg-tun-chk' });
      tunChk.checked = Boolean(cfgState.openwrtTun);
      tunChk.addEventListener('change', () => {
        cfgState.openwrtTun = tunChk.checked;
        updateRouterMihomo();
      });
      optNode = el('label', { class: 'gx-check' }, tunChk, el('span', {}, 'TUN-режим', el('small', {}, 'auto-route и перехват DNS (dns-hijack) для OpenWrt')));
    }
    const optsBlock = el('div', { class: 'ae-cfg__opts' }, optNode);

    function updateRouterMihomo() {
      if (my !== gen) return;
      const extracted = cfg.extractInputs(cfgState.rawKeys);
      const res = cfg.buildMihomoConfig({
        flavor: st.xkeenMihomo,
        nodes: extracted.nodes,
        subs: extracted.subs,
        lists,
        act: st.act,
        dom: st.dom,
        ip: st.ip,
        dns: st.dns,
        dnsProviders: DNS_PROVIDERS,
        ruDns: RU_DNS,
        entwareMark: isXkeenFlavor ? (cfgState.mihomoMark ? 255 : 0) : 0,
        openwrtTun: st.xkeenMihomo === 'openwrt' ? Boolean(cfgState.openwrtTun) : false,
        pubBase: PUB,
      });
      const switchSpec = res.suggestCore === 'xray' ? {
        lead: 'Нужно ядро Xray.',
        body: 'mihomo не поддерживает транспорт XHTTP/SplitHTTP — переключитесь в один клик, ваш ключ сохранится.',
        btnLabel: st.xkeenMihomo === 'openwrt' ? 'Переключить на OpenWrt · Xray' : 'Переключить на XKeen (Xray)',
        onSwitch: () => (st.xkeenMihomo === 'openwrt'
          ? switchCorePreserveKeys('router', 'openwrt-xray', null, 'openwrt-xray')
          : switchCorePreserveKeys('router', 'xkeen', null, 'xkeen')),
      } : null;
      const fname = res.filename || 'config.yaml';
      const pathText = res.path || (st.xkeenMihomo === 'openwrt' ? '/etc/nikki/profiles/aegis.yaml' : '/opt/etc/mihomo/config.yaml');
      const isEmptyInput = !cfgState.rawKeys.trim();
      const hasConfig = Boolean(res.ok && res.content && (res.hasProxies || !extracted.errors.length));
      const rawResWarns = (hasConfig || !extracted.errors.length) ? (res.warnings || []) : [];
      // Suppress configurator's empty-proxy warning when input is empty; emptyHint explains the downloadable template.
      const resWarns = isEmptyInput
        ? rawResWarns.filter((w) => !w.startsWith('Ключи и подписки не добавлены'))
        : rawResWarns;
      const emptyHint = isEmptyInput
        ? el('p', { class: 'gx-hint' }, 'Без ключа готов шаблон config.yaml с правилами Aegis; вставьте ключ или подписку https:// для секции прокси.')
        : null;
      let guidedDetails = null;
      if (isXkeenFlavor && hasOneshot && res.ok && res.hasProxies) {
        const guidedRes = cfg.buildXkeenOneshot({
          core: 'mihomo',
          nodes: extracted.nodes,
          subs: extracted.subs,
          lists,
          act: st.act,
          dom: st.dom,
          ip: st.ip,
          dns: st.dns,
          dnsProviders: DNS_PROVIDERS,
          ruDns: RU_DNS,
          entwareMark: cfgState.mihomoMark ? 255 : 0,
          pubBase: PUB,
          scope: cfgState.xkeenScope,
          routerHost: '192.168.1.1',
          routerPort: '222',
          autoUpdate: true,
          autoStart: true,
          cron: xkeenCron,
          localSetupUrl,
          localPs1Url,
        });
        guidedDetails = buildGuidedWizardDetails(guidedRes);
      }
      outBox.replaceChildren(
        ...[
          cfgNodeChips(cfg, res.validNodes, res.validSubs),
          emptyHint,
          ...cfgDiagBlocks(extracted.errors, res.errors, [...extracted.warnings, ...resWarns], switchSpec),
          hasConfig ? el('div', { class: 'ae-cfg__dl' }, cfgDownloadBtn(fname, res.content, res.mime || 'text/yaml;charset=utf-8', true)) : null,
          guidedDetails,
          hasConfig ? cfgPathEl(pathText) : null,
          hasConfig ? el('div', { class: 'ae-cfg__preview' }, code(res.content)) : null,
        ].filter(Boolean),
      );
    }
    updateRouterMihomo();
    return el('div', { class: 'ae-cfg' }, head, el('div', { class: 'ae-cfg__field' }, ta), barBlock, optsBlock, outBox);
  }

  if (kind === 'openwrt-xray') {
    const head = el('div', { class: 'ae-cfg__head' },
      el('span', { class: 'ae-cfg__title' }, icon('key', true), el('span', {}, 'Конфигуратор OpenWrt · Xray (config.json)')));
    const owrtHints = {
      tproxy: 'Прозрачный перехват TCP+UDP на порту 1181 (fwmark 255) для nftables/iptables.',
      hybrid: 'TCP через Redirect, UDP/QUIC через TProxy на порту 1181 (fwmark 255).',
      socks: 'Локальные прокси SOCKS5 :10808 и HTTP :10809 на 0.0.0.0 — без TProxy.',
    };
    const inbSubopt = cfgSubopt('Входящий трафик (OpenWrt Xray)', 'owrt-inb', [
      ['tproxy', 'TProxy :1181'],
      ['hybrid', 'Hybrid :1181'],
      ['socks', 'SOCKS5 / HTTP :10808'],
    ], cfgState.openwrtXrayInbound, owrtHints[cfgState.openwrtXrayInbound] || owrtHints.tproxy, (v) => {
      cfgState.openwrtXrayInbound = v;
      cfgState.activeTab = 0;
      renderOut();
    });
    const ta = el('textarea', {
      id: 'cfg-keys',
      class: 'ae-cfg__in' + (cfgState.masked ? ' is-masked' : ''),
      rows: '3',
      placeholder: 'Вставьте один или несколько VPN-ключей (vless://, trojan://, ss://…) или текст из Telegram',
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      'aria-label': 'Ключи VPN для сборки /etc/xray/config.json на OpenWrt',
    });
    ta.value = cfgState.rawKeys;
    ta.addEventListener('input', () => {
      cfgState.rawKeys = ta.value;
      updateOpenWrtXray(false);
    });
    const barBlock = cfgMaskControls(ta, () => {
      cfgState.rawKeys = '';
      ta.value = '';
      updateOpenWrtXray(false);
    });

    function updateOpenWrtXray(freshInline) {
      if (my !== gen) return;
      const inlineKey = lists.join(',') + '|' + (st.dom ? 1 : 0) + '|' + (st.ip ? 1 : 0);
      let inlineData = null;
      if (st.xray === 'inline') {
        if (!freshInline && inlineCache.has(inlineKey)) {
          inlineData = inlineCache.get(inlineKey);
        } else {
          outBox.replaceChildren(el('p', { class: 'ae-loading' }, 'Собираю inline-списки для OpenWrt Xray…'));
          loadInlineData(lists, st.dom, st.ip, freshInline).then(() => {
            if (my !== gen) return;
            updateOpenWrtXray(false);
          }).catch(() => {
            if (my !== gen) return;
            const retry = retryBtn(() => {
              if (my !== gen) return;
              inlineCache.delete(inlineKey);
              updateOpenWrtXray(true);
            });
            outBox.replaceChildren(alBtns('plain', 'info', '', [retry], 'Не удалось скачать списки для inline-режима. Повторите попытку или выберите «Файлы geo».'));
          });
          return;
        }
      }
      const datBtns = st.xray === 'ext'
        ? [st.dom ? dl('xray/aegis-site.dat', null, true) : null, st.ip ? dl('xray/aegis-ip.dat', null, true) : null].filter(Boolean)
        : [];
      if (!cfgState.rawKeys.trim()) {
        const updaterBtn = st.xray === 'ext' && typeof cfg.buildOpenWrtUpdaterScript === 'function'
          ? cfgDownloadBtn('aegis-openwrt-update.sh', cfg.buildOpenWrtUpdaterScript(PUB, 'openwrt-xray'), 'text/x-shellscript;charset=utf-8', false)
          : null;
        outBox.replaceChildren(
          ...[
            el('p', { class: 'gx-hint' }, 'Вставьте VPN-ключ для сборки /etc/xray/config.json.'),
            (updaterBtn || datBtns.length)
              ? el('div', { class: 'ae-cfg__dl' },
                updaterBtn ? el('div', { class: 'ae-cfg__dl-main' }, updaterBtn) : null,
                datBtns.length ? el('div', { class: 'ae-cfg__dl-dat' }, datBtns) : null)
              : null,
          ].filter(Boolean),
        );
        return;
      }
      const extracted = cfg.extractInputs(cfgState.rawKeys);
      const res = cfg.buildOpenWrtXrayFiles({
        nodes: extracted.nodes,
        subs: extracted.subs,
        lists,
        act: st.act,
        dom: st.dom,
        ip: st.ip,
        dns: st.dns,
        dnsProviders: DNS_PROVIDERS,
        ruDns: RU_DNS,
        inlineData,
        inboundMode: cfgState.openwrtXrayInbound,
        pubBase: PUB,
      });
      const wantMihomo = res.suggestCore === 'mihomo' || extracted.subs.length > 0;
      const switchSpec = wantMihomo ? {
        lead: 'Нужно ядро mihomo.',
        body: 'Xray не поддерживает Hysteria2, TUIC, h2 и URL-подписки — переключитесь в один клик, ваш ключ сохранится.',
        btnLabel: 'Переключить на OpenWrt · Nikki (mihomo)',
        onSwitch: () => switchCorePreserveKeys('router', 'xkeen-mihomo', 'openwrt'),
      } : null;
      const files = res.ok && Array.isArray(res.files) ? res.files : [];
      const dlSections = [];
      if (files.length > 1) {
        const allBtn = el('button', {
          type: 'button',
          class: 'ga-btn ga-btn--primary',
        }, icon('download'), 'Скачать все файлы (' + files.length + ')');
        allBtn.addEventListener('click', () => {
          files.forEach((f, idx) => {
            const trigger = () => downloadTextFile(f.filename, f.content, f.mime || 'text/plain;charset=utf-8');
            if (idx === 0) trigger();
            else setTimeout(trigger, idx * 160);
          });
        });
        dlSections.push(el('div', { class: 'ae-cfg__dl-main' }, allBtn));
        dlSections.push(el('div', { class: 'ae-cfg__dl-grid' }, files.map((f) => {
          const b = el('button', {
            type: 'button',
            class: 'ga-btn ga-btn--tertiary ga-btn--sm',
            title: 'Скачать ' + f.filename,
            'aria-label': 'Скачать ' + f.filename,
          }, icon('download', true), f.filename);
          b.addEventListener('click', () => downloadTextFile(f.filename, f.content, f.mime || 'text/plain;charset=utf-8'));
          return b;
        })));
      } else if (files.length === 1) {
        dlSections.push(el('div', { class: 'ae-cfg__dl-main' }, cfgDownloadBtn(files[0].filename, files[0].content, files[0].mime, true)));
      }
      if (files.length > 0 && datBtns.length) {
        dlSections.push(el('div', { class: 'ae-cfg__dl-dat' }, datBtns));
      }
      outBox.replaceChildren(
        ...[
          cfgNodeChips(cfg, res.validNodes),
          ...cfgDiagBlocks(extracted.errors, res.errors, [...extracted.warnings, ...(res.warnings || [])], switchSpec),
          dlSections.length ? el('div', { class: 'ae-cfg__dl' }, dlSections) : null,
          cfgFileTabs(files),
        ].filter(Boolean),
      );
    }
    updateOpenWrtXray(false);
    return el('div', { class: 'ae-cfg' }, head, inbSubopt, el('div', { class: 'ae-cfg__field' }, ta), barBlock, outBox);
  }

  if (kind === 'podkop') {
    const head = el('div', { class: 'ae-cfg__head' },
      el('span', { class: 'ae-cfg__title' }, icon('key', true), el('span', {}, 'Конфигуратор sing-box (OpenWrt)')));
    const curSbMode = cfgState.openwrtTun ? 'tun' : 'tproxy';
    const sbHints = {
      tun: 'Виртуальный интерфейс tun0 (auto_route + strict_route) — проще для Podkop и sing-box.',
      tproxy: 'Прозрачный перехват TProxy на порту 1181 через nftables / HomeProxy.',
    };
    const inbSubopt = cfgSubopt('Режим входящего трафика (sing-box)', 'sb-inb', [
      ['tun', 'TUN (tun0)'],
      ['tproxy', 'TProxy (:1181)'],
    ], curSbMode, sbHints[curSbMode], (v) => {
      cfgState.openwrtTun = v === 'tun';
      renderOut();
    });
    const ta = el('textarea', {
      id: 'cfg-keys',
      class: 'ae-cfg__in' + (cfgState.masked ? ' is-masked' : ''),
      rows: '3',
      placeholder: 'Вставьте VPN-ключ (vless://, hy2://, tuic://, trojan://, ss://…) или текст из Telegram',
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      'aria-label': 'Ключи VPN для сборки конфига sing-box на OpenWrt',
    });
    ta.value = cfgState.rawKeys;
    ta.addEventListener('input', () => {
      cfgState.rawKeys = ta.value;
      updatePodkop();
    });
    const barBlock = cfgMaskControls(ta, () => {
      cfgState.rawKeys = '';
      ta.value = '';
      updatePodkop();
    });

    function updatePodkop() {
      if (my !== gen) return;
      if (!cfgState.rawKeys.trim()) {
        outBox.replaceChildren(
          el('p', { class: 'gx-hint' }, 'Вставьте VPN-ключ для сборки готового /etc/sing-box/config.json.'),
        );
        return;
      }
      const extracted = cfg.extractInputs(cfgState.rawKeys);
      const res = cfg.buildSingBoxConfig({
        flavor: 'openwrt',
        openwrtTun: Boolean(cfgState.openwrtTun),
        nodes: extracted.nodes,
        subs: extracted.subs,
        lists,
        act: st.act,
        dom: st.dom,
        ip: st.ip,
        dns: st.dns,
        dnsProviders: DNS_PROVIDERS,
        ruDns: RU_DNS,
        pubBase: PUB,
      });
      let switchSpec = null;
      if (res.suggestCore === 'xray') {
        switchSpec = {
          lead: 'Нужно ядро Xray.',
          body: 'sing-box не поддерживает транспорт XHTTP/SplitHTTP — переключитесь в один клик, ваш ключ сохранится.',
          btnLabel: 'Переключить на OpenWrt · Xray',
          onSwitch: () => switchCorePreserveKeys('router', 'openwrt-xray', null, 'openwrt-xray'),
        };
      } else if (res.suggestCore === 'mihomo' || extracted.subs.length > 0) {
        switchSpec = {
          lead: 'Нужно ядро mihomo.',
          body: 'sing-box не загружает ссылки подписок напрямую — переключитесь на OpenWrt · Nikki (mihomo), ссылка сохранится.',
          btnLabel: 'Переключить на OpenWrt · Nikki (mihomo)',
          onSwitch: () => switchCorePreserveKeys('router', 'xkeen-mihomo', 'openwrt'),
        };
      }
      const hasConfig = Boolean(res.ok && res.content);
      const fname = res.filename || 'aegis-singbox.json';
      const pathText = res.path || '/etc/sing-box/config.json';
      outBox.replaceChildren(
        ...[
          cfgNodeChips(cfg, res.validNodes),
          ...cfgDiagBlocks(extracted.errors, res.errors, [...extracted.warnings, ...(res.warnings || [])], switchSpec),
          hasConfig ? el('div', { class: 'ae-cfg__dl' }, cfgDownloadBtn(fname, res.content, res.mime || 'application/json;charset=utf-8', true)) : null,
          hasConfig ? cfgPathEl(pathText) : null,
          hasConfig ? el('div', { class: 'ae-cfg__preview' }, code(res.content)) : null,
        ].filter(Boolean),
      );
    }
    updatePodkop();
    return el('div', { class: 'ae-cfg' }, head, inbSubopt, el('div', { class: 'ae-cfg__field' }, ta), barBlock, outBox);
  }

  if (kind === 'xray') {
    const head = el('div', { class: 'ae-cfg__head' },
      el('span', { class: 'ae-cfg__title' }, icon('key', true), el('span', {}, 'Сборка готового config.json по ключу')));
    const ta = el('textarea', {
      id: 'cfg-keys',
      class: 'ae-cfg__in' + (cfgState.masked ? ' is-masked' : ''),
      rows: '3',
      placeholder: 'Вставьте один или несколько VPN-ключей (vless://, trojan://, ss://…) или текст из Telegram',
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      'aria-label': 'Ключи VPN для сборки config.json',
    });
    ta.value = cfgState.rawKeys;
    ta.addEventListener('input', () => {
      cfgState.rawKeys = ta.value;
      updateXrayClient(false);
    });
    const barBlock = cfgMaskControls(ta, () => {
      cfgState.rawKeys = '';
      ta.value = '';
      updateXrayClient(false);
    });

    function updateXrayClient(freshInline) {
      if (my !== gen) return;
      const inlineKey = lists.join(',') + '|' + (st.dom ? 1 : 0) + '|' + (st.ip ? 1 : 0);
      let inlineData = null;
      if (st.xray === 'inline') {
        if (!freshInline && inlineCache.has(inlineKey)) {
          inlineData = inlineCache.get(inlineKey);
        } else {
          outBox.replaceChildren(el('p', { class: 'ae-loading' }, 'Собираю inline-списки для config.json…'));
          loadInlineData(lists, st.dom, st.ip, freshInline).then(() => {
            if (my !== gen) return;
            updateXrayClient(false);
          }).catch(() => {
            if (my !== gen) return;
            const retry = retryBtn(() => {
              if (my !== gen) return;
              inlineCache.delete(inlineKey);
              updateXrayClient(true);
            });
            outBox.replaceChildren(alBtns('plain', 'info', '', [retry], 'Не удалось скачать списки для inline-режима. Повторите или выберите «Файлы geo».'));
          });
          return;
        }
      }
      const extracted = cfg.extractInputs(cfgState.rawKeys);
      const datBtns = st.xray === 'ext'
        ? [st.dom ? dl('xray/aegis-site.dat', null, true) : null, st.ip ? dl('xray/aegis-ip.dat', null, true) : null].filter(Boolean)
        : [];
      if (!cfgState.rawKeys.trim()) {
        outBox.replaceChildren(
          ...[
            el('p', { class: 'gx-hint' }, 'Вставьте VPN-ключ для сборки готового config.json.'),
            datBtns.length ? el('div', { class: 'ae-cfg__dl' }, el('div', { class: 'ae-cfg__dl-dat' }, datBtns)) : null,
          ].filter(Boolean),
        );
        return;
      }
      const res = cfg.buildXrayClientConfig({
        nodes: extracted.nodes,
        subs: extracted.subs,
        lists,
        act: st.act,
        dom: st.dom,
        ip: st.ip,
        dns: st.dns,
        dnsProviders: DNS_PROVIDERS,
        ruDns: RU_DNS,
        inlineData,
      });
      const wantMihomo = res.suggestCore === 'mihomo' || extracted.subs.length > 0;
      const switchSpec = wantMihomo ? {
        lead: 'Нужно ядро mihomo.',
        body: 'Xray не поддерживает Hysteria2, TUIC, h2 и URL-подписки — переключитесь в один клик, ваш ключ сохранится.',
        btnLabel: 'Переключить на mihomo',
        onSwitch: () => switchCorePreserveKeys(platHasApp(st.plat, 'mihomo') ? st.plat : 'windows', 'mihomo', null, 'mihomo'),
      } : null;
      const hasConfig = Boolean(res.ok && res.content);
      const dlSections = [];
      if (hasConfig) {
        dlSections.push(el('div', { class: 'ae-cfg__dl-main' }, cfgDownloadBtn(res.filename || 'config.json', res.content, res.mime || 'application/json;charset=utf-8', true)));
        if (datBtns.length) dlSections.push(el('div', { class: 'ae-cfg__dl-dat' }, datBtns));
      }
      outBox.replaceChildren(
        ...[
          cfgNodeChips(cfg, res.validNodes),
          ...cfgDiagBlocks(extracted.errors, res.errors, [...extracted.warnings, ...(res.warnings || [])], switchSpec),
          dlSections.length ? el('div', { class: 'ae-cfg__dl' }, dlSections) : null,
          hasConfig ? el('div', { class: 'ae-cfg__preview' }, code(res.content)) : null,
        ].filter(Boolean),
      );
    }
    updateXrayClient(false);
    return el('div', { class: 'ae-cfg' }, head, el('div', { class: 'ae-cfg__field' }, ta), barBlock, outBox);
  }

  if (kind === 'mihomo') {
    const head = el('div', { class: 'ae-cfg__head' },
      el('span', { class: 'ae-cfg__title' }, icon('key', true), el('span', {}, 'Сборка готового config.yaml по ключу или подписке')));
    const ta = el('textarea', {
      id: 'cfg-keys',
      class: 'ae-cfg__in' + (cfgState.masked ? ' is-masked' : ''),
      rows: '3',
      placeholder: 'Вставьте VPN-ключ (vless://, hy2://, ss://…), подписку https:// или текст из Telegram',
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      'aria-label': 'Ключи VPN или подписка для mihomo',
    });
    ta.value = cfgState.rawKeys;
    ta.addEventListener('input', () => {
      cfgState.rawKeys = ta.value;
      updateClientMihomo();
    });
    const barBlock = cfgMaskControls(ta, () => {
      cfgState.rawKeys = '';
      ta.value = '';
      updateClientMihomo();
    });

    function updateClientMihomo() {
      if (my !== gen) return;
      if (!cfgState.rawKeys.trim()) {
        outBox.replaceChildren(
          el('p', { class: 'gx-hint' }, 'Вставьте ключ или подписку https:// для сборки готового aegis-mihomo.yaml.'),
        );
        return;
      }
      const extracted = cfg.extractInputs(cfgState.rawKeys);
      const res = cfg.buildMihomoConfig({
        flavor: 'client',
        nodes: extracted.nodes,
        subs: extracted.subs,
        lists,
        act: st.act,
        dom: st.dom,
        ip: st.ip,
        dns: st.dns,
        dnsProviders: DNS_PROVIDERS,
        ruDns: RU_DNS,
        entwareMark: 0,
        openwrtTun: false,
        pubBase: PUB,
      });
      const switchSpec = res.suggestCore === 'xray' ? {
        lead: 'Нужно ядро Xray.',
        body: 'mihomo не поддерживает транспорт XHTTP/SplitHTTP — переключитесь в один клик, ваш ключ сохранится.',
        btnLabel: 'Переключить на Xray',
        onSwitch: () => switchCorePreserveKeys(platHasApp(st.plat, 'xray') ? st.plat : 'windows', 'xray', null, 'xray'),
      } : null;
      const fname = res.filename || 'aegis-mihomo.yaml';
      const hasFull = Boolean(res.ok && res.content && res.hasProxies);
      const resWarns = (hasFull || !extracted.errors.length) ? (res.warnings || []) : [];
      outBox.replaceChildren(
        ...[
          cfgNodeChips(cfg, res.validNodes, res.validSubs),
          ...cfgDiagBlocks(extracted.errors, res.errors, [...extracted.warnings, ...resWarns], switchSpec),
          hasFull ? el('div', { class: 'ae-cfg__dl' }, cfgDownloadBtn(fname, res.content, res.mime || 'text/yaml;charset=utf-8', true)) : null,
          hasFull ? el('div', { class: 'ae-cfg__preview' }, code(res.content)) : null,
        ].filter(Boolean),
      );
    }
    updateClientMihomo();
    return el('div', { class: 'ae-cfg' }, head, el('div', { class: 'ae-cfg__field' }, ta), barBlock, outBox);
  }

  if (kind === 'wg') {
    const proxy = st.act === 'proxy';
    const f = proxy
      ? 'wireguard/' + combo() + '-proxy-ips.txt'
      : 'wireguard/' + combo() + '-allowedips-' + st.wg + '.txt';
    const isLinuxRouter = st.plat === 'router' || st.plat === 'linux';
    let allowedLine = null;
    let fetchFailed = false;
    let fileErr = '';

    const head = el('div', { class: 'ae-cfg__head' },
      el('span', { class: 'ae-cfg__title' }, icon('file', true), el('span', {}, 'Сборка готового файла .conf (WireGuard / AmneziaWG)')));
    const ta = el('textarea', {
      id: 'cfg-wg-in',
      class: 'ae-cfg__in' + (cfgState.masked ? ' is-masked' : ''),
      rows: '5',
      placeholder: 'Вставьте содержимое вашего .conf ([Interface] и [Peer]) или выберите файл кнопкой ниже',
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      'aria-label': 'Исходный конфиг WireGuard или AmneziaWG',
    });
    ta.value = cfgState.wgConf;
    ta.addEventListener('input', () => {
      fileErr = '';
      cfgState.wgConf = ta.value;
      updateWg();
    });

    const fileInput = el('input', { type: 'file', id: 'cfg-wg-file', accept: '.conf,.txt', class: 'ae-sr' });
    fileInput.addEventListener('change', () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      if (file.size > 512 * 1024) {
        fileErr = 'Файл слишком большой (ожидается текстовый .conf до 512 КБ).';
        fileInput.value = '';
        updateWg();
        return;
      }
      if (typeof FileReader !== 'function') return;
      const reader = new FileReader();
      reader.onload = () => {
        fileErr = '';
        cfgState.wgConf = String(reader.result || '');
        ta.value = cfgState.wgConf;
        fileInput.value = '';
        updateWg();
      };
      reader.onerror = () => {
        fileErr = 'Не удалось прочитать выбранный файл.';
        fileInput.value = '';
        updateWg();
      };
      reader.readAsText(file);
    });
    const uploadLbl = el('label', { class: 'ga-btn ga-btn--tertiary ga-btn--sm ae-cfg__upload' },
      icon('file', true), 'Загрузить .conf', fileInput);

    const barBlock = cfgMaskControls(ta, () => {
      fileErr = '';
      cfgState.wgConf = '';
      ta.value = '';
      updateWg();
    }, uploadLbl, 'Локально в браузере');

    function fetchAllowed(fresh = false) {
      fetchFailed = false;
      if (!fresh && wgAllowedCache.has(f)) {
        allowedLine = wgAllowedCache.get(f);
        updateWg();
        return;
      }
      allowedLine = null;
      updateWg();
      getText(f, fresh).then((txt) => {
        const trimmed = txt.trim();
        wgAllowedCache.set(f, trimmed);
        if (my !== gen) return;
        allowedLine = trimmed;
        updateWg();
      }).catch(() => {
        if (my !== gen) return;
        fetchFailed = true;
        updateWg();
      });
    }

    function updateWg() {
      if (my !== gen) return;
      if (fetchFailed) {
        const retry = retryBtn(() => {
          if (my !== gen) return;
          wgAllowedCache.delete(f);
          evictText(f);
          fetchAllowed(true);
        });
        outBox.replaceChildren(alBtns('plain', 'info', '', [retry], 'Не удалось скачать строку AllowedIPs. Повторите попытку.'));
        return;
      }
      if (allowedLine === null) {
        outBox.replaceChildren(el('p', { class: 'ae-loading' }, 'Загружаю свежую строку AllowedIPs…'));
        return;
      }
      const dnsList = d ? d.v4 : [];
      const extras = fileErr ? [al('warning', 'warn', 'Ошибка чтения файла:', fileErr)] : [];
      if (cfgState.wgConf.trim()) {
        const merged = proxy
          ? cfg.mergeWireGuardConf(cfgState.wgConf, allowedLine, { act: 'proxy', dns: st.dns, dnsProviders: DNS_PROVIDERS, isLinuxRouter: false })
          : cfg.mergeWireGuardConf(cfgState.wgConf, allowedLine, dnsList, isLinuxRouter);
        if (!merged.ok) {
          outBox.replaceChildren(
            ...extras,
            al('warning', 'warn', 'Проверьте содержимое .conf:', merged.error || 'Не найден раздел [Interface] или [Peer].'),
            el('div', { class: 'ae-cfg__dl' }, dl(f)),
          );
          return;
        }
        const awgChip = merged.isAmneziaWG
          ? el('div', { class: 'ae-cfg__nodes' }, el('span', { class: 'gx-chip gx-chip--success' }, el('span', {}, 'AmneziaWG — параметры маскировки сохранены')))
          : null;
        const fname = merged.filename || 'aegis-wg.conf';
        const dlMain = el('button', { type: 'button', class: 'ga-btn ga-btn--primary' }, icon('download'), 'Скачать готовый ' + fname);
        dlMain.addEventListener('click', () => downloadTextFile(fname, merged.content, merged.mime || 'text/plain;charset=utf-8'));
        outBox.replaceChildren(
          ...[
            ...extras,
            awgChip,
            ...cfgDiagBlocks([], [], merged.warnings || [], null),
            el('div', { class: 'ae-cfg__dl' }, dlMain, dl(f)),
            el('div', { class: 'ae-cfg__preview' }, code(merged.content)),
          ].filter(Boolean),
        );
      } else {
        const skel = proxy
          ? cfg.buildWireGuardSkeleton(allowedLine, { act: 'proxy', dns: st.dns, dnsProviders: DNS_PROVIDERS, isLinuxRouter: false })
          : cfg.buildWireGuardSkeleton(allowedLine, dnsList, isLinuxRouter);
        const fname = skel.filename || 'aegis-wg-template.conf';
        const dlSkel = el('button', { type: 'button', class: 'ga-btn ga-btn--primary' }, icon('download'), 'Скачать шаблон .conf');
        dlSkel.addEventListener('click', () => downloadTextFile(fname, skel.content, skel.mime || 'text/plain;charset=utf-8'));
        outBox.replaceChildren(
          ...[
            ...extras,
            el('p', { class: 'gx-hint' }, proxy
              ? 'Вставьте или загрузите свой .conf — подставим в AllowedIPs только подсети обхода и DNS.'
              : 'Вставьте или загрузите свой .conf — заменим только AllowedIPs и DNS.'),
            el('div', { class: 'ae-cfg__dl' }, dlSkel, dl(f)),
            el('div', { class: 'ae-cfg__preview' }, code(skel.content)),
          ].filter(Boolean),
        );
      }
    }

    fetchAllowed(false);
    return el('div', { class: 'ae-cfg' }, head, el('div', { class: 'ae-cfg__field' }, ta), barBlock, outBox);
  }

  return null;
}

function singBoxSrsUrls(lists, dom = true, ip = true) {
  const bypassLists = BYPASS_LIST_KEYS.filter((k) => lists.includes(k));
  const slugs = bypassLists.length
    ? (bypassLists.length === 2 ? ['bypass'] : bypassLists)
    : (() => {
      const clean = LIST_KEYS.filter((k) => lists.includes(k));
      const key = clean.join('_');
      return key === 'yandex_ru-services_vk_whitelist'
        ? ['runet']
        : (key === 'yandex_ru-services_vk' ? ['ru-core'] : clean);
    })();
  const urls = [];
  for (const slug of slugs) {
    if (dom) urls.push(PUB + 'sing-box/geosite-aegis-' + slug + '.srs');
    if (ip) urls.push(PUB + 'sing-box/geoip-aegis-' + slug + '.srs');
  }
  return urls;
}
function matchCanonicalPreset(lists = sel(), act = st.act) {
  const isBypassLists = lists.some((k) => BYPASS_LIST_KEYS.includes(k));
  if (isBypassLists) {
    if (act !== 'proxy') return null;
    const key = BYPASS_LIST_KEYS.filter((k) => lists.includes(k)).join('_');
    if (key === 'geoblock') return 'geoblock';
    if (key === 'geoblock_refilter') return 'bypass';
    if (key === 'refilter') return 'refilter';
    return null;
  }
  const key = LIST_KEYS.filter((k) => lists.includes(k)).join('_');
  if (act === 'direct') {
    if (key === 'yandex_ru-services_vk_whitelist') return 'runet';
    if (key === 'yandex_ru-services_vk') return 'ru-core';
    if (key === 'whitelist') return 'whitelist';
    if (key === 'yandex') return 'yandex';
  } else if (act === 'block') {
    if (key === 'vk') return 'block-vk';
    if (key === 'yandex_ru-services_vk_whitelist') return 'block-ru';
  }
  return null;
}
function v2rayaRelPath(lists = sel(), act = st.act) {
  const isBypassLists = lists.some((k) => BYPASS_LIST_KEYS.includes(k));
  if (isBypassLists) {
    const clean = BYPASS_LIST_KEYS.filter((k) => lists.includes(k));
    if (clean.includes('refilter')) {
      return 'presets/v2raya/' + (clean.length === 2 ? 'bypass' : 'refilter') + '-ext-proxy.txt';
    }
    return 'v2raya/geoblock-' + act + '.txt';
  }
  const slug = matchCanonicalPreset(lists, act);
  if (slug === 'runet') return 'presets/v2raya/runet-direct.txt';
  if (slug === 'ru-core') return 'presets/v2raya/ru-core-direct.txt';
  if (slug === 'whitelist') return 'presets/v2raya/whitelist-direct.txt';
  if (slug === 'yandex') return 'presets/v2raya/yandex-direct.txt';
  if (slug === 'block-vk') return 'presets/v2raya/block-vk.txt';
  if (slug === 'block-ru') return 'presets/v2raya/block-ru.txt';
  return 'v2raya/' + LIST_KEYS.filter((k) => lists.includes(k)).join('_') + '-' + act + '.txt';
}
function permanentUrlsForCurrentState() {
  const lists = sel();
  const proxy = st.act === 'proxy';
  const isBpGroup = st.mode === 'bypass';
  if (!lists.length || st.app === 'goinst') return [];
  const slug = matchCanonicalPreset(lists, st.act);
  const rows = [];
  const seen = new Set();
  const push = (label, url) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    rows.push([label, url, true]);
  };
  const pushDat = () => {
    if (st.dom) push('aegis-site.dat', PUB + 'xray/aegis-site.dat');
    if (st.ip) push('aegis-ip.dat', PUB + 'xray/aegis-ip.dat');
  };

  switch (st.app) {
    case 'xkeen':
      if (isBpGroup && proxy) {
        if (slug === 'geoblock' || slug === 'bypass') push('05_routing.json (' + slug + ')', PUB + 'presets/xkeen/' + slug + '-05_routing.json');
        push('03_inbounds.json (' + st.xkeenInbound + ')', PUB + 'presets/xkeen/03_inbounds-' + st.xkeenInbound + '.json');
        if (st.dns === 'cf') push('02_dns.json (Cloudflare · обход)', PUB + 'presets/xkeen/bypass-02_dns-cf.json');
        else if (st.dns === 'gg') push('02_dns.json (Google · обход)', PUB + 'presets/xkeen/bypass-02_dns-gg.json');
        if (st.xray === 'ext') push('xkeen.json', PUB + 'presets/xkeen/xkeen.json');
        pushDat();
      } else {
        if (slug && slug !== 'block-ru') push('05_routing.json (' + slug + ')', PUB + 'presets/xkeen/' + slug + '-05_routing.json');
        push('03_inbounds.json (' + st.xkeenInbound + ')', PUB + 'presets/xkeen/03_inbounds-' + st.xkeenInbound + '.json');
        if (slug === 'runet' && st.dns === 'cf') push('02_dns.json (Cloudflare)', PUB + 'presets/xkeen/runet-02_dns-cf.json');
        else if (slug === 'runet' && st.dns === 'gg') push('02_dns.json (Google)', PUB + 'presets/xkeen/runet-02_dns-gg.json');
        if (st.xray === 'ext') push('xkeen.json', PUB + 'presets/xkeen/xkeen.json');
        pushDat();
      }
      break;
    case 'openwrt-xray':
    case 'xray':
      if (slug === 'geoblock' || slug === 'bypass') push('routing.json (' + slug + ')', PUB + 'presets/xray/' + slug + '-routing.json');
      else if (slug === 'runet') push('routing.json (runet)', PUB + 'presets/xray/runet-routing.json');
      else if (slug === 'whitelist') push('routing.json (whitelist)', PUB + 'presets/xray/whitelist-routing.json');
      pushDat();
      break;
    case '3xui':
    case 'xray-s':
      if (slug === 'block-vk') push('server-block-vk.json', PUB + 'presets/xray/server-block-vk.json');
      else if (slug === 'block-ru') push('server-block-ru.json', PUB + 'presets/xray/server-block-ru.json');
      pushDat();
      push('aegis-update.sh', PUB + 'scripts/aegis-update.sh');
      break;
    case 'v2raya':
      if (lists.includes('refilter')) {
        if (proxy && (slug === 'refilter' || slug === 'bypass')) {
          push('RoutingA (ext: .dat)', PUB + 'presets/v2raya/' + slug + '-ext-proxy.txt');
        }
      } else {
        push('RoutingA (URL 24 ч)', PUB + v2rayaRelPath(lists, st.act));
        if (slug === 'geoblock') push('RoutingA (ext: .dat)', PUB + 'presets/v2raya/geoblock-ext-proxy.txt');
        else if (slug === 'runet') push('RoutingA (ext: .dat)', PUB + 'presets/v2raya/runet-ext-direct.txt');
      }
      pushDat();
      break;
    case 'podkop':
    case 'hiddify':
    case 'karing': {
      if (slug && ['runet', 'ru-core', 'whitelist', 'block-vk', 'geoblock', 'bypass'].includes(slug)) {
        push('sing-box rules (' + slug + ')', PUB + 'presets/sing-box/' + slug + '-rules.json');
      }
      const useDom = DOMIP.includes(st.app) ? st.dom : true;
      const useIp = DOMIP.includes(st.app) ? st.ip : true;
      for (const u of singBoxSrsUrls(lists, useDom, useIp)) {
        push(u.split('/').pop(), u);
      }
      break;
    }
    case 'mihomo':
    case 'xkeen-mihomo':
      if (slug && ['runet', 'ru-core', 'whitelist', 'block-vk', 'geoblock', 'bypass'].includes(slug)) {
        push('mihomo rules (' + slug + ')', PUB + 'presets/mihomo/' + slug + '-rules.yaml');
      }
      if (isBpGroup) {
        const mSlug = bypassBundleSlug(lists);
        if (mSlug) {
          if (st.dom) push(mSlug + '-domain.txt', PUB + 'mihomo/' + mSlug + '-domain.txt');
          if (st.ip) push(mSlug + '-ip.txt', PUB + 'mihomo/' + mSlug + '-ip.txt');
        }
      } else {
        const key = LIST_KEYS.filter((k) => lists.includes(k)).join('_');
        if (key === 'yandex_ru-services_vk_whitelist') {
          if (st.dom) push('runet-domain.txt', PUB + 'mihomo/runet-domain.txt');
          if (st.ip) push('runet-ip.txt', PUB + 'mihomo/runet-ip.txt');
        } else if (key === 'yandex_ru-services_vk') {
          if (st.dom) push('ru-core-domain.txt', PUB + 'mihomo/ru-core-domain.txt');
          if (st.ip) push('ru-core-ip.txt', PUB + 'mihomo/ru-core-ip.txt');
        } else {
          for (const t of lists) {
            if (st.dom) push(t + '-domain.txt', PUB + 'mihomo/' + t + '-domain.txt');
            if (st.ip) push(t + '-ip.txt', PUB + 'mihomo/' + t + '-ip.txt');
          }
        }
      }
      break;
    case 'happ':
    case 'incy': {
      let presetFile = null;
      if (slug === 'geoblock' && st.dns === 'cf') presetFile = 'presets/happ/geoblock-proxy.json';
      else if (slug === 'geoblock' && st.dns === 'gg') presetFile = 'presets/happ/geoblock-proxy-gg.json';
      else if (slug === 'bypass' && st.dns === 'cf') presetFile = 'presets/happ/bypass-proxy.json';
      else if (slug === 'runet' && st.dns === 'cf') presetFile = 'presets/happ/runet-direct.json';
      else if (slug === 'runet' && st.dns === 'gg') presetFile = 'presets/happ/runet-direct-gg.json';
      else if (slug === 'ru-core' && st.dns === 'cf') presetFile = 'presets/happ/ru-core-direct.json';
      else if (slug === 'whitelist' && st.dns === 'cf') presetFile = 'presets/happ/whitelist-direct.json';
      else if (slug === 'yandex' && st.dns === 'cf') presetFile = 'presets/happ/yandex-direct.json';
      else if (slug === 'block-vk' && st.dns === 'cf') presetFile = 'presets/happ/block-vk.json';
      const dynFile = 'happ/' + combo() + '-' + st.act + happSuffix() + '.json';
      if (presetFile) push('Профиль пресета (.json)', PUB + presetFile);
      push('Профиль (' + dynFile.split('/').pop() + ')', PUB + dynFile);
      break;
    }
    case 'shadowrocket':
      for (const t of lists) push(t + '.list', PUB + 'shadowrocket/' + t + '.list');
      break;
    case 'amnezia':
      for (const t of lists) push(t + '.json', PUB + 'amnezia/' + t + '.json');
      break;
    case 'wg': {
      if (proxy) {
        if (slug === 'geoblock' || slug === 'bypass') push('AllowedIPs (' + slug + ')', PUB + 'presets/wireguard/' + slug + '-proxy-ips.txt');
        push('AllowedIPs (через VPN)', PUB + 'wireguard/' + combo() + '-proxy-ips.txt');
      } else {
        let presetWg = null;
        if (slug === 'runet') presetWg = st.wg === 'full' ? 'presets/wireguard/runet-allowedips-full.txt' : 'presets/wireguard/runet-allowedips.txt';
        else if (slug === 'ru-core' && st.wg === 'compact') presetWg = 'presets/wireguard/ru-core-allowedips.txt';
        else if (slug === 'whitelist' && st.wg === 'compact') presetWg = 'presets/wireguard/whitelist-allowedips.txt';
        const dynWg = 'wireguard/' + combo() + '-allowedips-' + st.wg + '.txt';
        if (presetWg) push('AllowedIPs (' + slug + ')', PUB + presetWg);
        push('AllowedIPs (' + st.wg + ')', PUB + dynWg);
      }
      break;
    }
  }
  return rows;
}
const PRESETS_HUB_CATS = [
  {
    id: 'xkeen',
    label: 'XKeen',
    desc: 'Модульные файлы XKeen (Xray) для Keenetic / Netcraze и встроенное автообновление xkeen.json.',
    rows: [
      ['xkeen.json (автообновление .dat)', 'presets/xkeen/xkeen.json'],
      ['03_inbounds · Hybrid (TCP+UDP)', 'presets/xkeen/03_inbounds-hybrid.json'],
      ['03_inbounds · TProxy', 'presets/xkeen/03_inbounds-tproxy.json'],
      ['03_inbounds · Redirect (TCP)', 'presets/xkeen/03_inbounds-redirect.json'],
      ['05_routing · Весь рунет', 'presets/xkeen/runet-05_routing.json'],
      ['05_routing · Я + сервисы + ВК', 'presets/xkeen/ru-core-05_routing.json'],
      ['05_routing · RoscomVPN', 'presets/xkeen/whitelist-05_routing.json'],
      ['05_routing · Яндекс', 'presets/xkeen/yandex-05_routing.json'],
      ['05_routing · Блок ВК', 'presets/xkeen/block-vk-05_routing.json'],
      ['02_dns · Cloudflare', 'presets/xkeen/runet-02_dns-cf.json'],
      ['02_dns · Google', 'presets/xkeen/runet-02_dns-gg.json'],
    ],
  },
  {
    id: 'singbox',
    label: 'OpenWrt / Sing-box',
    desc: 'Объединённые бинарные .srs (обновление 24 ч) и правила sing-box для Podkop, HomeProxy, Hiddify и Karing.',
    rows: [
      ['geosite · Весь рунет (.srs)', 'sing-box/geosite-aegis-runet.srs'],
      ['geoip · Весь рунет (.srs)', 'sing-box/geoip-aegis-runet.srs'],
      ['geosite · Я + сервисы + ВК (.srs)', 'sing-box/geosite-aegis-ru-core.srs'],
      ['geoip · Я + сервисы + ВК (.srs)', 'sing-box/geoip-aegis-ru-core.srs'],
      ['Правила · Весь рунет (.json)', 'presets/sing-box/runet-rules.json'],
      ['Правила · Я + сервисы + ВК (.json)', 'presets/sing-box/ru-core-rules.json'],
      ['Правила · RoscomVPN (.json)', 'presets/sing-box/whitelist-rules.json'],
      ['Правила · Блок ВК (.json)', 'presets/sing-box/block-vk-rules.json'],
    ],
  },
  {
    id: 'v2raya',
    label: 'v2rayA',
    desc: 'Правила RoutingA для автообновления по URL раз в 24 ч (без .dat) и вариант с ext: для OpenWrt и Linux.',
    rows: [
      ['Весь рунет · напрямую (URL)', 'presets/v2raya/runet-direct.txt'],
      ['Весь рунет · ext: .dat', 'presets/v2raya/runet-ext-direct.txt'],
      ['Я + сервисы + ВК · напрямую', 'presets/v2raya/ru-core-direct.txt'],
      ['RoscomVPN · напрямую', 'presets/v2raya/whitelist-direct.txt'],
      ['Яндекс · напрямую', 'presets/v2raya/yandex-direct.txt'],
      ['Блокировать ВК', 'presets/v2raya/block-vk.txt'],
      ['Блокировать весь рунет', 'presets/v2raya/block-ru.txt'],
    ],
  },
  {
    id: 'mihomo',
    label: 'Mihomo',
    desc: 'Готовые rule-providers и объединённые списки для Clash Verge, FlClash, XKeen (mihomo) и OpenWrt Nikki.',
    rows: [
      ['Правила · Весь рунет (.yaml)', 'presets/mihomo/runet-rules.yaml'],
      ['Правила · Я + сервисы + ВК (.yaml)', 'presets/mihomo/ru-core-rules.yaml'],
      ['Правила · RoscomVPN (.yaml)', 'presets/mihomo/whitelist-rules.yaml'],
      ['Правила · Блок ВК (.yaml)', 'presets/mihomo/block-vk-rules.yaml'],
      ['Домены · Весь рунет (.txt)', 'mihomo/runet-domain.txt'],
      ['IP · Весь рунет (.txt)', 'mihomo/runet-ip.txt'],
      ['Домены · Я + сервисы + ВК (.txt)', 'mihomo/ru-core-domain.txt'],
      ['IP · Я + сервисы + ВК (.txt)', 'mihomo/ru-core-ip.txt'],
    ],
  },
  {
    id: 'happ',
    label: 'Happ / INCY',
    desc: 'Готовые JSON-профили маршрутизации Happ и автообновляемые профили INCY.',
    rows: [
      ['Весь рунет · Cloudflare', 'presets/happ/runet-direct.json'],
      ['Весь рунет · Google DNS', 'presets/happ/runet-direct-gg.json'],
      ['Я + сервисы + ВК · напрямую', 'presets/happ/ru-core-direct.json'],
      ['RoscomVPN · напрямую', 'presets/happ/whitelist-direct.json'],
      ['Яндекс · напрямую', 'presets/happ/yandex-direct.json'],
      ['Блокировать ВК', 'presets/happ/block-vk.json'],
    ],
  },
  {
    id: 'xray',
    label: 'Xray',
    desc: 'Базы geo (.dat), их контрольные суммы SHA-256 и готовые JSON-правила для клиента и сервера.',
    rows: [
      ['aegis-site.dat (домены)', 'xray/aegis-site.dat'],
      ['aegis-ip.dat (подсети IP)', 'xray/aegis-ip.dat'],
      ['aegis-site.dat.sha256', 'xray/aegis-site.dat.sha256'],
      ['aegis-ip.dat.sha256', 'xray/aegis-ip.dat.sha256'],
      ['Клиент · Весь рунет', 'presets/xray/runet-routing.json'],
      ['Клиент · RoscomVPN', 'presets/xray/whitelist-routing.json'],
      ['Сервер · Блок ВК', 'presets/xray/server-block-vk.json'],
      ['Сервер · Блок рунета', 'presets/xray/server-block-ru.json'],
      ['Скрипт aegis-update.sh', 'scripts/aegis-update.sh'],
    ],
  },
  {
    id: 'wireguard',
    label: 'WireGuard',
    desc: 'Строки AllowedIPs для WireGuard и AmneziaWG (короткий и полный варианты).',
    rows: [
      ['Весь рунет · короткий', 'presets/wireguard/runet-allowedips.txt'],
      ['Весь рунет · полный', 'presets/wireguard/runet-allowedips-full.txt'],
      ['Я + сервисы + ВК · короткий', 'presets/wireguard/ru-core-allowedips.txt'],
      ['RoscomVPN · короткий', 'presets/wireguard/whitelist-allowedips.txt'],
    ],
  },
  {
    id: 'bypass',
    label: 'Только через VPN',
    desc: 'Постоянные ссылки, когда через VPN идут только выбранные сервисы и ИИ, а рунет и остальной интернет — напрямую.',
    rows: [
      ['XKeen · 05_routing (популярные и ИИ)', 'presets/xkeen/geoblock-05_routing.json'],
      ['XKeen · 05_routing (всё + Re:filter)', 'presets/xkeen/bypass-05_routing.json'],
      ['XKeen · 02_dns (Cloudflare · обход)', 'presets/xkeen/bypass-02_dns-cf.json'],
      ['XKeen · 02_dns (Google · обход)', 'presets/xkeen/bypass-02_dns-gg.json'],
      ['Mihomo · популярные и ИИ (.yaml)', 'presets/mihomo/geoblock-rules.yaml'],
      ['Mihomo · всё + Re:filter (.yaml)', 'presets/mihomo/bypass-rules.yaml'],
      ['Mihomo · домены обхода (.txt)', 'mihomo/bypass-domain.txt'],
      ['Mihomo · IP обхода (.txt)', 'mihomo/bypass-ip.txt'],
      ['Sing-box · geosite обхода (.srs)', 'sing-box/geosite-aegis-bypass.srs'],
      ['Sing-box · geoip обхода (.srs)', 'sing-box/geoip-aegis-bypass.srs'],
      ['Sing-box · популярные и ИИ (.json)', 'presets/sing-box/geoblock-rules.json'],
      ['Sing-box · всё + Re:filter (.json)', 'presets/sing-box/bypass-rules.json'],
      ['Happ / INCY · популярные и ИИ', 'presets/happ/geoblock-proxy.json'],
      ['Happ / INCY · популярные (Google DNS)', 'presets/happ/geoblock-proxy-gg.json'],
      ['Happ / INCY · всё + Re:filter', 'presets/happ/bypass-proxy.json'],
      ['Xray · популярные и ИИ (.json)', 'presets/xray/geoblock-routing.json'],
      ['Xray · всё + Re:filter (.json)', 'presets/xray/bypass-routing.json'],
      ['v2rayA · популярные и ИИ (URL)', 'v2raya/geoblock-proxy.txt'],
      ['v2rayA · всё + Re:filter (ext: .dat)', 'presets/v2raya/bypass-ext-proxy.txt'],
      ['WireGuard · популярные и ИИ', 'presets/wireguard/geoblock-proxy-ips.txt'],
      ['WireGuard · всё + Re:filter', 'presets/wireguard/bypass-proxy-ips.txt'],
    ],
  },
];
let hubActiveCat = 0;
function buildPresetsHub() {
  const slot = $('presets-hub-slot');
  if (!slot) return;
  const descEl = el('p', { class: 'gx-hint ae-hub__desc', id: 'presets-hub-desc' });
  const panelEl = el('div', {
    id: 'presets-hub-panel',
    role: 'tabpanel',
    'aria-labelledby': 'presets-hub-tab-0',
  });
  const tabBtns = PRESETS_HUB_CATS.map((cat, idx) => {
    const on = idx === hubActiveCat;
    const b = el('button', {
      type: 'button',
      id: 'presets-hub-tab-' + idx,
      role: 'tab',
      class: 'gx-chip ' + (on ? 'gx-chip--accent' : 'gx-chip--tag'),
      'data-hub-cat': cat.id,
      'aria-selected': String(on),
      'aria-controls': 'presets-hub-panel',
      tabindex: on ? '0' : '-1',
    }, cat.label);
    b.addEventListener('click', () => activateHubCat(idx));
    return b;
  });
  const tabList = el('div', { class: 'ae-hub__tabs', role: 'tablist', 'aria-label': 'Категории постоянных ссылок' }, tabBtns);
  tabList.addEventListener('keydown', (e) => {
    const i = tabBtns.indexOf(e.target);
    if (i < 0) return;
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % tabBtns.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + tabBtns.length) % tabBtns.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabBtns.length - 1;
    if (next < 0 || next === i) return;
    e.preventDefault();
    activateHubCat(next);
    tabBtns[next].focus();
  });
  function activateHubCat(idx) {
    hubActiveCat = idx;
    const cat = PRESETS_HUB_CATS[idx];
    tabBtns.forEach((b, bi) => {
      const on = bi === idx;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      b.classList.toggle('gx-chip--accent', on);
      b.classList.toggle('gx-chip--tag', !on);
    });
    panelEl.setAttribute('aria-labelledby', 'presets-hub-tab-' + idx);
    descEl.textContent = cat.desc;
    panelEl.replaceChildren(kv(cat.rows.map(([label, rel]) => [label, PUB + rel, true])));
  }
  activateHubCat(hubActiveCat);
  slot.replaceChildren(
    el('details', { class: 'ae-more ae-hub', id: 'presets-hub' },
      el('summary', {}, 'Постоянные ссылки популярных пресетов (GitHub)'),
      el('div', { class: 'ae-more__body' }, tabList, descEl, panelEl)),
  );
}

function renderOut() {
  const my = ++gen;
  const o = $('out');
  const app = APPS[st.app];
  const proxy = st.act === 'proxy';
  const direct = st.act === 'direct';
  const d = dnsInfo();
  const curLists = sel();
  const names = joinRu(curLists.map((t) => ALL_NOM[t]));
  const namesGen = joinRu(curLists.map((t) => ALL_GEN[t]));
  const Names = names ? names.charAt(0).toUpperCase() + names.slice(1) : '';
  const dnsTag = st.app === 'goinst' ? '' : (d ? ' · DNS ' + d.label : ' · без смены DNS');
  const headLbl = appHeadingLabel();
  const actSub = proxy ? 'через VPN, остальное напрямую' : (direct ? 'напрямую, мимо VPN' : 'блокировать');
  const actJump = proxy ? 'через VPN' : (direct ? 'напрямую' : 'блокировать');
  $('res-h').textContent = 'Правила для ' + headLbl;
  $('res-ic').className = iconCls(st.plat === 'router' ? 'nodes' : (app.side === 's' ? 'server' : 'phone'), true);
  $('res-sub').textContent = (curLists.length ? Names : 'Списки не выбраны') + ' · ' + actSub + dnsTag;
  $('jump-sub').textContent = headLbl + ' · ' + (curLists.length ? Names : '—') + ' · ' + actJump;
  resEmpty = true;
  if (!curLists.length) { o.replaceChildren(al('plain', 'info', 'Выберите хотя бы один список.')); updateJump(); return; }
  if (DOMIP.includes(st.app) && !st.dom && !st.ip) {
    o.replaceChildren(al('plain', 'info', 'Выберите доменами, сетями или и то и другое.')); updateJump(); return;
  }
  resEmpty = st.app === 'goinst';  // goInstaller has no rules yet («Готовится»): no «Правила готовы» bar
  const outcome = proxy
    ? 'Только сайты и подсети ' + namesGen + ' пойдут через VPN, остальной интернет — напрямую.'
    : (direct
      ? 'Сайты и подсети ' + namesGen + ' пойдут напрямую (мимо VPN), остальной интернет — через VPN.'
      : 'Сайты и подсети ' + namesGen + ' не откроются на этом устройстве вовсе — ни через VPN, ни мимо.');
  const ok = (t) => al('success', 'check', t);
  // В профиле по строке на список — люди принимают это за «мало доменов».
  const etc = curLists.length > 1 ? ' и т. п.' : '';
  const CATS = 'В профиле — по строке на список в доменах (geosite:' + curLists[0] + etc + ') и в адресах (geoip:' + curLists[0] + etc +
    '): это не отдельные домены, а категории из наших файлов, в каждой — все домены или сети списка.';
  const replaceWarn = (what) => al('warning', 'warn', 'Импорт заменит ' + what + '.', 'Прежний профиль можно вернуть в списке профилей приложения.');
  const profileDnsNote = d
    ? (proxy
      ? 'DNS уже в профиле: ' + d.label + ' ' + d.v4[0] + ' (через VPN) для выбранных списков и Яндекс ' + RU_DNS[0] + ' напрямую для всего остального.'
      : (direct
        ? 'DNS уже в профиле: Яндекс ' + RU_DNS[0] + ' для выбранных списков и ' + d.label + ' ' + d.v4[0] + ' для остального трафика.'
        : 'DNS уже в профиле: ' + d.label + ' ' + d.v4[0] + ' через VPN.'))
    : 'Текущие настройки DNS приложения не меняются.';
  const warns = [], pre = [], notes = [], more = [];
  let list = null, src = null;
  const cfg = getCfg();
  const refilterRamNote = () => al('plain', 'info', 'Расширенный список Re:filter (~75 тыс. доменов):', 'на роутерах со 128 МБ RAM большая база требует больше памяти — если сервис перезапускается по нехватке RAM, оставьте только «Популярные сервисы и ИИ».');

  switch (st.app) {
    case 'xkeen': {
      const hasOneshot = Boolean(cfg && typeof cfg.buildXkeenOneshot === 'function');
      const isLazy = hasOneshot && cfgState.xkeenMode === 'lazy';
      const panel = buildConfiguratorPanel('xkeen', my);
      if (panel) {
        pre.push(panel);
      } else {
        const ob = proxy ? 'proxy' : (direct ? 'direct' : 'block');
        warns.push(al('plain', 'info', 'Конфигуратор файлов недоступен:', 'ниже — правила Xray и загрузка .dat вручную.'));
        pre.push(code(xrayRules(ob)));
      }
      if (curLists.includes('refilter')) warns.push(refilterRamNote());
      if (isLazy) {
        list = null;
        notes.push(ok(outcome));
      } else {
        const xkJsonList = '03_inbounds.json, 04_outbounds.json, 05_routing.json'
          + (d ? ', 02_dns.json' : '') + ', при нескольких ключах — 00_observatory.json';
        const xkJqCmd = 'F=/opt/etc/xkeen/xkeen.json; [ -f "$F" ] || echo \'{}\' > "$F"\n'
          + 'jq -s \'(.[0] // {}) | .xkeen.xray.geofile_update = true | .xkeen.xray.geodata = (((.xkeen.xray.geodata // []) | map(select(.file != "aegis-ip.dat" and .file != "aegis-site.dat"))) + [{"file":"aegis-ip.dat","url":"'
          + PUB + 'xray/aegis-ip.dat"},{"file":"aegis-site.dat","url":"'
          + PUB + 'xray/aegis-site.dat"}])\' "$F" > "$F.tmp" && chmod 600 "$F.tmp" && mv "$F.tmp" "$F"\n'
          + 'xkeen -ug && xkeen -ugc';
        const xkCronCmd = 'chmod +x /opt/bin/aegis-xkeen-update.sh\n'
          + 'echo "' + CRON.m + ' ' + CRON.h + ' * * * /opt/bin/aegis-xkeen-update.sh" >> /opt/var/spool/cron/crontabs/root\n'
          + '[ -x /opt/etc/init.d/S05crond ] && /opt/etc/init.d/S05crond start || /opt/etc/init.d/S10cron start';
        const autoUpdateStep = st.xray === 'ext' ? {
          t: 'Автообновление .dat с GitHub раз в сутки (встроенно в XKeen 2.x) — безопасное добавление через jq без сброса policy/rci_token:',
          code: xkJqCmd,
          note: 'Скачанный xkeen.json подходит для чистой установки (если /opt/etc/xkeen/xkeen.json ещё нет); на настроенном роутере используйте команду jq выше.',
          node: el('details', { class: 'ae-full' },
            el('summary', {}, 'Альтернатива: скрипт aegis-xkeen-update.sh (SHA-256 + Entware cron)'),
            code(xkCronCmd),
            el('p', { class: 'ae-note' }, 'Скрипт проверяет SHA-256 и перед перезапуском прогоняет xkeen -xtest с автооткатом при ошибке.')),
        } : null;
        list = steps(
          { t: 'Скопируйте файлы 0*.json (' + xkJsonList + ') в /opt/etc/xray/configs/ (кроме xkeen.json)' + (st.xray === 'ext' ? ', а aegis-site.dat и aegis-ip.dat — в /opt/etc/xray/dat/.' : '.') },
          { t: 'Проверьте конфигурацию на роутере по SSH:', code: 'xkeen -xtest' },
          { t: 'Перезапустите XKeen:', code: 'xkeen -restart' },
          autoUpdateStep,
        );
        notes.push(
          al('warning', 'warn', 'Не храните копии *_bak.json в /opt/etc/xray/configs/', '— XKeen читает все .json из папки.'),
          ok(outcome),
        );
      }
      more.push(
        note('Правило force-proxy-redirect / force-proxy-tproxy стоит первым в 05_routing.json, чтобы сохранить принудительный VPN (DSCP 61) в XKeen 2.3+.'),
        note('DNS в XKeen (proxy_dns="off"): 02_dns.json используется только для внутренних проверок IP-правил Xray (IPIfNonMatch), а не для LAN-клиентов. Не включайте xkeen -dns on — для защиты DNS сети настройте DoH/DoT в веб-интерфейсе Keenetic («Интернет-фильтры → Настройка DNS»).'),
      );
      src = { chip: 'по документации XKeen 2.3', t: 'Структура /opt/etc/xray/configs/, каталог /opt/etc/xray/dat/, автообновление xkeen.json и команды xkeen -xtest / -restart / -ug / -ugc — по официальной документации XKeen и Xray-core.' };
      break;
    }
    case 'xkeen-mihomo': {
      const hasOneshot = Boolean(cfg && typeof cfg.buildXkeenOneshot === 'function');
      const isLazy = st.xkeenMihomo === 'xkeen' && hasOneshot && cfgState.xkeenMihomoMode === 'lazy';
      const panel = buildConfiguratorPanel('xkeen-mihomo', my);
      if (panel) {
        pre.push(panel);
      } else {
        pre.push(code(mihomoYaml(proxy ? 'PROXY' : (direct ? 'DIRECT' : 'REJECT'))));
      }
      if (curLists.includes('refilter')) warns.push(refilterRamNote());
      if (isLazy) {
        list = null;
      } else if (st.xkeenMihomo === 'openwrt') {
        list = steps(
          { t: 'Загрузите config.yaml в Nikki (или OpenClash) на роутере OpenWrt как активный профиль.' },
          { t: 'Включите сервис и проверьте логи: списки Aegis в rule-providers обновляются сами раз в сутки.' },
        );
      } else {
        list = steps(
          { t: 'Скопируйте config.yaml в /opt/etc/mihomo/config.yaml на роутере Keenetic / Netcraze.' },
          { t: 'Проверьте конфигурацию и перезапустите XKeen по SSH (списки Aegis обновляются сами раз в сутки):', code: 'xkeen -mtest && xkeen -restart' },
        );
      }
      notes.push(ok(outcome));
      more.push(note('Локальные подсети (10/8, 172.16/12, 192.168/16, 100.64/10, fc00::/7) прописаны явно через IP-CIDR — внешний файл geoip.metadb роутеру не нужен.'));
      src = { chip: 'по документации mihomo / XKeen', t: 'Порты TProxy/Redir, routing-mark, sniffer и rule-providers — по документации MetaCubeX/mihomo, XKeen и OpenWrt Nikki.' };
      break;
    }
    case 'openwrt-xray': {
      const owrtCronCmd = 'chmod +x /usr/bin/aegis-openwrt-update.sh\n'
        + 'echo "' + CRON.m + ' ' + CRON.h + ' * * * /usr/bin/aegis-openwrt-update.sh" >> /etc/crontabs/root\n'
        + '/etc/init.d/cron enable && /etc/init.d/cron restart';
      const owrtUpdaterBtn = cfg && typeof cfg.buildOpenWrtUpdaterScript === 'function'
        ? cfgDownloadBtn('aegis-openwrt-update.sh', cfg.buildOpenWrtUpdaterScript(PUB, 'openwrt-xray'), 'text/x-shellscript;charset=utf-8', false)
        : null;
      const owrtCronStep = st.xray === 'ext' ? {
        t: 'Автообновление .dat раз в сутки на OpenWrt (работает со встроенным uclient-fetch или curl, сверяет SHA-256 и перезагружает xray / passwall2 / passwall):',
        btns: cfgState.openwrtXrayMode === 'rules' && owrtUpdaterBtn ? [owrtUpdaterBtn] : null,
        code: owrtCronCmd,
      } : null;
      if (curLists.includes('refilter')) warns.push(refilterRamNote());
      if (cfg) {
        pre.push(cfgSeg('Режим OpenWrt Xray', [
          ['full', 'Готовый config.json'],
          ['rules', 'Правила (PassWall2 / Xray)'],
        ], cfgState.openwrtXrayMode, (v) => {
          cfgState.openwrtXrayMode = v;
          cfgState.activeTab = 0;
          render();
        }));
      }
      if (cfg && cfgState.openwrtXrayMode === 'full') {
        pre.push(buildConfiguratorPanel('openwrt-xray', my));
        list = steps(
          { t: 'Скопируйте скачанный config.json в /etc/xray/config.json' + (st.xray === 'ext' ? ', а aegis-site.dat и aegis-ip.dat — в /usr/share/xray/.' : '.') },
          { t: 'Проверьте конфиг и перезапустите Xray по SSH:', code: 'XRAY_LOCATION_ASSET=/usr/share/xray xray run -test -c /etc/xray/config.json && /etc/init.d/xray restart' },
          owrtCronStep,
        );
      } else {
        const ob = proxy ? 'proxy' : (direct ? 'direct' : 'block');
        const xraySplit = (direct || proxy) && hasSplitDns();
        const dnsStep = d ? {
          t: 'Укажите DNS в PassWall2 / Xray (или добавьте блок "dns" в /etc/xray/config.json):',
          kv: proxy && xraySplit
            ? [['Удалённый DNS (VPN · обход)', d.v4.join(', '), true], ['Прямой DNS (остальное)', RU_DNS[0], true]]
            : (proxy
              ? [['Прямой DNS (напрямую)', RU_DNS.join(', '), true]]
              : (direct && xraySplit
                ? [['Прямой DNS', RU_DNS[0], true], ['Удалённый DNS (VPN)', d.v4.join(', '), true]]
                : [['Удалённый DNS (VPN)', d.v4.join(', '), true]])),
          node: el('details', { class: 'ae-full' },
            el('summary', {}, 'Блок "dns" для config.json'),
            code(xrayDnsJson(direct, proxy)),
            ((direct || proxy) && st.dom && st.xray === 'inline')
              ? el('p', { class: 'ae-note' }, proxy
                ? 'Раздельный DNS по доменам через ext:aegis-site.dat:* работает с файлами geo (или во вкладке «Готовый config.json»); в режиме «Правило целиком» указан прямой DNS (' + RU_DNS.join(', ') + ').'
                : 'Раздельный DNS по доменам через ext:aegis-site.dat:* работает с файлами geo (или во вкладке «Готовый config.json»); в режиме «Правило целиком» укажите прямой DNS (77.88.8.8) в настройках приложения.')
              : null),
        } : null;
        if (st.xray === 'ext') {
          const urlRows = [];
          if (st.dom) urlRows.push(['aegis-site.dat', PUB + 'xray/aegis-site.dat', true]);
          if (st.ip) urlRows.push(['aegis-ip.dat', PUB + 'xray/aegis-ip.dat', true]);
          const ruleCode = xrayRules(ob);
          list = steps(
            { t: 'Положите файлы geo в /usr/share/xray/ на роутере OpenWrt:',
              btns: [st.dom ? dl('xray/aegis-site.dat') : null, st.ip ? dl('xray/aegis-ip.dat') : null],
              node: el('details', { class: 'ae-full' }, el('summary', {}, 'Прямые ссылки для uclient-fetch / curl'), kv(urlRows)) },
            { t: proxy
              ? 'Добавьте правило с выходом proxy в PassWall2 (Шунтирование) или /etc/xray/config.json, а общим выходом по умолчанию поставьте direct:'
              : 'Добавьте правило ' + (direct ? 'с выходом direct' : 'с выходом block') + ' в PassWall2 (Шунтирование / Shunt Rules) или /etc/xray/config.json выше прокси:',
              code: ruleCode },
            dnsStep,
            owrtCronStep,
          );
        } else {
          const box = asyncBox();
          list = steps(
            { t: proxy
              ? 'Вставьте правило с выходом proxy в PassWall2 / Xray, а общим выходом по умолчанию поставьте direct:'
              : 'Вставьте правило в PassWall2 / Xray выше правила «всё в прокси»:', node: box },
            dnsStep,
          );
          inlineXray(box, ob, my);
        }
      }
      notes.push(ok(outcome));
      more.push(ipNote(), note('На OpenWrt каталог /usr/share/xray/ используют и Xray, и PassWall / PassWall2. Скрипт aegis-openwrt-update.sh проверяет SHA-256 и перезапускает только запущенный сервис.'));
      src = { chip: 'по документации OpenWrt / PassWall2', t: 'Пути /etc/xray/config.json, /usr/share/xray/, uclient-fetch и /etc/crontabs/root — по документации OpenWrt, PassWall2 и Xray-core.' };
      break;
    }
    case 'v2raya': {
      const isLinux = st.plat === 'linux';
      const hasRefilter = curLists.includes('refilter');
      const useUrl = st.xray === 'inline' && !hasRefilter;
      if (hasRefilter) {
        warns.push(al(
          'plain',
          'info',
          'Для расширенного списка Re:filter (~75 тыс. доменов) используется режим .dat (ext:):',
          'текстовый файл RoutingA по URL был бы слишком велик для v2rayA. Ниже — компактный ext-пресет и файлы .dat; для списка «Популярные сервисы и ИИ» доступен режим URL (24 ч).',
        ));
      } else {
        pre.push(cfgSeg('Режим v2rayA (RoutingA)', [
          ['inline', 'По ссылке URL (24 ч, без .dat)'],
          ['ext', 'Файлы .dat (ext:)'],
        ], st.xray, (v) => {
          st.xray = v;
          render();
        }));
      }
      if (useUrl) {
        const rel = v2rayaRelPath();
        const fullUrl = PUB + rel;
        if (!st.dom || !st.ip) {
          warns.push(al('plain', 'info', 'URL-пресет содержит домены и IP:', 'для фильтра только по доменам или только по сетям выберите «Файлы .dat (ext:)».'));
        }
        const prevBox = el('div', { class: 'ae-contents' });
        const sum = el('summary', {}, 'Предпросмотр файла RoutingA');
        const det = el('details', { class: 'ae-full' }, sum, prevBox);
        let prevLoaded = false;
        let prevLoading = false;
        function loadV2rayAPreview(fresh = false) {
          if (prevLoading || (prevLoaded && !fresh)) return;
          prevLoading = true;
          prevBox.replaceChildren(el('p', { class: 'ae-loading' }, 'Загружаю файл RoutingA…'));
          getText(rel, fresh).then((txt) => {
            prevLoading = false;
            if (my !== gen) return;
            prevLoaded = true;
            prevBox.replaceChildren(code(txt.trimEnd()));
          }).catch(() => {
            prevLoading = false;
            if (my !== gen) return;
            const retry = retryBtn(() => {
              if (my !== gen) return;
              evictText(rel);
              loadV2rayAPreview(true);
            });
            prevBox.replaceChildren(alBtns('plain', 'info', '', [retry], 'Не удалось загрузить файл RoutingA. Повторите попытку.'));
          });
        }
        det.addEventListener('toggle', () => { if (det.open) loadV2rayAPreview(false); });
        sum.addEventListener('click', () => { if (!prevLoaded && !prevLoading) loadV2rayAPreview(false); });
        list = steps(
          { t: 'Откройте веб-панель v2rayA (порт 2017, <IP>:2017) → Настройки → RoutingA → URL и вставьте постоянную ссылку:',
            kv: [['URL для RoutingA', fullUrl, true]],
            btns: [dl(rel, 'Скачать ' + rel.split('/').pop(), true)],
            node: det },
          { t: 'Задайте интервал автообновления 24 ч и нажмите «Сохранить и применить».' },
          { t: 'В разделе Transparent Proxy выберите «Follow Rule Port» (на OpenWrt 128–256 МБ RAM файлы .dat не нужны).' },
          d ? {
            t: 'При необходимости задайте DNS (' + d.label + ') в настройках v2rayA:',
            kv: proxy
              ? [['Удалённый DNS (VPN · обход)', d.v4.join(', '), true], ['Прямой DNS (остальное)', RU_DNS[0], true], ['DoH', d.doh, true]]
              : [['Удалённый DNS', d.v4.join(', '), true], ['DoH', d.doh, true]],
          } : null,
        );
      } else {
        const datDir = isLinux ? '/usr/local/share/xray/' : '/usr/share/xray/';
        const updaterPath = isLinux ? '/usr/local/bin/aegis-v2raya-update.sh' : '/usr/bin/aegis-v2raya-update.sh';
        const v2Res = cfg && typeof cfg.buildV2rayARules === 'function'
          ? cfg.buildV2rayARules({
            lists: curLists,
            act: st.act,
            dom: st.dom,
            ip: st.ip,
            dns: st.dns,
            dnsProviders: DNS_PROVIDERS,
            ruDns: RU_DNS,
            mode: 'ext',
            platform: isLinux ? 'linux' : 'openwrt',
            pubBase: PUB,
          })
          : null;
        const v2Content = v2Res ? v2Res.content : [
          proxy ? 'default: direct' : 'default: proxy',
          st.dom ? 'domain(' + curLists.map((t) => 'ext:"aegis-site.dat:' + t + '"').join(', ') + ') -> ' + st.act : null,
          st.ip ? 'ip(' + curLists.map((t) => 'ext:"aegis-ip.dat:' + t + '"').join(', ') + ') -> ' + st.act : null,
        ].filter(Boolean).join('\n');
        const v2CronCmd = isLinux
          ? 'chmod +x ' + updaterPath + '\n# добавьте в crontab -e:\n' + CRON.m + ' ' + CRON.h + ' * * * ' + updaterPath
          : 'chmod +x ' + updaterPath + '\necho "' + CRON.m + ' ' + CRON.h + ' * * * ' + updaterPath + '" >> /etc/crontabs/root\n/etc/init.d/cron enable && /etc/init.d/cron restart';
        const urlRows = [];
        if (st.dom) urlRows.push(['aegis-site.dat', PUB + 'xray/aegis-site.dat', true]);
        if (st.ip) urlRows.push(['aegis-ip.dat', PUB + 'xray/aegis-ip.dat', true]);
        const extPresetSlug = proxy ? matchCanonicalPreset(curLists, 'proxy') : null;
        const extPresetUrl = extPresetSlug ? PUB + 'presets/v2raya/' + extPresetSlug + '-ext-proxy.txt' : null;
        list = steps(
          { t: 'Скачайте файлы geo в ' + datDir + ':',
            btns: [st.dom ? dl('xray/aegis-site.dat') : null, st.ip ? dl('xray/aegis-ip.dat') : null],
            node: el('details', { class: 'ae-full' }, el('summary', {}, 'Ссылки на файлы .dat'), kv(urlRows)) },
          { t: 'В веб-панели v2rayA (порт 2017) откройте Настройки → RoutingA и вставьте правила' + (extPresetUrl ? ' (или укажите ссылку на готовый ext-пресет):' : ':'),
            kv: extPresetUrl ? [['URL ext-пресета RoutingA', extPresetUrl, true]] : null,
            btns: [cfgDownloadBtn('aegis-routinga.txt', v2Content, 'text/plain;charset=utf-8', false)],
            code: v2Content },
          { t: 'Автообновление .dat раз в сутки (проверяет SHA-256 и перезапускает v2raya):',
            btns: v2Res && v2Res.updaterContent ? [cfgDownloadBtn(v2Res.updaterFilename || 'aegis-v2raya-update.sh', v2Res.updaterContent, 'text/x-shellscript;charset=utf-8', false)] : null,
            code: v2CronCmd },
        );
        notes.push(al('plain', 'info', 'Экономия RAM:', 'при работе с .dat на роутере задайте V2RAY_CONF_GEOLOADER="memconservative"' + (hasRefilter ? '.' : ' — или выберите режим URL (24 ч) без .dat.')));
      }
      notes.push(ok(outcome));
      more.push(note('В режиме URL v2rayA сама скачивает текстовый файл RoutingA с GitHub раз в 24 часа и не хранит бинарные .dat в оперативной памяти.'));
      src = { chip: 'по документации v2rayA', t: 'Формат RoutingA, загрузка по URL, порт 2017 и пути к geo-файлам — по официальной документации v2rayA для OpenWrt и Linux.' };
      break;
    }
    case 'podkop': {
      if (curLists.includes('refilter')) warns.push(refilterRamNote());
      if (cfg) {
        pre.push(cfgSeg('Режим Podkop / HomeProxy', [
          ['rules', 'Ссылки .srs (Podkop / HomeProxy)'],
          ['full', 'Готовый config.json (sing-box)'],
        ], cfgState.podkopMode, (v) => {
          cfgState.podkopMode = v;
          renderOut();
        }));
      }
      if (cfg && cfgState.podkopMode === 'full') {
        pre.push(buildConfiguratorPanel('podkop', my));
        list = steps(
          { t: 'Скопируйте скачанный aegis-singbox.json в /etc/sing-box/config.json на роутере OpenWrt.' },
          { t: 'Проверьте конфиг и перезапустите sing-box по SSH (списки .srs обновляются сами раз в 24 ч):', code: 'sing-box check -c /etc/sing-box/config.json && /etc/init.d/sing-box restart' },
        );
      } else {
        const srsUrls = singBoxSrsUrls(curLists, st.dom, st.ip);
        const srsRows = srsUrls.map((u) => [u.split('/').pop(), u, true]);
        const podkopCron = 'echo "0 4 * * * /etc/init.d/podkop restart" >> /etc/crontabs/root\n/etc/init.d/cron enable && /etc/init.d/cron restart';
        list = steps(
          { t: 'Постоянные ссылки на бинарные наборы .srs (пересобираются на GitHub раз в сутки):',
            kv: srsRows,
            btns: srsUrls.length > 1 ? [copyBtn(srsUrls.length === 2 ? 'Копировать обе ссылки' : 'Копировать все ссылки', () => srsUrls.join('\n'), 'ga-btn ga-btn--tertiary ga-btn--sm')] : null },
          { t: proxy
            ? 'Podkop (LuCI): Службы → Podkop → Custom Rule-Sets → вставьте ссылки .srs и выберите действие «Proxy / через VPN» (весь остальной трафик идёт напрямую).'
            : 'Podkop (LuCI): Службы → Podkop → Custom Rule-Sets → вставьте ссылки .srs и выберите действие «' + (direct ? 'Direct / мимо VPN' : 'Block / блокировать') + '».',
            node: el('details', { class: 'ae-full' },
              el('summary', {}, 'Дополнительно: ночной перезапуск Podkop по cron'),
              code(podkopCron)) },
          { t: proxy
            ? 'HomeProxy (LuCI): Службы → HomeProxy → Routing Settings → Rule Set → Add: тип remote, формат binary (.srs), интервал 24h, выход proxy-out (остальной трафик по умолчанию — direct-out).'
            : 'HomeProxy (LuCI): Службы → HomeProxy → Routing Settings → Rule Set → Add: тип remote, формат binary (.srs), интервал 24h, выход ' + (direct ? 'direct-out' : 'block-out') + '.' },
          d ? {
            t: proxy
              ? (st.dom
                ? 'DNS: укажите ' + d.label + ' (в туннеле) для списков обхода и Яндекс DNS напрямую для всего остального:'
                : 'DNS: при выключенном фильтре по доменам укажите Яндекс DNS напрямую:')
              : 'DNS: укажите ' + d.label + ' для VPN' + (direct && st.dom ? ' и Яндекс DNS для прямого маршрута:' : ':'),
            kv: (proxy || direct) && st.dom
              ? [['Удалённый DNS (VPN' + (proxy ? ' · обход' : '') + ')', d.doh, true], ['Прямой DNS (' + (proxy ? 'остальное' : 'списки') + ')', RU_DNS[0], true]]
              : (proxy
                ? [['Прямой DNS (напрямую)', RU_DNS[0], true]]
                : [['Удалённый DNS (VPN)', d.doh, true]]),
          } : null,
        );
      }
      notes.push(ok(outcome));
      more.push(note(st.mode === 'bypass'
        ? 'При выборе обоих списков обхода используются объединённые файлы geosite/geoip-aegis-bypass.srs — всего 2 ссылки вместо 4.'
        : 'При выборе всех 4 списков или связки «Яндекс + сервисы + ВК» используются объединённые файлы geosite/geoip-aegis-runet.srs или ru-core.srs — всего 2 ссылки вместо 6–8.'));
      src = { chip: 'по документации Podkop / HomeProxy', t: 'Формат бинарных rule-set (.srs), автообновление 24h и схема sing-box 1.14 — по документации sing-box, Podkop и HomeProxy.' };
      break;
    }
    case 'xray': {
      if (cfg) {
        pre.push(cfgSeg('Режим Xray', [
          ['rules', 'Только правила'],
          ['full', 'Готовый config.json'],
        ], cfgState.xrayMode, (v) => {
          cfgState.xrayMode = v;
          render();
        }));
      }
      if (cfg && cfgState.xrayMode === 'full') {
        pre.push(buildConfiguratorPanel('xray', my));
        list = steps(
          { t: st.xray === 'ext'
            ? 'Положите config.json, aegis-site.dat и aegis-ip.dat рядом с исполняемым файлом Xray (или импортируйте config.json как custom-конфиг в v2rayN / v2rayNG).'
            : 'Импортируйте скачанный config.json как custom-конфиг в Xray-core / v2rayN / v2rayNG.' },
          { t: 'Запустите Xray: локальные прокси поднимутся на SOCKS5 127.0.0.1:10808 и HTTP 127.0.0.1:10809.' },
        );
      } else {
        const ob = proxy ? 'proxy' : (direct ? 'direct' : 'block');
        const xraySplit = (direct || proxy) && hasSplitDns();
        const dnsStep = d ? {
          t: 'Укажите DNS в настройках приложения (или добавьте блок "dns" в config.json):',
          kv: proxy && xraySplit
            ? [['Удалённый DNS (VPN · обход)', d.v4.join(', '), true], ['Прямой DNS (остальное)', RU_DNS[0], true]]
            : (proxy
              ? [['Прямой DNS (напрямую)', RU_DNS.join(', '), true]]
              : (direct && xraySplit
                ? [['Прямой DNS', RU_DNS[0], true], ['Удалённый DNS (VPN)', d.v4.join(', '), true]]
                : [['Удалённый DNS (VPN)', d.v4.join(', '), true]])),
          node: el('details', { class: 'ae-full' },
            el('summary', {}, 'Блок "dns" для config.json'),
            code(xrayDnsJson(direct, proxy)),
            ((direct || proxy) && st.dom && st.xray === 'inline')
              ? el('p', { class: 'ae-note' }, proxy
                ? 'Раздельный DNS по доменам через ext:aegis-site.dat:* работает с файлами geo (или во вкладке «Готовый config.json»); в режиме «Правило целиком» указан прямой DNS (' + RU_DNS.join(', ') + ').'
                : 'Раздельный DNS по доменам через ext:aegis-site.dat:* работает с файлами geo (или во вкладке «Готовый config.json»); в режиме «Правило целиком» укажите прямой DNS (77.88.8.8) в настройках приложения.')
              : null),
        } : null;
        if (st.xray === 'ext') {
          const urlRows = [];
          if (st.ip) urlRows.push(['aegis-ip.dat', PUB + 'xray/aegis-ip.dat', true]);
          if (st.dom) urlRows.push(['aegis-site.dat', PUB + 'xray/aegis-site.dat', true]);
          const ruleCode = xrayRules(ob);
          list = steps(
            { t: 'Скачайте файлы в папку ресурсов Xray (v2rayN — bin; v2rayNG — «Файлы ресурсов» → «Добавить URL»):',
              btns: [st.ip ? dl('xray/aegis-ip.dat') : null, st.dom ? dl('xray/aegis-site.dat') : null],
              node: el('details', { class: 'ae-full' }, el('summary', {}, 'Ссылки на файлы (для v2rayNG)'), kv(urlRows)) },
            { t: proxy
              ? 'Добавьте правило с выходом proxy, а в конец routing.rules — общий выход direct (для всего остального трафика):'
              : 'Добавьте правило ' + (direct ? 'с выходом direct' : 'с выходом block (blackhole)') + ' выше правила «всё в прокси»:',
              code: ruleCode,
              note2: 'Обновляйте файлы раз в 1–2 недели (в v2rayNG — «Загрузить файлы»): списки пересобираются ежедневно.' },
            dnsStep,
          );
        } else {
          const box = asyncBox();
          list = steps(
            { t: proxy
              ? 'Вставьте правило с выходом proxy в маршрутизацию, а общим маршрутом по умолчанию поставьте direct:'
              : 'Вставьте правило в маршрутизацию выше правила «всё в прокси»' + (direct ? ':' : ' (выход-заглушка — block):'), node: box },
            dnsStep,
          );
          inlineXray(box, ob, my);
        }
      }
      notes.push(ok(outcome));
      if (st.ip) more.push(note('Правило по сетям ловит подключения по имени, только если domainStrategy — IPOnDemand или IPIfNonMatch ' +
        '(при AsIs — только подключения по IP). Если выше стоит безусловное правило, нужен IPOnDemand.'));
      src = { chip: 'не проверено на устройстве', t: 'Правило и каталог ресурсов — по документации Xray, тег block в v2rayN — по его вики. Где каталог ресурсов ' +
        'в v2rayN и v2rayNG и тег block в v2rayNG — по их коду; на устройстве мы это не проверяли.',
        links: [['код v2rayN', SRC.v2rayNBin], ['код v2rayNG', SRC.v2rayNGAsset], ['тег в v2rayNG', SRC.v2rayNGTag]] };
      break;
    }
    case 'mihomo': {
      const act = proxy ? 'PROXY' : (direct ? 'DIRECT' : 'REJECT');
      if (cfg) {
        pre.push(cfgSeg('Режим mihomo', [
          ['full', 'Готовый config.yaml'],
          ['rules', 'Только правила'],
        ], cfgState.mihomoMode, (v) => {
          cfgState.mihomoMode = v;
          renderOut();
        }));
      }
      if (cfg && cfgState.mihomoMode === 'full') {
        pre.push(buildConfiguratorPanel('mihomo', my));
        list = steps(
          { t: 'Импортируйте скачанный aegis-mihomo.yaml в Clash Verge / FlClash / mihomo и выберите группу PROXY. Списки обновятся сами раз в сутки.' },
        );
      } else {
        list = steps(
          { t: 'Добавьте в конфигурацию (если разделы уже есть — допишите внутрь):', code: mihomoYaml(act) },
          { t: proxy
            ? 'Поставьте строки RULE-SET выше финального правила MATCH,DIRECT (остальной трафик идёт напрямую). Списки обновятся сами раз в сутки.'
            : 'Поставьте строки RULE-SET выше общего правила «всё в VPN». Списки обновятся сами раз в сутки.' },
        );
      }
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
      src = { chip: 'не проверено на устройстве', t: 'Профиль собран по документации Happ. Что Happ принимает свои теги в чужих geo-файлах (geosite:' + curLists[0] +
        '), подтверждено только опытом сообщества — на устройстве мы это не проверяли.' };
      happBlock(box, 'happ/' + combo() + '-' + (proxy ? 'proxy' : st.act) + happSuffix() + '.json', my);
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
      // «Напрямую» was checked on an iPhone; «Блокировать» and «Через VPN» were not.
      src = { chip: direct ? null : 'не проверено на устройстве', t: 'Ссылка и профиль — по документации INCY. Проверено на iPhone 12.11.2026, действие «Напрямую»: ' +
        'yandex.ru/internet с подключением VLESS показал домашний адрес, с AmneziaWG — адрес VPN-сервера. Остальные режимы на устройстве не проверяли.' };
      linkBlock(box, 'incy://autorouting/onadd/' + PUB + 'happ/' + combo() + '-' + (proxy ? 'proxy' : st.act) + happSuffix() + '.json', 'INCY', 'M', my);
      break;
    }
    case 'hiddify':
      list = steps(
        { t: 'В Hiddify 5.2.0+ откройте Настройки → Маршрутизация (Routing) и добавьте правило.' },
        { t: proxy
          ? 'Выберите выход Proxy (через VPN) для этих Rule-set и поставьте маршрут по умолчанию Direct (напрямую):'
          : 'Выберите выход ' + (direct ? 'Direct' : 'Block') + ' и вставьте ссылки в Rule-set:',
          code: singBoxSrsUrls(curLists, true, true).join('\n') },
        { t: 'Поставьте правило выше остальных — Hiddify обновляет списки сам (раз в 5 дней).' },
        d ? {
          t: proxy
            ? 'Настройки → DNS: укажите ' + d.label + ' (' + d.v4[0] + ') для VPN (списки обхода) и Яндекс DNS напрямую для всего остального:'
            : 'Настройки → DNS: укажите ' + d.label + ' (' + d.v4[0] + ') для VPN' + (direct ? ' и Яндекс DNS для прямого маршрута:' : ':'),
          kv: (proxy || direct)
            ? [['Удалённый DNS (VPN' + (proxy ? ' · обход' : '') + ')', d.doh, true], ['Прямой DNS (' + (proxy ? 'остальное' : 'списки') + ')', RU_DNS[0], true]]
            : [['Удалённый DNS (VPN)', d.doh, true]],
        } : null,
      );
      notes.push(ok(outcome));
      src = { chip: 'не проверено на устройстве', t: 'Отдельной страницы о правилах у Hiddify нет: шаги — по коду приложения и истории версий. На устройстве мы это не проверяли.' };
      break;
    case 'karing':
      list = steps(
        { t: 'Настройки → Diversion → Diversion rules → Edit → Custom diversion group → «+», имя — Aegis.' },
        { t: 'Откройте группу Aegis и вставьте ссылки в поле Rule Set:', code: singBoxSrsUrls(curLists, true, true).join('\n') },
        { t: proxy
          ? 'Выберите для группы Aegis действие Proxy (через VPN), а для правила по умолчанию (Final) — Direct (напрямую), и переподключитесь (обновляется раз в 24 часа).'
          : 'Выберите для Aegis действие ' + (direct ? 'Direct (напрямую)' : 'Block (блокировать)') + ' и переподключитесь (обновляется раз в 24 часа).' },
        d ? {
          t: proxy
            ? 'Настройки → DNS: укажите ' + d.label + ' (' + d.v4[0] + ') для VPN (списки обхода) и Яндекс DNS напрямую для всего остального:'
            : 'Настройки → DNS: укажите ' + d.label + ' (' + d.v4[0] + ') для VPN' + (direct ? ' и Яндекс DNS для прямого маршрута:' : ':'),
          kv: (proxy || direct)
            ? [['Удалённый DNS (VPN' + (proxy ? ' · обход' : '') + ')', d.doh, true], ['Прямой DNS (' + (proxy ? 'остальное' : 'списки') + ')', RU_DNS[0], true]]
            : [['Удалённый DNS (VPN)', d.doh, true]],
        } : null,
      );
      notes.push(ok(outcome));
      src = { chip: 'не проверено на устройстве', t: 'Путь, поле Rule Set (ссылка кончается именем файла .srs) и действия Direct, Proxy и Block — по документации Karing. ' +
        'По коду Karing, не проверено: несколько ссылок — по одной в строке, правила обновляются по умолчанию раз в 24 часа. ' +
        'Где группа стоит среди других правил, документация не говорит; на устройстве мы это не проверяли.',
        links: [['код: ссылки по строкам', SRC.karingLines], ['код: раз в 24 часа', SRC.karingDay]] };
      break;
    case 'shadowrocket': {
      const pol = proxy ? 'PROXY' : (direct ? 'DIRECT' : 'REJECT');
      warns.push(al('plain', 'info', 'По руководству сообщества:', 'официальной документации нет, на iPhone не проверяли.'));
      const ruleLines = curLists.map((t) => 'RULE-SET,' + PUB + 'shadowrocket/' + t + '.list,' + pol);
      if (proxy) ruleLines.push('FINAL,DIRECT');
      list = steps(
        { t: 'Конфигурация → ⓘ → Правило → «+» → RULE-SET, политика ' + pol + ', URL (для каждого списка)' + (proxy ? '; финальное правило — FINAL,DIRECT:' : ':'),
          code: curLists.map((t) => PUB + 'shadowrocket/' + t + '.list').join('\n') },
        { t: proxy ? 'Или допишите в раздел [Rule] (с финалом DIRECT):' : 'Или допишите в раздел [Rule] выше FINAL:',
          code: ruleLines.join('\n') },
        d ? { t: 'В разделе [General] конфигурации укажите DNS (' + d.label + '):', code: 'dns-server = ' + d.v4.join(', ') } : null,
      );
      notes.push(ok(outcome));
      break;
    }
    case 'amnezia':
      list = steps(
        { t: 'Скачайте список:', btns: curLists.map((t) => dl('amnezia/' + t + '.json')) },
        { t: proxy
          ? 'Откройте раздельное туннелирование сайтов → «Только адреса из списка должны открываться через VPN» и импортируйте файл' + (curLists.length > 1 ? 'ы (меню ⋮).' : ' (меню ⋮).')
          : 'Откройте раздельное туннелирование сайтов → «Адреса из списка не должны открываться через VPN» и импортируйте файл' + (curLists.length > 1 ? 'ы (меню ⋮).' : ' (меню ⋮).') },
        d ? {
          t: 'В настройках DNS приложения укажите ' + d.label + ':',
          kv: [['Основной DNS', d.v4[0], true], ['Альтернативный DNS', d.v4[1], true]],
        } : null,
        { t: 'Обновляйте файл вручную раз в 1–2 недели (в списке только адреса IPv4).' },
      );
      notes.push(ok(outcome));
      break;
    case 'wg': {
      const f = proxy
        ? 'wireguard/' + combo() + '-proxy-ips.txt'
        : 'wireguard/' + combo() + '-allowedips-' + st.wg + '.txt';
      const c = count(f);
      const wgMode = cfg ? effectiveWgMode() : 'line';
      if (cfg) {
        pre.push(cfgSeg('Режим WireGuard', [
          ['conf', 'Готовый .conf'],
          ['line', 'Строка AllowedIPs'],
        ], wgMode, (v) => {
          cfgState.wgMode = v;
          renderOut();
        }));
      }
      if (cfg && wgMode === 'conf') {
        pre.push(buildConfiguratorPanel('wg', my));
        list = steps(
          { t: st.plat === 'router'
            ? 'Загрузите скачанный aegis-wg.conf в роутер (Keenetic: Интернет → WireGuard → Загрузить из файла; OpenWrt / MikroTik — импорт профиля).'
            : 'Импортируйте скачанный aegis-wg.conf в приложение WireGuard или AmneziaWG и подключитесь.' },
        );
      } else {
        const fb = el('div', { class: 'ae-wg-fb', hidden: '' });
        list = steps(
          { t: 'Откройте файл .conf и найдите строку AllowedIPs в разделе [Peer].' },
          { t: 'Замените её строкой из файла' + (c ? ' (записей: ' + n(c) + ')' : '') + ' и переподключитесь (подходит и для AmneziaWG):',
            btns: [dl(f), copyBtn('Копировать строку', () => getText(f), 'ga-btn ga-btn--primary', {
              onFallback: (val) => { fb.hidden = false; fb.removeAttribute('hidden'); fb.replaceChildren(code(val)); },
            })],
            node: fb },
          d ? {
            t: 'В разделе [Interface] укажите DNS (' + d.label + '):',
            code: 'DNS = ' + d.v4.join(', '),
            note2: proxy ? 'Добавьте также ' + d.v4.map((ip) => ip + '/32').join(', ') + ' в AllowedIPs, чтобы DNS-запросы шли через VPN (вкладка «Готовый .conf» делает это автоматически).' : null,
          } : null,
          !proxy ? { t: 'Linux (wg-quick) и роутер: добавьте в [Interface] маршрут до VPN-сервера мимо туннеля (шлюз и интерфейс — из ip route show default):',
            code: 'PostUp = ip route add <адрес сервера>/32 via <шлюз> dev <сетевая карта>\nPostDown = ip route del <адрес сервера>/32' } : null,
        );
      }
      notes.push(ok(outcome));
      if (proxy) {
        more.push(al('plain', 'info', 'Как работает WireGuard в режиме обхода:', 'в AllowedIPs перечислены только подсети ' + namesGen + (d ? ' и DNS ' + d.v4.join(', ') : '') + ' — весь остальной трафик (включая рунет и банки) идёт напрямую. Отдельный PostUp-маршрут до VPN-сервера обычно не требуется.'));
      } else {
        more.push(al('plain', 'info', 'У WireGuard нет правил «не пускать»:', 'строка — это «весь интернет, кроме ' + namesGen + ' и домашней сети». ' +
          (st.wg === 'full' ? 'Полный вариант — до десятков тысяч записей, на телефоне может тормозить.'
            : 'Короткий вариант не трогает адреса сервисов в облаках — только их собственные сети.')),
        note('На Linux wg-quick направляет в туннель каждую подсеть из AllowedIPs, включая адрес самого VPN-сервера — без PostUp соединение не поднимется. ' +
          'На роутере добавьте такой же статический маршрут его средствами. Прошивки роутеров, Windows и мобильные приложения мы не проверяли.'));
      }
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
          t2: 'Сохраните и перезапустите Xray.', note: 'То же в routing.rules шаблона:', code: xrayRules('blocked', { server: true }) },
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
      let dlServerBtn = null;
      if (cfg && typeof cfg.buildServerRoutingFile === 'function') {
        const srvFile = cfg.buildServerRoutingFile({
          lists: sel(),
          dom: st.dom,
          ip: st.ip,
          dns: st.dns,
          dnsProviders: DNS_PROVIDERS,
          outboundTag: 'blocked',
        });
        dlServerBtn = cfgDownloadBtn(
          srvFile.filename || 'aegis-server-routing.json',
          srvFile.content,
          srvFile.mime || 'application/json;charset=utf-8',
          true,
        );
      }
      warns.push(REALITY_WARN());
      list = steps(
        u.install,
        { t: 'Добавьте выход-заглушку в outbounds (если ещё нет):', code: '{ "protocol": "blackhole", "tag": "blocked" }' },
        { t: 'Добавьте правило в начало routing.rules (или скачайте готовый JSON-фрагмент):',
          btns: dlServerBtn ? [dlServerBtn] : null,
          code: xrayRules('blocked', { server: true }) },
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
  if (st.mode === 'runet' && st.act === 'proxy') {
    const btnDirect = el('button', { type: 'button', class: 'ga-btn ga-btn--primary ga-btn--sm', id: 'guard-runet-direct' }, 'Пустить Рунет напрямую');
    btnDirect.addEventListener('click', () => {
      st.act = 'direct';
      render();
    });
    const btnSwitchBypass = el('button', { type: 'button', class: 'ga-btn ga-btn--tertiary ga-btn--sm', id: 'guard-switch-bypass' }, 'Выбрать зарубежные сервисы');
    btnSwitchBypass.addEventListener('click', () => {
      st.mode = 'bypass';
      st.lists = ['geoblock'];
      st.act = 'proxy';
      render();
    });
    warns.unshift(alBtns(
      'warning',
      'warn',
      'Списки Рунета выбраны с направлением «Через VPN» (остальной интернет — напрямую).',
      [btnDirect, btnSwitchBypass],
      'Этот вариант подходит за границей (с VPN-сервером в РФ). Если вы в России, российские банки и сервисы пойдут через зарубежный VPN — переключите направление или выберите зарубежные сервисы:',
    ));
  } else if (st.mode === 'bypass' && st.act === 'direct') {
    const btnProxy = el('button', { type: 'button', class: 'ga-btn ga-btn--primary ga-btn--sm', id: 'guard-bypass-proxy' }, 'Пустить через VPN');
    btnProxy.addEventListener('click', () => {
      st.act = 'proxy';
      render();
    });
    warns.unshift(alBtns(
      'warning',
      'warn',
      'Зарубежные сервисы и ИИ выбраны с направлением «Напрямую» (а Рунет и остальной интернет пойдут через VPN).',
      [btnProxy],
      'Так отмеченные сервисы пойдут без VPN, а российские сайты — через VPN. Чтобы пустить через VPN только отмеченное, переключите направление:',
    ));
  }
  const permRows = st.app === 'goinst' ? [] : permanentUrlsForCurrentState();
  const permBox = permRows.length
    ? el('details', { class: 'ae-full ae-perm' },
      el('summary', {}, 'Постоянные ссылки с GitHub (для curl и автообновления)'),
      kv(permRows))
    : null;
  more.push(protoNote(st.app), srcFoot(src));
  const moreItems = more.filter(Boolean);
  const moreBox = moreItems.length
    ? el('details', { class: 'ae-more' },
      el('summary', {}, 'Подробности, ограничения и источники'),
      el('div', { class: 'ae-more__body' }, moreItems))
    : null;
  o.replaceChildren(...warns, ...pre.filter(Boolean), ...[list, ...notes, permBox, moreBox].filter(Boolean));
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
  const targetWord = app.side === 's' ? 'сервера' : (st.plat === 'router' ? 'роутера' : 'приложения');
  const dnsPrefix = st.app === 'xkeen' ? 'DNS Xray: ' : 'DNS: ';
  if (st.act === 'proxy') {
    if (st.dns === 'off') return 'DNS: настройки ' + targetWord;
    if (hasSplitDns()) {
      if (branch === 'match') {
        return dnsPrefix + DNS_PROVIDERS[st.dns].label + ' ' + DNS_PROVIDERS[st.dns].v4[0] + ' (в туннеле)';
      }
      return dnsPrefix + 'Яндекс ' + RU_DNS[0];
    }
    if (SPLIT_DNS_APPS.includes(st.app)) {
      return dnsPrefix + 'Яндекс ' + RU_DNS[0];
    }
    if (branch === 'match') {
      return dnsPrefix + DNS_PROVIDERS[st.dns].label + ' ' + DNS_PROVIDERS[st.dns].v4[0] + ' (в туннеле)';
    }
    return dnsPrefix + DNS_PROVIDERS[st.dns].v4[0] + ' (туннель)';
  }
  if (branch === 'match') {
    if (st.act === 'block') {
      return app.side === 's' ? 'Сброс на сервере (blackhole)' : 'DNS не уходит (блок)';
    }
    if (st.dns === 'off') return 'DNS: настройки ' + targetWord;
    if (hasSplitDns()) return dnsPrefix + 'Яндекс ' + RU_DNS[0];
    return dnsPrefix + DNS_PROVIDERS[st.dns].v4[0] + ' (туннель)';
  }
  if (st.dns === 'off') return 'DNS: настройки ' + targetWord;
  return dnsPrefix + DNS_PROVIDERS[st.dns].label + ' ' + DNS_PROVIDERS[st.dns].v4[0];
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
  const proxy = st.act === 'proxy';
  const direct = st.act === 'direct';
  const names = joinRu(sel().map((t) => ALL_NOM[t]));
  const Names = names ? names.charAt(0).toUpperCase() + names.slice(1) : '';
  const matchModeSuffix = DOMIP.includes(st.app)
    ? (st.dom && st.ip ? ' · домены и IP' : st.dom ? ' · только домены' : ' · только IP')
    : '';
  const leftTone = proxy ? 'vpn' : (direct ? 'direct' : 'block');
  const rightTone = proxy ? 'direct' : 'vpn';
  const leftCls = 'ae-nd ae-nd--' + leftTone + (activeBranch === 'match' ? ' is-active' : activeBranch === 'rest' ? ' is-dim' : '');
  const rightCls = 'ae-nd ae-nd--' + rightTone + (activeBranch === 'rest' ? ' is-active' : activeBranch === 'match' ? ' is-dim' : '');
  const leftEdgeCls = 'ae-edge ae-edge--' + leftTone + (activeBranch === 'rest' ? ' is-dim' : '');
  const rightEdgeCls = 'ae-edge ae-edge--' + rightTone + (activeBranch === 'match' ? ' is-dim' : '');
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
      queryLabel ? el('span', { class: 'gx-hint' }, 'проверка: ' + queryLabel) : null),
    el('div', { class: 'ae-flow__stage' },
      flowNode(
        'ae-nd ae-nd--filter',
        st.plat === 'router' ? 'nodes' : (app.side === 's' ? 'server' : 'shield'),
        st.plat === 'router' ? 'ФИЛЬТР НА РОУТЕРЕ' : (app.side === 's' ? 'ФИЛЬТР НА VPN-СЕРВЕРЕ' : 'ФИЛЬТР НА УСТРОЙСТВЕ'),
        (queryLabel ? queryLabel + ' → ' : '') + appFlowLabel(),
        'Списки: ' + Names + matchModeSuffix,
        null,
      ),
      svg,
      el('div', { class: 'ae-flow__cols' },
        proxy
          ? flowNode(
            leftCls,
            'globe',
            'В ВЫБРАННЫХ СПИСКАХ',
            'Через VPN',
            'через VPN-сервер',
            describeBranchDns('match'),
          )
          : flowNode(
            leftCls,
            direct ? 'ok' : 'error',
            'В ВЫБРАННЫХ СПИСКАХ',
            direct ? 'Напрямую' : (app.side === 's' ? 'Блок на сервере' : 'Заблокировано'),
            direct ? 'мимо VPN · ваш IP' : 'соединение сбрасывается',
            describeBranchDns('match'),
          ),
        proxy
          ? flowNode(
            rightCls,
            'ok',
            st.mode === 'bypass' ? 'РУНЕТ И ОСТАЛЬНОЙ ИНТЕРНЕТ' : 'ОСТАЛЬНОЙ ИНТЕРНЕТ',
            'Напрямую',
            'мимо VPN · ваш IP',
            describeBranchDns('rest'),
          )
          : flowNode(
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
const getStatV4 = (sl) => (sl && (sl.v4 !== undefined ? sl.v4 : sl.ipv4));
const getStatV6 = (sl) => (sl && (sl.v6 !== undefined ? sl.v6 : sl.ipv6));
function orderedStatRows() {
  if (!stats || !stats.lists || typeof stats.lists !== 'object') return [];
  const seen = new Set();
  const out = [];
  for (const k of ALL_LIST_KEYS) {
    const v = stats.lists[k];
    if (v && typeof v === 'object') {
      seen.add(k);
      out.push(v);
    }
  }
  for (const [k, v] of Object.entries(stats.lists)) {
    if (!seen.has(k) && v && typeof v === 'object') out.push(v);
  }
  return out;
}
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
  const rows = orderedStatRows();
  if (isPhone()) {
    box.replaceChildren(el('div', { class: 'ae-rows' }, rows.map((v) => el('div', {}, el('b', {}, v.title || ''),
      el('span', {}, 'IPv4 ' + n(getStatV4(v)) + ' · IPv6 ' + n(getStatV6(v)) + ' · доменов ' + n(v.domains)),
      el('span', {}, 'своих сетей целиком ' + n(v.whole) + ' · адресов точечно ' + n(v.point))))));
    return;
  }
  const heads = ['', 'Своих сетей целиком', 'Адресов точечно', 'Строк IPv4', 'Строк IPv6', 'Доменов'];
  box.replaceChildren(el('table', { class: 'ae-tbl' },
    el('thead', {}, el('tr', {}, heads.map((h) => el('th', { scope: 'col' }, h)))),
    el('tbody', {}, rows.map((v) => el('tr', {}, el('th', { scope: 'row' }, v.title || ''),
      [v.whole, v.point, getStatV4(v), getStatV6(v), v.domains].map((c) => el('td', {}, n(c))))))));
}
// Сайты «ВК», которые не порталы VK, — из stats.json (lists.vk.outside), плюс пояснение для режима обхода.
function renderListsNote() {
  const noteEl = $('lists-note');
  const textEl = $('lists-note-t');
  if (!noteEl || !textEl) return;
  noteEl.hidden = false;
  noteEl.removeAttribute('hidden');
  if (st.mode === 'bypass') {
    textEl.replaceChildren(
      'Российские сайты и банки (Госуслуги, Яндекс, ВК и др.) исключены из этих списков автоматически — они всегда открываются напрямую. Источники: ',
      link('Re:filter', 'https://github.com/1andrevich/Re-filter-lists'),
      ' и ',
      link('roscomvpn-geosite', 'https://github.com/hydraponique/roscomvpn-geosite'),
      '.',
    );
    return;
  }
  const out = stats && stats.lists && stats.lists.vk && stats.lists.vk.outside;
  const names = Array.isArray(out) ? out.filter((x) => typeof x === 'string' && SITE_RE.test(x)) : ['aliexpress.ru', ''];
  const parts = [];
  if (names.length) {
    const sample = names.length > 1 ? names[0] + ' и др.' : names[0];
    parts.push('В «ВК» есть внешние сайты холдинга (' + sample + '); ');
  }
  parts.push(
    '«RoscomVPN» собран из ',
    link('roscomvpn-geosite', 'https://github.com/hydraponique/roscomvpn-geosite'),
    ' и проверен в RIPEstat.',
  );
  textEl.replaceChildren(...parts);
}
// Подписи с числами у списков — без пересоздания плиток, чтобы не трогать фокус.
function refreshCounts() {
  for (const b of $('lists').querySelectorAll('[data-k]')) {
    const sl = stats && stats.lists && stats.lists[b.dataset.k];
    if (!sl) continue;
    const h = b.querySelector('.ae-pick__h');
    const v4 = getStatV4(sl);
    const v6 = getStatV6(sl);
    const hasV4 = v4 != null && v4 !== '' && Number.isFinite(Number(v4));
    const hasV6 = v6 != null && v6 !== '' && Number.isFinite(Number(v6));
    const tot = (hasV4 || hasV6) ? (hasV4 ? Number(v4) : 0) + (hasV6 ? Number(v6) : 0) : null;
    const domN = sl.domains != null && sl.domains !== '' && Number.isFinite(Number(sl.domains)) ? Number(sl.domains) : null;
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
function ensureListEntry(k, fresh = false) {
  if (fresh) {
    listIdxCache.delete(k);
    listIdxPending.delete(k);
  }
  if (listIdxCache.has(k)) return Promise.resolve(listIdxCache.get(k));
  if (listIdxPending.has(k)) return listIdxPending.get(k);
  const p = Promise.all([
    getText('mihomo/' + k + '-domain.txt', fresh),
    getText('mihomo/' + k + '-ip.txt', fresh),
  ]).then(([domTxt, ipTxt]) => {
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
    const bucket = { domains, v4, v6 };
    if (listIdxPending.get(k) === p) {
      listIdxPending.delete(k);
      listIdxCache.set(k, bucket);
    }
    return bucket;
  }).catch((err) => {
    if (listIdxPending.get(k) === p) listIdxPending.delete(k);
    throw err;
  });
  listIdxPending.set(k, p);
  return p;
}
function hasIndexForKeys(keys) {
  return keys.every((k) => listIdxCache.has(k));
}
function getCachedIndex(keys) {
  const out = {};
  for (const k of keys) {
    const b = listIdxCache.get(k);
    if (!b) return null;
    out[k] = b;
  }
  return out;
}
function lookupKeysForMode(mode = st.mode) {
  if (mode === 'bypass') return [...BYPASS_LIST_KEYS, ...LIST_KEYS];
  const base = [...LIST_KEYS, 'geoblock'];
  if (listIdxCache.has('refilter')) base.push('refilter');
  return base;
}
function ensureIndexForKeys(keys, fresh = false) {
  return Promise.all(keys.map((k) => ensureListEntry(k, fresh).then((b) => [k, b]))).then((entries) => Object.fromEntries(entries));
}
function ensureIndex(fresh = false, mode = st.mode) {
  return ensureIndexForKeys(lookupKeysForMode(mode), fresh);
}
function findLookupHits(q, idx, keys) {
  const hits = [];
  if (q.kind === 'domain') {
    for (const k of keys) {
      const bucket = idx[k];
      if (!bucket) continue;
      let best = null;
      for (const r of bucket.domains) {
        if (q.host === r.d || q.host.endsWith('.' + r.d)) {
          if (!best || r.d.length > best.d.length) best = r;
        }
      }
      if (best) hits.push({ k, rule: best.raw, isPoint: false, isVkOutside: k === 'vk' && isVkOutsideDomain(q.host, best.d) });
    }
  } else {
    for (const k of keys) {
      const bucket = idx[k];
      if (!bucket) continue;
      let best = null;
      const rules = q.v === 4 ? bucket.v4 : bucket.v6;
      for (const r of rules) {
        if ((q.net & r.mask) === r.net && q.pre >= r.pre) {
          if (!best || r.pre > best.pre) best = r;
        }
      }
      if (best) hits.push({ k, rule: best.raw, isPoint: (best.v === 4 && best.pre === 32) || (best.v === 6 && best.pre === 128), isVkOutside: false });
    }
  }
  return hits;
}
function renderLookupMatch(res, q, idx, mode = st.mode) {
  const keys = lookupKeysForMode(mode);
  if (idx.refilter && !keys.includes('refilter')) keys.push('refilter');
  const proxy = st.act === 'proxy';
  const direct = st.act === 'direct';
  const hits = findLookupHits(q, idx, keys);
  const curSel = sel();
  const selectedHits = hits.filter((h) => curSel.includes(h.k));
  const amneziaIpv6Miss = st.app === 'amnezia' && q.kind === 'ip' && q.v === 6;
  const wgCompactPointMiss = st.app === 'wg' && st.act !== 'proxy' && st.wg === 'compact'
    && q.kind === 'ip' && selectedHits.length > 0 && selectedHits.every((h) => h.isPoint);
  const layerCovers = (!DOMIP.includes(st.app) || (q.kind === 'domain' ? st.dom : st.ip))
    && !amneziaIpv6Miss && !wgCompactPointMiss;
  const activeHits = layerCovers ? selectedHits : [];
  const takesMatch = !resEmpty && activeHits.length > 0;
  const queryLabel = q.kind === 'domain' ? q.host : q.norm;
  renderFlow(resEmpty ? null : (takesMatch ? 'match' : 'rest'), queryLabel);

  let verdict = null;
  if (!resEmpty) {
    const branch = takesMatch ? 'match' : 'rest';
    const verdictTone = proxy
      ? (takesMatch ? 'vpn' : 'direct')
      : (takesMatch ? (direct ? 'direct' : 'block') : 'vpn');
    const routeText = proxy
      ? (takesMatch ? 'Трафик пойдёт через VPN' : 'Трафик пойдёт напрямую, мимо VPN')
      : (takesMatch
        ? (direct ? 'Трафик пойдёт напрямую, мимо VPN' : 'Трафик будет заблокирован')
        : (APPS[st.app].side === 's' ? 'Трафик пройдёт через VPN-сервер' : 'Трафик пойдёт через VPN-сервер'));
    const layerWarn = selectedHits.length > 0 && !layerCovers
      ? (amneziaIpv6Miss
        ? 'Список выбран, но формат AmneziaVPN содержит только IPv4 — этот IPv6-адрес под правило не попадёт.'
        : wgCompactPointMiss
          ? 'Список выбран, но короткий вариант WireGuard не исключает точечные адреса (/32) — выберите «Полный» вариант в шаге 3.'
          : (q.kind === 'domain'
            ? 'Список выбран, но в шаге 3 выключено «По доменам» — доменное правило не сработает.'
            : 'Список выбран, но в шаге 3 выключено «По сетям» — правило по сетям не сработает.'))
      : null;
    verdict = el('div', { class: 'ae-verdict ae-verdict--' + verdictTone },
      el('div', {}, el('b', {}, 'При текущих настройках: '), routeText, ' · ', describeBranchDns(branch)),
      layerWarn ? el('div', {}, layerWarn) : null);
  }

  if (!hits.length) {
    const subNotes = [];
    if (q.kind === 'domain' && !PUBLIC_2LD.has(q.host)) {
      const suf = '.' + q.host;
      for (const k of keys) {
        const bucket = idx[k];
        if (!bucket) continue;
        const subs = bucket.domains.filter((r) => r.d.endsWith(suf));
        if (!subs.length) continue;
        const sample = subs.find((r) => r.d === 'www' + suf) || subs.reduce((a, b) => (b.d.length < a.d.length ? b : a));
        subNotes.push(el('span', { class: 'gx-hint' },
          'Сам ' + q.host + ' не включён, но в списке «' + ALL_LISTS[k] + '» есть ' + n(subs.length) + ' ' +
          plural(subs.length, 'поддомен', 'поддомена', 'поддоменов') + ' (например, ',
          el('code', { class: 'ae-match__code' }, sample.raw), ').'));
      }
    }
    const nodes = [el('div', { class: 'ae-match' },
      el('div', { class: 'ae-match__row' }, el('b', {}, 'Нет ни в одном списке Aegis')),
      subNotes,
      q.kind === 'domain'
        ? el('span', { class: 'gx-hint' }, 'В списках доменов нет (при входе по IP проверьте адрес).')
        : null)];
    if (verdict) nodes.unshift(verdict);
    res.replaceChildren(...nodes);
    return;
  }
  const hitNodes = hits.map((h) => {
    const selected = curSel.includes(h.k);
    const hitGroup = BYPASS_LIST_KEYS.includes(h.k) ? 'bypass' : 'runet';
    let actNode;
    if (selected) {
      actNode = el('span', { class: 'gx-hint' }, 'Уже выбран в шаге 1');
    } else {
      actNode = el('button', { type: 'button', class: 'ga-btn ga-btn--tertiary ga-btn--sm' }, 'Выбрать «' + ALL_LISTS[h.k] + '» в шаге 1');
      actNode.addEventListener('click', () => toggleListKey(h.k, hitGroup));
    }
    return el('div', { class: 'ae-match ae-match--hit' },
      el('div', { class: 'ae-match__row' },
        el('span', { class: 'gx-chip gx-chip--accent' }, el('span', {}, ALL_LISTS[h.k])),
        h.isVkOutside ? el('span', { class: 'gx-chip gx-chip--warning' }, el('span', {}, 'не портал VK')) : null,
        el('code', { class: 'ae-match__code' }, h.rule),
        h.isPoint ? el('span', { class: 'gx-hint' }, '(точечный адрес)') : null),
      el('div', { class: 'ae-match__row' }, actNode));
  });
  if (verdict) hitNodes.unshift(verdict);
  res.replaceChildren(...hitNodes);
}
function finishLookupMatch(res, q, idx, mode, my, fresh) {
  const keys = lookupKeysForMode(mode);
  const hits = findLookupHits(q, idx, keys);
  if (mode === 'runet' && hits.length === 0 && !idx.refilter) {
    if (listIdxCache.has('refilter')) {
      renderLookupMatch(res, q, Object.assign({}, idx, { refilter: listIdxCache.get('refilter') }), mode);
      return;
    }
    res.replaceChildren(el('div', { class: 'ae-match' }, el('span', { class: 'ae-loading' }, 'Проверяю расширенный список Re:filter…')));
    ensureListEntry('refilter', fresh).then((refBucket) => {
      if (my !== lookupGen || st.mode !== mode) return;
      renderLookupMatch(res, q, Object.assign({}, idx, { refilter: refBucket }), mode);
    }).catch(() => {
      if (my !== lookupGen || st.mode !== mode) return;
      renderLookupMatch(res, q, idx, mode);
    });
    return;
  }
  renderLookupMatch(res, q, idx, mode);
}
function runLookup(fresh = false) {
  const inp = $('lookup-in'), res = $('lookup-res');
  if (!inp || !res) return;
  const my = ++lookupGen;
  const mode = st.mode;
  const keys = lookupKeysForMode(mode);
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
    res.replaceChildren(el('div', { class: 'ae-match' }, mode === 'bypass'
      ? 'Введите домен (например, youtube.com), IPv4 или IPv6-адрес.'
      : 'Введите домен (например, tbank.ru), IPv4 или IPv6-адрес.'));
    renderFlow(null, null);
    return;
  }
  const cached = !fresh ? getCachedIndex(keys) : null;
  if (cached) {
    finishLookupMatch(res, q, cached, mode, my, false);
    return;
  }
  res.replaceChildren(el('div', { class: 'ae-match' }, el('span', { class: 'ae-loading' }, 'Загружаю списки для проверки…')));
  ensureIndex(fresh, mode).then((idx) => {
    if (my !== lookupGen || st.mode !== mode) return;
    finishLookupMatch(res, q, idx, mode, my, fresh);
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
  if (!inp || !res) return;
  const q = parseQuery(inp.value);
  if (!q || q.kind === 'invalid') return;
  const keys = lookupKeysForMode(st.mode);
  const cached = getCachedIndex(keys);
  if (cached) {
    if (st.mode === 'runet' && !cached.refilter && findLookupHits(q, cached, keys).length === 0) {
      runLookup(false);
      return;
    }
    res.hidden = false;
    res.removeAttribute('hidden');
    renderLookupMatch(res, q, cached, st.mode);
  } else {
    runLookup(false);
  }
}
function syncLookupChrome() {
  if (renderedLookupMode === st.mode) return;
  const inp = $('lookup-in');
  const tryRow = $('lookup-try');
  const clr = $('lookup-clear');
  if (!inp || !tryRow) return;
  renderedLookupMode = st.mode;
  const isBp = st.mode === 'bypass';
  inp.setAttribute('placeholder', isBp
    ? 'Например: youtube.com, chatgpt.com, ya.ru'
    : 'Например: tbank.ru, kinopoisk.ru, 77.88.55.242');
  const samples = isBp ? LOOKUP_SAMPLES_BYPASS : LOOKUP_SAMPLES;
  tryRow.replaceChildren(
    el('span', { class: 'ae-lookup__try-l' }, 'Примеры:'),
    ...samples.map((sample) => {
      const b = el('button', { type: 'button', class: 'gx-chip gx-chip--tag gx-chip--tiny' }, sample);
      b.addEventListener('click', () => {
        inp.value = sample;
        if (clr) {
          clr.hidden = false;
          clr.removeAttribute('hidden');
        }
        clearTimeout(lookupTimer);
        runLookup();
      });
      return b;
    }),
  );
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
  const tryRow = el('div', { class: 'ae-lookup__try', id: 'lookup-try' });
  inp.addEventListener('focus', () => { ensureIndex(false, st.mode).catch(() => {}); });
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
  renderedLookupMode = '';
  syncLookupChrome();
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

function explorerAvailableKeys() {
  return ALL_LIST_KEYS.filter((k) => stats && stats.lists && stats.lists[k]);
}
function renderExplorerResults(fresh = false) {
  const resBox = $('explorer-res');
  if (!resBox) return;
  const my = ++expGen;
  const available = explorerAvailableKeys();
  const keys = exp.list === 'all' ? available : available.filter((k) => k === exp.list);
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
        el('span', { class: 'ae-sites__h' }, ALL_LISTS[k] + ' (' + n(sites.length) + ')'),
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

  const cached = !fresh ? getCachedIndex(keys) : null;
  if (!cached) {
    resBox.replaceChildren(el('p', { class: 'ae-loading' }, 'Загружаю домены и подсети…'));
    ensureIndexForKeys(keys, fresh).then(() => {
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
    const bucket = cached[k];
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
        el('span', { class: 'ae-sites__h' }, ALL_LISTS[k] + ' (' + n(items.length) + ')'),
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
        el('span', { class: 'ae-sites__h' }, ALL_LISTS[k] + ' (' + n(items.length) + ')'),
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
  const available = explorerAvailableKeys();
  if (!available.length) {
    box.hidden = true;
    box.replaceChildren();
    explorerKeysSig = '';
    return;
  }
  if (exp.list !== 'all' && !available.includes(exp.list)) exp.list = 'all';
  box.hidden = false;
  box.removeAttribute('hidden');
  const sig = available.join(',');
  if (!$('explorer-det') || explorerKeysSig !== sig) {
    explorerKeysSig = sig;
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
    searchInp.value = exp.q;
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
    const listBtns = [['all', 'Все списки'], ...available.map((k) => [k, ALL_LISTS[k]])].map(([k, label]) => {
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
      el('p', { class: 'gx-hint ae-insp__hint' }, 'Нажмите элемент для проверки на схеме маршрута.'),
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
      if (stats) {
        const active = document.activeElement;
        const focusId = (active && $('out') && $('out').contains(active) && (active.id === 'cfg-keys' || active.id === 'cfg-tag-in' || active.id === 'cfg-wg-in' || active.id === 'cfg-xk-host' || active.id === 'cfg-xk-port'))
          ? active.id : null;
        renderOut();
        if (focusId && $(focusId) && typeof $(focusId).focus === 'function') {
          try { $(focusId).focus({ preventScroll: true }); } catch (e) { $(focusId).focus(); }
        }
        renderFlow(null, null); refreshCounts(); renderListsNote(); refreshLookup();
      }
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
  const d = $('dog'), tab = $('dog-tab'), mini = $('dog-mini'), phone = isPhone();
  const shareOpen = Boolean($('share-back') && !$('share-back').hidden);
  document.documentElement.classList.toggle('ae-dog-off', phone && dog.hidden);
  mini.hidden = !phone || dog.hidden;
  mini.inert = shareOpen;
  tab.inert = shareOpen;
  // Phone: the hidden 48 px link leaves the edge tab bottom-left (aegis.css), so a hide is always reversible.
  if (phone) { d.hidden = true; d.inert = shareOpen; tab.hidden = !dog.hidden; return; }
  d.hidden = false;
  const full = MQ.full.matches;
  d.classList.toggle('ae-dog--full', full);
  // Compact dog stands in the header; once the cards reach it, it tucks into the edge tab.
  dog.tucked = !full && $('s1').getBoundingClientRect().top < 16 + d.offsetHeight + 8;
  if (!dog.tucked) dog.peek = false;
  const away = dog.hidden || (dog.tucked && !dog.peek);
  d.classList.toggle('is-away', away);
  d.inert = shareOpen || away;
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
buildPresetsHub();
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
