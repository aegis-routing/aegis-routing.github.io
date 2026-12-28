# Генератор маршрутизации к сервисам рунета

Страница: **[aegis-routing.github.io](https://aegis-routing.github.io/)** — выберите списки рунета (1), платформу и
приложение для телефона, ПК, роутера или сервера (2) и действие с DNS (3): страница соберёт правила, QR-код или готовые
файлы конфигурации по вашему VPN-ключу прямо в браузере и покажет на схеме, что пойдёт напрямую, а что через VPN.

## Каталог платформ и приложений (в стиле Kaskad K-3)

На шаге 2 выбор организован по платформе и приложению с локальными иконками (`assets/apps/`):

- **iPhone и iPad**, **Android**, **Windows**, **macOS**, **Linux** — Happ, INCY, v2rayN / v2rayNG / Xray-core,
  Clash Verge / FlClash (mihomo), Hiddify, Karing, Shadowrocket, WireGuard / AmneziaWG, AmneziaVPN.
- **Роутеры** (с быстрым фильтром **Keenetic / Netcraze**, **OpenWrt**, **Другой (WireGuard)**):
  - **Keenetic / Netcraze · XKeen (Xray)** — сборка готового комплекта файлов для `/opt/etc/xray/configs/`
    (`04_outbounds.json`, `05_routing.json`, `02_dns.json`, при нескольких ключах — `00_observatory.json` с балансировкой
    `leastPing`), POSIX-скрипт автообновления `aegis-xkeen-update.sh` и базы `aegis-site.dat` / `aegis-ip.dat`.
  - **Keenetic / Netcraze · XKeen (mihomo)** — готовый `config.yaml` для `/opt/etc/mihomo/` с раздельными
    `tproxy-port` / `redir-port`, `routing-mark`, явным обходом локальных сетей и split-DNS.
  - **OpenWrt · Nikki / OpenClash (mihomo)** — готовый `config.yaml` с поддержкой TProxy и опционального режима `TUN`.
  - **WireGuard / AmneziaWG на роутере** — готовый `.conf` по вашему файлу или строке `AllowedIPs` для Keenetic, OpenWrt
    и MikroTik.
- **Сервер** — 3X-UI, Xray на сервере (`aegis-server-routing.json`), защита goInstaller.

## Клиентский конфигуратор по VPN-ключу и приватность (Zero-Leak)

Модуль `configurator.js` собирает готовые файлы конфигурации прямо в памяти браузера по вставленному ключу или подписке:

- **Поддерживаемые форматы**: `vless://` (Reality, TLS, TCP/RAW, WS, gRPC, HTTPUpgrade, XHTTP), `vmess://` (Base64 JSON и
  URL), `trojan://`, `ss://` (SIP002, legacy, SS-2022), `socks5://` / `http://`, `hy2://` / `hysteria2://`, `tuic://`,
  ссылки подписок `https://` (`proxy-providers` для mihomo) и конфиги WireGuard / AmneziaWG (`.conf` с сохранением
  параметров обфускации `Jc`, `Jmin`, `Jmax`, `S1..S4`, `H1..H4`, `I1..I5`).
- **Для клиентов и роутеров**: готовый `config.json` для Xray-core, `config.yaml` для mihomo (клиент, XKeen, OpenWrt),
  комплект файлов XKeen (Xray), объединённый `aegis-wg.conf` и серверный `aegis-server-routing.json` с живым предпросмотром
  и скачиванием в один клик.
- **Гарантия приватности (Zero-Leak)**: вставленные VPN-ключи, ссылки подписок и файлы `.conf` обрабатываются строго
  локально в оперативной памяти браузера (`RAM`). Они **никогда** не отправляются по сети, не сохраняются в
  `localStorage` / `sessionStorage` и не попадают в адресную строку (`#hash`) или QR-код окна «Поделиться». Доступна
  кнопка визуальной маскировки поля и мгновенной очистки.

## Списки, DNS и схема маршрута

- **4 списка**: «Яндекс», «Другие сервисы рунета», «ВК» и «RoscomVPN (рунет и банки)» (домены из
  [roscomvpn-geosite](https://github.com/hydraponique/roscomvpn-geosite), MIT, без сайтов проверки IP, глобальных
  банков и общих зон; подсети проверены через RIPEstat).
- **Настройка DNS для каждого приложения**: `Cloudflare 1.1.1.1`, `Google 8.8.8.8` или `Не менять`. В режиме
  «Напрямую» для приложений со split-DNS (Xray, mihomo, XKeen, Happ, INCY, Hiddify, Karing) домены из выбранных списков
  резолвятся напрямую через Яндекс DNS (`77.88.8.8`), а остальной трафик — через выбранный удалённый DNS в туннеле.
- **Схема маршрута и DNS + живая проверка**: прямо под правилами отображается живая схема в стиле Kaskad (для устройства,
  роутера или VPN-сервера) и поле проверки любого домена или IP-адреса (включая CIDR, IDN и быстрые примеры `ya.ru`,
  `gosuslugi.ru`, `tbank.ru`, `vk.com`, `youtube.com`). При проверке схема подсвечивает активную ветку и показывает
  итоговый DNS и маршрут при текущих настройках.
- **Инспектор содержимого в блоке «Что в списках»**: внутри раскрывающегося списка можно просматривать сервисы,
  домены и IP-подсети (IPv4/IPv6 CIDR), фильтровать по списку и поиску, а по клику на любую запись — сразу проверять
  её маршрут и DNS на схеме.

## Короткие ключи пресетов и QR-код

Выбранная конфигурация (без секретных VPN-ключей!) кодируется в короткий ключ в адресе страницы формата
`#<маска 0..f><приложение>[<модификаторы>]` (2–7 символов, например `#fe`, `#fc`, `#fcf`, `#fwt`, `#fh`, `#fhg`, `#43`,
`#7wf`) и передаётся ссылкой или QR-кодом через окно «Поделиться». Поддерживаются модификаторы платформы
(`p|a|w|m|l|t`), быстрые пресеты в шапке (включая `Keenetic · XKeen`) и полная обратная совместимость с прежними ключами
`#0..7...`, `#fh`, `#fxbig`, ссылками `#lists=...&app=...` и параметром `?<code>`.

## Источники данных и локальная проверка

Здесь только сама страница. Списки адресов и доменов, их сборка и подробная инструкция — в репозитории
[anten-ka/aegis](https://github.com/anten-ka/aegis): в бою страница берёт файлы оттуда (`raw.githubusercontent.com`) и
других адресов не трогает. При локальном запуске на `localhost`/`127.0.0.1` сначала проверяется каталог `_local_aegis/`
(если подключён локальный клон `aegis`), иначе страница падает обратно на `main` `anten-ka/aegis`.

Локальная проверка (CSP, значки, иконки, парсер `configurator.js`, логика генератора, короткие ключи, DNS, схема и поиск
— без сторонних зависимостей): `node tests/verify.mjs`. Ошибки и вопросы — в
[issues anten-ka/aegis](https://github.com/anten-ka/aegis/issues).

Сторонние файлы и лицензии: данные `rekryt/iplist` (MIT), `hydraponique/roscomvpn-geosite` (MIT) и RIPEstat; шрифты в
`ds/fonts` (SIL OFL), значки в `ds/assets/icons` (MIT), `vendor/qrcode-generator` (MIT) — подробнее в `ds/SOURCE.txt`.
Иконки приложений в `assets/apps/` и стикеры клуба antenka в `club/` (`club/SOURCE.txt`) хранятся локально.
