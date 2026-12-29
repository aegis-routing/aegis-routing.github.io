// Клиентский конфигуратор Aegis (configurator.js).
// Работает полностью локально в браузере и Node.js: без зависимостей, без сети и без DOM-инъекций.
'use strict';

(function initAegisCfg(root) {
  const DEFAULT_PUB_BASE = 'https://raw.githubusercontent.com/anten-ka/aegis/main/';
  const DEFAULT_DNS_PROVIDERS = {
    cf: { label: 'Cloudflare', v4: ['1.1.1.1', '1.0.0.1'], doh: 'https://cloudflare-dns.com/dns-query' },
    gg: { label: 'Google', v4: ['8.8.8.8', '8.8.4.4'], doh: 'https://dns.google/dns-query' },
  };
  const DEFAULT_RU_DNS = ['77.88.8.8', '77.88.8.1'];
  const LAN_CIDRS_V4 = [
    '10.0.0.0/8',
    '100.64.0.0/10',
    '127.0.0.0/8',
    '169.254.0.0/16',
    '172.16.0.0/12',
    '192.168.0.0/16',
  ];
  const LAN_CIDRS_V6 = [
    'fc00::/7',
    'fe80::/10',
  ];
  const LAN_CIDRS = LAN_CIDRS_V4.concat(LAN_CIDRS_V6);

  const PROXY_SCHEMES = new Set([
    'vless', 'vmess', 'trojan', 'ss', 'socks', 'socks5', 'http', 'hy2', 'hysteria2', 'tuic',
  ]);
  const XRAY_NETS = new Set([
    'tcp', 'raw', 'ws', 'grpc', 'httpupgrade', 'xhttp', 'splithttp', 'kcp', 'http', 'h2',
  ]);
  const XRAY_ONLY_NETS = new Set(['xhttp', 'splithttp', 'kcp']);
  const VALID_SECURITIES = new Set(['none', 'tls', 'reality']);
  const AWG_KEYS = new Set([
    'jc', 'jmin', 'jmax',
    's1', 's2', 's3', 's4',
    'h1', 'h2', 'h3', 'h4',
    'i1', 'i2', 'i3', 'i4', 'i5',
  ]);

  const B64_ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const B64_LOOKUP = Object.create(null);
  for (let i = 0; i < B64_ALPHA.length; i++) B64_LOOKUP[B64_ALPHA.charAt(i)] = i;

  // ── Safe UTF-8 / Base64 / URI helpers ────────────────────────────────────

  function bytesToUtf8(bytes) {
    if (typeof TextDecoder === 'function') {
      try {
        return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      } catch (e) { /* fall back to manual UTF-8 decoder */ }
    }
    let out = '';
    let i = 0;
    const len = bytes.length;
    while (i < len) {
      const b0 = bytes[i++];
      if (b0 < 0x80) {
        out += String.fromCharCode(b0);
      } else if ((b0 & 0xe0) === 0xc0 && i < len) {
        const b1 = bytes[i++];
        out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
      } else if ((b0 & 0xf0) === 0xe0 && i + 1 < len) {
        const b1 = bytes[i++];
        const b2 = bytes[i++];
        out += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f));
      } else if ((b0 & 0xf8) === 0xf0 && i + 2 < len) {
        const b1 = bytes[i++];
        const b2 = bytes[i++];
        const b3 = bytes[i++];
        const cp = (((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f)) - 0x10000;
        out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
      } else {
        out += '\ufffd';
      }
    }
    return out;
  }

  function decodeBase64Bytes(input) {
    if (typeof input !== 'string') return { ok: false, bytes: null };
    const cleaned = input.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    if (!cleaned || cleaned.length % 4 === 1) return { ok: false, bytes: null };
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) return { ok: false, bytes: null };
    const padLen = (4 - (cleaned.length % 4)) % 4;
    const padded = cleaned + '='.repeat(padLen);
    if (padded.length % 4 !== 0) return { ok: false, bytes: null };

    try {
      if (typeof atob === 'function') {
        const bin = atob(padded);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return { ok: true, bytes };
      }
    } catch (e) {
      return { ok: false, bytes: null };
    }

    const pad = padded.endsWith('==') ? 2 : padded.endsWith('=') ? 1 : 0;
    const outLen = (padded.length / 4) * 3 - pad;
    const bytes = new Uint8Array(outLen);
    let o = 0;
    for (let i = 0; i < padded.length; i += 4) {
      const a = B64_LOOKUP[padded.charAt(i)];
      const b = B64_LOOKUP[padded.charAt(i + 1)];
      const c = padded.charAt(i + 2) === '=' ? 0 : B64_LOOKUP[padded.charAt(i + 2)];
      const d = padded.charAt(i + 3) === '=' ? 0 : B64_LOOKUP[padded.charAt(i + 3)];
      if (a === undefined || b === undefined || c === undefined || d === undefined) {
        return { ok: false, bytes: null };
      }
      const n = (a << 18) | (b << 12) | (c << 6) | d;
      if (o < outLen) bytes[o++] = (n >> 16) & 0xff;
      if (o < outLen) bytes[o++] = (n >> 8) & 0xff;
      if (o < outLen) bytes[o++] = n & 0xff;
    }
    return { ok: true, bytes };
  }

  function decodeBase64Utf8(input) {
    const res = decodeBase64Bytes(input);
    if (!res.ok) return { ok: false, text: '' };
    return { ok: true, text: bytesToUtf8(res.bytes) };
  }

  function safeDecodeUriComponent(str) {
    if (typeof str !== 'string') return '';
    if (!str.includes('%')) return str;
    try {
      return decodeURIComponent(str);
    } catch (e) {
      // Decode only valid percent-encoded UTF-8 sequences; keep malformed % intact.
      return str.replace(/(?:%[0-9a-fA-F]{2})+/g, (seq) => {
        try {
          return decodeURIComponent(seq);
        } catch (err) {
          return seq;
        }
      });
    }
  }

  function parseQueryParams(queryStr) {
    const map = Object.create(null);
    if (!queryStr) return map;
    const parts = queryStr.split('&');
    for (let i = 0; i < parts.length; i++) {
      const seg = parts[i];
      if (!seg) continue;
      const eq = seg.indexOf('=');
      const rawKey = eq >= 0 ? seg.slice(0, eq) : seg;
      const rawVal = eq >= 0 ? seg.slice(eq + 1) : '';
      const key = safeDecodeUriComponent(rawKey).trim().toLowerCase();
      if (!key) continue;
      map[key] = safeDecodeUriComponent(rawVal);
    }
    return map;
  }

  function pickParam(params, ...names) {
    for (let i = 0; i < names.length; i++) {
      const k = names[i].toLowerCase();
      if (Object.prototype.hasOwnProperty.call(params, k) && params[k] !== '') {
        return params[k];
      }
    }
    return '';
  }

  function parseBoolFlag(val) {
    if (typeof val === 'boolean') return val;
    const s = String(val || '').trim().toLowerCase();
    return s === '1' || s === 'true' || s === 'yes';
  }

  function parseAlpn(val) {
    if (Array.isArray(val)) {
      return val.map((x) => String(x || '').trim()).filter(Boolean);
    }
    if (typeof val !== 'string' || !val.trim()) return [];
    return val.split(',').map((x) => x.trim()).filter(Boolean);
  }

  function splitOnce(str, sep) {
    const idx = str.indexOf(sep);
    if (idx < 0) return [str, ''];
    return [str.slice(0, idx), str.slice(idx + sep.length)];
  }

  // ── Host / IP / Port validation ──────────────────────────────────────────

  function isValidIPv4(s) {
    const parts = s.split('.');
    if (parts.length !== 4) return false;
    for (let i = 0; i < 4; i++) {
      if (!/^\d{1,3}$/.test(parts[i])) return false;
      const num = Number(parts[i]);
      if (num < 0 || num > 255) return false;
    }
    return true;
  }

  function isValidIPv6(s) {
    if (!s || s.length > 45 || !s.includes(':')) return false;
    if (!/^[0-9a-fA-F:.]+$/.test(s)) return false;
    if ((s.match(/::/g) || []).length > 1) return false;
    if (s.includes(':::')) return false;
    const hasDouble = s.includes('::');
    const sides = hasDouble ? s.split('::') : [s];
    let groups = 0;
    for (let si = 0; si < sides.length; si++) {
      if (!sides[si]) continue;
      const segs = sides[si].split(':');
      for (let j = 0; j < segs.length; j++) {
        const seg = segs[j];
        if (!seg) return false;
        if (seg.includes('.')) {
          if (si !== sides.length - 1 || j !== segs.length - 1 || !isValidIPv4(seg)) return false;
          groups += 2;
        } else {
          if (!/^[0-9a-fA-F]{1,4}$/.test(seg)) return false;
          groups += 1;
        }
      }
    }
    return hasDouble ? groups <= 7 : groups === 8;
  }

  function isValidHost(host) {
    if (!host || host.length > 253) return false;
    if (/[\s/?#@\\'"<>[\]{}]/.test(host)) return false;
    if (/^\d+(?:\.\d+)*$/.test(host)) return isValidIPv4(host);
    if (host.startsWith('.') || host.endsWith('.') || host.includes('..')) return false;
    const labels = host.split('.');
    for (let i = 0; i < labels.length; i++) {
      const lbl = labels[i];
      if (!lbl || lbl.length > 63) return false;
      if (lbl.startsWith('-') || lbl.endsWith('-')) return false;
      // Allow ASCII domain labels and Unicode IDN labels (without ASCII punctuation/control).
      if (/[\x00-\x2c\x2e\x2f\x3a-\x40\x5b-\x5e\x60\x7b-\x7f]/.test(lbl)) return false;
    }
    return true;
  }

  function parsePort(portStr) {
    const s = String(portStr == null ? '' : portStr).trim();
    if (!/^\d{1,5}$/.test(s)) return null;
    const num = Number(s);
    if (!Number.isInteger(num) || num < 1 || num > 65535) return null;
    return num;
  }

  function parseHostPort(authorityRaw) {
    const auth = String(authorityRaw || '').trim().replace(/\/+$/, '');
    if (!auth) return { ok: false, error: 'Отсутствует адрес сервера (хост и порт).' };

    if (auth.startsWith('[')) {
      const close = auth.indexOf(']');
      if (close < 0) return { ok: false, error: 'Незакрытая квадратная скобка в IPv6-адресе.' };
      const host = auth.slice(1, close);
      if (!isValidIPv6(host)) return { ok: false, error: 'Некорректный IPv6-адрес: ' + host };
      const rest = auth.slice(close + 1);
      if (!rest.startsWith(':')) return { ok: false, error: 'Не указан порт после IPv6-адреса.' };
      const port = parsePort(rest.slice(1));
      if (port === null) return { ok: false, error: 'Некорректный порт: ' + rest.slice(1) };
      return { ok: true, host, port, ipv6: true };
    }

    const firstColon = auth.indexOf(':');
    const lastColon = auth.lastIndexOf(':');
    if (firstColon < 0) {
      return { ok: false, error: 'Не указан порт в адресе сервера: ' + auth };
    }
    if (firstColon !== lastColon) {
      return { ok: false, error: 'IPv6-адрес в ссылке должен быть в квадратных скобках, например [2001:db8::1]:443.' };
    }

    const host = safeDecodeUriComponent(auth.slice(0, lastColon)).trim();
    const portStr = auth.slice(lastColon + 1);
    if (!isValidHost(host)) return { ok: false, error: 'Некорректный адрес сервера: ' + (host || '(пусто)') };
    const port = parsePort(portStr);
    if (port === null) return { ok: false, error: 'Некорректный порт: ' + (portStr || '(пусто)') };
    return { ok: true, host, port, ipv6: false };
  }

  // ── Normalized ProxyNode factory ─────────────────────────────────────────

  function createEmptyNode(raw, proto) {
    return {
      raw: String(raw || ''),
      proto,
      remark: '',
      host: '',
      port: 0,
      ipv6: false,
      uuid: '',
      username: '',
      password: '',
      method: '',
      alterId: 0,
      cipher: '',
      flow: '',
      encryption: '',
      net: 'tcp',
      security: 'none',
      sni: '',
      fp: '',
      alpn: [],
      insecure: false,
      reality: { pbk: '', sid: '', spx: '' },
      ws: { path: '', host: '' },
      grpc: { serviceName: '', multiMode: false },
      xhttp: { path: '', host: '', mode: 'auto', extra: null },
      httpupgrade: { path: '', host: '' },
      hy2: { obfs: '', obfsPassword: '', ports: '', pinSHA256: '' },
      tuic: { cc: 'bbr', udpMode: 'native' },
      headerType: '',
      warnings: [],
    };
  }

  function applyTransportAndSecurity(node, params, defaultSec) {
    const netRaw = pickParam(params, 'type', 'net').toLowerCase() || 'tcp';
    if (!XRAY_NETS.has(netRaw)) {
      return { ok: false, error: 'Неподдерживаемый транспорт «' + netRaw + '».' };
    }
    node.net = netRaw;

    const secRaw = pickParam(params, 'security', 'tls').toLowerCase() || defaultSec;
    if (!VALID_SECURITIES.has(secRaw)) {
      return { ok: false, error: 'Неподдерживаемый режим шифрования «' + secRaw + '».' };
    }
    node.security = secRaw;

    node.sni = pickParam(params, 'sni', 'peer');
    const fpRaw = pickParam(params, 'fp', 'fingerprint');
    node.fp = fpRaw || ((node.security === 'tls' || node.security === 'reality') ? 'chrome' : '');
    node.alpn = parseAlpn(pickParam(params, 'alpn'));
    node.insecure = parseBoolFlag(pickParam(params, 'allowinsecure', 'insecure', 'skip-cert-verify'));
    node.headerType = pickParam(params, 'headertype', 'header-type');

    if (node.security === 'reality') {
      const pbk = pickParam(params, 'pbk', 'publickey', 'public-key').trim();
      if (!pbk) {
        return { ok: false, error: 'Для Reality отсутствует обязательный параметр pbk (Public Key).' };
      }
      const sid = pickParam(params, 'sid', 'shortid', 'short-id').trim();
      if (sid && !/^[0-9a-fA-F]{1,16}$/.test(sid)) {
        node.warnings.push('Параметр sid (shortId) должен содержать от 0 до 16 hex-символов.');
      }
      const spx = pickParam(params, 'spx', 'spiderx', 'spider-x');
      node.reality = { pbk, sid, spx };
    }

    const pathVal = pickParam(params, 'path');
    const hostVal = pickParam(params, 'host');
    const serviceName = pickParam(params, 'servicename', 'service-name') || (node.net === 'grpc' ? pathVal : '');
    const modeVal = pickParam(params, 'mode');

    node.ws = { path: pathVal, host: hostVal };
    node.grpc = { serviceName, multiMode: modeVal.toLowerCase() === 'multi' };
    node.httpupgrade = { path: pathVal, host: hostVal };

    let extraObj = null;
    const extraRaw = pickParam(params, 'extra');
    if (extraRaw) {
      try {
        const parsed = JSON.parse(extraRaw);
        if (parsed && typeof parsed === 'object') extraObj = parsed;
        else node.warnings.push('Параметр extra должен быть JSON-объектом — проигнорирован.');
      } catch (e) {
        node.warnings.push('Не удалось разобрать JSON в параметре extra — проигнорирован.');
      }
    }
    node.xhttp = {
      path: pathVal,
      host: hostVal,
      mode: modeVal || 'auto',
      extra: extraObj,
    };

    return { ok: true };
  }

  // ── Protocol Parsers ─────────────────────────────────────────────────────

  function splitUriParts(rawWithoutScheme) {
    const hashIdx = rawWithoutScheme.indexOf('#');
    const beforeHash = hashIdx >= 0 ? rawWithoutScheme.slice(0, hashIdx) : rawWithoutScheme;
    const remark = hashIdx >= 0 ? safeDecodeUriComponent(rawWithoutScheme.slice(hashIdx + 1)) : '';
    const qIdx = beforeHash.indexOf('?');
    const main = qIdx >= 0 ? beforeHash.slice(0, qIdx) : beforeHash;
    const query = qIdx >= 0 ? beforeHash.slice(qIdx + 1) : '';
    return { main, query, remark };
  }

  function parseVless(uri, body) {
    const { main, query, remark } = splitUriParts(body);
    const atIdx = main.lastIndexOf('@');
    if (atIdx <= 0) return { ok: false, error: 'Некорректная ссылка VLESS: отсутствует UUID или «@».' };
    const uuid = safeDecodeUriComponent(main.slice(0, atIdx)).trim();
    if (!uuid) return { ok: false, error: 'В ключе VLESS отсутствует UUID.' };
    const hp = parseHostPort(main.slice(atIdx + 1));
    if (!hp.ok) return { ok: false, error: 'VLESS: ' + hp.error };

    const params = parseQueryParams(query);
    const node = createEmptyNode(uri, 'vless');
    node.remark = remark;
    node.host = hp.host;
    node.port = hp.port;
    node.ipv6 = hp.ipv6;
    node.uuid = uuid;
    node.flow = pickParam(params, 'flow').trim();
    node.encryption = pickParam(params, 'encryption').trim() || 'none';

    const ts = applyTransportAndSecurity(node, params, 'none');
    if (!ts.ok) return { ok: false, error: 'VLESS: ' + ts.error };
    return { ok: true, node };
  }

  function parseVmess(uri, body) {
    const { main, query, remark } = splitUriParts(body);

    // URL-style vmess://uuid@host:port?...#remark
    if (main.includes('@')) {
      const atIdx = main.lastIndexOf('@');
      if (atIdx <= 0) return { ok: false, error: 'Некорректная ссылка VMess: отсутствует UUID.' };
      const userInfo = safeDecodeUriComponent(main.slice(0, atIdx)).trim();
      let cipher = 'auto';
      let uuid = userInfo;
      if (userInfo.includes(':')) {
        const pair = splitOnce(userInfo, ':');
        cipher = pair[0].trim() || 'auto';
        uuid = pair[1].trim();
      }
      if (!uuid) return { ok: false, error: 'В ключе VMess отсутствует UUID.' };
      const hp = parseHostPort(main.slice(atIdx + 1));
      if (!hp.ok) return { ok: false, error: 'VMess: ' + hp.error };

      const params = parseQueryParams(query);
      const node = createEmptyNode(uri, 'vmess');
      node.remark = remark;
      node.host = hp.host;
      node.port = hp.port;
      node.ipv6 = hp.ipv6;
      node.uuid = uuid;
      const aidNum = Number(pickParam(params, 'aid', 'alterid') || '0');
      node.alterId = Number.isInteger(aidNum) && aidNum >= 0 ? aidNum : 0;
      node.cipher = pickParam(params, 'scy', 'cipher', 'encryption') || cipher;

      const ts = applyTransportAndSecurity(node, params, 'none');
      if (!ts.ok) return { ok: false, error: 'VMess: ' + ts.error };
      return { ok: true, node };
    }

    // V2RayN Base64 JSON: vmess://BASE64(json)
    const b64 = decodeBase64Utf8(main);
    if (!b64.ok) return { ok: false, error: 'VMess: некорректная строка Base64.' };
    let data;
    try {
      data = JSON.parse(b64.text);
    } catch (e) {
      return { ok: false, error: 'VMess: некорректный JSON внутри Base64.' };
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, error: 'VMess: ожидался JSON-объект.' };
    }

    let rawHost = String(data.add == null ? '' : data.add).trim();
    let ipv6 = false;
    if (rawHost.startsWith('[') && rawHost.endsWith(']')) {
      rawHost = rawHost.slice(1, -1);
      ipv6 = true;
    } else if (rawHost.includes(':')) {
      ipv6 = true;
    }
    if (ipv6) {
      if (!isValidIPv6(rawHost)) return { ok: false, error: 'VMess: некорректный IPv6-адрес.' };
    } else if (!isValidHost(rawHost)) {
      return { ok: false, error: 'VMess: некорректный адрес сервера (add).' };
    }
    const port = parsePort(data.port);
    if (port === null) return { ok: false, error: 'VMess: некорректный порт.' };
    const uuid = String(data.id == null ? '' : data.id).trim();
    if (!uuid) return { ok: false, error: 'VMess: отсутствует идентификатор (id).' };

    const node = createEmptyNode(uri, 'vmess');
    node.remark = data.ps != null ? String(data.ps) : remark;
    node.host = rawHost;
    node.port = port;
    node.ipv6 = ipv6;
    node.uuid = uuid;
    const aid = Number(data.aid == null || data.aid === '' ? 0 : data.aid);
    node.alterId = Number.isInteger(aid) && aid >= 0 ? aid : 0;
    node.cipher = String(data.scy || 'auto').trim() || 'auto';

    const netVal = String(data.net || 'tcp').trim().toLowerCase();
    if (!XRAY_NETS.has(netVal)) {
      return { ok: false, error: 'VMess: неподдерживаемый транспорт «' + netVal + '».' };
    }
    node.net = netVal;
    node.headerType = String(data.type || '').trim();

    const tlsRaw = String(data.tls || '').trim().toLowerCase();
    node.security = tlsRaw === 'tls' ? 'tls' : (tlsRaw === 'reality' ? 'reality' : 'none');
    node.sni = String(data.sni || '').trim();
    const fpVal = String(data.fp || '').trim();
    node.fp = fpVal || (node.security === 'tls' ? 'chrome' : '');
    node.alpn = parseAlpn(data.alpn);
    node.insecure = parseBoolFlag(data.allowInsecure || data.insecure || data['skip-cert-verify']);

    const pathVal = String(data.path || '');
    const hostVal = String(data.host || '').trim();
    node.ws = { path: pathVal, host: hostVal };
    node.grpc = { serviceName: node.net === 'grpc' ? pathVal : '', multiMode: node.headerType.toLowerCase() === 'multi' };
    node.httpupgrade = { path: pathVal, host: hostVal };
    node.xhttp = { path: pathVal, host: hostVal, mode: 'auto', extra: null };

    return { ok: true, node };
  }

  function parseTrojan(uri, body) {
    const { main, query, remark } = splitUriParts(body);
    const atIdx = main.lastIndexOf('@');
    if (atIdx <= 0) return { ok: false, error: 'Некорректная ссылка Trojan: отсутствует пароль или «@».' };
    const password = safeDecodeUriComponent(main.slice(0, atIdx));
    if (!password) return { ok: false, error: 'В ключе Trojan отсутствует пароль.' };
    const hp = parseHostPort(main.slice(atIdx + 1));
    if (!hp.ok) return { ok: false, error: 'Trojan: ' + hp.error };

    const params = parseQueryParams(query);
    const node = createEmptyNode(uri, 'trojan');
    node.remark = remark;
    node.host = hp.host;
    node.port = hp.port;
    node.ipv6 = hp.ipv6;
    node.password = password;

    const ts = applyTransportAndSecurity(node, params, 'tls');
    if (!ts.ok) return { ok: false, error: 'Trojan: ' + ts.error };
    return { ok: true, node };
  }

  function parseShadowsocks(uri, body) {
    const { main, query, remark } = splitUriParts(body);
    const params = parseQueryParams(query);
    let method = '';
    let password = '';
    let hp = null;

    if (main.includes('@')) {
      // SIP002: ss://BASE64(method:password)@host:port OR plain ss://method:password@host:port
      const atIdx = main.lastIndexOf('@');
      if (atIdx <= 0) return { ok: false, error: 'Shadowsocks: отсутствуют метод и пароль.' };
      const rawCreds = main.slice(0, atIdx);
      const rawAddr = main.slice(atIdx + 1);
      hp = parseHostPort(rawAddr);
      if (!hp.ok) return { ok: false, error: 'Shadowsocks: ' + hp.error };

      const decodedUriCreds = safeDecodeUriComponent(rawCreds);
      if (decodedUriCreds.includes(':')) {
        // Plain SIP002 / SS-2022 (split on FIRST ':' only so SS-2022 passwords with ':' stay intact).
        const pair = splitOnce(decodedUriCreds, ':');
        method = pair[0].trim();
        password = pair[1];
      } else {
        const b64 = decodeBase64Utf8(rawCreds);
        if (!b64.ok || !b64.text.includes(':')) {
          return { ok: false, error: 'Shadowsocks: некорректный Base64 в учётных данных.' };
        }
        const pair = splitOnce(b64.text, ':');
        method = pair[0].trim();
        password = pair[1];
      }
    } else {
      // Legacy: ss://BASE64(method:password@host:port)#remark
      const cleanMain = main.replace(/\/+$/, '');
      const b64 = decodeBase64Utf8(cleanMain);
      if (!b64.ok) return { ok: false, error: 'Shadowsocks: некорректный Base64.' };
      const atIdx = b64.text.lastIndexOf('@');
      if (atIdx <= 0) return { ok: false, error: 'Shadowsocks: отсутствует «@» после декодирования Base64.' };
      const creds = b64.text.slice(0, atIdx);
      const addr = b64.text.slice(atIdx + 1);
      if (!creds.includes(':')) {
        return { ok: false, error: 'Shadowsocks: отсутствует разделитель «:» между методом и паролем.' };
      }
      const pair = splitOnce(creds, ':');
      method = pair[0].trim();
      password = pair[1];
      hp = parseHostPort(addr);
      if (!hp.ok) return { ok: false, error: 'Shadowsocks: ' + hp.error };
    }

    if (!method || !password) {
      return { ok: false, error: 'Shadowsocks: не задан метод шифрования или пароль.' };
    }

    const node = createEmptyNode(uri, 'ss');
    node.remark = remark;
    node.host = hp.host;
    node.port = hp.port;
    node.ipv6 = hp.ipv6;
    node.method = method;
    node.password = password;
    node.net = 'tcp';
    node.security = 'none';

    if (pickParam(params, 'plugin')) {
      node.warnings.push('Плагины Shadowsocks (SIP003) не переносятся автоматически — проверьте параметры вручную.');
    }
    return { ok: true, node };
  }

  function parseSocksOrHttp(uri, proto, body) {
    const { main, query, remark } = splitUriParts(body);
    let username = '';
    let password = '';
    let addrPart = main;

    if (main.includes('@')) {
      const atIdx = main.lastIndexOf('@');
      const rawUserInfo = main.slice(0, atIdx);
      addrPart = main.slice(atIdx + 1);
      const decUserInfo = safeDecodeUriComponent(rawUserInfo);
      if (decUserInfo.includes(':')) {
        const pair = splitOnce(decUserInfo, ':');
        username = pair[0];
        password = pair[1];
      } else if (rawUserInfo) {
        const b64 = decodeBase64Utf8(rawUserInfo);
        if (b64.ok && b64.text.includes(':')) {
          const pair = splitOnce(b64.text, ':');
          username = pair[0];
          password = pair[1];
        } else {
          username = decUserInfo;
        }
      }
    }

    const hp = parseHostPort(addrPart);
    if (!hp.ok) return { ok: false, error: proto.toUpperCase() + ': ' + hp.error };

    const params = parseQueryParams(query);
    const node = createEmptyNode(uri, proto);
    node.remark = remark;
    node.host = hp.host;
    node.port = hp.port;
    node.ipv6 = hp.ipv6;
    node.username = username;
    node.password = password;
    node.net = 'tcp';
    node.security = parseBoolFlag(pickParam(params, 'tls')) || pickParam(params, 'security').toLowerCase() === 'tls' ? 'tls' : 'none';
    node.sni = pickParam(params, 'sni');
    node.insecure = parseBoolFlag(pickParam(params, 'allowinsecure', 'insecure'));
    return { ok: true, node };
  }

  function parseHysteria2(uri, body) {
    const { main, query, remark } = splitUriParts(body);
    const atIdx = main.lastIndexOf('@');
    if (atIdx <= 0) return { ok: false, error: 'Hysteria2: отсутствует пароль или «@».' };
    const password = safeDecodeUriComponent(main.slice(0, atIdx));
    if (!password) return { ok: false, error: 'Hysteria2: отсутствует пароль.' };
    const hp = parseHostPort(main.slice(atIdx + 1));
    if (!hp.ok) return { ok: false, error: 'Hysteria2: ' + hp.error };

    const params = parseQueryParams(query);
    const node = createEmptyNode(uri, 'hy2');
    node.remark = remark;
    node.host = hp.host;
    node.port = hp.port;
    node.ipv6 = hp.ipv6;
    node.password = password;
    node.net = 'udp';
    node.security = 'tls';
    node.sni = pickParam(params, 'sni', 'peer');
    node.alpn = parseAlpn(pickParam(params, 'alpn'));
    node.insecure = parseBoolFlag(pickParam(params, 'insecure', 'allowinsecure', 'skip-cert-verify'));
    node.hy2 = {
      obfs: pickParam(params, 'obfs'),
      obfsPassword: pickParam(params, 'obfs-password', 'obfspassword'),
      ports: pickParam(params, 'mport', 'ports'),
      pinSHA256: pickParam(params, 'pinsha256'),
    };
    return { ok: true, node };
  }

  function parseTuic(uri, body) {
    const { main, query, remark } = splitUriParts(body);
    const atIdx = main.lastIndexOf('@');
    if (atIdx <= 0) return { ok: false, error: 'TUIC: отсутствуют UUID/пароль или «@».' };
    const userInfo = safeDecodeUriComponent(main.slice(0, atIdx));
    const pair = splitOnce(userInfo, ':');
    const uuid = pair[0].trim();
    const password = pair[1];
    if (!uuid) return { ok: false, error: 'TUIC: отсутствует UUID.' };
    const hp = parseHostPort(main.slice(atIdx + 1));
    if (!hp.ok) return { ok: false, error: 'TUIC: ' + hp.error };

    const params = parseQueryParams(query);
    const node = createEmptyNode(uri, 'tuic');
    node.remark = remark;
    node.host = hp.host;
    node.port = hp.port;
    node.ipv6 = hp.ipv6;
    node.uuid = uuid;
    node.password = password;
    node.net = 'udp';
    node.security = 'tls';
    node.sni = pickParam(params, 'sni', 'peer');
    node.alpn = parseAlpn(pickParam(params, 'alpn'));
    node.insecure = parseBoolFlag(pickParam(params, 'allow_insecure', 'allowinsecure', 'insecure', 'skip-cert-verify'));
    node.tuic = {
      cc: pickParam(params, 'congestion_control', 'congestion-controller', 'cc') || 'bbr',
      udpMode: pickParam(params, 'udp_relay_mode', 'udp-relay-mode') || 'native',
    };
    return { ok: true, node };
  }

  function parseProxyUri(rawUri) {
    const uri = String(rawUri == null ? '' : rawUri).trim();
    if (!uri) return { ok: false, error: 'Пустая строка ссылки.' };

    const schemeMatch = uri.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):\/\//);
    if (!schemeMatch) {
      return { ok: false, error: 'Ссылка должна начинаться с протокола (например, vless:// или hy2://).' };
    }
    const scheme = schemeMatch[1].toLowerCase();
    const body = uri.slice(schemeMatch[0].length);
    if (!body) {
      return { ok: false, error: 'Пустое тело ссылки после «' + scheme + '://».' };
    }

    switch (scheme) {
      case 'vless': return parseVless(uri, body);
      case 'vmess': return parseVmess(uri, body);
      case 'trojan': return parseTrojan(uri, body);
      case 'ss': return parseShadowsocks(uri, body);
      case 'socks':
      case 'socks5': return parseSocksOrHttp(uri, 'socks5', body);
      case 'http': return parseSocksOrHttp(uri, 'http', body);
      case 'hy2':
      case 'hysteria2': return parseHysteria2(uri, body);
      case 'tuic': return parseTuic(uri, body);
      default:
        return { ok: false, error: 'Неподдерживаемый протокол «' + scheme + '://».' };
    }
  }

  // ── Input Extraction from Noisy Multi-line Text ──────────────────────────

  function countChar(str, ch) {
    let n = 0;
    for (let i = 0; i < str.length; i++) if (str.charAt(i) === ch) n++;
    return n;
  }

  function stripWrappingPunctuation(token) {
    let s = String(token || '').trim();
    // Strip leading quotes, bullets, or brackets.
    while (s.length && /^["'`«»“”‘’([{<•*]/.test(s)) {
      const ch = s.charAt(0);
      s = s.slice(1);
      const closing = { '(': ')', '[': ']', '{': '}', '<': '>', '"': '"', "'": "'", '`': '`', '«': '»', '“': '”', '‘': '’' }[ch];
      if (closing && s.endsWith(closing)) s = s.slice(0, -1);
    }
    // Strip trailing sentence punctuation and unmatched closing brackets/quotes.
    let prev;
    do {
      prev = s;
      s = s.replace(/[.,;!?'"`»”’]+$/, '');
      if (s.endsWith(')') && countChar(s, ')') > countChar(s, '(')) s = s.slice(0, -1);
      if (s.endsWith('}') && countChar(s, '}') > countChar(s, '{')) s = s.slice(0, -1);
      if (s.endsWith('>') && countChar(s, '>') > countChar(s, '<')) s = s.slice(0, -1);
      if (s.endsWith(']') && countChar(s, ']') > countChar(s, '[')) s = s.slice(0, -1);
    } while (s !== prev);
    return s;
  }

  function extractLineCandidates(line) {
    const trimmed = line.trim();
    if (!trimmed || !trimmed.includes('://')) return [];

    // Check if the entire line is a single standalone URI (allowing spaces inside #remark).
    const schemeMatches = trimmed.match(/[a-zA-Z][a-zA-Z0-9+.-]*:\/\//g) || [];
    if (schemeMatches.length === 1) {
      const strippedLead = trimmed.replace(/^[\s\-*•>'"`«“‘([{<]+/, '');
      if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(strippedLead)) {
        const spaceIdx = strippedLead.search(/\s/);
        const hashIdx = strippedLead.indexOf('#');
        if (spaceIdx < 0 || (hashIdx >= 0 && hashIdx < spaceIdx)) {
          const single = stripWrappingPunctuation(strippedLead);
          return single ? [single] : [];
        }
      }
    }

    const out = [];
    const re = /[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^\s<>]+/g;
    let m;
    while ((m = re.exec(trimmed)) !== null) {
      const cleaned = stripWrappingPunctuation(m[0]);
      if (cleaned) out.push(cleaned);
    }
    return out;
  }

  function parseSubscriptionUrl(rawUrl) {
    try {
      const u = new URL(rawUrl);
      if (u.protocol !== 'https:') return { ok: false, error: 'Подписка должна использовать https://.' };
      const host = u.hostname;
      if (!host || (!isValidHost(host) && !isValidIPv6(host.replace(/^\[|\]$/g, '')))) {
        return { ok: false, error: 'Некорректный хост в ссылке подписки.' };
      }
      const frag = u.hash ? safeDecodeUriComponent(u.hash.slice(1)).trim() : '';
      return {
        ok: true,
        sub: {
          proto: 'sub',
          raw: rawUrl,
          url: rawUrl,
          host: host.replace(/^\[|\]$/g, ''),
          remark: frag || host.replace(/^\[|\]$/g, ''),
        },
      };
    } catch (e) {
      return { ok: false, error: 'Некорректная ссылка подписки https://.' };
    }
  }

  const SCHEME_RE = /[a-zA-Z][a-zA-Z0-9+.-]*:\/\//;
  const B64_TOKEN_RE = /^[A-Za-z0-9+/_-]+={0,2}$/;
  const MAX_B64_DEPTH = 2;

  function tryDecodeBase64Blob(token) {
    const cleaned = stripWrappingPunctuation(token);
    if (!cleaned || cleaned.length < 16 || cleaned.includes('://')) return null;
    if (!B64_TOKEN_RE.test(cleaned)) return null;
    const dec = decodeBase64Utf8(cleaned);
    if (!dec.ok || !dec.text || dec.text.includes('\x00') || !SCHEME_RE.test(dec.text)) return null;
    return dec.text;
  }

  function extractInputs(rawText) {
    const nodes = [];
    const subs = [];
    const errors = [];
    const warnings = [];
    if (typeof rawText !== 'string' || !rawText.trim()) {
      return { nodes, subs, errors, warnings };
    }

    const seen = new Set();
    let dupCount = 0;

    function scanText(text, depth) {
      const lines = text.split(/\r?\n/);

      // Support multi-line wrapped Base64 subscription blobs (e.g. 64/76-col wrapped Base64).
      if (depth < MAX_B64_DEPTH && !SCHEME_RE.test(text)) {
        const nonEmpty = [];
        for (let i = 0; i < lines.length; i++) {
          const ln = lines[i].trim();
          if (ln) nonEmpty.push(ln);
        }
        if (nonEmpty.length > 1) {
          const allB64Lines = nonEmpty.every((ln, idx) => (
            idx < nonEmpty.length - 1
              ? /^[A-Za-z0-9+/_-]+$/.test(ln)
              : B64_TOKEN_RE.test(ln)
          ));
          if (allB64Lines) {
            const everyLineStartsScheme = nonEmpty.every((ln) => {
              const d = decodeBase64Utf8(ln);
              return d.ok && /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(d.text.trimStart());
            });
            if (!everyLineStartsScheme) {
              const joined = nonEmpty.join('');
              if (joined.length >= 16) {
                const decJoined = decodeBase64Utf8(joined);
                if (decJoined.ok && decJoined.text && !decJoined.text.includes('\x00') && SCHEME_RE.test(decJoined.text)) {
                  scanText(decJoined.text, depth + 1);
                  return;
                }
              }
            }
          }
        }
      }

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        const candidates = extractLineCandidates(line);
        if (!candidates.length) {
          if (depth < MAX_B64_DEPTH) {
            const wholeDecoded = tryDecodeBase64Blob(line);
            if (wholeDecoded) {
              scanText(wholeDecoded, depth + 1);
              continue;
            }
            const tokens = line.split(/\s+/);
            if (tokens.length > 1) {
              for (let ti = 0; ti < tokens.length; ti++) {
                const tokDecoded = tryDecodeBase64Blob(tokens[ti]);
                if (tokDecoded) scanText(tokDecoded, depth + 1);
              }
            }
          }
          continue;
        }

        for (let j = 0; j < candidates.length; j++) {
          const cand = candidates[j];
          if (seen.has(cand)) {
            dupCount++;
            continue;
          }
          seen.add(cand);

          const sm = cand.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):\/\//);
          if (!sm) continue;
          const scheme = sm[1].toLowerCase();

          if (scheme === 'https') {
            const parsedSub = parseSubscriptionUrl(cand);
            if (parsedSub.ok) {
              subs.push(parsedSub.sub);
            } else {
              errors.push({ line: cand, reason: parsedSub.error });
            }
            continue;
          }

          if (!PROXY_SCHEMES.has(scheme)) {
            errors.push({ line: cand, reason: 'Неподдерживаемый протокол «' + scheme + '://».' });
            continue;
          }

          const parsed = parseProxyUri(cand);
          if (parsed.ok) {
            nodes.push(parsed.node);
            if (parsed.node.warnings && parsed.node.warnings.length) {
              for (let w = 0; w < parsed.node.warnings.length; w++) {
                warnings.push(parsed.node.warnings[w]);
              }
            }
          } else {
            errors.push({ line: cand, reason: parsed.error });
          }
        }
      }
    }

    scanText(rawText, 0);

    if (nodes.length === 0 && subs.length === 0 && errors.length === 0) {
      if (/\[Interface\]/i.test(rawText)) {
        errors.push({
          line: '',
          reason: 'Похоже на конфиг WireGuard (.conf) — выберите «WireGuard / AmneziaWG» в шаге 2.',
        });
      } else {
        errors.push({
          line: '',
          reason: 'Не найдено ключей VPN (vless://, vmess://, trojan://, ss://, hy2://, tuic://) или ссылок подписки https://.',
        });
      }
    }

    if (dupCount > 0) {
      warnings.push('Повторяющиеся ключи или ссылки (' + dupCount + ') пропущены.');
    }
    return { nodes, subs, errors, warnings };
  }

  // ── Secret-free Summary ──────────────────────────────────────────────────

  const SUMMARY_UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
  const SUMMARY_CRED_AT_RE = /[^\s@]+@[^\s@]+/;
  const SUMMARY_SECRET_KV_RE = /(?:^|[\s?&;,])(?:pbk|publickey|public-key|sid|shortid|short-id|password|pass|obfs-password|token|secret|uuid|key)\s*=/i;

  function cleanSummaryLabel(raw) {
    return String(raw == null ? '' : raw)
      .replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029\ufeff]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function truncateSummaryLabel(str, maxLen) {
    const chars = Array.from(str);
    if (chars.length <= maxLen) return str;
    return chars.slice(0, maxLen - 1).join('') + '…';
  }

  function collectNodeSecrets(node) {
    const secrets = [];
    if (!node || typeof node !== 'object') return secrets;
    if (node.uuid && String(node.uuid).length >= 6) secrets.push(String(node.uuid));
    if (node.password && String(node.password).length >= 4) secrets.push(String(node.password));
    if (node.reality) {
      if (node.reality.pbk && String(node.reality.pbk).length >= 6) secrets.push(String(node.reality.pbk));
      if (node.reality.sid && String(node.reality.sid).length >= 4) secrets.push(String(node.reality.sid));
    }
    if (node.hy2 && node.hy2.obfsPassword && String(node.hy2.obfsPassword).length >= 4) {
      secrets.push(String(node.hy2.obfsPassword));
    }
    if (node.proto === 'sub' && node.url) {
      try {
        const u = new URL(node.url);
        const segs = u.pathname.split('/').filter((s) => s.length >= 6);
        for (let i = 0; i < segs.length; i++) secrets.push(safeDecodeUriComponent(segs[i]));
        u.searchParams.forEach((v) => {
          if (v && v.length >= 4) secrets.push(v);
        });
      } catch (e) { /* ignore malformed URL */ }
    }
    return secrets;
  }

  function sanitizeSummaryRemark(node) {
    if (!node || typeof node !== 'object' || !node.remark) return '';
    const cleaned = cleanSummaryLabel(node.remark);
    if (!cleaned) return '';
    if (SUMMARY_UUID_RE.test(cleaned)) return '';
    if (cleaned.includes('://')) return '';
    if (SUMMARY_CRED_AT_RE.test(cleaned)) return '';
    if (SUMMARY_SECRET_KV_RE.test(cleaned)) return '';
    const secrets = collectNodeSecrets(node);
    for (let i = 0; i < secrets.length; i++) {
      if (secrets[i] && cleaned.includes(secrets[i])) return '';
    }
    return truncateSummaryLabel(cleaned, 28);
  }

  function sanitizeSummaryPrefix(tagPrefix) {
    const cleaned = cleanSummaryLabel(tagPrefix);
    if (!cleaned) return '';
    if (SUMMARY_UUID_RE.test(cleaned) || cleaned.includes('://') || SUMMARY_CRED_AT_RE.test(cleaned)) return '';
    return truncateSummaryLabel(cleaned, 28);
  }

  function maskSecretSummary(node, tagPrefix = '') {
    if (!node || typeof node !== 'object') return 'Неизвестный узел';
    const prefix = sanitizeSummaryPrefix(tagPrefix);
    const safeRemark = sanitizeSummaryRemark(node);

    if (node.proto === 'sub') {
      const subParts = [];
      if (prefix) subParts.push(prefix);
      if (safeRemark && safeRemark !== node.host && safeRemark !== prefix) {
        subParts.push(safeRemark);
      }
      subParts.push('Подписка');
      subParts.push(node.host || 'https');
      return subParts.join(' · ');
    }

    const protoLabels = {
      vless: 'VLESS',
      vmess: 'VMess',
      trojan: 'Trojan',
      ss: 'Shadowsocks',
      socks5: 'SOCKS5',
      http: 'HTTP',
      hy2: 'Hysteria2',
      tuic: 'TUIC',
    };
    const secLabels = { reality: 'Reality', tls: 'TLS' };
    const netLabels = {
      tcp: 'TCP',
      raw: 'TCP',
      ws: 'WS',
      grpc: 'gRPC',
      httpupgrade: 'HTTPUpgrade',
      xhttp: 'XHTTP',
      splithttp: 'XHTTP',
      kcp: 'mKCP',
      http: 'HTTP',
      h2: 'H2',
    };

    const parts = [];
    if (prefix) parts.push(prefix);
    if (safeRemark && safeRemark !== prefix) parts.push(safeRemark);
    parts.push(protoLabels[node.proto] || String(node.proto || '').toUpperCase());

    if (node.proto === 'ss') {
      if (node.method) parts.push(node.method);
    } else if (node.proto !== 'hy2' && node.proto !== 'tuic' && node.proto !== 'socks5' && node.proto !== 'http') {
      if (secLabels[node.security]) parts.push(secLabels[node.security]);
      if (netLabels[node.net]) parts.push(netLabels[node.net]);
    } else if (node.proto === 'socks5' || node.proto === 'http') {
      if (secLabels[node.security]) parts.push(secLabels[node.security]);
    }

    const hostDisp = node.ipv6 ? '[' + node.host + ']' : node.host;
    if (hostDisp && node.port) {
      parts.push(hostDisp + ':' + node.port);
    } else if (hostDisp) {
      parts.push(hostDisp);
    }

    let summary = parts.join(' · ');
    if (node.sni) summary += ' (SNI: ' + node.sni + ')';
    return summary;
  }

  // ── Xray Outbound Builder (Xray-core v25/26) ─────────────────────────────

  function normalizeXrayNet(net) {
    if (net === 'raw') return 'tcp';
    if (net === 'splithttp') return 'xhttp';
    return net || 'tcp';
  }

  function isPrivateXrayHost(host, ipv6) {
    const h = String(host || '').trim().toLowerCase();
    if (!h) return false;
    if (ipv6 || h.includes(':')) {
      if (h === '::1' || h === '0:0:0:0:0:0:0:1') return true;
      if (/^(?:fc|fd)[0-9a-f]{2}:/.test(h)) return true;
      if (/^fe[89ab][0-9a-f]:/.test(h)) return true;
      return false;
    }
    if (isValidIPv4(h)) {
      const p = h.split('.').map(Number);
      if (p[0] === 10 || p[0] === 127) return true;
      if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true;
      if (p[0] === 169 && p[1] === 254) return true;
      if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
      if (p[0] === 192 && p[1] === 168) return true;
      return false;
    }
    if (h === 'localhost' || !h.includes('.')) return true;
    return /\.(?:local|lan|internal|home\.arpa|localhost)$/.test(h);
  }

  function buildXrayStreamSettings(node, mark, warnings) {
    const net = normalizeXrayNet(node.net);
    const stream = {
      network: net,
      security: node.security || 'none',
    };

    if (node.security === 'reality') {
      stream.realitySettings = {
        show: false,
        fingerprint: node.fp || 'chrome',
        serverName: node.sni || node.host,
        publicKey: node.reality && node.reality.pbk ? node.reality.pbk : '',
        shortId: node.reality && node.reality.sid ? node.reality.sid : '',
        spiderX: node.reality && node.reality.spx ? node.reality.spx : '',
      };
    } else if (node.security === 'tls') {
      const tls = {
        serverName: node.sni || (node.ws && node.ws.host) || node.host,
        fingerprint: node.fp || 'chrome',
      };
      if (Array.isArray(node.alpn) && node.alpn.length) tls.alpn = node.alpn.slice();
      if (node.insecure && Array.isArray(warnings)) {
        warnings.push(
          'Параметр allowInsecure удалён в Xray v26+ и пропущен — используйте доверенный TLS-сертификат (pinnedPeerCertSha256 / verifyPeerCertByName) или переключитесь на mihomo.',
        );
      }
      stream.tlsSettings = tls;
    }

    if (net === 'ws') {
      const ws = { path: (node.ws && node.ws.path) || '/' };
      if (node.ws && node.ws.host) ws.host = node.ws.host;
      stream.wsSettings = ws;
    } else if (net === 'grpc') {
      const grpc = { serviceName: (node.grpc && node.grpc.serviceName) || '' };
      if (node.grpc && node.grpc.multiMode) grpc.multiMode = true;
      stream.grpcSettings = grpc;
    } else if (net === 'xhttp') {
      const xh = {
        path: (node.xhttp && node.xhttp.path) || '/',
        mode: (node.xhttp && node.xhttp.mode) || 'auto',
      };
      if (node.xhttp && node.xhttp.host) xh.host = node.xhttp.host;
      if (node.xhttp && node.xhttp.extra && typeof node.xhttp.extra === 'object') {
        xh.extra = node.xhttp.extra;
      }
      stream.xhttpSettings = xh;
    } else if (net === 'httpupgrade') {
      const hu = { path: (node.httpupgrade && node.httpupgrade.path) || '/' };
      if (node.httpupgrade && node.httpupgrade.host) hu.host = node.httpupgrade.host;
      stream.httpupgradeSettings = hu;
    } else if (net === 'tcp' && node.headerType === 'http') {
      const req = {};
      if (node.ws && node.ws.path) req.path = [node.ws.path];
      if (node.ws && node.ws.host) req.headers = { Host: [node.ws.host] };
      const hdr = { type: 'http' };
      if (Object.keys(req).length) hdr.request = req;
      stream.tcpSettings = { header: hdr };
    } else if (net === 'kcp') {
      const kcp = {};
      if (node.headerType) kcp.header = { type: node.headerType };
      stream.kcpSettings = kcp;
    }

    if (Number.isInteger(mark) && mark > 0) {
      stream.sockopt = { mark };
    }
    return stream;
  }

  function toXrayOutbound(node, tag = 'proxy', opts = {}) {
    if (!node || typeof node !== 'object') {
      return { ok: false, error: 'Не передан узел прокси.', suggestCore: null };
    }
    if (node.proto === 'hy2') {
      return {
        ok: false,
        error: 'Hysteria2 не поддерживается ядром Xray — используйте mihomo.',
        suggestCore: 'mihomo',
      };
    }
    if (node.proto === 'tuic') {
      return {
        ok: false,
        error: 'TUIC не поддерживается ядром Xray — используйте mihomo.',
        suggestCore: 'mihomo',
      };
    }
    if (node.proto === 'sub') {
      return {
        ok: false,
        error: 'Ссылки подписок (https://) не поддерживаются напрямую в Xray — вставьте отдельные ключи или переключитесь на mihomo.',
        suggestCore: 'mihomo',
      };
    }
    if (node.net === 'h2' || node.net === 'http') {
      return {
        ok: false,
        error: 'Устаревший транспорт HTTP/2 (h2) удалён в Xray v25+ — переключитесь на mihomo или используйте XHTTP.',
        suggestCore: 'mihomo',
      };
    }

    const warnings = [];
    const mark = opts && Number.isInteger(opts.mark) && opts.mark > 0 ? opts.mark : 0;
    const outTag = String(tag || 'proxy');

    if (node.proto === 'vless') {
      const xrayNet = normalizeXrayNet(node.net);
      const encryption = node.encryption || 'none';
      if (node.security === 'none' && encryption === 'none' && !isPrivateXrayHost(node.host, node.ipv6)) {
        warnings.push(
          'Xray v26+ запрещает VLESS без TLS/Reality и шифрования (security=none, encryption=none) для публичных серверов — используйте TLS/Reality или mihomo.',
        );
      }
      let flow = node.flow || '';
      if (flow) {
        const visionOk = xrayNet === 'tcp' && (node.security === 'tls' || node.security === 'reality');
        if (!visionOk) {
          warnings.push(
            'Параметр flow «' + flow + '» снят для транспорта ' + xrayNet +
            ': в Xray flow работает только с VLESS поверх TCP/raw + TLS/Reality.',
          );
          flow = '';
        }
      }
      const settings = {
        address: node.host,
        port: node.port,
        id: node.uuid,
        encryption,
        flow,
      };
      return {
        ok: true,
        outbound: {
          tag: outTag,
          protocol: 'vless',
          settings,
          streamSettings: buildXrayStreamSettings(node, mark, warnings),
        },
        warnings,
      };
    }

    if (node.proto === 'vmess') {
      return {
        ok: true,
        outbound: {
          tag: outTag,
          protocol: 'vmess',
          settings: {
            address: node.host,
            port: node.port,
            id: node.uuid,
            security: node.cipher || 'auto',
          },
          streamSettings: buildXrayStreamSettings(node, mark, warnings),
        },
        warnings,
      };
    }

    if (node.proto === 'trojan') {
      return {
        ok: true,
        outbound: {
          tag: outTag,
          protocol: 'trojan',
          settings: {
            address: node.host,
            port: node.port,
            password: node.password,
          },
          streamSettings: buildXrayStreamSettings(node, mark, warnings),
        },
        warnings,
      };
    }

    if (node.proto === 'ss') {
      const outbound = {
        tag: outTag,
        protocol: 'shadowsocks',
        settings: {
          address: node.host,
          port: node.port,
          method: node.method,
          password: node.password,
        },
      };
      if (mark > 0) outbound.streamSettings = { sockopt: { mark } };
      return { ok: true, outbound, warnings };
    }

    if (node.proto === 'socks5' || node.proto === 'http') {
      const settings = { address: node.host, port: node.port };
      if (node.username || node.password) {
        settings.user = node.username || '';
        settings.pass = node.password || '';
      }
      const outbound = {
        tag: outTag,
        protocol: node.proto === 'socks5' ? 'socks' : 'http',
        settings,
      };
      if (node.security === 'tls') {
        outbound.streamSettings = buildXrayStreamSettings(node, mark, warnings);
      } else if (mark > 0) {
        outbound.streamSettings = { sockopt: { mark } };
      }
      return { ok: true, outbound, warnings };
    }

    return { ok: false, error: 'Неподдерживаемый протокол для Xray: ' + node.proto, suggestCore: null };
  }

  // ── Mihomo Proxy Builder (MetaCubeX/mihomo) ──────────────────────────────

  function applyMihomoTransport(proxy, node) {
    const net = node.net === 'raw' ? 'tcp' : (node.net || 'tcp');
    if (net === 'ws' || net === 'httpupgrade') {
      proxy.network = 'ws';
      const src = net === 'httpupgrade' ? node.httpupgrade : node.ws;
      const wsOpts = { path: (src && src.path) || '/' };
      if (src && src.host) wsOpts.headers = { Host: src.host };
      if (net === 'httpupgrade') wsOpts['v2ray-http-upgrade'] = true;
      proxy['ws-opts'] = wsOpts;
    } else if (net === 'grpc') {
      proxy.network = 'grpc';
      proxy['grpc-opts'] = {
        'grpc-service-name': (node.grpc && node.grpc.serviceName) || '',
      };
    } else if (net === 'h2') {
      proxy.network = 'h2';
      const h2Opts = { path: (node.ws && node.ws.path) || '/' };
      if (node.ws && node.ws.host) h2Opts.host = [node.ws.host];
      proxy['h2-opts'] = h2Opts;
    } else if (net === 'http') {
      proxy.network = 'http';
      const httpOpts = { path: [(node.ws && node.ws.path) || '/'] };
      if (node.ws && node.ws.host) httpOpts.headers = { Host: [node.ws.host] };
      proxy['http-opts'] = httpOpts;
    } else {
      proxy.network = 'tcp';
    }
  }

  function toMihomoProxy(node, name, opts = {}) {
    if (!node || typeof node !== 'object') {
      return { ok: false, error: 'Не передан узел прокси.', suggestCore: null };
    }
    if (node.proto === 'sub') {
      return {
        ok: false,
        error: 'Ссылка подписки добавляется в proxy-providers, а не в proxies.',
        suggestCore: null,
      };
    }
    if (XRAY_ONLY_NETS.has(node.net)) {
      return {
        ok: false,
        error: 'Транспорт «' + node.net + '» поддерживается только в Xray — переключитесь на ядро Xray.',
        suggestCore: 'xray',
      };
    }

    const warnings = [];
    const mark = opts && Number.isInteger(opts.mark) && opts.mark > 0 ? opts.mark : 0;
    const proxyName = String(name || node.remark || 'proxy-1');

    if (node.proto === 'vless') {
      const net = node.net === 'raw' ? 'tcp' : (node.net || 'tcp');
      const hasTls = node.security === 'tls' || node.security === 'reality';
      const proxy = {
        name: proxyName,
        type: 'vless',
        server: node.host,
        port: node.port,
        uuid: node.uuid,
        udp: true,
        tls: hasTls,
      };
      if (hasTls) {
        proxy.servername = node.sni || (node.ws && node.ws.host) || node.host;
        proxy['client-fingerprint'] = node.fp || 'chrome';
        if (node.security === 'tls' && Array.isArray(node.alpn) && node.alpn.length) {
          proxy.alpn = node.alpn.slice();
        }
        if (node.insecure) proxy['skip-cert-verify'] = true;
      }
      if (node.security === 'reality') {
        const ro = { 'public-key': node.reality && node.reality.pbk ? node.reality.pbk : '' };
        if (node.reality && node.reality.sid) ro['short-id'] = node.reality.sid;
        proxy['reality-opts'] = ro;
      }
      if (node.flow) {
        const okFlow = net === 'tcp' && hasTls && (node.flow === 'xtls-rprx-vision' || node.flow === 'xtls-rprx-vision-udp443');
        if (okFlow) {
          proxy.flow = node.flow;
        } else {
          warnings.push('Параметр flow «' + node.flow + '» снят: в mihomo поддерживается только xtls-rprx-vision поверх TCP + TLS/Reality.');
        }
      }
      applyMihomoTransport(proxy, node);
      if (mark > 0) proxy['routing-mark'] = mark;
      return { ok: true, proxy, warnings };
    }

    if (node.proto === 'vmess') {
      const hasTls = node.security === 'tls';
      const proxy = {
        name: proxyName,
        type: 'vmess',
        server: node.host,
        port: node.port,
        uuid: node.uuid,
        alterId: Number.isInteger(node.alterId) ? node.alterId : 0,
        cipher: node.cipher || 'auto',
        udp: true,
        tls: hasTls,
      };
      if (hasTls) {
        proxy.servername = node.sni || (node.ws && node.ws.host) || node.host;
        proxy['client-fingerprint'] = node.fp || 'chrome';
        if (Array.isArray(node.alpn) && node.alpn.length) proxy.alpn = node.alpn.slice();
        if (node.insecure) proxy['skip-cert-verify'] = true;
      }
      applyMihomoTransport(proxy, node);
      if (mark > 0) proxy['routing-mark'] = mark;
      return { ok: true, proxy, warnings };
    }

    if (node.proto === 'trojan') {
      const proxy = {
        name: proxyName,
        type: 'trojan',
        server: node.host,
        port: node.port,
        password: node.password,
        udp: true,
      };
      if (node.security !== 'none') {
        proxy.sni = node.sni || (node.ws && node.ws.host) || node.host;
        proxy['client-fingerprint'] = node.fp || 'chrome';
        if (node.security === 'tls' && Array.isArray(node.alpn) && node.alpn.length) {
          proxy.alpn = node.alpn.slice();
        }
        if (node.insecure) proxy['skip-cert-verify'] = true;
      }
      if (node.security === 'reality') {
        const ro = { 'public-key': node.reality && node.reality.pbk ? node.reality.pbk : '' };
        if (node.reality && node.reality.sid) ro['short-id'] = node.reality.sid;
        proxy['reality-opts'] = ro;
      }
      if (node.net && node.net !== 'tcp' && node.net !== 'raw') {
        applyMihomoTransport(proxy, node);
      }
      if (mark > 0) proxy['routing-mark'] = mark;
      return { ok: true, proxy, warnings };
    }

    if (node.proto === 'ss') {
      const proxy = {
        name: proxyName,
        type: 'ss',
        server: node.host,
        port: node.port,
        cipher: node.method,
        password: node.password,
        udp: true,
      };
      if (mark > 0) proxy['routing-mark'] = mark;
      return { ok: true, proxy, warnings };
    }

    if (node.proto === 'hy2') {
      const proxy = {
        name: proxyName,
        type: 'hysteria2',
        server: node.host,
        port: node.port,
        password: node.password,
        udp: true,
        sni: node.sni || node.host,
      };
      if (node.hy2 && node.hy2.obfs) {
        proxy.obfs = node.hy2.obfs;
        if (node.hy2.obfsPassword) proxy['obfs-password'] = node.hy2.obfsPassword;
      }
      if (node.hy2 && node.hy2.ports) proxy.ports = node.hy2.ports;
      if (Array.isArray(node.alpn) && node.alpn.length) proxy.alpn = node.alpn.slice();
      if (node.hy2 && node.hy2.pinSHA256) {
        const rawPin = String(node.hy2.pinSHA256).trim();
        if (/^sha256\//i.test(rawPin)) {
          const decPin = decodeBase64Bytes(rawPin.slice(7).trim());
          if (decPin.ok && decPin.bytes && decPin.bytes.length === 32) {
            let hex = '';
            for (let b = 0; b < decPin.bytes.length; b++) {
              hex += decPin.bytes[b].toString(16).padStart(2, '0');
            }
            proxy.fingerprint = hex;
          } else {
            warnings.push('Параметр pinSHA256 имеет некорректный формат sha256/<base64> и пропущен.');
          }
        } else if (/^(?:[0-9a-fA-F]{64}|(?:[0-9a-fA-F]{2}:){31}[0-9a-fA-F]{2})$/.test(rawPin)) {
          proxy.fingerprint = rawPin;
        } else {
          warnings.push('Параметр pinSHA256 имеет неподдерживаемый формат и пропущен (ожидается sha256/<base64> или 64 hex-символа).');
        }
      }
      if (node.insecure) proxy['skip-cert-verify'] = true;
      if (mark > 0) proxy['routing-mark'] = mark;
      return { ok: true, proxy, warnings };
    }

    if (node.proto === 'tuic') {
      const proxy = {
        name: proxyName,
        type: 'tuic',
        server: node.host,
        port: node.port,
        uuid: node.uuid,
        password: node.password,
        udp: true,
        sni: node.sni || node.host,
        'congestion-controller': (node.tuic && node.tuic.cc) || 'bbr',
        'udp-relay-mode': (node.tuic && node.tuic.udpMode) || 'native',
        alpn: (Array.isArray(node.alpn) && node.alpn.length) ? node.alpn.slice() : ['h3'],
      };
      if (node.insecure) proxy['skip-cert-verify'] = true;
      if (mark > 0) proxy['routing-mark'] = mark;
      return { ok: true, proxy, warnings };
    }

    if (node.proto === 'socks5' || node.proto === 'http') {
      const proxy = {
        name: proxyName,
        type: node.proto,
        server: node.host,
        port: node.port,
      };
      if (node.proto === 'socks5') proxy.udp = true;
      if (node.username) proxy.username = node.username;
      if (node.password) proxy.password = node.password;
      if (node.security === 'tls') {
        proxy.tls = true;
        if (node.sni) proxy.sni = node.sni;
        if (node.insecure) proxy['skip-cert-verify'] = true;
      }
      if (mark > 0) proxy['routing-mark'] = mark;
      return { ok: true, proxy, warnings };
    }

    return { ok: false, error: 'Неподдерживаемый протокол для mihomo: ' + node.proto, suggestCore: null };
  }

  // ── Bulletproof Recursive YAML Serializer ────────────────────────────────

  const YAML_RESERVED_RE = /^(?:true|false|yes|no|on|off|y|n|null|~|\.inf|\+\.inf|-\.inf|\.nan)$/i;
  const YAML_NUMERIC_RE = /^[+-]?(?:(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?|0x[0-9a-fA-F_]+|0o[0-7_]+|0b[01_]+)$/;
  const YAML_DATE_RE = /^\d{4}-\d{2}-\d{2}(?:[Tt\s]\d{2}:\d{2}:\d{2}|$)/;
  const YAML_SPECIAL_RE = /[\x00-\x1f\x7f-\x9f\u2028\u2029\ufeff:#"'\\{}[\]&*!|>%@`?]/;

  function yamlQuoteString(s) {
    let out = '"';
    for (let i = 0; i < s.length; i++) {
      const code = s.charCodeAt(i);
      const ch = s.charAt(i);
      if (ch === '\\') out += '\\\\';
      else if (ch === '"') out += '\\"';
      else if (ch === '\n') out += '\\n';
      else if (ch === '\r') out += '\\r';
      else if (ch === '\t') out += '\\t';
      else if (ch === '\b') out += '\\b';
      else if (ch === '\f') out += '\\f';
      else if (code < 0x20 || (code >= 0x7f && code <= 0x9f) || code === 0x2028 || code === 0x2029 || code === 0xfeff) {
        out += '\\u' + code.toString(16).padStart(4, '0');
      } else {
        out += ch;
      }
    }
    return out + '"';
  }

  function formatYamlString(s) {
    if (s === '') return '""';
    if (/^\s|\s$/.test(s)) return yamlQuoteString(s);
    if (/^[-?:~]/.test(s)) return yamlQuoteString(s);
    if (YAML_SPECIAL_RE.test(s)) return yamlQuoteString(s);
    if (YAML_RESERVED_RE.test(s)) return yamlQuoteString(s);
    if (YAML_NUMERIC_RE.test(s) || YAML_DATE_RE.test(s)) return yamlQuoteString(s);
    if (/[^\x20-\x7e]/.test(s)) return yamlQuoteString(s);
    return s;
  }

  function formatYamlKey(k) {
    const key = String(k);
    if (/^[A-Za-z_][A-Za-z0-9_-]*$/.test(key) && !YAML_RESERVED_RE.test(key)) {
      return key;
    }
    return yamlQuoteString(key);
  }

  function isScalar(v) {
    return v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';
  }

  function formatScalar(v) {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'null';
    return formatYamlString(String(v));
  }

  function serializeYamlValue(val, indent) {
    if (isScalar(val)) return formatScalar(val);
    const pad = ' '.repeat(indent);

    if (Array.isArray(val)) {
      if (!val.length) return '[]';
      const lines = [];
      for (let i = 0; i < val.length; i++) {
        const item = val[i];
        if (isScalar(item)) {
          lines.push(pad + '- ' + formatScalar(item));
        } else if (Array.isArray(item)) {
          if (!item.length) {
            lines.push(pad + '- []');
          } else {
            lines.push(pad + '-\n' + serializeYamlValue(item, indent + 2));
          }
        } else if (item && typeof item === 'object') {
          const entries = Object.entries(item).filter(([, v]) => v !== undefined);
          if (!entries.length) {
            lines.push(pad + '- {}');
          } else {
            const first = entries[0];
            const firstKey = formatYamlKey(first[0]);
            const firstVal = first[1];
            if (isScalar(firstVal)) {
              lines.push(pad + '- ' + firstKey + ': ' + formatScalar(firstVal));
            } else if ((Array.isArray(firstVal) && !firstVal.length) || (!Array.isArray(firstVal) && !Object.keys(firstVal).filter((k) => firstVal[k] !== undefined).length)) {
              lines.push(pad + '- ' + firstKey + ': ' + (Array.isArray(firstVal) ? '[]' : '{}'));
            } else {
              lines.push(pad + '- ' + firstKey + ':\n' + serializeYamlValue(firstVal, indent + 4));
            }
            for (let j = 1; j < entries.length; j++) {
              lines.push(serializeObjectEntry(entries[j][0], entries[j][1], indent + 2));
            }
          }
        } else {
          lines.push(pad + '- null');
        }
      }
      return lines.join('\n');
    }

    if (typeof val === 'object') {
      const entries = Object.entries(val).filter(([, v]) => v !== undefined);
      if (!entries.length) return '{}';
      return entries.map(([k, v]) => serializeObjectEntry(k, v, indent)).join('\n');
    }

    return 'null';
  }

  function serializeObjectEntry(key, val, indent) {
    const pad = ' '.repeat(indent);
    const fk = formatYamlKey(key);
    if (isScalar(val)) {
      return pad + fk + ': ' + formatScalar(val);
    }
    if (Array.isArray(val)) {
      if (!val.length) return pad + fk + ': []';
      return pad + fk + ':\n' + serializeYamlValue(val, indent + 2);
    }
    if (val && typeof val === 'object') {
      const entries = Object.entries(val).filter(([, v]) => v !== undefined);
      if (!entries.length) return pad + fk + ': {}';
      return pad + fk + ':\n' + serializeYamlValue(val, indent + 2);
    }
    return pad + fk + ': null';
  }

  function toYaml(obj) {
    if (obj === undefined) return '';
    return serializeYamlValue(obj, 0) + '\n';
  }

  // ── Shared Config Helpers ────────────────────────────────────────────────

  function resolveDnsProvider(dns, dnsProviders) {
    if (!dns || dns === 'off') return null;
    const map = dnsProviders && typeof dnsProviders === 'object' ? dnsProviders : DEFAULT_DNS_PROVIDERS;
    return map[dns] || DEFAULT_DNS_PROVIDERS[dns] || DEFAULT_DNS_PROVIDERS.cf;
  }

  function normalizePubBase(pubBase) {
    const s = typeof pubBase === 'string' && pubBase.trim() ? pubBase.trim() : DEFAULT_PUB_BASE;
    return s.endsWith('/') ? s : s + '/';
  }

  function normalizeRuDns(ruDns) {
    if (Array.isArray(ruDns) && ruDns.length) return ruDns.filter(Boolean);
    return DEFAULT_RU_DNS.slice();
  }

  function resolveXrayRuleLists(lists, dom, ip, inlineData) {
    const cleanLists = Array.isArray(lists) ? lists.filter(Boolean) : [];
    const domainValues = dom
      ? (inlineData && Array.isArray(inlineData.domains)
        ? inlineData.domains.filter(Boolean)
        : cleanLists.map((t) => 'ext:aegis-site.dat:' + t))
      : [];
    const ipValues = ip
      ? (inlineData && Array.isArray(inlineData.ips)
        ? inlineData.ips.filter(Boolean)
        : cleanLists.map((t) => 'ext:aegis-ip.dat:' + t))
      : [];
    return { domainValues, ipValues };
  }

  function buildXrayDnsObject(dns, dnsProviders, ruDns, act, dom, lists, inlineData) {
    const prov = resolveDnsProvider(dns, dnsProviders);
    if (!prov) return null;
    const domestic = normalizeRuDns(ruDns);
    const servers = [];
    const cleanLists = Array.isArray(lists) ? lists.filter(Boolean) : [];
    if (act === 'direct' && dom) {
      const doms = inlineData && Array.isArray(inlineData.domains)
        ? inlineData.domains.filter(Boolean)
        : cleanLists.map((t) => 'ext:aegis-site.dat:' + t);
      if (doms.length) {
        servers.push({
          address: domestic[0],
          domains: doms,
          skipFallback: true,
        });
      }
    }
    for (let i = 0; i < prov.v4.length; i++) servers.push(prov.v4[i]);
    return {
      queryStrategy: 'UseIP',
      servers,
    };
  }

  function buildXkeenUpdaterScript(pubBase) {
    const base = normalizePubBase(pubBase) + 'xray';
    return [
      '#!/bin/sh',
      '# aegis-xkeen-update.sh — автообновление aegis-site.dat и aegis-ip.dat для XKeen (Entware)',
      '# Установка: chmod +x /opt/bin/aegis-xkeen-update.sh',
      'set -u',
      '',
      'base="${AEGIS_BASE:-' + base + '}"',
      'dir="${1:-/opt/etc/xray/dat}"',
      'files="aegis-ip.dat aegis-site.dat"',
      '',
      'die() { echo "aegis-xkeen-update: $*" >&2; exit 1; }',
      '',
      '[ -d "$dir" ] || die "нет каталога $dir (проверьте установку XKeen)"',
      'case "$base" in https://*|http://127.0.0.1:*) ;; *) die "AEGIS_BASE должен начинаться с https://" ;; esac',
      'command -v curl >/dev/null 2>&1 || die "не найден curl (установите: opkg install curl)"',
      '',
      'if command -v sha256sum >/dev/null 2>&1; then',
      '    sha() { sha256sum "$1" | cut -d" " -f1; }',
      'elif command -v shasum >/dev/null 2>&1; then',
      '    sha() { shasum -a 256 "$1" | cut -d" " -f1; }',
      'else',
      '    die "не найден sha256sum (установите: opkg install coreutils-sha256sum)"',
      'fi',
      '',
      'get() {',
      '    curl -fsS --connect-timeout 20 --max-time 300 --retry 2 --retry-delay 10 -o "$2" "$1"',
      '}',
      '',
      'mark="$dir/.aegis-restart-pending"',
      'tmp=$(mktemp -d "$dir/.aegis-update.XXXXXX" 2>/dev/null) || {',
      '    tmp="$dir/.aegis-update.$$"',
      '    mkdir -p "$tmp" || die "не создать временный каталог в $dir"',
      '}',
      'trap \'rm -rf "$tmp"\' EXIT',
      'trap \'exit 129\' HUP',
      'trap \'exit 130\' INT',
      'trap \'exit 143\' TERM',
      '',
      'todo=""',
      'for f in $files; do',
      '    get "$base/$f.sha256" "$tmp/$f.sha256" || die "$f.sha256 не скачался — файлы не тронуты"',
      '    want=$(tr -d "\\r\\n " < "$tmp/$f.sha256")',
      '    case "$want" in',
      '        *[!0-9a-f]*|"") die "$f.sha256: некорректный хеш — файлы не тронуты" ;;',
      '    esac',
      '    [ ${#want} -eq 64 ] || die "$f.sha256: длина хеша не 64 символа — файлы не тронуты"',
      '    if [ -f "$dir/$f" ] && [ "$(sha "$dir/$f")" = "$want" ]; then',
      '        continue',
      '    fi',
      '    get "$base/$f" "$tmp/$f" || die "$f не скачался — файлы не тронуты"',
      '    [ -s "$tmp/$f" ] || die "$f пустой — файлы не тронуты"',
      '    [ "$(sha "$tmp/$f")" = "$want" ] || die "$f: SHA-256 не совпал — файлы не тронуты"',
      '    chmod 644 "$tmp/$f"',
      '    todo="$todo $f"',
      'done',
      '',
      'if [ -z "$todo" ]; then',
      '    if [ -f "$mark" ]; then',
      '        echo "aegis-xkeen-update: файлы актуальны, повторяю перезапуск XKeen" >&2',
      '    else',
      '        echo "aegis-xkeen-update: списки уже актуальны" >&2',
      '        exit 0',
      '    fi',
      'else',
      '    mkdir -p "$tmp/bak" || die "не создать каталог резервной копии"',
      '    for f in $todo; do',
      '        [ -f "$dir/$f" ] && cp -p "$dir/$f" "$tmp/bak/$f"',
      '    done',
      '    : > "$mark" || die "не создать отметку $mark"',
      '    for f in $todo; do',
      '        mv -f "$tmp/$f" "$dir/$f" || die "не удалось обновить $f"',
      '    done',
      '    if command -v xkeen >/dev/null 2>&1; then',
      '        if ! xkeen -xtest >/dev/null 2>&1; then',
      '            for f in $todo; do',
      '                if [ -f "$tmp/bak/$f" ]; then',
      '                    mv -f "$tmp/bak/$f" "$dir/$f"',
      '                else',
      '                    rm -f "$dir/$f"',
      '                fi',
      '            done',
      '            rm -f "$mark"',
      '            die "xkeen -xtest вернул ошибку — прежние файлы восстановлены"',
      '        fi',
      '    fi',
      '    echo "aegis-xkeen-update: обновлены$todo" >&2',
      'fi',
      '',
      'if command -v xkeen >/dev/null 2>&1; then',
      '    XKEEN_FOREGROUND=1 xkeen -restart || die "xkeen -restart не удался — следующий запуск повторит"',
      '    rm -f "$mark"',
      'else',
      '    echo "aegis-xkeen-update: команда xkeen не найдена — перезапустите Xray вручную" >&2',
      'fi',
      '',
    ].join('\n');
  }

  // ── 6. XKeen v2.3 Modular Config Builder ─────────────────────────────────

  function normalizeXkeenInboundMode(inboundMode) {
    const m = String(inboundMode || '').trim().toLowerCase();
    if (m === 'tproxy' || m === 'redirect') return m;
    return 'hybrid';
  }

  function buildXkeenInbounds(inboundMode = 'hybrid') {
    const mode = normalizeXkeenInboundMode(inboundMode);
    if (mode === 'tproxy') {
      return {
        inbounds: [
          {
            tag: 'tproxy',
            port: 1181,
            protocol: 'tunnel',
            settings: { allowedNetwork: 'tcp,udp', followRedirect: true },
            streamSettings: { sockopt: { tproxy: 'tproxy' } },
            sniffing: { enabled: true, routeOnly: true, destOverride: ['http', 'tls', 'quic'] },
          },
          {
            tag: 'force-proxy-tproxy',
            port: 1191,
            protocol: 'tunnel',
            settings: { allowedNetwork: 'tcp,udp', followRedirect: true },
            streamSettings: { sockopt: { tproxy: 'tproxy' } },
          },
        ],
      };
    }
    if (mode === 'redirect') {
      return {
        inbounds: [
          {
            tag: 'redirect',
            port: 1181,
            protocol: 'tunnel',
            settings: { allowedNetwork: 'tcp', followRedirect: true },
            sniffing: { enabled: true, routeOnly: true, destOverride: ['http', 'tls'] },
          },
          {
            tag: 'force-proxy-redirect',
            port: 1191,
            protocol: 'tunnel',
            settings: { allowedNetwork: 'tcp', followRedirect: true },
          },
        ],
      };
    }
    return {
      inbounds: [
        {
          tag: 'redirect',
          port: 1181,
          protocol: 'tunnel',
          settings: { allowedNetwork: 'tcp', followRedirect: true },
          sniffing: { enabled: true, routeOnly: true, destOverride: ['http', 'tls'] },
        },
        {
          tag: 'tproxy',
          port: 1181,
          protocol: 'tunnel',
          settings: { allowedNetwork: 'udp', followRedirect: true },
          streamSettings: { sockopt: { tproxy: 'tproxy' } },
          sniffing: { enabled: true, routeOnly: true, destOverride: ['quic'] },
        },
        {
          tag: 'force-proxy-redirect',
          port: 1191,
          protocol: 'tunnel',
          settings: { allowedNetwork: 'tcp', followRedirect: true },
        },
        {
          tag: 'force-proxy-tproxy',
          port: 1191,
          protocol: 'tunnel',
          settings: { allowedNetwork: 'udp', followRedirect: true },
          streamSettings: { sockopt: { tproxy: 'tproxy' } },
        },
      ],
    };
  }

  function buildXkeenConfigJson(opts = {}) {
    const pubBase = normalizePubBase(typeof opts === 'string' ? opts : (opts && opts.pubBase));
    const doc = {
      xkeen: {
        retries_download: 3,
        retry_delay_download: 5,
        xray: {
          geofile_update: true,
          geodata: [
            { file: 'aegis-ip.dat', url: pubBase + 'xray/aegis-ip.dat' },
            { file: 'aegis-site.dat', url: pubBase + 'xray/aegis-site.dat' },
          ],
        },
      },
    };
    return JSON.stringify(doc, null, 2) + '\n';
  }

  function buildXkeenFiles(opts = {}) {
    const nodes = Array.isArray(opts.nodes) ? opts.nodes : [];
    const subs = Array.isArray(opts.subs) ? opts.subs : [];
    const lists = Array.isArray(opts.lists) ? opts.lists : [];
    const act = opts.act === 'block' ? 'block' : 'direct';
    const dom = opts.dom !== false;
    const ip = opts.ip !== false;
    const dns = opts.dns || 'cf';
    const dnsProviders = opts.dnsProviders || DEFAULT_DNS_PROVIDERS;
    const ruDns = normalizeRuDns(opts.ruDns);
    const inlineData = opts.inlineData || null;
    const outboundTagFallback = String(opts.outboundTagFallback || 'proxy').trim() || 'proxy';
    const entwareMark = Number.isInteger(opts.entwareMark) && opts.entwareMark > 0 ? opts.entwareMark : 0;
    const inboundMode = normalizeXkeenInboundMode(opts.inboundMode);
    const pubBase = normalizePubBase(opts.pubBase);

    const warnings = [];
    const errors = [];
    let suggestCore = null;
    const validNodes = [];
    const rawOutbounds = [];

    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const probe = toXrayOutbound(node, 'proxy', { mark: entwareMark });
      if (probe.ok) {
        validNodes.push(node);
        rawOutbounds.push(probe.outbound);
        for (let w = 0; w < probe.warnings.length; w++) warnings.push(probe.warnings[w]);
      } else {
        errors.push(probe.error);
        if (probe.suggestCore && !suggestCore) suggestCore = probe.suggestCore;
      }
    }

    if (subs.length > 0) {
      errors.push('Xray (XKeen) не загружает ссылки подписок (https://) напрямую — вставьте отдельные ключи или переключитесь на XKeen (mihomo).');
      if (!suggestCore) suggestCore = 'mihomo';
    }

    // If the user explicitly supplied keys/subs and none are Xray-compatible, block partial broken config.
    if ((nodes.length > 0 || subs.length > 0) && validNodes.length === 0) {
      return {
        ok: false,
        files: [],
        byName: Object.create(null),
        inboundMode,
        validNodes: [],
        warnings,
        errors,
        suggestCore,
      };
    }

    const multi = validNodes.length > 1;
    const files = [];
    const byName = Object.create(null);

    function addFile(filename, path, content, mime, label) {
      files.push({ filename, path, content, mime, label });
      byName[filename] = content;
    }

    if (multi) {
      const obsDoc = {
        observatory: {
          subjectSelector: ['proxy-'],
          probeUrl: 'https://www.gstatic.com/generate_204',
          probeInterval: '30s',
          enableConcurrency: true,
        },
      };
      addFile(
        '00_observatory.json',
        '/opt/etc/xray/configs/00_observatory.json',
        JSON.stringify(obsDoc, null, 2) + '\n',
        'application/json;charset=utf-8',
        'Проверка узлов',
      );
    }

    if (dns !== 'off') {
      const dnsObj = buildXrayDnsObject(dns, dnsProviders, ruDns, act, dom, lists, inlineData);
      if (dnsObj) {
        addFile(
          '02_dns.json',
          '/opt/etc/xray/configs/02_dns.json',
          JSON.stringify({ dns: dnsObj }, null, 2) + '\n',
          'application/json;charset=utf-8',
          'Настройки DNS',
        );
      }
    }

    const inboundsDoc = buildXkeenInbounds(inboundMode);
    addFile(
      '03_inbounds.json',
      '/opt/etc/xray/configs/03_inbounds.json',
      JSON.stringify(inboundsDoc, null, 2) + '\n',
      'application/json;charset=utf-8',
      'Входы (XKeen)',
    );

    if (validNodes.length > 0) {
      const proxyOutbounds = rawOutbounds.map((ob, idx) => Object.assign({}, ob, {
        tag: multi ? 'proxy-' + (idx + 1) : 'proxy',
      }));
      const directOutbound = entwareMark > 0
        ? { tag: 'direct', protocol: 'freedom', streamSettings: { sockopt: { mark: entwareMark } } }
        : { tag: 'direct', protocol: 'freedom' };
      const outboundsDoc = {
        outbounds: proxyOutbounds.concat([
          directOutbound,
          { tag: 'block', protocol: 'blackhole', settings: { response: { type: 'none' } } },
        ]),
      };
      addFile(
        '04_outbounds.json',
        '/opt/etc/xray/configs/04_outbounds.json',
        JSON.stringify(outboundsDoc, null, 2) + '\n',
        'application/json;charset=utf-8',
        'Выходы (прокси)',
      );
    }

    const proxyTarget = validNodes.length === 1 ? 'proxy' : outboundTagFallback;
    const proxyRef = multi ? { balancerTag: 'proxy-pool' } : { outboundTag: proxyTarget };
    const { domainValues, ipValues } = resolveXrayRuleLists(lists, dom, ip, inlineData);
    const listOutbound = act === 'direct' ? 'direct' : 'block';
    const needsDomesticDnsDirect = Boolean(
      resolveDnsProvider(dns, dnsProviders) && act === 'direct' && dom && domainValues.length && ruDns[0],
    );

    const forceProxyTags = inboundMode === 'tproxy'
      ? ['force-proxy-tproxy']
      : (inboundMode === 'redirect' ? ['force-proxy-redirect'] : ['force-proxy-redirect', 'force-proxy-tproxy']);
    const catchAllTags = inboundMode === 'tproxy'
      ? ['tproxy']
      : (inboundMode === 'redirect' ? ['redirect'] : ['redirect', 'tproxy']);

    const rules = [
      Object.assign({ type: 'field', inboundTag: forceProxyTags }, proxyRef),
      { type: 'field', ip: LAN_CIDRS.slice(), outboundTag: 'direct' },
    ];
    if (needsDomesticDnsDirect) {
      rules.push({ type: 'field', ip: [ruDns[0]], outboundTag: 'direct' });
    }
    if (domainValues.length) {
      rules.push({ type: 'field', domain: domainValues, outboundTag: listOutbound });
    }
    if (ipValues.length) {
      rules.push({ type: 'field', ip: ipValues, outboundTag: listOutbound });
    }
    rules.push(Object.assign({ type: 'field', inboundTag: catchAllTags }, proxyRef));

    const routing = { domainStrategy: 'IPIfNonMatch' };
    if (multi) {
      routing.balancers = [{
        tag: 'proxy-pool',
        selector: ['proxy-'],
        strategy: { type: 'leastPing' },
      }];
    }
    routing.rules = rules;

    addFile(
      '05_routing.json',
      '/opt/etc/xray/configs/05_routing.json',
      JSON.stringify({ routing }, null, 2) + '\n',
      'application/json;charset=utf-8',
      'Маршрутизация',
    );

    if (!inlineData) {
      addFile(
        'xkeen.json',
        '/opt/etc/xkeen/xkeen.json',
        buildXkeenConfigJson({ pubBase }),
        'application/json;charset=utf-8',
        'Автообновление XKeen',
      );
      addFile(
        'aegis-xkeen-update.sh',
        '/opt/bin/aegis-xkeen-update.sh',
        buildXkeenUpdaterScript(pubBase),
        'text/x-shellscript;charset=utf-8',
        'Автообновление .dat',
      );
    }

    return {
      ok: true,
      files,
      byName,
      inboundMode,
      validNodes,
      warnings,
      errors,
      suggestCore,
    };
  }

  // ── 6b. OpenWrt / v2rayA Updater & OpenWrt Xray Builder ──────────────────

  function buildOpenWrtUpdaterScript(pubBase, serviceKind = 'openwrt-xray') {
    const base = normalizePubBase(pubBase) + 'xray';
    const kindRaw = String(serviceKind || 'openwrt-xray').trim().toLowerCase();
    const isLinuxV2rayA = kindRaw === 'v2raya-linux';
    const isV2rayA = isLinuxV2rayA || kindRaw === 'v2raya-openwrt' || kindRaw === 'v2raya';
    const scriptName = isV2rayA ? 'aegis-v2raya-update.sh' : 'aegis-openwrt-update.sh';
    const installPath = isLinuxV2rayA
      ? '/usr/local/bin/aegis-v2raya-update.sh'
      : (isV2rayA ? '/usr/bin/aegis-v2raya-update.sh' : '/usr/bin/aegis-openwrt-update.sh');
    const progName = isV2rayA ? 'aegis-v2raya-update' : 'aegis-openwrt-update';

    const dirInitLines = isLinuxV2rayA
      ? [
        'if [ -n "${1:-}" ]; then',
        '    dir="$1"',
        'elif [ -d /usr/local/share/xray ]; then',
        '    dir="/usr/local/share/xray"',
        'else',
        '    dir="/usr/share/xray"',
        'fi',
      ]
      : ['dir="${1:-/usr/share/xray}"'];

    let reloadLines;
    if (isLinuxV2rayA) {
      reloadLines = [
        'if command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet v2raya 2>/dev/null; then',
        '    systemctl restart v2raya || die "не удалось перезапустить v2raya — следующий запуск повторит"',
        '    rm -f "$mark"',
        'elif [ -x /etc/init.d/v2raya ]; then',
        '    /etc/init.d/v2raya restart || die "не удалось перезапустить v2raya — следующий запуск повторит"',
        '    rm -f "$mark"',
        'elif command -v rc-service >/dev/null 2>&1 && rc-service v2raya status >/dev/null 2>&1; then',
        '    rc-service v2raya restart || die "не удалось перезапустить v2raya — следующий запуск повторит"',
        '    rm -f "$mark"',
        'else',
        '    echo "' + progName + ': активный сервис v2raya не найден — перезапустите вручную при необходимости" >&2',
        '    rm -f "$mark"',
        'fi',
      ];
    } else if (isV2rayA) {
      reloadLines = [
        'if [ -x /etc/init.d/v2raya ]; then',
        '    if /etc/init.d/v2raya running >/dev/null 2>&1 || /etc/init.d/v2raya enabled >/dev/null 2>&1; then',
        '        /etc/init.d/v2raya restart || die "не удалось перезапустить v2raya — следующий запуск повторит"',
        '    fi',
        '    rm -f "$mark"',
        'elif command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet v2raya 2>/dev/null; then',
        '    systemctl restart v2raya || die "не удалось перезапустить v2raya — следующий запуск повторит"',
        '    rm -f "$mark"',
        'else',
        '    echo "' + progName + ': сервис v2raya не найден — перезапустите вручную при необходимости" >&2',
        '    rm -f "$mark"',
        'fi',
      ];
    } else {
      reloadLines = [
        'reloaded=0',
        'for svc in xray passwall2 passwall; do',
        '    if [ -x "/etc/init.d/$svc" ] && "/etc/init.d/$svc" running >/dev/null 2>&1; then',
        '        "/etc/init.d/$svc" restart || die "не удалось перезапустить $svc — следующий запуск повторит"',
        '        reloaded=1',
        '    fi',
        'done',
        'if [ "$reloaded" -eq 0 ] && [ -x /etc/init.d/xray ] && /etc/init.d/xray enabled >/dev/null 2>&1; then',
        '    /etc/init.d/xray restart || die "не удалось перезапустить xray — следующий запуск повторит"',
        '    reloaded=1',
        'fi',
        'if [ "$reloaded" -eq 0 ]; then',
        '    echo "' + progName + ': активный сервис xray/passwall не найден — перезапустите вручную при необходимости" >&2',
        'fi',
        'rm -f "$mark"',
      ];
    }

    return [
      '#!/bin/sh',
      '# ' + scriptName + ' — автообновление aegis-site.dat и aegis-ip.dat (' + (isLinuxV2rayA ? 'Linux / v2rayA' : (isV2rayA ? 'OpenWrt / v2rayA' : 'OpenWrt / Xray')) + ')',
      '# Установка: chmod +x ' + installPath,
      'set -u',
      '',
      'base="${AEGIS_BASE:-' + base + '}"',
    ].concat(dirInitLines, [
      'files="aegis-ip.dat aegis-site.dat"',
      '',
      'die() { echo "' + progName + ': $*" >&2; exit 1; }',
      '',
      'case "$base" in https://*|http://127.0.0.1:*) ;; *) die "AEGIS_BASE должен начинаться с https://" ;; esac',
      '[ -d "$dir" ] || mkdir -p "$dir" || die "нет доступа к каталогу $dir"',
      '',
      'if command -v curl >/dev/null 2>&1; then',
      '    get() { curl -fsS --connect-timeout 20 --max-time 300 --retry 2 --retry-delay 5 -o "$2" "$1"; }',
      'elif command -v uclient-fetch >/dev/null 2>&1; then',
      '    get() { uclient-fetch -q -T 30 -O "$2" "$1"; }',
      'elif command -v wget >/dev/null 2>&1; then',
      '    get() { wget -q -T 30 -O "$2" "$1"; }',
      'else',
      '    die "не найден curl, uclient-fetch или wget"',
      'fi',
      '',
      'if command -v sha256sum >/dev/null 2>&1; then',
      '    sha() { sha256sum "$1" | cut -d" " -f1; }',
      'elif command -v shasum >/dev/null 2>&1; then',
      '    sha() { shasum -a 256 "$1" | cut -d" " -f1; }',
      'elif command -v openssl >/dev/null 2>&1; then',
      '    sha() { openssl dgst -sha256 "$1" | awk \'{print $NF}\'; }',
      'else',
      '    die "не найден sha256sum (установите: opkg install coreutils-sha256sum)"',
      'fi',
      '',
      'mark="$dir/.aegis-restart-pending"',
      'tmp=$(mktemp -d "$dir/.aegis-update.XXXXXX" 2>/dev/null) || {',
      '    tmp="$dir/.aegis-update.$$"',
      '    mkdir -p "$tmp" || die "не создать временный каталог в $dir"',
      '}',
      'trap \'rm -rf "$tmp"\' EXIT',
      'trap \'exit 129\' HUP',
      'trap \'exit 130\' INT',
      'trap \'exit 143\' TERM',
      '',
      'todo=""',
      'for f in $files; do',
      '    get "$base/$f.sha256" "$tmp/$f.sha256" || die "$f.sha256 не скачался — файлы не тронуты"',
      '    want=$(cut -d" " -f1 "$tmp/$f.sha256" | tr -d "\\r\\n ")',
      '    case "$want" in',
      '        *[!0-9a-f]*|"") die "$f.sha256: некорректный хеш — файлы не тронуты" ;;',
      '    esac',
      '    [ "${#want}" -eq 64 ] || die "$f.sha256: длина хеша не 64 символа — файлы не тронуты"',
      '    if [ -f "$dir/$f" ] && [ "$(sha "$dir/$f")" = "$want" ]; then',
      '        continue',
      '    fi',
      '    get "$base/$f" "$tmp/$f" || die "$f не скачался — файлы не тронуты"',
      '    [ -s "$tmp/$f" ] || die "$f пустой — файлы не тронуты"',
      '    [ "$(sha "$tmp/$f")" = "$want" ] || die "$f: SHA-256 не совпал — файлы не тронуты"',
      '    chmod 644 "$tmp/$f"',
      '    todo="$todo $f"',
      'done',
      '',
      'if [ -z "$todo" ]; then',
      '    if [ -f "$mark" ]; then',
      '        echo "' + progName + ': файлы актуальны, повторяю перезапуск сервиса" >&2',
      '    else',
      '        echo "' + progName + ': списки уже актуальны" >&2',
      '        exit 0',
      '    fi',
      'else',
      '    mkdir -p "$tmp/bak" || die "не создать каталог резервной копии"',
      '    for f in $todo; do',
      '        [ -f "$dir/$f" ] && cp -p "$dir/$f" "$tmp/bak/$f"',
      '    done',
      '    : > "$mark" || die "не создать отметку $mark"',
      '    for f in $todo; do',
      '        mv -f "$tmp/$f" "$dir/$f" || die "не удалось обновить $f"',
      '    done',
      '    if command -v xray >/dev/null 2>&1 && [ -f /etc/xray/config.json ]; then',
      '        if ! XRAY_LOCATION_ASSET="$dir" xray run -test -c /etc/xray/config.json >/dev/null 2>&1; then',
      '            for f in $todo; do',
      '                if [ -f "$tmp/bak/$f" ]; then',
      '                    mv -f "$tmp/bak/$f" "$dir/$f"',
      '                else',
      '                    rm -f "$dir/$f"',
      '                fi',
      '            done',
      '            rm -f "$mark"',
      '            die "xray run -test вернул ошибку — прежние файлы восстановлены"',
      '        fi',
      '    fi',
      '    echo "' + progName + ': обновлены$todo" >&2',
      'fi',
      '',
    ], reloadLines, ['']).join('\n');
  }

  function normalizeOpenWrtXrayMode(inboundMode) {
    const m = String(inboundMode || '').trim().toLowerCase();
    if (m === 'hybrid' || m === 'socks') return m;
    return 'tproxy';
  }

  function buildOpenWrtXrayFiles(opts = {}) {
    const nodes = Array.isArray(opts.nodes) ? opts.nodes : [];
    const subs = Array.isArray(opts.subs) ? opts.subs : [];
    const lists = Array.isArray(opts.lists) ? opts.lists : [];
    const act = opts.act === 'block' ? 'block' : 'direct';
    const dom = opts.dom !== false;
    const ip = opts.ip !== false;
    const dns = opts.dns || 'cf';
    const dnsProviders = opts.dnsProviders || DEFAULT_DNS_PROVIDERS;
    const ruDns = normalizeRuDns(opts.ruDns);
    const inlineData = opts.inlineData || null;
    const inboundMode = normalizeOpenWrtXrayMode(opts.inboundMode);
    const socksPort = Number.isInteger(opts.socksPort) && opts.socksPort > 0 ? opts.socksPort : 10808;
    const httpPort = Number.isInteger(opts.httpPort) && opts.httpPort > 0 ? opts.httpPort : 10809;
    const pubBase = normalizePubBase(opts.pubBase);

    const explicitMark = opts.mark !== undefined ? opts.mark : (opts.routingMark !== undefined ? opts.routingMark : opts.entwareMark);
    const defaultMark = inboundMode === 'socks' ? 0 : 255;
    const mark = explicitMark !== undefined
      ? (Number.isInteger(explicitMark) && explicitMark > 0 ? explicitMark : 0)
      : defaultMark;

    const warnings = [];
    const errors = [];
    let suggestCore = null;
    const validNodes = [];
    const rawOutbounds = [];

    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const probe = toXrayOutbound(node, 'proxy', { mark });
      if (probe.ok) {
        validNodes.push(node);
        rawOutbounds.push(probe.outbound);
        for (let w = 0; w < probe.warnings.length; w++) warnings.push(probe.warnings[w]);
      } else {
        errors.push(probe.error);
        if (probe.suggestCore && !suggestCore) suggestCore = probe.suggestCore;
      }
    }

    if (subs.length > 0) {
      errors.push('Xray на OpenWrt не загружает ссылки подписок (https://) напрямую — вставьте отдельные ключи или переключитесь на mihomo.');
      if (!suggestCore) suggestCore = 'mihomo';
    }

    if (validNodes.length === 0) {
      if (!errors.length) {
        errors.push('Вставьте хотя бы один совместимый ключ VPN (VLESS, VMess, Trojan, Shadowsocks, SOCKS5 или HTTP) для сборки /etc/xray/config.json.');
      }
      return {
        ok: false,
        files: [],
        byName: Object.create(null),
        config: null,
        inboundMode,
        validNodes: [],
        warnings,
        errors,
        suggestCore,
      };
    }

    const multi = validNodes.length > 1;
    const proxyOutbounds = rawOutbounds.map((ob, idx) => Object.assign({}, ob, {
      tag: multi ? 'proxy-' + (idx + 1) : 'proxy',
    }));
    const directOutbound = mark > 0
      ? { tag: 'direct', protocol: 'freedom', streamSettings: { sockopt: { mark } } }
      : { tag: 'direct', protocol: 'freedom' };
    const proxyRef = multi ? { balancerTag: 'proxy-pool' } : { outboundTag: 'proxy' };
    const { domainValues, ipValues } = resolveXrayRuleLists(lists, dom, ip, inlineData);
    const listOutbound = act === 'direct' ? 'direct' : 'block';

    const config = {
      log: { loglevel: 'warning' },
    };

    if (dns !== 'off') {
      const dnsObj = buildXrayDnsObject(dns, dnsProviders, ruDns, act, dom, lists, inlineData);
      if (dnsObj) config.dns = dnsObj;
    }

    if (multi) {
      config.observatory = {
        subjectSelector: ['proxy-'],
        probeUrl: 'https://www.gstatic.com/generate_204',
        probeInterval: '30s',
        enableConcurrency: true,
      };
    }

    if (inboundMode === 'hybrid') {
      config.inbounds = [
        {
          tag: 'redirect',
          port: 1181,
          protocol: 'tunnel',
          settings: { allowedNetwork: 'tcp', followRedirect: true },
          sniffing: { enabled: true, routeOnly: true, destOverride: ['http', 'tls'] },
        },
        {
          tag: 'tproxy',
          port: 1181,
          protocol: 'tunnel',
          settings: { allowedNetwork: 'udp', followRedirect: true },
          streamSettings: { sockopt: { tproxy: 'tproxy' } },
          sniffing: { enabled: true, routeOnly: true, destOverride: ['quic'] },
        },
      ];
    } else if (inboundMode === 'socks') {
      config.inbounds = [
        {
          tag: 'socks-in',
          listen: '0.0.0.0',
          port: socksPort,
          protocol: 'socks',
          settings: { auth: 'noauth', udp: true },
          sniffing: { enabled: true, routeOnly: true, destOverride: ['http', 'tls', 'quic'] },
        },
        {
          tag: 'http-in',
          listen: '0.0.0.0',
          port: httpPort,
          protocol: 'http',
          sniffing: { enabled: true, routeOnly: true, destOverride: ['http', 'tls', 'quic'] },
        },
      ];
    } else {
      config.inbounds = [
        {
          tag: 'tproxy',
          port: 1181,
          protocol: 'tunnel',
          settings: { allowedNetwork: 'tcp,udp', followRedirect: true },
          streamSettings: { sockopt: { tproxy: 'tproxy' } },
          sniffing: { enabled: true, routeOnly: true, destOverride: ['http', 'tls', 'quic'] },
        },
      ];
    }

    config.outbounds = proxyOutbounds.concat([
      directOutbound,
      { tag: 'block', protocol: 'blackhole', settings: { response: { type: 'none' } } },
    ]);

    const needsDomesticDnsDirect = Boolean(
      resolveDnsProvider(dns, dnsProviders) && act === 'direct' && dom && domainValues.length && ruDns[0],
    );
    const rules = [
      { type: 'field', ip: LAN_CIDRS.slice(), outboundTag: 'direct' },
    ];
    if (needsDomesticDnsDirect) {
      rules.push({ type: 'field', ip: [ruDns[0]], outboundTag: 'direct' });
    }
    if (domainValues.length) {
      rules.push({ type: 'field', domain: domainValues, outboundTag: listOutbound });
    }
    if (ipValues.length) {
      rules.push({ type: 'field', ip: ipValues, outboundTag: listOutbound });
    }
    if (inboundMode === 'tproxy') {
      rules.push(Object.assign({ type: 'field', inboundTag: ['tproxy'] }, proxyRef));
    } else if (inboundMode === 'hybrid') {
      rules.push(Object.assign({ type: 'field', inboundTag: ['redirect', 'tproxy'] }, proxyRef));
    } else {
      rules.push(Object.assign({ type: 'field', network: 'tcp,udp' }, proxyRef));
    }

    config.routing = { domainStrategy: 'IPIfNonMatch' };
    if (multi) {
      config.routing.balancers = [{
        tag: 'proxy-pool',
        selector: ['proxy-'],
        strategy: { type: 'leastPing' },
      }];
    }
    config.routing.rules = rules;

    const files = [];
    const byName = Object.create(null);
    function addFile(filename, path, content, mime, label) {
      files.push({ filename, path, content, mime, label });
      byName[filename] = content;
    }

    addFile(
      'config.json',
      '/etc/xray/config.json',
      JSON.stringify(config, null, 2) + '\n',
      'application/json;charset=utf-8',
      'Конфиг Xray',
    );
    if (!inlineData) {
      addFile(
        'aegis-openwrt-update.sh',
        '/usr/bin/aegis-openwrt-update.sh',
        buildOpenWrtUpdaterScript(pubBase, 'openwrt-xray'),
        'text/x-shellscript;charset=utf-8',
        'Автообновление .dat',
      );
    }

    return {
      ok: true,
      files,
      byName,
      config,
      inboundMode,
      validNodes,
      warnings,
      errors,
      suggestCore,
    };
  }

  // ── 6c. v2rayA RoutingA Rules Builder ────────────────────────────────────

  function formatRoutingACidr(rawIp) {
    const s = String(rawIp || '').trim();
    if (!s) return '';
    if (s.includes('/')) return s;
    if (isValidIPv4(s)) return s + '/32';
    if (isValidIPv6(s)) return s + '/128';
    return s;
  }

  function formatRoutingADomain(rawDom) {
    const s = String(rawDom || '').trim();
    if (!s) return '';
    if (/^full:/i.test(s)) return 'full: ' + s.slice(5).trim();
    if (/^regexp:/i.test(s)) return 'regexp: ' + s.slice(7).trim();
    if (/^keyword:/i.test(s)) return 'contains: ' + s.slice(8).trim();
    if (/^contains:/i.test(s)) return 'contains: ' + s.slice(9).trim();
    if (/^domain:/i.test(s)) return 'domain: ' + s.slice(7).trim().replace(/^\+\./, '');
    return 'domain: ' + s.replace(/^\+\./, '');
  }

  function buildV2rayARules(opts = {}) {
    const lists = Array.isArray(opts.lists) ? opts.lists.filter(Boolean) : [];
    const act = opts.act === 'block' ? 'block' : 'direct';
    const dom = opts.dom !== false;
    const ip = opts.ip !== false;
    const dns = opts.dns || 'cf';
    const ruDns = normalizeRuDns(opts.ruDns);
    const inlineData = opts.inlineData || null;
    const mode = opts.mode === 'inline'
      ? 'inline'
      : (opts.mode === 'ext' ? 'ext' : (inlineData ? 'inline' : 'ext'));
    const pubBase = normalizePubBase(opts.pubBase);
    const serviceKind = opts.serviceKind
      || (opts.platform === 'linux' ? 'v2raya-linux' : 'v2raya-openwrt');
    const isLinux = String(serviceKind).toLowerCase() === 'v2raya-linux';

    const warnings = [];
    const lines = [
      '# Aegis RoutingA (' + (lists.length ? lists.join(', ') : 'custom') + ' · ' + act + ') — https://github.com/anten-ka/aegis',
      'default: proxy',
      'ip(' + LAN_CIDRS_V4.map((c) => '"' + c + '"').join(', ') + ') -> direct',
      'ip(' + LAN_CIDRS_V6.concat(['::1/128']).map((c) => '"' + c + '"').join(', ') + ') -> direct',
    ];

    if (act === 'direct' && dns !== 'off') {
      const dnsCidrs = ruDns.map(formatRoutingACidr).filter(Boolean);
      if (dnsCidrs.length) {
        lines.push('ip(' + dnsCidrs.map((c) => '"' + c + '"').join(', ') + ') -> direct');
      }
    }

    const CHUNK_SIZE = 16;
    if (mode === 'inline') {
      const rawDomains = dom && inlineData && Array.isArray(inlineData.domains) ? inlineData.domains : [];
      const rawIps = ip && inlineData && Array.isArray(inlineData.ips) ? inlineData.ips : [];
      const seenDom = new Set();
      const normDomains = [];
      for (let i = 0; i < rawDomains.length; i++) {
        const entry = formatRoutingADomain(rawDomains[i]);
        if (entry && !seenDom.has(entry)) {
          seenDom.add(entry);
          normDomains.push(entry);
        }
      }
      for (let i = 0; i < normDomains.length; i += CHUNK_SIZE) {
        lines.push('domain(' + normDomains.slice(i, i + CHUNK_SIZE).join(', ') + ') -> ' + act);
      }

      const seenIp = new Set();
      const normIps = [];
      for (let i = 0; i < rawIps.length; i++) {
        const entry = formatRoutingACidr(rawIps[i]);
        if (entry && !seenIp.has(entry)) {
          seenIp.add(entry);
          normIps.push(entry);
        }
      }
      for (let i = 0; i < normIps.length; i += CHUNK_SIZE) {
        lines.push('ip(' + normIps.slice(i, i + CHUNK_SIZE).map((c) => '"' + c + '"').join(', ') + ') -> ' + act);
      }
      if (!normDomains.length && !normIps.length) {
        warnings.push('Для inline-режима RoutingA не переданы домены или IP-подсети.');
      }
    } else {
      if (dom && lists.length) {
        lines.push('domain(' + lists.map((t) => 'ext:"aegis-site.dat:' + t + '"').join(', ') + ') -> ' + act);
      }
      if (ip && lists.length) {
        lines.push('ip(' + lists.map((t) => 'ext:"aegis-ip.dat:' + t + '"').join(', ') + ') -> ' + act);
      }
      if ((!dom && !ip) || !lists.length) {
        warnings.push('Не выбраны списки или типы правил (домены/IP).');
      }
    }

    lines.push('');

    return {
      ok: true,
      filename: 'aegis-routinga.txt',
      content: lines.join('\n'),
      mime: 'text/plain;charset=utf-8',
      mode,
      updaterFilename: 'aegis-v2raya-update.sh',
      updaterPath: isLinux ? '/usr/local/bin/aegis-v2raya-update.sh' : '/usr/bin/aegis-v2raya-update.sh',
      updaterContent: buildOpenWrtUpdaterScript(pubBase, serviceKind),
      warnings,
    };
  }

  // ── 7. Standalone Xray Client Config Builder ─────────────────────────────

  function buildXrayClientConfig(opts = {}) {
    const nodes = Array.isArray(opts.nodes) ? opts.nodes : [];
    const subs = Array.isArray(opts.subs) ? opts.subs : [];
    const lists = Array.isArray(opts.lists) ? opts.lists : [];
    const act = opts.act === 'block' ? 'block' : 'direct';
    const dom = opts.dom !== false;
    const ip = opts.ip !== false;
    const dns = opts.dns || 'cf';
    const dnsProviders = opts.dnsProviders || DEFAULT_DNS_PROVIDERS;
    const ruDns = normalizeRuDns(opts.ruDns);
    const inlineData = opts.inlineData || null;
    const socksPort = Number.isInteger(opts.socksPort) && opts.socksPort > 0 ? opts.socksPort : 10808;
    const httpPort = Number.isInteger(opts.httpPort) && opts.httpPort > 0 ? opts.httpPort : 10809;

    const warnings = [];
    const errors = [];
    let suggestCore = null;
    const validNodes = [];
    const rawOutbounds = [];

    for (let i = 0; i < nodes.length; i++) {
      const probe = toXrayOutbound(nodes[i], 'proxy');
      if (probe.ok) {
        validNodes.push(nodes[i]);
        rawOutbounds.push(probe.outbound);
        for (let w = 0; w < probe.warnings.length; w++) warnings.push(probe.warnings[w]);
      } else {
        errors.push(probe.error);
        if (probe.suggestCore && !suggestCore) suggestCore = probe.suggestCore;
      }
    }

    if (subs.length > 0) {
      errors.push('Xray не загружает ссылки подписок (https://) напрямую — вставьте отдельные ключи или используйте mihomo.');
      if (!suggestCore) suggestCore = 'mihomo';
    }

    if (validNodes.length === 0) {
      if (!errors.length) {
        errors.push('Вставьте хотя бы один совместимый ключ VPN (VLESS, VMess, Trojan, Shadowsocks, SOCKS5 или HTTP) для сборки config.json.');
      }
      return {
        ok: false,
        filename: 'config.json',
        mime: 'application/json;charset=utf-8',
        content: '',
        config: null,
        validNodes: [],
        warnings,
        errors,
        suggestCore,
      };
    }

    const multi = validNodes.length > 1;
    const proxyOutbounds = rawOutbounds.map((ob, idx) => Object.assign({}, ob, {
      tag: multi ? 'proxy-' + (idx + 1) : 'proxy',
    }));
    const proxyRef = multi ? { balancerTag: 'proxy-pool' } : { outboundTag: 'proxy' };
    const { domainValues, ipValues } = resolveXrayRuleLists(lists, dom, ip, inlineData);
    const listOutbound = act === 'direct' ? 'direct' : 'block';

    const config = {
      log: { loglevel: 'warning' },
    };

    if (dns !== 'off') {
      const dnsObj = buildXrayDnsObject(dns, dnsProviders, ruDns, act, dom, lists, inlineData);
      if (dnsObj) config.dns = dnsObj;
    }

    if (multi) {
      config.observatory = {
        subjectSelector: ['proxy-'],
        probeUrl: 'https://www.gstatic.com/generate_204',
        probeInterval: '30s',
        enableConcurrency: true,
      };
    }

    config.inbounds = [
      {
        tag: 'socks-in',
        listen: '127.0.0.1',
        port: socksPort,
        protocol: 'socks',
        settings: { auth: 'noauth', udp: true },
        sniffing: { enabled: true, destOverride: ['http', 'tls', 'quic'], routeOnly: true },
      },
      {
        tag: 'http-in',
        listen: '127.0.0.1',
        port: httpPort,
        protocol: 'http',
        sniffing: { enabled: true, destOverride: ['http', 'tls', 'quic'], routeOnly: true },
      },
    ];

    config.outbounds = proxyOutbounds.concat([
      { tag: 'direct', protocol: 'freedom' },
      { tag: 'block', protocol: 'blackhole', settings: { response: { type: 'none' } } },
    ]);

    const needsDomesticDnsDirect = Boolean(
      resolveDnsProvider(dns, dnsProviders) && act === 'direct' && dom && domainValues.length && ruDns[0],
    );
    const rules = [
      { type: 'field', ip: LAN_CIDRS.slice(), outboundTag: 'direct' },
    ];
    if (needsDomesticDnsDirect) {
      rules.push({ type: 'field', ip: [ruDns[0]], outboundTag: 'direct' });
    }
    if (domainValues.length) {
      rules.push({ type: 'field', domain: domainValues, outboundTag: listOutbound });
    }
    if (ipValues.length) {
      rules.push({ type: 'field', ip: ipValues, outboundTag: listOutbound });
    }
    rules.push(Object.assign({ type: 'field', network: 'tcp,udp' }, proxyRef));

    config.routing = { domainStrategy: 'IPIfNonMatch' };
    if (multi) {
      config.routing.balancers = [{
        tag: 'proxy-pool',
        selector: ['proxy-'],
        strategy: { type: 'leastPing' },
      }];
    }
    config.routing.rules = rules;

    return {
      ok: true,
      filename: 'config.json',
      mime: 'application/json;charset=utf-8',
      content: JSON.stringify(config, null, 2) + '\n',
      config,
      validNodes,
      warnings,
      errors,
      suggestCore,
    };
  }

  // ── 8. Mihomo Full Config Builder (client / xkeen / openwrt) ─────────────

  function buildMihomoConfig(opts = {}) {
    const flavor = opts.flavor === 'xkeen' || opts.flavor === 'openwrt' ? opts.flavor : 'client';
    const nodes = Array.isArray(opts.nodes) ? opts.nodes : [];
    const rawSubs = Array.isArray(opts.subs) ? opts.subs : [];
    const lists = Array.isArray(opts.lists) ? opts.lists.filter(Boolean) : [];
    const act = opts.act === 'block' ? 'block' : 'direct';
    const dom = opts.dom !== false;
    const ip = opts.ip !== false;
    const dns = opts.dns || 'cf';
    const dnsProviders = opts.dnsProviders || DEFAULT_DNS_PROVIDERS;
    const ruDns = normalizeRuDns(opts.ruDns);
    const entwareMark = Number.isInteger(opts.entwareMark) && opts.entwareMark > 0 ? opts.entwareMark : 0;
    const openwrtTun = Boolean(opts.openwrtTun);
    const pubBase = normalizePubBase(opts.pubBase);

    const filename = flavor === 'client' ? 'aegis-mihomo.yaml' : 'config.yaml';
    const destPath = flavor === 'xkeen'
      ? '/opt/etc/mihomo/config.yaml'
      : (flavor === 'openwrt' ? '/etc/nikki/profiles/aegis.yaml' : 'aegis-mihomo.yaml');

    const warnings = [];
    const errors = [];
    let suggestCore = null;
    const validNodes = [];
    const proxies = [];
    const usedNames = new Set();

    function uniqueProxyName(baseName, idx) {
      const candidate = (baseName && String(baseName).length > 0) ? String(baseName) : ('proxy-' + (idx + 1));
      if (!usedNames.has(candidate)) {
        usedNames.add(candidate);
        return candidate;
      }
      let suffix = 2;
      while (usedNames.has(candidate + ' (' + suffix + ')')) suffix++;
      const unique = candidate + ' (' + suffix + ')';
      usedNames.add(unique);
      return unique;
    }

    const validSubs = [];
    for (let i = 0; i < rawSubs.length; i++) {
      const s = rawSubs[i];
      if (typeof s === 'string') {
        const parsed = parseSubscriptionUrl(s);
        if (parsed.ok) validSubs.push(parsed.sub);
        else errors.push(parsed.error);
      } else if (s && typeof s === 'object' && s.url) {
        validSubs.push(s);
      }
    }

    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      if (node && node.proto === 'sub' && node.url) {
        validSubs.push(node);
        continue;
      }
      const pName = uniqueProxyName(node && node.remark, i);
      const res = toMihomoProxy(node, pName);
      if (res.ok) {
        validNodes.push(node);
        proxies.push(res.proxy);
        for (let w = 0; w < res.warnings.length; w++) warnings.push(res.warnings[w]);
      } else {
        errors.push(res.error);
        if (res.suggestCore && !suggestCore) suggestCore = res.suggestCore;
      }
    }

    if (nodes.length > 0 && validNodes.length === 0 && validSubs.length === 0) {
      return {
        ok: false,
        filename,
        path: destPath,
        mime: 'application/yaml;charset=utf-8',
        content: '',
        config: null,
        validNodes: [],
        validSubs: [],
        hasProxies: false,
        warnings,
        errors,
        suggestCore,
      };
    }

    const config = {};

    if (flavor === 'xkeen') {
      config['tproxy-port'] = 1181;
      config['redir-port'] = 1182;
      config['mixed-port'] = 7890;
      config['allow-lan'] = true;
      config['bind-address'] = '*';
      if (entwareMark > 0) config['routing-mark'] = entwareMark;
    } else if (flavor === 'openwrt') {
      config['tproxy-port'] = 7894;
      config['redir-port'] = 7892;
      config['mixed-port'] = 7890;
      config['allow-lan'] = true;
      config['bind-address'] = '*';
      if (entwareMark > 0) config['routing-mark'] = entwareMark;
      if (openwrtTun) {
        config.tun = {
          enable: true,
          stack: 'system',
          'auto-route': true,
          'auto-detect-interface': true,
          'dns-hijack': ['any:53'],
        };
      }
    } else {
      config['mixed-port'] = 7890;
      config['allow-lan'] = false;
    }

    config.mode = 'rule';
    config['log-level'] = 'warning';
    config.ipv6 = true;

    config.sniffer = {
      enable: true,
      'parse-pure-ip': true,
      sniff: {
        HTTP: { ports: [80, '8080-8880'], 'override-destination': true },
        TLS: { ports: [443, 8443] },
        QUIC: { ports: [443, 8443] },
      },
    };

    const proxyNames = proxies.map((p) => p.name);
    const hasProxies = proxyNames.length > 0 || validSubs.length > 0;
    const dnsProv = resolveDnsProvider(dns, dnsProviders);
    if (dnsProv) {
      const bootstrapDns = [ruDns[0] || '77.88.8.8'];
      const foreignBootstrap = (dnsProv.v4 && dnsProv.v4[0]) || '1.1.1.1';
      if (foreignBootstrap && !bootstrapDns.includes(foreignBootstrap)) {
        bootstrapDns.push(foreignBootstrap);
      }
      const dnsBlock = {
        enable: true,
        listen: flavor === 'client' ? '127.0.0.1:1053' : '0.0.0.0:1053',
        'enhanced-mode': 'redir-host',
        'default-nameserver': bootstrapDns.slice(),
        nameserver: [dnsProv.doh],
      };
      if (hasProxies) {
        dnsBlock['respect-rules'] = true;
        dnsBlock['proxy-server-nameserver'] = bootstrapDns.slice();
      }
      if (act === 'direct' && dom && lists.length) {
        const policy = {};
        for (let i = 0; i < lists.length; i++) {
          policy['rule-set:aegis-' + lists[i] + '-domain'] = ruDns.slice();
        }
        dnsBlock['nameserver-policy'] = policy;
      }
      config.dns = dnsBlock;
    }

    if (proxies.length) {
      config.proxies = proxies;
    }

    const providerNames = [];
    if (validSubs.length) {
      const proxyProviders = {};
      for (let i = 0; i < validSubs.length; i++) {
        const pname = 'sub-' + (i + 1);
        providerNames.push(pname);
        proxyProviders[pname] = {
          type: 'http',
          url: validSubs[i].url,
          path: './proxies/' + pname + '.yaml',
          interval: 3600,
          'health-check': {
            enable: true,
            url: 'https://www.gstatic.com/generate_204',
            interval: 300,
          },
        };
      }
      config['proxy-providers'] = proxyProviders;
    }

    const useAuto = proxyNames.length > 1 || providerNames.length > 0;
    const groups = [];

    if (useAuto) {
      const selectGroup = {
        name: 'PROXY',
        type: 'select',
        proxies: ['AUTO'].concat(proxyNames),
      };
      if (providerNames.length) selectGroup.use = providerNames.slice();
      groups.push(selectGroup);

      const autoGroup = {
        name: 'AUTO',
        type: 'url-test',
        url: 'https://www.gstatic.com/generate_204',
        interval: 300,
        tolerance: 50,
      };
      if (proxyNames.length) autoGroup.proxies = proxyNames.slice();
      if (providerNames.length) autoGroup.use = providerNames.slice();
      groups.push(autoGroup);
    } else if (proxyNames.length === 1) {
      groups.push({
        name: 'PROXY',
        type: 'select',
        proxies: [proxyNames[0]],
      });
    } else {
      warnings.push('Ключи и подписки не добавлены — вставьте хотя бы один ключ или ссылку подписки, чтобы прокси-группа PROXY работала.');
      groups.push({
        name: 'PROXY',
        type: 'select',
        proxies: ['DIRECT'],
      });
    }
    config['proxy-groups'] = groups;

    const ruleProviders = {};
    const rules = [
      'IP-CIDR,10.0.0.0/8,DIRECT,no-resolve',
      'IP-CIDR,100.64.0.0/10,DIRECT,no-resolve',
      'IP-CIDR,127.0.0.0/8,DIRECT,no-resolve',
      'IP-CIDR,169.254.0.0/16,DIRECT,no-resolve',
      'IP-CIDR,172.16.0.0/12,DIRECT,no-resolve',
      'IP-CIDR,192.168.0.0/16,DIRECT,no-resolve',
      'IP-CIDR6,fc00::/7,DIRECT,no-resolve',
      'IP-CIDR6,fe80::/10,DIRECT,no-resolve',
      'IP-CIDR6,::1/128,DIRECT,no-resolve',
    ];
    if (dnsProv && hasProxies && act === 'direct' && dom && lists.length) {
      for (let i = 0; i < ruDns.length; i++) {
        const ruIp = String(ruDns[i] || '').trim();
        if (isValidIPv4(ruIp)) rules.push('IP-CIDR,' + ruIp + '/32,DIRECT,no-resolve');
        else if (isValidIPv6(ruIp)) rules.push('IP-CIDR6,' + ruIp + '/128,DIRECT,no-resolve');
      }
    }
    const mihomoAction = act === 'direct' ? 'DIRECT' : 'REJECT';

    for (let i = 0; i < lists.length; i++) {
      const t = lists[i];
      if (dom) {
        const name = 'aegis-' + t + '-domain';
        ruleProviders[name] = {
          type: 'http',
          behavior: 'domain',
          format: 'text',
          url: pubBase + 'mihomo/' + t + '-domain.txt',
          path: './rule-set/' + name + '.txt',
          interval: 86400,
        };
        rules.push('RULE-SET,' + name + ',' + mihomoAction);
      }
      if (ip) {
        const name = 'aegis-' + t + '-ip';
        ruleProviders[name] = {
          type: 'http',
          behavior: 'ipcidr',
          format: 'text',
          url: pubBase + 'mihomo/' + t + '-ip.txt',
          path: './rule-set/' + name + '.txt',
          interval: 86400,
        };
        rules.push('RULE-SET,' + name + ',' + mihomoAction + ',no-resolve');
      }
    }
    rules.push('MATCH,PROXY');

    if (Object.keys(ruleProviders).length) {
      config['rule-providers'] = ruleProviders;
    }
    config.rules = rules;

    return {
      ok: true,
      filename,
      path: destPath,
      mime: 'application/yaml;charset=utf-8',
      content: toYaml(config),
      config,
      validNodes,
      validSubs,
      hasProxies,
      warnings,
      errors,
      suggestCore,
    };
  }

  // ── 8b. sing-box 1.14 Outbound & Full Config Builder ─────────────────────

  const SINGBOX_UTLS_FPS = new Set([
    'chrome', 'firefox', 'edge', 'safari', '360', 'qq', 'ios', 'android', 'random', 'randomized',
  ]);

  function normalizeSingBoxFingerprint(fp, warnings) {
    const clean = String(fp || '').trim().toLowerCase();
    if (!clean) return 'chrome';
    if (SINGBOX_UTLS_FPS.has(clean)) return clean;
    if (Array.isArray(warnings)) {
      warnings.push('Отпечаток uTLS «' + clean + '» не поддерживается в sing-box — заменён на chrome.');
    }
    return 'chrome';
  }

  function buildSingBoxTls(node, warnings, requireTls) {
    const isReality = node.security === 'reality';
    const isTls = node.security === 'tls' || isReality || requireTls;
    if (!isTls) return null;

    const tls = {
      enabled: true,
      server_name: node.sni || (node.ws && node.ws.host) || node.host,
    };
    if (node.insecure && !isReality) tls.insecure = true;
    if (!isReality && Array.isArray(node.alpn) && node.alpn.length) {
      tls.alpn = node.alpn.slice();
    }
    if (isReality || (node.proto !== 'hy2' && node.proto !== 'tuic' && node.fp)) {
      tls.utls = {
        enabled: true,
        fingerprint: normalizeSingBoxFingerprint(node.fp || 'chrome', warnings),
      };
    }
    if (isReality) {
      const reality = {
        enabled: true,
        public_key: node.reality && node.reality.pbk ? node.reality.pbk : '',
      };
      if (node.reality && node.reality.sid) reality.short_id = node.reality.sid;
      tls.reality = reality;
    }
    return tls;
  }

  function buildSingBoxTransport(node) {
    const net = node.net === 'raw' ? 'tcp' : (node.net || 'tcp');
    if (net === 'ws') {
      const tr = {
        type: 'ws',
        path: (node.ws && node.ws.path) || '/',
      };
      if (node.ws && node.ws.host) tr.headers = { Host: node.ws.host };
      return tr;
    }
    if (net === 'grpc') {
      return {
        type: 'grpc',
        service_name: (node.grpc && node.grpc.serviceName) || '',
      };
    }
    if (net === 'httpupgrade') {
      const tr = {
        type: 'httpupgrade',
        path: (node.httpupgrade && node.httpupgrade.path) || '/',
      };
      if (node.httpupgrade && node.httpupgrade.host) tr.host = node.httpupgrade.host;
      return tr;
    }
    if (net === 'http' || net === 'h2') {
      const tr = {
        type: 'http',
        path: (node.ws && node.ws.path) || '/',
      };
      if (node.ws && node.ws.host) tr.host = [node.ws.host];
      return tr;
    }
    return null;
  }

  function parseSingBoxHy2Ports(portsRaw) {
    const out = [];
    const parts = String(portsRaw || '').split(',');
    for (let i = 0; i < parts.length; i++) {
      const seg = parts[i].trim();
      if (!seg) continue;
      const rangeMatch = seg.match(/^(\d{1,5})[-:](\d{1,5})$/);
      if (rangeMatch) {
        const a = parsePort(rangeMatch[1]);
        const b = parsePort(rangeMatch[2]);
        if (a !== null && b !== null && a <= b) out.push(a + ':' + b);
        continue;
      }
      const single = parsePort(seg);
      if (single !== null) out.push(single + ':' + single);
    }
    return out;
  }

  function toSingBoxOutbound(node, tag = 'proxy', opts = {}) {
    if (!node || typeof node !== 'object') {
      return { ok: false, error: 'Не передан узел прокси.', suggestCore: null };
    }
    if (node.proto === 'sub') {
      return {
        ok: false,
        error: 'sing-box не загружает ссылки подписок (https://) напрямую — вставьте отдельные ключи или переключитесь на mihomo.',
        suggestCore: 'mihomo',
      };
    }
    if (XRAY_ONLY_NETS.has(node.net)) {
      return {
        ok: false,
        error: 'Транспорт «' + node.net + '» поддерживается только в Xray — переключитесь на ядро Xray.',
        suggestCore: 'xray',
      };
    }

    const warnings = [];
    const outTag = String(tag || 'proxy');
    const mark = opts && Number.isInteger(opts.mark) && opts.mark > 0 ? opts.mark : 0;

    if (node.proto === 'vless') {
      const net = node.net === 'raw' ? 'tcp' : (node.net || 'tcp');
      const hasTls = node.security === 'tls' || node.security === 'reality';
      const ob = {
        type: 'vless',
        tag: outTag,
        server: node.host,
        server_port: node.port,
        uuid: node.uuid,
      };
      if (node.flow) {
        if (net === 'tcp' && hasTls && node.flow === 'xtls-rprx-vision') {
          ob.flow = 'xtls-rprx-vision';
        } else if (net === 'tcp' && hasTls && node.flow === 'xtls-rprx-vision-udp443') {
          ob.flow = 'xtls-rprx-vision';
          warnings.push('Параметр flow «xtls-rprx-vision-udp443» заменён на «xtls-rprx-vision» для совместимости с sing-box.');
        } else {
          warnings.push('Параметр flow «' + node.flow + '» снят: в sing-box flow поддерживается только как xtls-rprx-vision поверх TCP + TLS/Reality.');
        }
      }
      const tls = buildSingBoxTls(node, warnings, false);
      if (tls) ob.tls = tls;
      const tr = buildSingBoxTransport(node);
      if (tr) ob.transport = tr;
      if (mark > 0) ob.routing_mark = mark;
      return { ok: true, outbound: ob, warnings };
    }

    if (node.proto === 'vmess') {
      const ob = {
        type: 'vmess',
        tag: outTag,
        server: node.host,
        server_port: node.port,
        uuid: node.uuid,
        security: node.cipher || 'auto',
        alter_id: Number.isInteger(node.alterId) ? node.alterId : 0,
      };
      const tls = buildSingBoxTls(node, warnings, false);
      if (tls) ob.tls = tls;
      const tr = buildSingBoxTransport(node);
      if (tr) ob.transport = tr;
      if (mark > 0) ob.routing_mark = mark;
      return { ok: true, outbound: ob, warnings };
    }

    if (node.proto === 'trojan') {
      const ob = {
        type: 'trojan',
        tag: outTag,
        server: node.host,
        server_port: node.port,
        password: node.password,
      };
      const tls = buildSingBoxTls(node, warnings, false);
      if (tls) ob.tls = tls;
      const tr = buildSingBoxTransport(node);
      if (tr) ob.transport = tr;
      if (mark > 0) ob.routing_mark = mark;
      return { ok: true, outbound: ob, warnings };
    }

    if (node.proto === 'ss') {
      const ob = {
        type: 'shadowsocks',
        tag: outTag,
        server: node.host,
        server_port: node.port,
        method: node.method,
        password: node.password,
      };
      if (mark > 0) ob.routing_mark = mark;
      return { ok: true, outbound: ob, warnings };
    }

    if (node.proto === 'hy2') {
      const ob = {
        type: 'hysteria2',
        tag: outTag,
        server: node.host,
        server_port: node.port,
        password: node.password,
      };
      if (node.hy2 && node.hy2.ports) {
        const ports = parseSingBoxHy2Ports(node.hy2.ports);
        if (ports.length) ob.server_ports = ports;
      }
      if (node.hy2 && node.hy2.obfs) {
        if (String(node.hy2.obfs).toLowerCase() === 'salamander' && node.hy2.obfsPassword) {
          ob.obfs = { type: 'salamander', password: node.hy2.obfsPassword };
        } else {
          warnings.push('Обфускация Hysteria2 «' + node.hy2.obfs + '» пропущена (в sing-box поддерживается salamander с паролем).');
        }
      }
      ob.tls = buildSingBoxTls(node, warnings, true);
      if (mark > 0) ob.routing_mark = mark;
      return { ok: true, outbound: ob, warnings };
    }

    if (node.proto === 'tuic') {
      const ob = {
        type: 'tuic',
        tag: outTag,
        server: node.host,
        server_port: node.port,
        uuid: node.uuid,
        password: node.password,
        congestion_control: (node.tuic && node.tuic.cc) || 'bbr',
        udp_relay_mode: (node.tuic && node.tuic.udpMode) || 'native',
      };
      const tls = buildSingBoxTls(node, warnings, true);
      if (!tls.alpn || !tls.alpn.length) tls.alpn = ['h3'];
      ob.tls = tls;
      if (mark > 0) ob.routing_mark = mark;
      return { ok: true, outbound: ob, warnings };
    }

    if (node.proto === 'socks5') {
      const ob = {
        type: 'socks',
        tag: outTag,
        server: node.host,
        server_port: node.port,
        version: '5',
      };
      if (node.username) ob.username = node.username;
      if (node.password) ob.password = node.password;
      if (mark > 0) ob.routing_mark = mark;
      return { ok: true, outbound: ob, warnings };
    }

    if (node.proto === 'http') {
      const ob = {
        type: 'http',
        tag: outTag,
        server: node.host,
        server_port: node.port,
      };
      if (node.username) ob.username = node.username;
      if (node.password) ob.password = node.password;
      if (node.security === 'tls') ob.tls = buildSingBoxTls(node, warnings, true);
      if (mark > 0) ob.routing_mark = mark;
      return { ok: true, outbound: ob, warnings };
    }

    return { ok: false, error: 'Неподдерживаемый протокол для sing-box: ' + node.proto, suggestCore: null };
  }

  function resolveSingBoxRemoteDnsServer(prov) {
    if (prov && Array.isArray(prov.v4) && prov.v4[0]) {
      return {
        tag: 'dns-remote',
        type: 'https',
        server: prov.v4[0],
        server_port: 443,
        path: '/dns-query',
        detour: 'proxy',
      };
    }
    if (prov && typeof prov.doh === 'string' && prov.doh.startsWith('https://')) {
      try {
        const u = new URL(prov.doh);
        const srv = {
          tag: 'dns-remote',
          type: 'https',
          server: u.hostname,
          server_port: u.port ? Number(u.port) : 443,
          path: u.pathname || '/dns-query',
          detour: 'proxy',
        };
        if (!isValidIPv4(u.hostname) && !isValidIPv6(u.hostname)) {
          srv.domain_resolver = 'dns-direct';
        }
        return srv;
      } catch (e) { /* fall back to Cloudflare IP */ }
    }
    return {
      tag: 'dns-remote',
      type: 'https',
      server: '1.1.1.1',
      server_port: 443,
      path: '/dns-query',
      detour: 'proxy',
    };
  }

  function buildSingBoxConfig(opts = {}) {
    const flavor = opts.flavor === 'openwrt' ? 'openwrt' : 'client';
    const rawMode = String(opts.inboundMode || '').trim().toLowerCase();
    const inboundMode = rawMode === 'tun' || rawMode === 'tproxy' || rawMode === 'mixed'
      ? rawMode
      : (flavor === 'openwrt' ? (opts.openwrtTun === false ? 'tproxy' : 'tun') : 'mixed');
    const nodes = Array.isArray(opts.nodes) ? opts.nodes : [];
    const subs = Array.isArray(opts.subs) ? opts.subs : [];
    const rawLists = Array.isArray(opts.lists) ? opts.lists : [];
    const act = opts.act === 'block' ? 'block' : 'direct';
    const dom = opts.dom !== false;
    const ip = opts.ip !== false;
    const dns = opts.dns || 'cf';
    const dnsProviders = opts.dnsProviders || DEFAULT_DNS_PROVIDERS;
    const ruDns = normalizeRuDns(opts.ruDns);
    const routingMark = Number.isInteger(opts.routingMark) && opts.routingMark > 0 ? opts.routingMark : 0;
    const pubBase = normalizePubBase(opts.pubBase);

    const filename = 'aegis-singbox.json';
    const destPath = flavor === 'openwrt' ? '/etc/sing-box/config.json' : filename;

    const warnings = [];
    const errors = [];
    let suggestCore = null;
    const validNodes = [];
    const rawOutbounds = [];

    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const probe = toSingBoxOutbound(node, 'proxy');
      if (probe.ok) {
        validNodes.push(node);
        rawOutbounds.push(probe.outbound);
        for (let w = 0; w < probe.warnings.length; w++) warnings.push(probe.warnings[w]);
      } else {
        errors.push(probe.error);
        if (probe.suggestCore && !suggestCore) suggestCore = probe.suggestCore;
      }
    }

    if (subs.length > 0) {
      errors.push('sing-box не загружает ссылки подписок (https://) напрямую — вставьте отдельные ключи или переключитесь на mihomo.');
      if (!suggestCore) suggestCore = 'mihomo';
    }

    if (validNodes.length === 0) {
      if (!errors.length) {
        errors.push('Вставьте хотя бы один совместимый ключ VPN (VLESS, VMess, Trojan, Shadowsocks, Hysteria2, TUIC, SOCKS5 или HTTP) для сборки aegis-singbox.json.');
      }
      return {
        ok: false,
        filename,
        path: destPath,
        mime: 'application/json;charset=utf-8',
        content: '',
        config: null,
        flavor,
        inboundMode,
        validNodes: [],
        warnings,
        errors,
        suggestCore,
      };
    }

    const uniqueLists = [];
    for (let i = 0; i < rawLists.length; i++) {
      const t = String(rawLists[i] || '').trim();
      if (t && !uniqueLists.includes(t)) uniqueLists.push(t);
    }
    const listSet = new Set(uniqueLists);
    const isRunet = uniqueLists.length === 4
      && listSet.has('yandex') && listSet.has('ru-services') && listSet.has('vk') && listSet.has('whitelist');
    const isRuCore = uniqueLists.length === 3
      && listSet.has('yandex') && listSet.has('ru-services') && listSet.has('vk');
    const slugs = isRunet ? ['runet'] : (isRuCore ? ['ru-core'] : uniqueLists);

    const ruleSets = [];
    const domainRuleSetTags = [];
    const allRuleSetTags = [];
    for (let i = 0; i < slugs.length; i++) {
      const slug = slugs[i];
      if (dom) {
        const tag = 'aegis-' + slug + '-domain';
        domainRuleSetTags.push(tag);
        allRuleSetTags.push(tag);
        ruleSets.push({
          tag,
          type: 'remote',
          format: 'binary',
          url: pubBase + 'sing-box/geosite-aegis-' + slug + '.srs',
          download_detour: 'direct',
          update_interval: '24h',
        });
      }
      if (ip) {
        const tag = 'aegis-' + slug + '-ip';
        allRuleSetTags.push(tag);
        ruleSets.push({
          tag,
          type: 'remote',
          format: 'binary',
          url: pubBase + 'sing-box/geoip-aegis-' + slug + '.srs',
          download_detour: 'direct',
          update_interval: '24h',
        });
      }
    }

    const config = {
      log: { level: 'warn', timestamp: true },
    };

    const dnsProv = resolveDnsProvider(dns, dnsProviders);
    if (dnsProv) {
      const dnsServers = [
        resolveSingBoxRemoteDnsServer(dnsProv),
        {
          tag: 'dns-direct',
          type: 'udp',
          server: ruDns[0] || '77.88.8.8',
          server_port: 53,
        },
      ];
      const dnsObj = {
        servers: dnsServers,
        final: 'dns-remote',
      };
      if (domainRuleSetTags.length) {
        if (act === 'direct') {
          dnsObj.rules = [{ rule_set: domainRuleSetTags.slice(), server: 'dns-direct' }];
        } else {
          dnsObj.rules = [{ rule_set: domainRuleSetTags.slice(), action: 'reject' }];
        }
      }
      config.dns = dnsObj;
    }

    if (inboundMode === 'tun') {
      config.inbounds = [{
        type: 'tun',
        tag: 'tun-in',
        interface_name: 'tun0',
        address: ['172.19.0.1/30', 'fdfe:dcba:9876::1/126'],
        auto_route: true,
        strict_route: true,
        stack: 'system',
      }];
    } else if (inboundMode === 'tproxy') {
      config.inbounds = [{
        type: 'tproxy',
        tag: 'tproxy-in',
        listen: '::',
        listen_port: 1181,
      }];
    } else {
      config.inbounds = [{
        type: 'mixed',
        tag: 'mixed-in',
        listen: flavor === 'openwrt' ? '0.0.0.0' : '127.0.0.1',
        listen_port: 7890,
      }];
    }

    const multi = validNodes.length > 1;
    const outbounds = [];
    if (multi) {
      const memberTags = [];
      const memberOutbounds = rawOutbounds.map((ob, idx) => {
        const tag = 'proxy-' + (idx + 1);
        memberTags.push(tag);
        return Object.assign({}, ob, { tag });
      });
      outbounds.push({
        type: 'selector',
        tag: 'proxy',
        outbounds: ['auto'].concat(memberTags),
        default: 'auto',
      });
      outbounds.push({
        type: 'urltest',
        tag: 'auto',
        outbounds: memberTags.slice(),
        url: 'https://www.gstatic.com/generate_204',
        interval: '5m',
        tolerance: 50,
      });
      for (let i = 0; i < memberOutbounds.length; i++) outbounds.push(memberOutbounds[i]);
    } else {
      outbounds.push(Object.assign({}, rawOutbounds[0], { tag: 'proxy' }));
    }
    outbounds.push({ type: 'direct', tag: 'direct' });
    config.outbounds = outbounds;

    const routeRules = [{ action: 'sniff' }];
    if (dnsProv) {
      routeRules.push({ protocol: 'dns', action: 'hijack-dns' });
    }
    routeRules.push({ ip_is_private: true, outbound: 'direct' });
    if (dnsProv && act === 'direct' && domainRuleSetTags.length) {
      const ruDnsCidrs = ruDns.map(formatRoutingACidr).filter(Boolean);
      if (ruDnsCidrs.length) {
        routeRules.push({ ip_cidr: ruDnsCidrs, outbound: 'direct' });
      }
    }
    if (allRuleSetTags.length) {
      if (act === 'direct') {
        routeRules.push({ rule_set: allRuleSetTags.slice(), outbound: 'direct' });
      } else {
        routeRules.push({ rule_set: allRuleSetTags.slice(), action: 'reject' });
      }
    }

    const route = {};
    if (flavor === 'openwrt') route.auto_detect_interface = true;
    if (routingMark > 0) route.default_mark = routingMark;
    if (dnsProv) route.default_domain_resolver = 'dns-direct';
    if (ruleSets.length) route.rule_set = ruleSets;
    route.rules = routeRules;
    route.final = 'proxy';
    config.route = route;

    return {
      ok: true,
      filename,
      path: destPath,
      mime: 'application/json;charset=utf-8',
      content: JSON.stringify(config, null, 2) + '\n',
      config,
      flavor,
      inboundMode,
      validNodes,
      warnings,
      errors,
      suggestCore,
    };
  }

  // ── 9. WireGuard / AmneziaWG Conf Merger & Skeleton + Server Routing ─────

  function normalizeAllowedIps(allowedIpsLine) {
    return String(allowedIpsLine || '').trim().replace(/^AllowedIPs\s*=\s*/i, '').trim();
  }

  function normalizeDnsList(dnsList) {
    if (Array.isArray(dnsList)) return dnsList.map((s) => String(s || '').trim()).filter(Boolean);
    if (typeof dnsList === 'string' && dnsList.trim()) {
      return dnsList.split(',').map((s) => s.trim()).filter(Boolean);
    }
    return [];
  }

  function mergeWireGuardConf(rawConf, allowedIpsLine, dnsList, isLinuxRouter) {
    const text = String(rawConf == null ? '' : rawConf);
    if (!text.trim()) {
      return {
        ok: false,
        filename: 'aegis-wg.conf',
        mime: 'text/plain;charset=utf-8',
        content: '',
        isAmneziaWG: false,
        warnings: [],
        error: 'Вставьте содержимое файла .conf или загрузите его с устройства.',
      };
    }

    const allowedVal = normalizeAllowedIps(allowedIpsLine);
    if (!allowedVal) {
      return {
        ok: false,
        filename: 'aegis-wg.conf',
        mime: 'text/plain;charset=utf-8',
        content: '',
        isAmneziaWG: false,
        warnings: [],
        error: 'Строка AllowedIPs не загружена — повторите попытку.',
      };
    }

    const dnsItems = normalizeDnsList(dnsList);
    const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

    // Split config into preamble + sections while preserving all lines and order.
    const sections = [];
    let current = { name: '', lines: [] };
    sections.push(current);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const sm = line.match(/^\s*\[\s*([A-Za-z]+)\s*\]\s*$/);
      if (sm) {
        current = { name: sm[1].toLowerCase(), lines: [line] };
        sections.push(current);
      } else {
        current.lines.push(line);
      }
    }

    const hasInterface = sections.some((s) => s.name === 'interface');
    const hasPeer = sections.some((s) => s.name === 'peer');

    if (!hasInterface) {
      return {
        ok: false,
        filename: 'aegis-wg.conf',
        mime: 'text/plain;charset=utf-8',
        content: '',
        isAmneziaWG: false,
        warnings: [],
        error: 'В конфигурации отсутствует раздел [Interface].',
      };
    }
    if (!hasPeer) {
      return {
        ok: false,
        filename: 'aegis-wg.conf',
        mime: 'text/plain;charset=utf-8',
        content: '',
        isAmneziaWG: false,
        warnings: [],
        error: 'В конфигурации отсутствует раздел [Peer].',
      };
    }

    let isAmneziaWG = false;
    let hasPostUp = false;
    const warnings = [];

    for (let si = 0; si < sections.length; si++) {
      const sec = sections[si];
      if (sec.name === 'interface') {
        let dnsReplaced = false;
        let lastKeyIdx = 0;
        for (let li = 1; li < sec.lines.length; li++) {
          const line = sec.lines[li];
          const km = line.match(/^\s*([A-Za-z][A-Za-z0-9_-]*)\s*=/);
          if (!km) continue;
          lastKeyIdx = li;
          const keyLower = km[1].toLowerCase();
          if (AWG_KEYS.has(keyLower)) isAmneziaWG = true;
          if (keyLower === 'postup') hasPostUp = true;
          if (keyLower === 'dns' && dnsItems.length) {
            if (!dnsReplaced) {
              sec.lines[li] = 'DNS = ' + dnsItems.join(', ');
              dnsReplaced = true;
            } else {
              sec.lines[li] = null;
            }
          }
        }
        sec.lines = sec.lines.filter((x) => x !== null);
        if (dnsItems.length && !dnsReplaced) {
          let insertAt = sec.lines.length;
          while (insertAt > 1 && !sec.lines[insertAt - 1].trim()) insertAt--;
          sec.lines.splice(insertAt, 0, 'DNS = ' + dnsItems.join(', '));
        }
        if (lastKeyIdx === 0) {
          warnings.push('Раздел [Interface] не содержит параметров — проверьте PrivateKey и Address.');
        }
      } else if (sec.name === 'peer') {
        let allowedReplaced = false;
        for (let li = 1; li < sec.lines.length; li++) {
          const line = sec.lines[li];
          const km = line.match(/^\s*([A-Za-z][A-Za-z0-9_-]*)\s*=/);
          if (!km) continue;
          const keyLower = km[1].toLowerCase();
          if (keyLower === 'allowedips') {
            if (!allowedReplaced) {
              sec.lines[li] = 'AllowedIPs = ' + allowedVal;
              allowedReplaced = true;
            } else {
              sec.lines[li] = null;
            }
          }
        }
        sec.lines = sec.lines.filter((x) => x !== null);
        if (!allowedReplaced) {
          let insertAt = sec.lines.length;
          while (insertAt > 1 && !sec.lines[insertAt - 1].trim()) insertAt--;
          sec.lines.splice(insertAt, 0, 'AllowedIPs = ' + allowedVal);
        }
      }
    }

    if (isLinuxRouter && !hasPostUp) {
      warnings.push('Для Linux (wg-quick) и роутеров добавьте статический маршрут к IP-адресу VPN-сервера мимо туннеля, иначе туннель не поднимется.');
    }

    const merged = sections.map((s) => s.lines.join('\n')).filter((chunk, idx) => idx > 0 || chunk.trim() !== '').join('\n').replace(/\n*$/, '\n');

    return {
      ok: true,
      filename: 'aegis-wg.conf',
      mime: 'text/plain;charset=utf-8',
      content: merged,
      isAmneziaWG,
      warnings,
      error: '',
    };
  }

  function buildWireGuardSkeleton(allowedIpsLine, dnsList, isLinuxRouter) {
    const allowedVal = normalizeAllowedIps(allowedIpsLine) || '0.0.0.0/0, ::/0';
    const dnsItems = normalizeDnsList(dnsList);
    const warnings = [];

    const lines = [
      '# Шаблон WireGuard / AmneziaWG с маршрутизацией Aegis',
      '# Замените значения в угловых скобках данными от вашего VPN-сервера.',
      '[Interface]',
      'PrivateKey = <вставьте_ваш_PrivateKey>',
      'Address = 10.0.0.2/32',
    ];
    if (dnsItems.length) {
      lines.push('DNS = ' + dnsItems.join(', '));
    }
    if (isLinuxRouter) {
      lines.push('# Для Linux wg-quick раскомментируйте и подставьте адрес сервера, шлюз и интерфейс:');
      lines.push('# PostUp = ip route add <IP_сервера>/32 via <шлюз> dev <интерфейс>');
      lines.push('# PostDown = ip route del <IP_сервера>/32');
      warnings.push('На роутере (Keenetic / OpenWrt / MikroTik) добавьте статический маршрут до VPN-сервера средствами прошивки.');
    }
    lines.push(
      '',
      '[Peer]',
      'PublicKey = <вставьте_PublicKey_сервера>',
      'Endpoint = <адрес_сервера>:<порт>',
      'AllowedIPs = ' + allowedVal,
      'PersistentKeepalive = 25',
      '',
    );

    return {
      ok: true,
      filename: 'aegis-wg-template.conf',
      mime: 'text/plain;charset=utf-8',
      content: lines.join('\n'),
      warnings,
    };
  }

  function buildServerRoutingFile(opts = {}) {
    const lists = Array.isArray(opts.lists) ? opts.lists.filter(Boolean) : [];
    const dom = opts.dom !== false;
    const ip = opts.ip !== false;
    const dns = opts.dns || 'cf';
    const dnsProviders = opts.dnsProviders || DEFAULT_DNS_PROVIDERS;
    const outboundTag = String(opts.outboundTag || 'blocked').trim() || 'blocked';

    const warnings = [];
    const config = {};

    const prov = resolveDnsProvider(dns, dnsProviders);
    if (prov) {
      config.dns = { servers: prov.v4.slice() };
    }

    const rules = [];
    if (dom && lists.length) {
      rules.push({
        type: 'field',
        domain: lists.map((t) => 'ext:aegis-site.dat:' + t),
        outboundTag,
      });
    }
    if (ip && lists.length) {
      rules.push({
        type: 'field',
        ip: lists.map((t) => 'ext:aegis-ip.dat:' + t),
        outboundTag,
      });
    }

    config.routing = {
      domainStrategy: 'IPIfNonMatch',
      rules,
    };

    if (!rules.length) {
      warnings.push('Не выбраны списки или типы правил (домены/IP).');
    }

    return {
      ok: true,
      filename: 'aegis-server-routing.json',
      mime: 'application/json;charset=utf-8',
      content: JSON.stringify(config, null, 2) + '\n',
      config,
      warnings,
    };
  }

  // ── Public API Export ────────────────────────────────────────────────────

  const AegisCfg = {
    DEFAULT_PUB_BASE,
    DEFAULT_DNS_PROVIDERS,
    DEFAULT_RU_DNS,
    LAN_CIDRS,
    extractInputs,
    parseProxyUri,
    maskSecretSummary,
    toXrayOutbound,
    toMihomoProxy,
    toSingBoxOutbound,
    toYaml,
    buildXkeenInbounds,
    buildXkeenConfigJson,
    buildXkeenFiles,
    buildOpenWrtUpdaterScript,
    buildOpenWrtXrayFiles,
    buildV2rayARules,
    buildXrayClientConfig,
    buildMihomoConfig,
    buildSingBoxConfig,
    mergeWireGuardConf,
    buildWireGuardSkeleton,
    buildServerRoutingFile,
  };

  if (typeof window !== 'undefined') window.AegisCfg = AegisCfg;
  if (typeof globalThis !== 'undefined') globalThis.AegisCfg = AegisCfg;
  if (typeof root !== 'undefined' && root && root !== globalThis) root.AegisCfg = AegisCfg;
  if (typeof module !== 'undefined' && module.exports) module.exports = AegisCfg;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
