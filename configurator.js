// Клиентский конфигуратор Aegis (configurator.js).
// Работает полностью локально в браузере и Node.js: без зависимостей, без сети и без DOM-инъекций.
'use strict';

(function initAegisCfg(root) {
  const DEFAULT_PUB_BASE = 'https://raw.githubusercontent.com/anten-ka/aegis/main/';
  // Pinned XKeen one-shot setup & OPKG bootstrap script coordinates (SHA-256 + upstream commit SHA).
  const AEGIS_XKEEN_SETUP_COMMIT = 'a4cf7555eb6fad6b9c89d2a6a2e0a826bcb01030';
  const AEGIS_XKEEN_SETUP_SHA256 = '6d1914ce1ce2fc0a79ff3639ae96466facbca5f4e7322a0afbda8eac9393ba7c';
  const AEGIS_PAGES_SETUP_URL = 'https://aegis-routing.github.io/scripts/aegis-xkeen-setup.sh';
  const AEGIS_OPKG_PS1_SHA256 = 'a4ebd11e1fc260adf2b0718ad9edd81964030a40d6b6046383a58f0906a53e70';
  const AEGIS_OPKG_PS1_PAGES_URL = 'https://aegis-routing.github.io/scripts/aegis-opkg-bootstrap.ps1';

  function getXkeenSetupPin() {
    return {
      commit: AEGIS_XKEEN_SETUP_COMMIT,
      sha256: AEGIS_XKEEN_SETUP_SHA256,
      rawUrl: 'https://raw.githubusercontent.com/anten-ka/aegis/' + AEGIS_XKEEN_SETUP_COMMIT + '/scripts/aegis-xkeen-setup.sh',
      pagesUrl: AEGIS_PAGES_SETUP_URL,
      ps1Sha256: AEGIS_OPKG_PS1_SHA256,
      ps1RawUrl: 'https://raw.githubusercontent.com/anten-ka/aegis/' + AEGIS_XKEEN_SETUP_COMMIT + '/scripts/aegis-opkg-bootstrap.ps1',
      ps1PagesUrl: AEGIS_OPKG_PS1_PAGES_URL,
    };
  }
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

  // ── Pure-JS UTF-8, Base64 encoder & synchronous FIPS 180-4 SHA-256 ───────

  function toByteArray(input) {
    if (input == null) return null;
    if (input instanceof Uint8Array) return input;
    const tag = Object.prototype.toString.call(input);
    if (tag === '[object Uint8Array]') return input;
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    if (input instanceof ArrayBuffer || tag === '[object ArrayBuffer]') {
      return new Uint8Array(input);
    }
    if (Array.isArray(input)) {
      return new Uint8Array(input);
    }
    return null;
  }

  function utf8ToBytes(str) {
    const s = typeof str === 'string' ? str : String(str == null ? '' : str);
    if (typeof TextEncoder === 'function') {
      try {
        return new TextEncoder().encode(s);
      } catch (e) { /* fall back to manual UTF-8 encoder */ }
    }
    const out = [];
    for (let i = 0; i < s.length; i++) {
      let cp = s.charCodeAt(i);
      if (cp >= 0xd800 && cp <= 0xdbff) {
        if (i + 1 < s.length) {
          const lo = s.charCodeAt(i + 1);
          if (lo >= 0xdc00 && lo <= 0xdfff) {
            cp = 0x10000 + ((cp - 0xd800) << 10) + (lo - 0xdc00);
            i++;
          } else {
            cp = 0xfffd;
          }
        } else {
          cp = 0xfffd;
        }
      } else if (cp >= 0xdc00 && cp <= 0xdfff) {
        cp = 0xfffd;
      }
      if (cp < 0x80) {
        out.push(cp);
      } else if (cp < 0x800) {
        out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
      } else if (cp < 0x10000) {
        out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else {
        out.push(
          0xf0 | (cp >> 18),
          0x80 | ((cp >> 12) & 0x3f),
          0x80 | ((cp >> 6) & 0x3f),
          0x80 | (cp & 0x3f),
        );
      }
    }
    return new Uint8Array(out);
  }

  function encodeBase64Bytes(input) {
    const bytes = toByteArray(input);
    if (!bytes) return '';
    const len = bytes.length;
    if (len === 0) return '';
    if (typeof btoa === 'function' && len <= 16384) {
      try {
        let bin = '';
        for (let i = 0; i < len; i++) bin += String.fromCharCode(bytes[i]);
        return btoa(bin);
      } catch (e) { /* fall back to pure-JS RFC 4648 encoder */ }
    }
    const parts = [];
    for (let i = 0; i < len; i += 3) {
      const b0 = bytes[i];
      const has1 = i + 1 < len;
      const has2 = i + 2 < len;
      const b1 = has1 ? bytes[i + 1] : 0;
      const b2 = has2 ? bytes[i + 2] : 0;
      const n = (b0 << 16) | (b1 << 8) | b2;
      parts.push(
        B64_ALPHA.charAt((n >> 18) & 63) +
        B64_ALPHA.charAt((n >> 12) & 63) +
        (has1 ? B64_ALPHA.charAt((n >> 6) & 63) : '=') +
        (has2 ? B64_ALPHA.charAt(n & 63) : '='),
      );
    }
    return parts.join('');
  }

  const SHA256_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];

  function sha256Hex(input) {
    let bytes;
    if (typeof input === 'string') {
      bytes = utf8ToBytes(input);
    } else {
      bytes = toByteArray(input);
      if (!bytes) bytes = utf8ToBytes(String(input == null ? '' : input));
    }
    const len = bytes.length;
    const paddedLen = (Math.floor((len + 8) / 64) + 1) * 64;
    const buf = new Uint8Array(paddedLen);
    buf.set(bytes, 0);
    buf[len] = 0x80;
    const bitLenHi = Math.floor(len / 0x20000000) >>> 0;
    const bitLenLo = (len << 3) >>> 0;
    buf[paddedLen - 8] = (bitLenHi >>> 24) & 0xff;
    buf[paddedLen - 7] = (bitLenHi >>> 16) & 0xff;
    buf[paddedLen - 6] = (bitLenHi >>> 8) & 0xff;
    buf[paddedLen - 5] = bitLenHi & 0xff;
    buf[paddedLen - 4] = (bitLenLo >>> 24) & 0xff;
    buf[paddedLen - 3] = (bitLenLo >>> 16) & 0xff;
    buf[paddedLen - 2] = (bitLenLo >>> 8) & 0xff;
    buf[paddedLen - 1] = bitLenLo & 0xff;

    let h0 = 0x6a09e667;
    let h1 = 0xbb67ae85;
    let h2 = 0x3c6ef372;
    let h3 = 0xa54ff53a;
    let h4 = 0x510e527f;
    let h5 = 0x9b05688c;
    let h6 = 0x1f83d9ab;
    let h7 = 0x5be0cd19;

    const w = new Uint32Array(64);
    for (let off = 0; off < paddedLen; off += 64) {
      for (let i = 0; i < 16; i++) {
        const j = off + i * 4;
        w[i] = ((buf[j] << 24) | (buf[j + 1] << 16) | (buf[j + 2] << 8) | buf[j + 3]) >>> 0;
      }
      for (let i = 16; i < 64; i++) {
        const w15 = w[i - 15];
        const w2 = w[i - 2];
        const s0 = (((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3)) >>> 0;
        const s1 = (((w2 >>> 17) | (w2 << 15)) ^ ((w2 >>> 19) | (w2 << 13)) ^ (w2 >>> 10)) >>> 0;
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }

      let a = h0;
      let b = h1;
      let c = h2;
      let d = h3;
      let e = h4;
      let f = h5;
      let g = h6;
      let h = h7;

      for (let i = 0; i < 64; i++) {
        const S1 = (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) >>> 0;
        const ch = ((e & f) ^ ((~e) & g)) >>> 0;
        const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
        const S0 = (((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) >>> 0;
        const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
        const temp2 = (S0 + maj) >>> 0;

        h = g;
        g = f;
        f = e;
        e = (d + temp1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (temp1 + temp2) >>> 0;
      }

      h0 = (h0 + a) >>> 0;
      h1 = (h1 + b) >>> 0;
      h2 = (h2 + c) >>> 0;
      h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0;
      h5 = (h5 + f) >>> 0;
      h6 = (h6 + g) >>> 0;
      h7 = (h7 + h) >>> 0;
    }

    const words = [h0, h1, h2, h3, h4, h5, h6, h7];
    let hex = '';
    for (let i = 0; i < 8; i++) {
      hex += (words[i] >>> 0).toString(16).padStart(8, '0');
    }
    return hex;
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

  function normalizeAct(act) {
    if (act === 'block') return 'block';
    if (act === 'proxy') return 'proxy';
    return 'direct';
  }

  function resolveCombinedRuleSlugs(lists) {
    const unique = [];
    for (let i = 0; i < lists.length; i++) {
      const t = String(lists[i] || '').trim();
      if (t && !unique.includes(t)) unique.push(t);
    }
    const set = new Set(unique);
    if (unique.length === 4 && set.has('yandex') && set.has('ru-services') && set.has('vk') && set.has('whitelist')) {
      return ['runet'];
    }
    if (unique.length === 3 && set.has('yandex') && set.has('ru-services') && set.has('vk')) {
      return ['ru-core'];
    }
    if (unique.length === 2 && set.has('geoblock') && set.has('refilter')) {
      return ['bypass'];
    }
    return unique;
  }

  function extractDohHost(prov) {
    if (!prov || typeof prov.doh !== 'string') return '';
    try {
      const h = new URL(prov.doh).hostname.replace(/^\[|\]$/g, '');
      if (h && !isValidIPv4(h) && !isValidIPv6(h)) return h;
    } catch (e) { /* ignore malformed DoH URL */ }
    return '';
  }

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
    if (act === 'proxy') {
      if (dom) {
        const doms = inlineData && Array.isArray(inlineData.domains)
          ? inlineData.domains.filter(Boolean)
          : cleanLists.map((t) => 'ext:aegis-site.dat:' + t);
        if (doms.length && Array.isArray(prov.v4) && prov.v4[0]) {
          servers.push({
            address: prov.v4[0],
            domains: doms,
            skipFallback: true,
          });
        }
      }
      for (let i = 0; i < domestic.length; i++) servers.push(domestic[i]);
      return {
        queryStrategy: 'UseIP',
        servers,
      };
    }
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
      '# aegis-xkeen-update.sh — автообновление списков Aegis (.dat для Xray и rule-set для mihomo) в XKeen (Entware)',
      '# Установка: chmod +x /opt/bin/aegis-xkeen-update.sh',
      'set -u',
      '',
      'base="${AEGIS_BASE:-' + base + '}"',
      'if [ -n "${AEGIS_OPT:-}" ]; then',
      '    dir="${1:-$AEGIS_OPT/etc/xray/dat}"',
      '    xray_bin="$AEGIS_OPT/sbin/xray"',
      '    xray_cfg_dir="$AEGIS_OPT/etc/xray/configs"',
      '    mihomo_dir="$AEGIS_OPT/etc/mihomo"',
      '    mihomo_cfg="$mihomo_dir/config.yaml"',
      '    mihomo_bin="$AEGIS_OPT/sbin/mihomo"',
      '    ca_file="$AEGIS_OPT/etc/ssl/certs/ca-certificates.crt"',
      '    yq_bin="$AEGIS_OPT/sbin/yq"',
      '    s05_xkeen="$AEGIS_OPT/etc/init.d/S05xkeen"',
      '    PATH="$PATH:$AEGIS_OPT/bin:$AEGIS_OPT/sbin"',
      'else',
      '    dir="${1:-/opt/etc/xray/dat}"',
      '    xray_bin="/opt/sbin/xray"',
      '    xray_cfg_dir="/opt/etc/xray/configs"',
      '    mihomo_dir="/opt/etc/mihomo"',
      '    mihomo_cfg="/opt/etc/mihomo/config.yaml"',
      '    mihomo_bin="/opt/sbin/mihomo"',
      '    ca_file="/opt/etc/ssl/certs/ca-certificates.crt"',
      '    yq_bin="/opt/sbin/yq"',
      '    s05_xkeen="/opt/etc/init.d/S05xkeen"',
      '    PATH="$PATH:/opt/bin:/opt/sbin"',
      'fi',
      'export PATH',
      'files="aegis-ip.dat aegis-site.dat"',
      '',
      'die() { echo "aegis-xkeen-update: $*" >&2; exit 1; }',
      '',
      'has_mihomo=0',
      '[ -s "$mihomo_cfg" ] && [ -x "$yq_bin" ] && has_mihomo=1',
      'run_xray=0',
      'if [ -n "${1:-}" ]; then',
      '    [ -d "$dir" ] || die "нет каталога $dir (проверьте установку XKeen)"',
      '    run_xray=1',
      'elif [ -d "$dir" ] && { [ "$has_mihomo" -eq 0 ] || [ -f "$dir/aegis-site.dat" ] || [ -f "$dir/aegis-ip.dat" ]; }; then',
      '    run_xray=1',
      'fi',
      '[ "$run_xray" -eq 1 ] || [ "$has_mihomo" -eq 1 ] || die "нет каталога $dir и конфига $mihomo_cfg (проверьте установку XKeen)"',
      'case "$base" in https://*|http://127.0.0.1:*) ;; *) die "AEGIS_BASE должен начинаться с https://" ;; esac',
      'command -v curl >/dev/null 2>&1 || die "не найден curl (установите: opkg install curl)"',
      '',
      'get() {',
      '    case "$1" in',
      '        https://*)',
      '            curl -fsSL --proto \'=https\' --tlsv1.2 --connect-timeout 20 --max-time 300 --retry 2 --retry-delay 10 -o "$2" "$1"',
      '            ;;',
      '        *)',
      '            curl -fsSL --connect-timeout 20 --max-time 300 --retry 2 --retry-delay 10 -o "$2" "$1"',
      '            ;;',
      '    esac',
      '}',
      '',
      'is_mihomo_active() {',
      '    [ -f "$s05_xkeen" ] && grep -E \'^[[:space:]]*name_client=\' "$s05_xkeen" 2>/dev/null | grep -q \'mihomo\'',
      '}',
      '',
      'if [ "$run_xray" -eq 1 ]; then',
      '    tmp_parent="$dir"',
      'else',
      '    tmp_parent="$mihomo_dir"',
      'fi',
      'mark="$tmp_parent/.aegis-restart-pending"',
      'tmp=""',
      'cur_tmp=""',
      'cleanup() {',
      '    [ -n "$cur_tmp" ] && rm -f "$cur_tmp"',
      '    [ -n "$tmp" ] && rm -rf "$tmp"',
      '}',
      'tmp=$(mktemp -d "$tmp_parent/.aegis-update.XXXXXX" 2>/dev/null) || {',
      '    tmp="$tmp_parent/.aegis-update.$$"',
      '    mkdir -p "$tmp" || die "не создать временный каталог в $tmp_parent"',
      '}',
      'trap cleanup EXIT',
      'trap \'exit 129\' HUP',
      'trap \'exit 130\' INT',
      'trap \'exit 143\' TERM',
      '',
      'CHANGED=0',
      'xray_changed=0',
      'had_mark=0',
      '[ -f "$mark" ] && had_mark=1',
      '',
      'if [ "$run_xray" -eq 1 ]; then',
      '    if command -v sha256sum >/dev/null 2>&1; then',
      '        sha() { sha256sum "$1" | cut -d" " -f1; }',
      '    elif command -v shasum >/dev/null 2>&1; then',
      '        sha() { shasum -a 256 "$1" | cut -d" " -f1; }',
      '    else',
      '        die "не найден sha256sum (установите: opkg install coreutils-sha256sum)"',
      '    fi',
      '',
      '    todo=""',
      '    for f in $files; do',
      '        get "$base/$f.sha256" "$tmp/$f.sha256" || die "$f.sha256 не скачался — файлы не тронуты"',
      '        want=$(tr -d "\\r\\n " < "$tmp/$f.sha256")',
      '        case "$want" in',
      '            *[!0-9a-f]*|"") die "$f.sha256: некорректный хеш — файлы не тронуты" ;;',
      '        esac',
      '        [ ${#want} -eq 64 ] || die "$f.sha256: длина хеша не 64 символа — файлы не тронуты"',
      '        if [ -f "$dir/$f" ] && [ "$(sha "$dir/$f")" = "$want" ]; then',
      '            continue',
      '        fi',
      '        get "$base/$f" "$tmp/$f" || die "$f не скачался — файлы не тронуты"',
      '        [ -s "$tmp/$f" ] || die "$f пустой — файлы не тронуты"',
      '        [ "$(sha "$tmp/$f")" = "$want" ] || die "$f: SHA-256 не совпал — файлы не тронуты"',
      '        chmod 644 "$tmp/$f"',
      '        todo="$todo $f"',
      '    done',
      '',
      '    if [ -n "$todo" ]; then',
      '        mkdir -p "$tmp/bak" || die "не создать каталог резервной копии"',
      '        for f in $todo; do',
      '            [ -f "$dir/$f" ] && cp -p "$dir/$f" "$tmp/bak/$f"',
      '        done',
      '        : > "$mark" || die "не создать отметку $mark"',
      '        for f in $todo; do',
      '            mv -f "$tmp/$f" "$dir/$f" || die "не удалось обновить $f"',
      '        done',
      '        if ! is_mihomo_active; then',
      '            _xok=1',
      '            if [ -x "$xray_bin" ]; then',
      '                XRAY_LOCATION_ASSET="$dir" "$xray_bin" run -test -confdir "$xray_cfg_dir" </dev/null >/dev/null 2>&1 || _xok=0',
      '            elif command -v xkeen >/dev/null 2>&1; then',
      '                XKEEN_FOREGROUND=1 xkeen -xtest </dev/null >/dev/null 2>&1 || _xok=0',
      '            fi',
      '            if [ "$_xok" -ne 1 ]; then',
      '                for f in $todo; do',
      '                    if [ -f "$tmp/bak/$f" ]; then',
      '                        mv -f "$tmp/bak/$f" "$dir/$f"',
      '                    else',
      '                        rm -f "$dir/$f"',
      '                    fi',
      '                done',
      '                [ "$had_mark" -eq 0 ] && rm -f "$mark"',
      '                die "проверка конфигурации Xray (xray run -test) вернула ошибку — прежние файлы восстановлены"',
      '            fi',
      '        fi',
      '        CHANGED=1',
      '        xray_changed=1',
      '        echo "aegis-xkeen-update: обновлены$todo" >&2',
      '    fi',
      'fi',
      '',
      'if [ "$has_mihomo" -eq 1 ]; then',
      '    rp_list="$tmp/mihomo-rp.tsv"',
      '    "$yq_bin" eval \'(.["rule-providers"] // {}) | to_entries | .[] | select(.value.type == "http") | ((.value.path // "") + "\\t" + (.value.url // ""))\' "$mihomo_cfg" > "$rp_list" 2>/dev/null || : > "$rp_list"',
      '    TAB=$(printf \'\\t\')',
      '    CR=$(printf \'\\r\')',
      '    mihomo_updated=""',
      '    while IFS="$TAB" read -r rp ru; do',
      '        rp="${rp%"$CR"}"',
      '        ru="${ru%"$CR"}"',
      '        [ -n "$rp" ] && [ -n "$ru" ] || continue',
      '        rel="${rp#./}"',
      '        case "$rel" in',
      '            rule-set/*)',
      '                base_name="${rel#rule-set/}"',
      '                case "$base_name" in',
      '                    ""|"."|".."|*/*|*[!A-Za-z0-9._-]*)',
      '                        echo "aegis-xkeen-update: пропуск небезопасного пути rule-provider: $rp" >&2',
      '                        continue',
      '                        ;;',
      '                esac',
      '                ;;',
      '            *)',
      '                echo "aegis-xkeen-update: пропуск небезопасного пути rule-provider: $rp" >&2',
      '                continue',
      '                ;;',
      '        esac',
      '        case "$ru" in',
      '            *[[:space:]]*)',
      '                echo "aegis-xkeen-update: пропуск некорректного URL rule-provider" >&2',
      '                continue',
      '                ;;',
      '            https://*|http://127.0.0.1:*) ;;',
      '            *)',
      '                echo "aegis-xkeen-update: пропуск небезопасного URL rule-provider: $ru" >&2',
      '                continue',
      '                ;;',
      '        esac',
      '        mkdir -p "$mihomo_dir/rule-set" || die "не создать каталог $mihomo_dir/rule-set"',
      '        dst="$mihomo_dir/$rel"',
      '        dl_tmp="$mihomo_dir/$rel.tmp.$$"',
      '        cur_tmp="$dl_tmp"',
      '        rm -f "$dl_tmp"',
      '        if ! get "$ru" "$dl_tmp"; then',
      '            rm -f "$dl_tmp"',
      '            cur_tmp=""',
      '            die "не удалось скачать rule-provider $rel"',
      '        fi',
      '        if [ ! -s "$dl_tmp" ]; then',
      '            rm -f "$dl_tmp"',
      '            cur_tmp=""',
      '            die "rule-provider $rel пустой — файл не тронут"',
      '        fi',
      '        chmod 644 "$dl_tmp"',
      '        if [ -f "$dst" ] && cmp -s "$dl_tmp" "$dst"; then',
      '            rm -f "$dl_tmp"',
      '            cur_tmp=""',
      '            continue',
      '        fi',
      '        mkdir -p "$tmp/mh_bak" || { rm -f "$dl_tmp"; cur_tmp=""; die "не создать каталог резервной копии mihomo"; }',
      '        [ -f "$dst" ] && cp -p "$dst" "$tmp/mh_bak/$base_name"',
      '        : > "$mark" || { rm -f "$dl_tmp"; cur_tmp=""; die "не создать отметку $mark"; }',
      '        mv -f "$dl_tmp" "$dst" || { rm -f "$dl_tmp"; cur_tmp=""; die "не удалось обновить $rel"; }',
      '        cur_tmp=""',
      '        CHANGED=1',
      '        mihomo_updated="$mihomo_updated $rel"',
      '    done < "$rp_list"',
      '    if [ -n "$mihomo_updated" ]; then',
      '        if is_mihomo_active; then',
      '            _mok=1',
      '            if [ -x "$mihomo_bin" ]; then',
      '                _merr="$tmp/mtest.err"',
      '                : > "$_merr"',
      '                if CLASH_HOME_DIR="$mihomo_dir" SSL_CERT_FILE="$ca_file" "$mihomo_bin" -t -d "$mihomo_dir" -f "$mihomo_cfg" </dev/null >/dev/null 2>"$_merr"; then',
      '                    _mok=1',
      '                elif grep -Eiq \'unknown flag|flag provided but not defined|usage:\' "$_merr" 2>/dev/null \\',
      '                     && CLASH_HOME_DIR="$mihomo_dir" SSL_CERT_FILE="$ca_file" "$mihomo_bin" -t </dev/null >/dev/null 2>&1; then',
      '                    _mok=1',
      '                else',
      '                    _mok=0',
      '                fi',
      '                rm -f "$_merr"',
      '            elif command -v xkeen >/dev/null 2>&1; then',
      '                XKEEN_FOREGROUND=1 xkeen -mtest </dev/null >/dev/null 2>&1 || _mok=0',
      '            fi',
      '            if [ "$_mok" -ne 1 ]; then',
      '                for rel_u in $mihomo_updated; do',
      '                    bn_u="${rel_u#rule-set/}"',
      '                    if [ -f "$tmp/mh_bak/$bn_u" ]; then',
      '                        mv -f "$tmp/mh_bak/$bn_u" "$mihomo_dir/$rel_u"',
      '                    else',
      '                        rm -f "$mihomo_dir/$rel_u"',
      '                    fi',
      '                done',
      '                [ "$had_mark" -eq 0 ] && [ "$xray_changed" -eq 0 ] && rm -f "$mark"',
      '                die "проверка конфигурации Mihomo (mihomo -t) вернула ошибку — прежние rule-set восстановлены"',
      '            fi',
      '        fi',
      '        echo "aegis-xkeen-update: обновлены mihomo$mihomo_updated" >&2',
      '    fi',
      'fi',
      '',
      'if [ "$CHANGED" -eq 0 ]; then',
      '    if [ -f "$mark" ]; then',
      '        echo "aegis-xkeen-update: файлы актуальны, повторяю перезапуск XKeen" >&2',
      '    else',
      '        echo "aegis-xkeen-update: списки уже актуальны" >&2',
      '        exit 0',
      '    fi',
      'fi',
      '',
      'if command -v xkeen >/dev/null 2>&1; then',
      '    ( trap \'\' HUP; if command -v nohup >/dev/null 2>&1; then nohup env XKEEN_FOREGROUND=1 xkeen -restart </dev/null >/dev/null 2>&1; else XKEEN_FOREGROUND=1 xkeen -restart </dev/null >/dev/null 2>&1; fi ) || die "xkeen -restart не удался — следующий запуск повторит"',
      '    rm -f "$mark"',
      'else',
      '    echo "aegis-xkeen-update: команда xkeen не найдена — перезапустите XKeen вручную" >&2',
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
    const act = normalizeAct(opts.act);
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
    const dnsProv = resolveDnsProvider(dns, dnsProviders);
    const listOutbound = act === 'direct' ? 'direct' : 'block';
    const needsDomesticDnsDirect = Boolean(
      dnsProv && act === 'direct' && dom && domainValues.length && ruDns[0],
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
    if (act === 'proxy') {
      if (ruDns.length) {
        rules.push({ type: 'field', ip: ruDns.slice(), outboundTag: 'direct' });
      }
      if (dnsProv && Array.isArray(dnsProv.v4) && dnsProv.v4.length) {
        rules.push(Object.assign({ type: 'field', ip: dnsProv.v4.slice() }, proxyRef));
      }
      if (domainValues.length) {
        rules.push(Object.assign({ type: 'field', domain: domainValues }, proxyRef));
      }
      if (ipValues.length) {
        rules.push(Object.assign({ type: 'field', ip: ipValues }, proxyRef));
      }
      rules.push({ type: 'field', inboundTag: catchAllTags, outboundTag: 'direct' });
    } else {
      if (needsDomesticDnsDirect) {
        rules.push({ type: 'field', ip: [ruDns[0]], outboundTag: 'direct' });
      }
      if (dnsProv && Array.isArray(dnsProv.v4) && dnsProv.v4.length) {
        rules.push(Object.assign({ type: 'field', ip: dnsProv.v4.slice() }, proxyRef));
      }
      if (domainValues.length) {
        rules.push({ type: 'field', domain: domainValues, outboundTag: listOutbound });
      }
      if (ipValues.length) {
        rules.push({ type: 'field', ip: ipValues, outboundTag: listOutbound });
      }
      rules.push(Object.assign({ type: 'field', inboundTag: catchAllTags }, proxyRef));
    }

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

  // ── 6a. XKeen One-Shot Bundle, Sanitizers & Command Builders ─────────────

  const ROUTER_HOSTNAME_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/;
  const ROUTER_HOST_FORBIDDEN_RE = /[\s'"`$;|&<>(){}\\\r\n]/;

  function packXkeenBundle(payloadObj, gzBytesOptional) {
    const gzBytes = gzBytesOptional != null ? toByteArray(gzBytesOptional) : null;
    const useGz = Boolean(gzBytes && gzBytes.length > 0);
    const rawBytes = useGz ? gzBytes : utf8ToBytes(JSON.stringify(payloadObj));
    const format = useGz ? 'V1+GZ' : 'V1';
    const b64 = encodeBase64Bytes(rawBytes);
    const sha = sha256Hex(b64);

    const outLines = ['#AEGIS1:---BEGIN AEGIS XKEEN ' + format + '---'];
    for (let i = 0; i < b64.length; i += 64) {
      outLines.push('#AEGIS1:' + b64.slice(i, i + 64));
    }
    outLines.push('#AEGIS1:---SHA256:' + sha + '---');
    outLines.push('#AEGIS1:---END AEGIS---');

    const text = outLines.join('\n') + '\n';
    return {
      text,
      sha256: sha,
      format,
      lines: outLines.length,
      bytes: text.length,
    };
  }

  function unpackXkeenBundle(text, gunzipFnOptional) {
    if (typeof text !== 'string' || !text.trim()) {
      return { ok: false, error: 'Пустой пакет конфигурации AEGIS.' };
    }
    const rawLines = text.split(/\r?\n/);
    let format = '';
    let declaredSha = '';
    let state = 0; // 0 = before BEGIN, 1 = reading body, 2 = after SHA256, 3 = after END
    const bodyLines = [];

    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i].trim().replace(/^#AEGIS1:/, '').trim();
      if (!line) continue;

      if (state === 0) {
        const mBegin = /^---BEGIN AEGIS XKEEN (V1|V1\+GZ)---$/.exec(line);
        if (mBegin) {
          format = mBegin[1];
          state = 1;
        }
        continue;
      }

      if (state === 1) {
        const mSha = /^---SHA256:([0-9a-fA-F]{64})---$/.exec(line);
        if (mSha) {
          declaredSha = mSha[1].toLowerCase();
          state = 2;
          continue;
        }
        if (line === '---END AEGIS---') {
          return { ok: false, error: 'В пакете AEGIS отсутствует контрольная сумма SHA-256.' };
        }
        if (!/^[A-Za-z0-9+/=]+$/.test(line)) {
          return { ok: false, error: 'Недопустимые символы в теле пакета AEGIS.' };
        }
        bodyLines.push(line);
        continue;
      }

      if (state === 2) {
        if (line === '---END AEGIS---') {
          state = 3;
          break;
        }
        return { ok: false, error: 'Ожидался маркер завершения ---END AEGIS--- после SHA-256.' };
      }
    }

    if (state !== 3 || !format || !declaredSha) {
      return { ok: false, error: 'Пакет AEGIS неполный или повреждён (нет маркеров BEGIN/SHA256/END).' };
    }
    const joinedB64 = bodyLines.join('');
    if (!joinedB64) {
      return { ok: false, error: 'Пустое тело пакета AEGIS.' };
    }

    // Verify SHA-256 strictly BEFORE decoding Base64 or parsing JSON.
    const actualSha = sha256Hex(joinedB64);
    if (actualSha !== declaredSha) {
      return { ok: false, error: 'Контрольная сумма SHA-256 пакета не совпала (пакет повреждён или изменён).' };
    }

    const decoded = decodeBase64Bytes(joinedB64);
    if (!decoded.ok) {
      return { ok: false, error: 'Ошибка декодирования Base64 в пакете AEGIS.' };
    }

    let jsonText;
    if (format === 'V1+GZ') {
      if (typeof gunzipFnOptional !== 'function') {
        return { ok: false, error: 'Для пакета V1+GZ требуется функция распаковки gzip.' };
      }
      try {
        const unzipped = gunzipFnOptional(decoded.bytes);
        if (typeof unzipped === 'string') {
          jsonText = unzipped;
        } else {
          const ub = toByteArray(unzipped);
          if (!ub) return { ok: false, error: 'Функция распаковки gzip вернула некорректные данные.' };
          jsonText = bytesToUtf8(ub);
        }
      } catch (e) {
        return { ok: false, error: 'Ошибка распаковки gzip пакета AEGIS.' };
      }
    } else {
      jsonText = bytesToUtf8(decoded.bytes);
    }

    let payload;
    try {
      payload = JSON.parse(jsonText);
    } catch (e) {
      return { ok: false, error: 'Повреждённый JSON внутри пакета AEGIS.' };
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return { ok: false, error: 'Некорректная структура JSON внутри пакета AEGIS.' };
    }
    return {
      ok: true,
      format,
      sha256: actualSha,
      payload,
    };
  }

  function normalizeRouterHost(raw) {
    if (raw == null) return { ok: true, host: '192.168.1.1' };
    const str = String(raw);
    if (/[\r\n]/.test(str)) {
      return { ok: false, host: '192.168.1.1', error: 'Некорректный адрес роутера: запрещены переносы строк.' };
    }
    const s = str.trim();
    if (!s) return { ok: true, host: '192.168.1.1' };
    if (s.length > 64 || s.startsWith('-') || ROUTER_HOST_FORBIDDEN_RE.test(s)) {
      return {
        ok: false,
        host: '192.168.1.1',
        error: 'Некорректный адрес роутера: допустимы только IPv4, IPv6 или ASCII-имя хоста (до 64 символов).',
      };
    }
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(s) || /^[^:\s/]+:\d{1,5}(?:\/.*)?$/.test(s) || s.includes('/')) {
      return {
        ok: false,
        host: '192.168.1.1',
        error: 'Укажите только IP или имя хоста без http://, пути и порта (например, 192.168.1.1).',
      };
    }
    if (s.includes(':')) {
      if (/^[0-9a-fA-F:]+$/.test(s) && isValidIPv6(s)) {
        return { ok: true, host: s };
      }
      return {
        ok: false,
        host: '192.168.1.1',
        error: 'Некорректный IPv6-адрес роутера (указывайте без квадратных скобок, например fd00::1).',
      };
    }
    if (/^\d+(?:\.\d+)*$/.test(s)) {
      if (isValidIPv4(s)) return { ok: true, host: s };
      return {
        ok: false,
        host: '192.168.1.1',
        error: 'Некорректный IPv4-адрес роутера (пример: 192.168.1.1).',
      };
    }
    if (ROUTER_HOSTNAME_RE.test(s)) {
      return { ok: true, host: s };
    }
    return {
      ok: false,
      host: '192.168.1.1',
      error: 'Некорректный адрес роутера: допустимы только IPv4, IPv6 или ASCII-имя хоста.',
    };
  }

  function normalizeRouterPort(raw) {
    if (raw == null) return { ok: true, port: 222 };
    if (typeof raw === 'number') {
      if (Number.isInteger(raw) && raw >= 1 && raw <= 65535) {
        return { ok: true, port: raw };
      }
      return {
        ok: false,
        port: 222,
        error: 'Некорректный SSH-порт роутера (укажите целое число от 1 до 65535).',
      };
    }
    const str = String(raw);
    if (/[\r\n]/.test(str)) {
      return {
        ok: false,
        port: 222,
        error: 'Некорректный SSH-порт роутера (укажите целое число от 1 до 65535).',
      };
    }
    const s = str.trim();
    if (!s) return { ok: true, port: 222 };
    if (!/^\d{1,5}$/.test(s)) {
      return {
        ok: false,
        port: 222,
        error: 'Некорректный SSH-порт роутера (укажите целое число от 1 до 65535).',
      };
    }
    const num = Number(s);
    if (!Number.isInteger(num) || num < 1 || num > 65535) {
      return {
        ok: false,
        port: 222,
        error: 'Некорректный SSH-порт роутера (укажите целое число от 1 до 65535).',
      };
    }
    return { ok: true, port: num };
  }

  function normalizeLocalSetupUrl(raw) {
    if (typeof raw !== 'string') return '';
    const s = raw.trim();
    if (!s || s.length > 256) return '';
    if (!/^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d{1,5})?(?:\/[A-Za-z0-9._~/-]*)?$/.test(s)) {
      return '';
    }
    return s;
  }

  function buildXkeenOneshot(opts = {}) {
    const core = opts.core === 'mihomo' ? 'mihomo' : 'xray';
    const hostRes = normalizeRouterHost(opts.routerHost);
    const portRes = normalizeRouterPort(opts.routerPort);
    const routerHost = hostRes.host;
    const routerPort = portRes.port;
    const scope = (opts.scope === 'all' || opts.scope === 'policy') ? opts.scope : 'device';
    const act = normalizeAct(opts.act);
    const dom = opts.dom !== false;
    const ip = opts.ip !== false;
    const lists = Array.isArray(opts.lists) ? opts.lists : [];
    const pubBase = normalizePubBase(opts.pubBase);
    const cronRaw = typeof opts.cron === 'string' ? opts.cron.trim() : '';
    const cron = /^[0-9*,\/-]+\s+[0-9*,\/-]+\s+\*\s+\*\s+\*$/.test(cronRaw)
      ? cronRaw.replace(/\s+/g, ' ')
      : '17 4 * * *';
    const offlineScriptName = 'aegis-xkeen-oneshot.sh';

    let errors;
    let warnings;
    let suggestCore;
    let validNodes;
    let validSubs;
    let hasProxies;
    let files;
    let byName;
    let inboundMode;
    let ok;
    let payload;

    if (core === 'mihomo') {
      const mihomoRes = buildMihomoConfig({
        flavor: 'xkeen',
        nodes: opts.nodes,
        subs: opts.subs,
        lists,
        act,
        dom,
        ip,
        dns: opts.dns,
        dnsProviders: opts.dnsProviders,
        ruDns: opts.ruDns,
        entwareMark: opts.entwareMark,
        pubBase,
      });
      errors = mihomoRes.errors.slice();
      warnings = mihomoRes.warnings.slice();
      suggestCore = mihomoRes.suggestCore;
      validNodes = Array.isArray(mihomoRes.validNodes) ? mihomoRes.validNodes : [];
      validSubs = Array.isArray(mihomoRes.validSubs) ? mihomoRes.validSubs : [];
      hasProxies = Boolean(mihomoRes.ok && mihomoRes.hasProxies);
      if (!hasProxies) {
        errors.push('Вставьте хотя бы один совместимый ключ VPN или ссылку подписки https:// для автоустановки XKeen (mihomo).');
      }
      if (!hostRes.ok) errors.push(hostRes.error);
      if (!portRes.ok) errors.push(portRes.error);
      inboundMode = 'hybrid';
      const updaterContent = buildXkeenUpdaterScript(pubBase);
      files = hasProxies ? [
        {
          filename: 'config.yaml',
          path: '/opt/etc/mihomo/config.yaml',
          content: mihomoRes.content,
          mime: 'application/yaml;charset=utf-8',
          label: 'Конфигурация mihomo',
        },
        {
          filename: 'aegis-xkeen-update.sh',
          path: '/opt/bin/aegis-xkeen-update.sh',
          content: updaterContent,
          mime: 'text/x-shellscript;charset=utf-8',
          label: 'Автообновление списков',
        },
      ] : [];
      byName = Object.create(null);
      for (let i = 0; i < files.length; i++) byName[files[i].filename] = files[i].content;
      ok = Boolean(mihomoRes.ok && mihomoRes.hasProxies && hostRes.ok && portRes.ok);
      if (ok) {
        const filesMap = {
          'config.yaml': mihomoRes.content,
          'aegis-xkeen-update.sh': updaterContent,
        };
        payload = {
          v: 1,
          core: 'mihomo',
          mode: 'lazy',
          scope,
          inbound: 'hybrid',
          autoUpdate: opts.autoUpdate !== false,
          autoStart: opts.autoStart !== false,
          pubBase,
          needSiteDat: false,
          needIpDat: false,
          cron,
          files: filesMap,
        };
      }
    } else {
      const res = buildXkeenFiles(opts);
      errors = res.errors.slice();
      warnings = res.warnings.slice();
      if (!hostRes.ok) errors.push(hostRes.error);
      if (!portRes.ok) errors.push(portRes.error);
      suggestCore = res.suggestCore;
      validNodes = res.validNodes;
      validSubs = [];
      hasProxies = Boolean(res.ok && Array.isArray(res.validNodes) && res.validNodes.length > 0);
      files = res.files;
      byName = res.byName;
      inboundMode = res.inboundMode;
      ok = Boolean(res.ok && hostRes.ok && portRes.ok);
      if (ok) {
        const filesMap = {};
        for (let i = 0; i < res.files.length; i++) {
          filesMap[res.files[i].filename] = res.files[i].content;
        }
        const hasInline = Boolean(opts.inlineData);
        payload = {
          v: 1,
          core: 'xray',
          mode: 'lazy',
          scope,
          inbound: res.inboundMode,
          autoUpdate: hasInline ? false : (opts.autoUpdate !== false),
          autoStart: opts.autoStart !== false,
          pubBase,
          needSiteDat: hasInline ? false : dom,
          needIpDat: hasInline ? false : ip,
          cron,
          files: filesMap,
        };
      }
    }

    if (!ok) {
      return {
        ok: false,
        core,
        errors,
        warnings,
        suggestCore,
        validNodes,
        validSubs,
        hasProxies,
        files,
        byName,
        inboundMode,
        scope,
        routerHost,
        routerPort,
        bundle: null,
        macosLinuxCmd: '',
        windowsPsCmd: '',
        routerSshCmd: '',
        guidedBootstrapCmd: '',
        guidedBundle: null,
        offlineScriptName,
        offlineMacCmd: '',
        offlineWinCmd: '',
        buildOfflineScript: () => '',
        buildLazyLauncherFile: () => null,
      };
    }

    const guidedPayload = Object.assign({}, payload, { mode: 'guided' });

    const bundle = packXkeenBundle(payload, opts.gzBytes || null);
    const guidedBundle = packXkeenBundle(guidedPayload, opts.gzBytes || null);
    const pin = getXkeenSetupPin();
    const localUrl = normalizeLocalSetupUrl(opts.localSetupUrl);
    const localPs1Url = normalizeLocalSetupUrl(opts.localPs1Url);
    const bundleBody = bundle.text.replace(/\n$/, '');

    const needRuCheck = act === 'direct' && lists.some((item) => {
      const tag = String(item || '').trim().toLowerCase();
      return tag === 'yandex' || tag === 'whitelist';
    });
    const hasBypassList = lists.some((item) => {
      const tag = String(item || '').trim().toLowerCase();
      return tag === 'geoblock' || tag === 'refilter';
    });

    // Helper lines to download setup script into a POSIX path variable (e.g. "$T/s.sh" or "$F").
    function shFetchLines(targetVar) {
      const lines = [];
      if (localUrl) {
        lines.push("U0='" + localUrl + "'");
        lines.push('curl -fsSL --max-time 30 -o ' + targetVar + ' "$U0" \\');
        lines.push('  || curl -fsSL --proto \'=https\' --tlsv1.2 --max-time 30 -o ' + targetVar + ' "$U1" \\');
      } else {
        lines.push('curl -fsSL --proto \'=https\' --tlsv1.2 --max-time 30 -o ' + targetVar + ' "$U1" \\');
      }
      lines.push('  || curl -fsSL --proto \'=https\' --tlsv1.2 --max-time 30 -o ' + targetVar + ' "$U2" \\');
      lines.push('  || { echo "Ошибка: не удалось скачать aegis-xkeen-setup.sh" >&2; exit 1; }');
      return lines;
    }

    // (a) macOS / Linux 1-paste Lazy Mode command (ControlMaster 1 password, client-side check).
    const macLines = [
      'HISTFILE=/dev/null; (',
      'set -eu',
      'umask 077',
      "H='" + routerHost + "'",
      "P='" + routerPort + "'",
      "C='" + pin.commit + "'",
      "S_SHA='" + pin.sha256 + "'",
      'U1="https://raw.githubusercontent.com/anten-ka/aegis/$C/scripts/aegis-xkeen-setup.sh"',
      "U2='" + pin.pagesUrl + "'",
      'T=$(mktemp -d /tmp/aegis-xk.XXXXXX 2>/dev/null || mktemp -d "${TMPDIR:-/tmp}/ax.XXXXXX")',
      'R="/tmp/.aegis-remote.$$"',
      'ON_ROUTER=0',
      'if [ -n "${AEGIS_FORCE_ON_ROUTER:-}" ] || { [ -x /bin/ndmc ] && [ -d /opt/etc ]; }; then',
      '  ON_ROUTER=1',
      'fi',
      'USE_CM=0',
      'if [ "$ON_ROUTER" -eq 0 ]; then',
      '  USE_CM=1',
      '  case "$(ssh -V 2>&1 || true)" in',
      '    *[Dd]ropbear*) USE_CM=0 ;;',
      '  esac',
      'fi',
      'rssh() {',
      '  if [ "$USE_CM" -eq 1 ]; then',
      '    if [ -s "$T/opw" ] && [ ! -S "$T/cm" ] && command -v setsid >/dev/null 2>&1; then',
      '      setsid ssh -p "$P" -o ControlMaster=auto -o ControlPersist=120 \\',
      '        -o ServerAliveInterval=15 -o ServerAliveCountMax=6 \\',
      '        -o "ControlPath=$T/cm" "root@$H" "$@"',
      '    else',
      '      ssh -p "$P" -o ControlMaster=auto -o ControlPersist=120 \\',
      '        -o ServerAliveInterval=15 -o ServerAliveCountMax=6 \\',
      '        -o "ControlPath=$T/cm" "root@$H" "$@"',
      '    fi',
      '  else',
      '    ssh -p "$P" "root@$H" "$@"',
      '  fi',
      '}',
      'cleanup() {',
      '  if [ "$USE_CM" -eq 1 ] && [ -S "$T/cm" ]; then',
      '    ssh -p "$P" -o ControlMaster=no -o BatchMode=yes -o "ControlPath=$T/cm" "root@$H" \\',
      '      "if [ -f \'$R/b.aegis\' ]; then : > \'$R/b.aegis\'; fi; rm -rf \'$R\'" >/dev/null 2>&1 || true',
      '    ssh -O exit -p "$P" -o "ControlPath=$T/cm" "root@$H" >/dev/null 2>&1 || true',
      '  fi',
      '  for f in "$T/b.aegis" "$T/s.sh" "$T/opw" "$T/ap.sh" "$T/h" "$T/pt"; do',
      '    if [ -f "$f" ]; then : > "$f"; fi',
      '  done',
      '  rm -rf "$T"',
      '}',
      'trap cleanup EXIT',
      "trap 'exit 129' HUP",
      "trap 'exit 130' INT",
      "trap 'exit 143' TERM",
    ].concat(
      act === 'proxy'
        ? []
        : [
          'ISP_V4=""',
          'if [ "$ON_ROUTER" -eq 0 ]; then',
          '  ISP_V4=$(curl -4 -fsS --max-time 5 https://icanhazip.com 2>/dev/null | tr -d \'\\r\\n \' || true)',
          'fi',
        ],
      [
        "cat <<'AEGIS_BUNDLE_EOF' > \"$T/b.aegis\"",
        bundleBody,
        'AEGIS_BUNDLE_EOF',
        'chmod 600 "$T/b.aegis"',
        'if [ "$ON_ROUTER" -eq 1 ] && command -v opkg >/dev/null 2>&1; then',
        '  NEED_PKGS=""',
        '  if ! command -v curl >/dev/null 2>&1 || [ ! -s /opt/etc/ssl/certs/ca-certificates.crt ]; then',
        '    NEED_PKGS="curl ca-bundle"',
        '  fi',
        '  if ! command -v sha256sum >/dev/null 2>&1 && ! command -v shasum >/dev/null 2>&1; then',
        '    NEED_PKGS="${NEED_PKGS:+$NEED_PKGS }coreutils-sha256sum"',
        '  fi',
        '  if [ -n "$NEED_PKGS" ]; then',
        '    opkg update && opkg install $NEED_PKGS',
        '  fi',
        'fi',
      ],
      shFetchLines('"$T/s.sh"'),
      [
        'if command -v sha256sum >/dev/null 2>&1; then',
        '  S_GOT=$(sha256sum "$T/s.sh" | awk \'{print $1}\')',
        'else',
        '  S_GOT=$(shasum -a 256 "$T/s.sh" | awk \'{print $1}\')',
        'fi',
        '[ "$S_GOT" = "$S_SHA" ] || { echo "Ошибка: SHA-256 скрипта не совпал" >&2; exit 1; }',
        'if [ "$ON_ROUTER" -eq 1 ]; then',
        '  echo "[INFO] Команда запущена прямо в SSH роутера — выполняю установку на роутере..."',
        '  chmod 700 "$T/s.sh"',
        '  _OR_RC=0',
        '  sh "$T/s.sh" --lazy --bundle "$T/b.aegis" || _OR_RC=$?',
        '  if [ "$_OR_RC" -eq 0 ] && [ -n "${AEGIS_DONE_MARK:-}" ]; then : > "$AEGIS_DONE_MARK" 2>/dev/null || true; fi',
        '  exit "$_OR_RC"',
        'fi',
        'sh "$T/s.sh" --pc-bootstrap-opkg --host "$H" --port "$P" --verify-auth \\',
        '  --out-opkg-pass "$T/opw" --out-host-file "$T/h" --out-port-file "$T/pt"',
        '[ -s "$T/h" ] && H=$(tr -d \'\\r\\n \' < "$T/h")',
        '[ -s "$T/pt" ] && P=$(tr -d \'\\r\\n \' < "$T/pt")',
        'if [ -s "$T/opw" ]; then',
        '  if [ "$USE_CM" -eq 1 ]; then',
        "    cat <<'AEGIS_AP_EOF' > \"$T/ap.sh\"",
        '#!/bin/sh',
        'case "${1:-}" in',
        '  *[Pp]assword*|*PASSWORD*|*[Пп]ароль*|*ПАРОЛЬ*) cat "$AEGIS_OPW_FILE"; printf \'\\n\' ;;',
        '  *) exit 1 ;;',
        'esac',
        'AEGIS_AP_EOF',
        '    chmod 700 "$T/ap.sh"',
        '    AEGIS_OPW_FILE="$T/opw"',
        '    SSH_ASKPASS="$T/ap.sh"',
        '    SSH_ASKPASS_REQUIRE=force',
        '    DISPLAY="${DISPLAY:-aegis:0}"',
        '    export AEGIS_OPW_FILE SSH_ASKPASS SSH_ASKPASS_REQUIRE DISPLAY',
        '  else',
        '    DROPBEAR_PASSWORD=$(cat "$T/opw")',
        '    export DROPBEAR_PASSWORD',
        '  fi',
        'fi',
        'rssh "umask 077; mkdir -p \'$R\' && chmod 700 \'$R\' && cat > \'$R/s.sh\' && chmod 700 \'$R/s.sh\'" < "$T/s.sh"',
        'RC=0',
        'if [ "$USE_CM" -eq 1 ]; then',
        '  rssh "umask 077; cat > \'$R/b.aegis\' && chmod 600 \'$R/b.aegis\'" < "$T/b.aegis"',
        '  S1_OUT=$(rssh "trap \': > $R/b.aegis 2>/dev/null || true; rm -f $R/b.aegis\' EXIT HUP INT TERM; rc=0; sh \'$R/s.sh\' --lazy --two-phase --stage1 --bundle \'$R/b.aegis\' || rc=\\$?; : > \'$R/b.aegis\' 2>/dev/null || true; rm -f \'$R/b.aegis\'; exit \\$rc") || RC=$?',
        'else',
        '  S1_OUT=$(rssh "rc=1; trap \': > $R/b.aegis 2>/dev/null || true; rm -f $R/b.aegis; [ \\"\\$rc\\" -eq 0 ] || rm -rf $R\' EXIT HUP INT TERM; umask 077; cat > \'$R/b.aegis\' && chmod 600 \'$R/b.aegis\'; rc=0; sh \'$R/s.sh\' --lazy --two-phase --stage1 --bundle \'$R/b.aegis\' </dev/null || rc=\\$?; : > \'$R/b.aegis\' 2>/dev/null || true; rm -f \'$R/b.aegis\'; [ \\"\\$rc\\" -eq 0 ] || rm -rf \'$R\'; exit \\$rc" < "$T/b.aegis") || RC=$?',
        'fi',
        'if [ "$RC" -eq 20 ]; then',
        '  echo "Создайте политику xkeen в веб-интерфейсе роутера, добавьте устройство и повторите."',
        '  exit 0',
        'fi',
        'if [ "$RC" -ne 0 ]; then',
        '  echo "Этап 1 завершился с ошибкой (код $RC). Изменения не применены или откатаны." >&2',
        '  exit "$RC"',
        'fi',
        'WAN_IP=$(printf \'%s\\n\' "$S1_OUT" | sed -n \'s/^__AEGIS_WAN_IP__=//p\' | tail -n 1 | tr -d \'\\r\\n \')',
        'VPN_IP=$(printf \'%s\\n\' "$S1_OUT" | sed -n \'s/^__AEGIS_VPN_IP__=//p\' | tail -n 1 | tr -d \'\\r\\n \')',
        'sleep 2',
      ],
    );
    if (act === 'proxy') {
      macLines.push('OK=1');
      if (scope !== 'policy' && hasBypassList) {
        macLines.push(
          'RU_BODY=$(curl -4 -fsSL --max-time 8 https://yandex.ru/internet 2>/dev/null || true)',
          'if [ -z "$RU_BODY" ]; then',
          '  OK=0',
          'else',
          '  RU_IP=$(printf \'%s\\n\' "$RU_BODY" | grep -oE \'"ipv4"[[:space:]]*:[[:space:]]*\\{[^}]*"value"[[:space:]]*:[[:space:]]*"[0-9]+\\.[0-9]+\\.[0-9]+\\.[0-9]+"\' | head -n 1 | grep -oE \'[0-9]+\\.[0-9]+\\.[0-9]+\\.[0-9]+\' | head -n 1 || true)',
          '  if [ -n "$RU_IP" ]; then',
          '    if [ -n "$VPN_IP" ]; then',
          '      case ",$VPN_IP," in *,"$RU_IP",*) OK=0 ;; esac',
          '    fi',
          '  else',
          '    curl -4 -fsSL --max-time 8 -o /dev/null https://ya.ru 2>/dev/null || OK=0',
          '  fi',
          'fi',
          'if [ "$OK" -eq 1 ]; then',
          '  YT_CODE=$(curl -4 -fsS -o /dev/null -w \'%{http_code}\' --max-time 8 https://www.youtube.com/generate_204 2>/dev/null || true)',
          '  case "$YT_CODE" in',
          '    2??|3??) ;;',
          '    *)',
          '      DC_CODE=$(curl -4 -sS -o /dev/null -w \'%{http_code}\' --max-time 8 https://discord.com/api/v9/experiments 2>/dev/null || true)',
          '      case "$DC_CODE" in',
          '        2??|3??|401|403) ;;',
          '        *) OK=0 ;;',
          '      esac',
          '      ;;',
          '  esac',
          'fi',
        );
      } else if (scope !== 'policy') {
        macLines.push(
          'CF=$(curl -4 -fsSL --max-time 8 https://cloudflare.com/cdn-cgi/trace 2>/dev/null || true)',
          'CF_IP=$(printf \'%s\\n\' "$CF" | awk -F= \'/^ip=/{print $2; exit}\' | tr -d \'\\r\\n \')',
          'if [ -z "$CF_IP" ]; then',
          '  OK=0',
          'elif [ -n "$VPN_IP" ]; then',
          '  case ",$VPN_IP," in *,"$CF_IP",*) OK=0 ;; esac',
          'fi',
          'if [ "$OK" -eq 1 ]; then',
          '  curl -4 -fsSL --max-time 8 -o /dev/null https://ya.ru 2>/dev/null || OK=0',
          'fi',
        );
      } else {
        macLines.push('curl -4 -fsSL --max-time 8 -o /dev/null https://ya.ru 2>/dev/null || OK=0');
      }
      macLines.push(
        'if [ "$OK" -eq 1 ]; then',
        '  if [ "$USE_CM" -eq 1 ]; then rssh "sh \'$R/s.sh\' --commit"; else rssh "rc=0; sh \'$R/s.sh\' --commit || rc=\\$?; rm -rf \'$R\'; exit \\$rc"; fi',
        '  if [ -n "${AEGIS_DONE_MARK:-}" ]; then : > "$AEGIS_DONE_MARK" 2>/dev/null || true; fi',
        '  echo "Готово! XKeen настроен (точечный обход, VPN-узел: ${VPN_IP:-OK})."',
        'else',
        '  if [ "$USE_CM" -eq 1 ]; then rssh "sh \'$R/s.sh\' --abort" || true; else rssh "sh \'$R/s.sh\' --abort; rm -rf \'$R\'" || true; fi',
        hasBypassList
          ? '  echo "Проверка с этого ПК не прошла (обход: ${YT_CODE:-?}/${DC_CODE:-?}, Рунет: ${RU_IP:-?}) — выполнен откат." >&2'
          : '  echo "Проверка с этого ПК не прошла (прямой IP: ${CF_IP:-?}, VPN-узел: ${VPN_IP:-?}) — выполнен откат." >&2',
        '  echo "Для диагностики по SSH выполните: aegis-xkeen-diag" >&2',
        '  exit 1',
        'fi',
        ')',
      );
    } else {
      macLines.push(
        'CF=$(curl -4 -fsSL --max-time 8 https://cloudflare.com/cdn-cgi/trace 2>/dev/null || true)',
        'CF_RAW=$(printf \'%s\\n\' "$CF" | awk -F= \'/^ip=/{print $2; exit}\' | tr -d \'\\r\\n \')',
        'CF_IP="$CF_RAW"',
        'CF_V6=""',
        'case "$CF_RAW" in',
        '  ""|*:*)',
        '    [ -n "$CF_RAW" ] && CF_V6="$CF_RAW"',
        '    CF_V4=$(curl -4 -fsSL --max-time 6 https://ipv4.icanhazip.com 2>/dev/null | tr -d \'\\r\\n \' || true)',
        '    case "$CF_V4" in [0-9]*.[0-9]*.[0-9]*.[0-9]*) CF_IP="$CF_V4" ;; esac',
        '    ;;',
        'esac',
        'OK=1',
        'if [ -z "$CF_IP" ]; then OK=0; fi',
      );
      if (scope !== 'policy') {
        macLines.push(
          'if [ "$OK" -eq 1 ]; then',
          '  if [ -n "$VPN_IP" ]; then',
          '    case ",$VPN_IP," in',
          '      *,"$CF_IP",*) ;;',
          '      *) if [ -n "$WAN_IP" ]; then [ "$CF_IP" != "$WAN_IP" ] || OK=0; elif [ -n "$CF_V6" ] && [ "$CF_IP" != "$ISP_V4" ]; then case ",$VPN_IP," in *,"$CF_V6",*) ;; *) OK=0 ;; esac; else OK=0; fi ;;',
          '    esac',
          '  elif [ -n "$WAN_IP" ]; then',
          '    [ "$CF_IP" != "$WAN_IP" ] || OK=0',
          '  elif [ -n "$ISP_V4" ] && [ "$CF_IP" = "$ISP_V4" ]; then',
          '    OK=0',
          '  fi',
          'fi',
        );
      }
      if (needRuCheck) {
        macLines.push(
          'if [ "$OK" -eq 1 ]; then',
          '  RU_BODY=$(curl -4 -fsSL --max-time 8 https://yandex.ru/internet 2>/dev/null || true)',
          '  if [ -z "$RU_BODY" ]; then',
          '    OK=0',
          '  else',
          '    RU_IP=$(printf \'%s\\n\' "$RU_BODY" | grep -oE \'"ipv4"[[:space:]]*:[[:space:]]*\\{[^}]*"value"[[:space:]]*:[[:space:]]*"[0-9]+\\.[0-9]+\\.[0-9]+\\.[0-9]+"\' | head -n 1 | grep -oE \'[0-9]+\\.[0-9]+\\.[0-9]+\\.[0-9]+\' | head -n 1 || true)',
          '    if [ -n "$RU_IP" ]; then',
          '      [ "$RU_IP" != "$CF_IP" ] || OK=0',
          '    else',
          '      curl -4 -fsSL --max-time 8 -o /dev/null https://ya.ru 2>/dev/null || OK=0',
          '    fi',
          '  fi',
          'fi',
        );
      }
      macLines.push(
        'if [ "$OK" -eq 1 ]; then',
        '  if [ "$USE_CM" -eq 1 ]; then rssh "sh \'$R/s.sh\' --commit"; else rssh "rc=0; sh \'$R/s.sh\' --commit || rc=\\$?; rm -rf \'$R\'; exit \\$rc"; fi',
        '  if [ -n "${AEGIS_DONE_MARK:-}" ]; then : > "$AEGIS_DONE_MARK" 2>/dev/null || true; fi',
        '  CF_SHOW="$CF_IP"',
        '  if [ -n "$CF_V6" ] && [ "$CF_V6" != "$CF_IP" ]; then CF_SHOW="$CF_IP, IPv6: $CF_V6"; fi',
        '  echo "Готово! XKeen настроен и прошёл проверку (IP через VPN: $CF_SHOW)."',
        'else',
        '  if [ "$USE_CM" -eq 1 ]; then rssh "sh \'$R/s.sh\' --abort" || true; else rssh "sh \'$R/s.sh\' --abort; rm -rf \'$R\'" || true; fi',
        '  echo "Проверка с этого ПК не прошла (было: ${ISP_V4:-?}, стало: ${CF_IP:-?}) — выполнен откат." >&2',
        '  echo "Для диагностики по SSH выполните: aegis-xkeen-diag" >&2',
        '  exit 1',
        'fi',
        ')',
      );
    }
    const macosLinuxCmd = macLines.join('\n') + '\n';

    // (b) Windows PowerShell 5.1 & 7 single-process SSH command (<3.5 KB without bundle)
    // with automatic TCP probe + pinned OPKG bootstrap fallback when port $P is closed.
    const rawBase = 'https://raw.githubusercontent.com/anten-ka/aegis/' + pin.commit + '/scripts/';
    const pagesBase = pin.pagesUrl.slice(0, pin.pagesUrl.lastIndexOf('/') + 1);
    const setupFile = pin.pagesUrl.slice(pin.pagesUrl.lastIndexOf('/') + 1);
    const ps1File = pin.ps1PagesUrl.slice(pin.ps1PagesUrl.lastIndexOf('/') + 1);
    const hasLocal = Boolean(localUrl || localPs1Url);
    const sharedLocalBase = (localUrl && localPs1Url
      && localUrl.endsWith('/' + setupFile) && localPs1Url.endsWith('/' + ps1File)
      && localUrl.slice(0, -setupFile.length) === localPs1Url.slice(0, -ps1File.length))
      ? localUrl.slice(0, -setupFile.length)
      : '';
    const dlBody = sharedLocalBase
      ? "$dl={param($d,$k,$f)foreach($u in \"$lb$f\",\"$G$f\",\"$A$f\"){$x=@();if($u[4] -eq 's'){$x='--proto','=https','--tlsv1.2'};curl.exe -fsSL @x -m30 -o $d $u;if(!$LASTEXITCODE){break};rm $d -ea 0}if((Get-FileHash $d).Hash -ne $k){throw 'SHA'}}"
      : hasLocal
        ? "$dl={param($d,$k,$f,$lu)foreach($u in $lu,\"$G$f\",\"$A$f\"){if($u){$x=@();if($u[4] -eq 's'){$x='--proto','=https','--tlsv1.2'};curl.exe -fsSL @x -m30 -o $d $u;if(!$LASTEXITCODE){break};rm $d -ea 0}}if((Get-FileHash $d).Hash -ne $k){throw 'SHA'}}"
        : "$dl={param($d,$k,$f)foreach($u in \"$G$f\",\"$A$f\"){curl.exe -fsSL --proto '=https' --tlsv1.2 -m30 -o $d $u;if(!$LASTEXITCODE){break};rm $d -ea 0}if((Get-FileHash $d).Hash -ne $k){throw 'SHA'}}";
    const psLines = [
      '&{',
      "$ErrorActionPreference='Stop'",
      "$H='" + routerHost + "';$P=" + routerPort + ";$S='" + pin.sha256 + "';$PS='" + pin.ps1Sha256 + "'",
      "$G='" + rawBase + "';$A='" + pagesBase + "'" + (sharedLocalBase ? ";$lb='" + sharedLocalBase + "'" : ''),
      '$T="$env:TEMP\\ae$(Get-Random)";$null=md $T,"$HOME\\.ssh" -ea 0;$p=$null;$hk=\'-oStrictHostKeyChecking=accept-new\';$pf="$T\\p"',
      'try{',
      '$c={(curl.exe -4 -fsL -m8 @args)-join"`n"}',
      dlBody,
      '&$dl "$T\\s" $S ' + setupFile + (!sharedLocalBase && localUrl ? " '" + localUrl + "'" : ''),
      '&$dl "$T\\b.ps1" $PS ' + ps1File + (!sharedLocalBase && localPs1Url ? " '" + localPs1Url + "'" : ''),
      'powershell -NoP -Ep Bypass -File "$T\\b.ps1" -HostName $H -Port $P -VerifyAuth -OutPassFile $pf -OutHostFile "$T\\h" -OutPortFile "$T\\pt"',
      'if($LASTEXITCODE){throw 1}',
      'if($x=gc "$T\\h" -ea 0){$H="$x".Trim()};if($x=gc "$T\\pt" -ea 0){$P=+"$x"}',
    ].concat(
      act === 'proxy' ? [] : ['$i=(&$c https://icanhazip.com).Trim()'],
      [
        "$B=@'",
        bundleBody,
        "'@",
        "$rc='umask 077;PATH=$PATH:/opt/bin:/opt/sbin;D=/tmp/.a$$;mkdir $D;trap '':>$D/b.aegis;rm -rf $D'' 0 1 2 15;r(){ while IFS= read -r l&&[ \"$l\" != $1 ];do printf \"%s\\n\" \"$l\";done>$D/$2;};r __AEGIS_END_SCRIPT__ s.sh;r __AEGIS_END_BUNDLE__ b.aegis;h(){ (sha256sum $D/s.sh||shasum -a 256 $D/s.sh)2>/dev/null;};G=$(h||({ opkg update&&opkg install coreutils-sha256sum;}</dev/null >/dev/null&&h));[ \"${G%% *}\" = '+$S+' ]||exit 1;sh $D/s.sh --lazy --wait-stdin-verdict --bundle $D/b.aegis'",
        '$e=[Text.UTF8Encoding]::new($false)',
        '$o=[Diagnostics.ProcessStartInfo]::new(\'ssh.exe\',"-T $hk -p $P root@$H `""+$rc.Replace(\'"\',\'\\"\')+"`"")',
        '$o.UseShellExecute=0;$o.RedirectStandardInput=$o.RedirectStandardOutput=1;$o.StandardOutputEncoding=$e',
        'if(Test-Path $pf){$z=$o.EnvironmentVariables;$z[\'AEGIS_AP_PW\']=$pf;$z[\'SSH_ASKPASS\']="powershell.exe -NoP -Ep Bypass -File `"$T\\a.ps1`"";$z[\'SSH_ASKPASS_REQUIRE\']=\'force\';$z[\'DISPLAY\']=\'1\'}',
        '$p=[Diagnostics.Process]::Start($o);$in=$p.StandardInput.BaseStream',
        '$w={param($x,$z)try{$in.Write($x,0,$x.Length);$in.Flush();if($z){$in.Close()}}catch [IO.IOException]{}}',
        '&$w ([IO.File]::ReadAllBytes("$T\\s"));&$w $e.GetBytes("__AEGIS_END_SCRIPT__`n"+($B -replace "`r")+"`n__AEGIS_END_BUNDLE__`n")',
        act === 'proxy' ? "$v=''" : "$v=$q=''",
        'while($null -ne ($l=$p.StandardOutput.ReadLine())){',
        'switch -r ($l){',
      ],
      act === 'proxy' ? [] : ["'^__AEGIS_WAN_IP__=(.+)'{$q=$Matches[1]}"],
      [
        "'^__AEGIS_VPN_IP__=(.+)'{$v=$Matches[1]}",
        "'^__AEGIS_STAGE1_OK__$'{",
      ],
    );
    if (act === 'proxy') {
      if (scope !== 'policy' && hasBypassList) {
        psLines.push(
          'sleep 2;$r=&$c https://yandex.ru/internet;$ok=if(!$r){0}elseif($r -match \'"ipv4"\\s*:\\s*\\{[^}]*"value"\\s*:\\s*"([\\d.]+)"\'){!$v -or $Matches[1] -notin ($v -split \',\')}else{&$c https://ya.ru}',
          "if($ok){$k={param($u)curl.exe -4 -s -o nul -w '%{http_code}' -m8 $u};$ok=((&$k https://www.youtube.com/generate_204) -match '^[23]\\d\\d$') -or ((&$k https://discord.com/api/v9/experiments) -match '^([23]\\d\\d|40[13])$')}",
        );
      } else if (scope !== 'policy') {
        psLines.push(
          "sleep 2;$ip='';if((&$c https://cloudflare.com/cdn-cgi/trace) -match '(?m)^ip=(\\S+)'){$ip=$Matches[1]}",
          "$ok=$ip -and (!$v -or $ip -notin ($v -split ',')) -and (&$c https://ya.ru)",
        );
      } else {
        psLines.push('sleep 2;$ok=[bool](&$c https://ya.ru)');
      }
      psLines.push(
        '&$w $e.GetBytes(("ABORT`n","COMMIT`n")[[bool]$ok]) 1',
        '$vip=if($v){$v}else{\'OK\'};if($ok){"Готово (обход: $vip)"}else{"Сбой (обход)"}',
        '}',
      );
    } else {
      psLines.push(
        "sleep 2;$ip=$v6='';if((&$c https://cloudflare.com/cdn-cgi/trace) -match '(?m)^ip=(\\S+)'){$ip=$Matches[1]}",
        "if($ip -notmatch '^\\d+\\.' -and (&$c https://ipv4.icanhazip.com) -match '([\\d.]+)'){$v6=$ip;$ip=$Matches[1]};$ok=$ip",
      );
      if (scope !== 'policy') {
        psLines.push(
          "if($ok){$ok=if($v -and $ip -in ($v -split ',')){1}elseif($q){$ip -ne $q}else{!$v -and $ip -ne $i}}",
        );
      }
      if (needRuCheck) {
        psLines.push(
          "if($ok){$r=&$c https://yandex.ru/internet;$ok=if(!$r){0}elseif($r -match '\"ipv4\"\\s*:\\s*\\{[^}]*\"value\"\\s*:\\s*\"([\\d.]+)\"'){$Matches[1] -ne $ip}else{&$c https://ya.ru}}",
        );
      }
      psLines.push(
        '&$w $e.GetBytes(("ABORT`n","COMMIT`n")[[bool]$ok]) 1',
        'if($ok){"Готово ($ip$(if($v6){",$v6"}))"}else{"Сбой($i->$ip)"}',
        '}',
      );
    }
    psLines.push(
      "'^__AEGIS_POLICY_MANUAL__$'{'Нужна политика xkeen';$in.Close()}",
      'default{$l}',
      '}}',
      'try{$in.Close()}catch{};$p.WaitForExit()',
      'if($p.ExitCode -notin 0,20){throw $p.ExitCode}',
      '}finally{if($p){$p.Dispose()};clc $pf -ea 0;rm -r -fo $T -ea 0}',
      '}',
    );
    const windowsPsCmd = psLines.join('\n') + '\n';

    // (c) Direct router SSH / Phone Termius 1-paste command.
    const routerSshLines = [
      'HISTFILE=/dev/null; (',
      'set -eu',
      'umask 077',
      "C='" + pin.commit + "'",
      "S_SHA='" + pin.sha256 + "'",
      'U1="https://raw.githubusercontent.com/anten-ka/aegis/$C/scripts/aegis-xkeen-setup.sh"',
      "U2='" + pin.pagesUrl + "'",
      'B="/tmp/.aegis-b.$$"',
      'F="/tmp/.aegis-s.$$.sh"',
      'cleanup() {',
      '  if [ -f "$B" ]; then : > "$B"; fi',
      '  if [ -f "$F" ]; then : > "$F"; fi',
      '  rm -f "$B" "$F"',
      '}',
      'trap cleanup EXIT',
      "trap 'exit 129' HUP",
      "trap 'exit 130' INT",
      "trap 'exit 143' TERM",
      "cat <<'AEGIS_BUNDLE_EOF' > \"$B\"",
      bundleBody,
      'AEGIS_BUNDLE_EOF',
      'chmod 600 "$B"',
      'if ! command -v curl >/dev/null 2>&1 || [ ! -s /opt/etc/ssl/certs/ca-certificates.crt ]; then',
      '  opkg update && opkg install curl ca-bundle',
      'fi',
      'command -v sha256sum >/dev/null 2>&1 || { opkg update && opkg install coreutils-sha256sum; }',
    ].concat(shFetchLines('"$F"'), [
      'chmod 700 "$F"',
      'G=$(sha256sum "$F" | awk \'{print $1}\')',
      '[ "$G" = "$S_SHA" ] || { echo "Ошибка: SHA-256 скрипта не совпал" >&2; exit 1; }',
      '_RS_RC=0',
      'sh "$F" --lazy --bundle "$B" || _RS_RC=$?',
      'if [ "$_RS_RC" -eq 0 ] && [ -n "${AEGIS_DONE_MARK:-}" ]; then : > "$AEGIS_DONE_MARK" 2>/dev/null || true; fi',
      'exit "$_RS_RC"',
      ')',
    ]);
    const routerSshCmd = routerSshLines.join('\n') + '\n';

    // (d) Guided 2-button public 0-secret SSH bootstrap command.
    const guidedLines = [
      '(',
      'set -eu',
      'umask 077',
      "C='" + pin.commit + "'",
      "S_SHA='" + pin.sha256 + "'",
      'U1="https://raw.githubusercontent.com/anten-ka/aegis/$C/scripts/aegis-xkeen-setup.sh"',
      "U2='" + pin.pagesUrl + "'",
      'F="/tmp/.aegis-s.$$.sh"',
      'cleanup() {',
      '  if [ -f "$F" ]; then : > "$F"; fi',
      '  rm -f "$F"',
      '}',
      'trap cleanup EXIT',
      "trap 'exit 129' HUP",
      "trap 'exit 130' INT",
      "trap 'exit 143' TERM",
      'if ! command -v curl >/dev/null 2>&1 || [ ! -s /opt/etc/ssl/certs/ca-certificates.crt ]; then',
      '  opkg update && opkg install curl ca-bundle',
      'fi',
      'command -v sha256sum >/dev/null 2>&1 || { opkg update && opkg install coreutils-sha256sum; }',
    ].concat(shFetchLines('"$F"'), [
      'chmod 700 "$F"',
      'G=$(sha256sum "$F" | awk \'{print $1}\')',
      '[ "$G" = "$S_SHA" ] || { echo "Ошибка: SHA-256 скрипта не совпал" >&2; exit 1; }',
      'sh "$F" --guided',
      ')',
    ]);
    const guidedBootstrapCmd = guidedLines.join('\n') + '\n';

    // (e) Offline desktop upload commands (delete local file ONLY via && after upload succeeds).
    const offlineMacCmd = [
      'HISTFILE=/dev/null; (',
      'set -eu',
      'umask 077',
      'F="$HOME/Downloads/' + offlineScriptName + '"',
      'T=$(mktemp -d /tmp/aegis-off.XXXXXX 2>/dev/null || mktemp -d "${TMPDIR:-/tmp}/ao.XXXXXX")',
      'S="$T/cm"',
      'R="/tmp/.aegis-oneshot-$$.sh"',
      "H='" + routerHost + "'",
      "P='" + routerPort + "'",
      'ON_ROUTER=0',
      'if [ -n "${AEGIS_FORCE_ON_ROUTER:-}" ] || { [ -x /bin/ndmc ] && [ -d /opt/etc ]; }; then',
      '  ON_ROUTER=1',
      'fi',
      'USE_CM=0',
      'if [ "$ON_ROUTER" -eq 0 ]; then',
      '  USE_CM=1',
      '  case "$(ssh -V 2>&1 || true)" in',
      '    *[Dd]ropbear*) USE_CM=0 ;;',
      '  esac',
      'fi',
      'cleanup() {',
      '  if [ "$USE_CM" -eq 1 ] && [ -S "$S" ]; then',
      '    ssh -o ControlMaster=no -o BatchMode=yes -p "$P" -o "ControlPath=$S" "root@$H" \\',
      '      "if [ -f \'$R\' ]; then : > \'$R\'; fi; rm -f \'$R\'" >/dev/null 2>&1 || true',
      '    ssh -O exit -p "$P" -o "ControlPath=$S" "root@$H" >/dev/null 2>&1 || true',
      '  fi',
      '  for f in "$T/opw" "$T/ap.sh" "$T/h" "$T/pt"; do',
      '    if [ -f "$f" ]; then : > "$f"; fi',
      '  done',
      '  rm -rf "$T"',
      '}',
      'trap cleanup EXIT',
      "trap 'exit 129' HUP",
      "trap 'exit 130' INT",
      "trap 'exit 143' TERM",
      '[ -f "$F" ] || { echo "Файл не найден: $F" >&2; exit 1; }',
      'if [ "$ON_ROUTER" -eq 1 ]; then',
      '  echo "[INFO] Команда запущена прямо в SSH роутера — выполняю офлайн-скрипт локально..."',
      '  sh "$F"',
      '  exit $?',
      'fi',
      'sh "$F" --pc-bootstrap-opkg --host "$H" --port "$P" --verify-auth \\',
      '  --out-opkg-pass "$T/opw" --out-host-file "$T/h" --out-port-file "$T/pt"',
      '[ -s "$T/h" ] && H=$(tr -d \'\\r\\n \' < "$T/h")',
      '[ -s "$T/pt" ] && P=$(tr -d \'\\r\\n \' < "$T/pt")',
      'if [ -s "$T/opw" ]; then',
      '  if [ "$USE_CM" -eq 1 ]; then',
      "    cat <<'AEGIS_AP_EOF' > \"$T/ap.sh\"",
      '#!/bin/sh',
      'case "${1:-}" in',
      '  *[Pp]assword*|*PASSWORD*|*[Пп]ароль*|*ПАРОЛЬ*) cat "$AEGIS_OPW_FILE"; printf \'\\n\' ;;',
      '  *) exit 1 ;;',
      'esac',
      'AEGIS_AP_EOF',
      '    chmod 700 "$T/ap.sh"',
      '    AEGIS_OPW_FILE="$T/opw"',
      '    SSH_ASKPASS="$T/ap.sh"',
      '    SSH_ASKPASS_REQUIRE=force',
      '    DISPLAY="${DISPLAY:-aegis:0}"',
      '    export AEGIS_OPW_FILE SSH_ASKPASS SSH_ASKPASS_REQUIRE DISPLAY',
      '  else',
      '    DROPBEAR_PASSWORD=$(cat "$T/opw")',
      '    export DROPBEAR_PASSWORD',
      '  fi',
      'fi',
      'if [ "$USE_CM" -eq 1 ]; then',
      '  _UP_PFX=""',
      '  [ -s "$T/opw" ] && [ ! -S "$S" ] && command -v setsid >/dev/null 2>&1 && _UP_PFX="setsid"',
      '  $_UP_PFX ssh -p "$P" -o ControlMaster=auto -o ControlPersist=120 \\',
      '    -o ServerAliveInterval=15 -o ServerAliveCountMax=6 \\',
      '    -o "ControlPath=$S" "root@$H" \\',
      '    "umask 077; cat > \'$R\' && chmod 700 \'$R\'" < "$F"',
      'else',
      '  ssh -p "$P" "root@$H" \\',
      '    "umask 077; cat > \'$R\' && chmod 700 \'$R\'" < "$F"',
      'fi \\',
      '  && { : > "$F" 2>/dev/null || true; } \\',
      '  && rm -f ~/Downloads/' + offlineScriptName,
      'if [ "$USE_CM" -eq 1 ]; then',
      '  ssh -t -p "$P" -o ServerAliveInterval=15 -o ServerAliveCountMax=6 \\',
      '    -o "ControlPath=$S" "root@$H" \\',
      '    "trap \': > $R 2>/dev/null || true; rm -f $R\' EXIT HUP INT TERM; rc=0; sh \'$R\' || rc=\\$?; : > \'$R\' 2>/dev/null || true; rm -f \'$R\'; exit \\$rc"',
      'else',
      '  ssh -t -p "$P" "root@$H" \\',
      '    "trap \': > $R 2>/dev/null || true; rm -f $R\' EXIT HUP INT TERM; rc=0; sh \'$R\' || rc=\\$?; : > \'$R\' 2>/dev/null || true; rm -f \'$R\'; exit \\$rc"',
      'fi',
      ')',
    ].join('\n') + '\n';

    const offlineWinCmd = [
      '& {',
      "$ErrorActionPreference = 'Stop'",
      'try { [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false) } catch {}',
      "$H = '" + routerHost + "'",
      '$P = ' + routerPort,
      '$F = Join-Path $env:USERPROFILE "Downloads\\' + offlineScriptName + '"',
      'if (-not (Test-Path -LiteralPath $F)) { throw "Файл не найден: $F" }',
      '$R = "/tmp/.aegis-oneshot-$PID.sh"',
      '$baseHome = if (-not [string]::IsNullOrWhiteSpace($HOME)) { $HOME } else { $env:USERPROFILE }',
      'if (-not [string]::IsNullOrWhiteSpace($baseHome)) {',
      "  $sshDir = Join-Path $baseHome '.ssh'",
      '  if (-not (Test-Path -LiteralPath $sshDir)) { [void][IO.Directory]::CreateDirectory($sshDir) }',
      '}',
      "$prevEap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'",
      'try {',
      '  $khChk = (@(& ssh.exe -p $P -o BatchMode=yes -o ConnectTimeout=3 -o NumberOfPasswordPrompts=0 -o StrictHostKeyChecking=accept-new "root@$H" true 2>&1) | ForEach-Object { [string]$_ }) -join "`n"',
      '} finally { $ErrorActionPreference = $prevEap }',
      'if ($khChk -match \'REMOTE HOST IDENTIFICATION HAS CHANGED|Host key for .* has changed\') {',
      '  $lbl = if ($P -eq 22) { $H } else { "[$H]:$P" }',
      '  [Console]::Error.WriteLine("[WARN] SSH-ключ роутера $lbl изменился (обычно после переустановки OPKG/Entware).")',
      '  if ($khChk -match \'(SHA256:\\S+)\') { [Console]::Error.WriteLine("[INFO] Новый отпечаток: $($Matches[1].TrimEnd(\'.\'))") }',
      '  $ans = Read-Host "Обновить запись $lbl в known_hosts и продолжить? [Y/n]"',
      "  $ansTrim = if ($null -eq $ans) { '' } else { $ans.Trim() }",
      '  if ($ansTrim -eq \'\' -or $ansTrim -match \'^(y|yes|д|да)$\') {',
      '    $toks = if ($P -eq 22) { @($H, "[$H]:22") } else { @("[$H]:$P") }',
      "    $prevEap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'",
      '    try {',
      '      foreach ($tok in $toks) { & ssh-keygen.exe -R $tok 2>&1 | Out-Null }',
      '    } finally { $ErrorActionPreference = $prevEap }',
      '  } else { throw "Обновление SSH-ключа отклонено: ssh-keygen -R \'$lbl\'" }',
      '}',
      '$o = [Diagnostics.ProcessStartInfo]::new(\'ssh.exe\', "-T -o StrictHostKeyChecking=accept-new -p $P root@$H `"umask 077; cat > $R && chmod 700 $R`"")',
      '$o.UseShellExecute = $false; $o.RedirectStandardInput = $true',
      '$p = [Diagnostics.Process]::Start($o)',
      'try {',
      '  $b = [IO.File]::ReadAllBytes($F)',
      '  try { $p.StandardInput.BaseStream.Write($b, 0, $b.Length); $p.StandardInput.BaseStream.Flush() } catch [IO.IOException] {}',
      '  try { $p.StandardInput.BaseStream.Close() } catch {}',
      '  $p.WaitForExit()',
      '  if ($p.ExitCode -eq 0) {',
      '    try { [IO.File]::WriteAllBytes($F, [byte[]]@()) } catch {}',
      '    Remove-Item -LiteralPath $F -Force',
      '    $sshRc = 0',
      "    $prevEap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'",
      '    try {',
      '      & ssh.exe -t -o ServerAliveInterval=15 -o ServerAliveCountMax=6 -o StrictHostKeyChecking=accept-new -p $P "root@$H" "trap \': > $R 2>/dev/null || true; rm -f $R\' EXIT HUP INT TERM; rc=0; sh \'$R\' || rc=`$?; : > \'$R\' 2>/dev/null || true; rm -f \'$R\'; exit `$rc"',
      '      $sshRc = $LASTEXITCODE',
      '    } finally { $ErrorActionPreference = $prevEap }',
      '    if ($sshRc -notin 0,20) { throw "Скрипт завершился с ошибкой (код $sshRc)" }',
      '  } else {',
      '    throw "Ошибка загрузки файла по SSH (код $($p.ExitCode))"',
      '  }',
      '} finally {',
      '  if ($p) { try { $p.Dispose() } catch {} }',
      '}',
      '}',
    ].join('\n') + '\n';

    function buildOfflineScript(setupScriptContent) {
      if (typeof setupScriptContent !== 'string' || !setupScriptContent.trim()) return '';
      let normalizedSetup = setupScriptContent.replace(/\r\n/g, '\n');
      if (!normalizedSetup.endsWith('\n')) normalizedSetup += '\n';
      const embeddedSha = sha256Hex(normalizedSetup);
      if (embeddedSha !== pin.sha256) return '';
      let setupDelim = 'AEGIS_SETUP_EOF';
      while (normalizedSetup.includes(setupDelim)) setupDelim += '_X';
      return [
        '#!/bin/sh',
        'set -eu',
        'umask 077',
        'unset HISTFILE || true',
        'HISTSIZE=0',
        'HISTFILESIZE=0',
        'export HISTSIZE HISTFILESIZE',
        'PATH="$PATH:/opt/bin:/opt/sbin"',
        'export PATH',
        'W="/tmp/.aegis-off.$$"',
        'mkdir -p "$W"',
        'chmod 700 "$W"',
        'cleanup() {',
        '  for f in "$W/b.aegis" "$W/s.sh"; do',
        '    if [ -f "$f" ]; then : > "$f"; fi',
        '  done',
        '  rm -rf "$W"',
        '}',
        'trap cleanup EXIT',
        "trap 'exit 129' HUP",
        "trap 'exit 130' INT",
        "trap 'exit 143' TERM",
        "cat <<'" + setupDelim + '\' > "$W/s.sh"',
        normalizedSetup.slice(0, -1),
        setupDelim,
        'chmod 700 "$W/s.sh"',
        "EXPECTED_SHA='" + embeddedSha + "'",
        'if ! command -v sha256sum >/dev/null 2>&1 && ! command -v shasum >/dev/null 2>&1; then',
        '  OPKG=/opt/bin/opkg',
        '  [ -x "$OPKG" ] || OPKG="$(command -v opkg 2>/dev/null || true)"',
        '  if [ -n "$OPKG" ]; then',
        '    "$OPKG" update </dev/null && "$OPKG" install coreutils-sha256sum </dev/null',
        '  fi',
        'fi',
        'if command -v sha256sum >/dev/null 2>&1; then',
        '  GOT_SHA=$(sha256sum "$W/s.sh" | awk \'{print $1}\')',
        'elif command -v shasum >/dev/null 2>&1; then',
        '  GOT_SHA=$(shasum -a 256 "$W/s.sh" | awk \'{print $1}\')',
        'else',
        '  echo "Ошибка: не найден sha256sum" >&2',
        '  exit 1',
        'fi',
        '[ "$GOT_SHA" = "$EXPECTED_SHA" ] || { echo "Ошибка: SHA-256 встроенного скрипта не совпал" >&2; exit 1; }',
        'if [ "${1:-}" = "--pc-bootstrap-opkg" ]; then',
        '  sh "$W/s.sh" "$@"',
        '  exit $?',
        'fi',
        "cat <<'AEGIS_BUNDLE_EOF' > \"$W/b.aegis\"",
        bundleBody,
        'AEGIS_BUNDLE_EOF',
        'chmod 600 "$W/b.aegis"',
        'sh "$W/s.sh" --lazy --bundle "$W/b.aegis"',
      ].join('\n') + '\n';
    }

    function buildLazyLauncherFile(osTarget) {
      const target = String(osTarget || 'mac').trim().toLowerCase();
      if (target === 'win') {
        let doneReplaced = 0;
        let manualReplaced = 0;
        const winLines = psLines.map((line) => {
          if (line.includes('if($ok){"Готово')) {
            doneReplaced += 1;
            return line.replace('if($ok){"Готово', 'if($ok){$aegisState.done=1;"Готово');
          }
          if (line.includes("'Нужна политика xkeen'")) {
            manualReplaced += 1;
            return line.replace("'Нужна политика xkeen'", "$aegisState.manual=1;'Нужна политика xkeen'");
          }
          return line;
        });
        if (doneReplaced !== 1 || manualReplaced !== 1) return null;
        const cmdLines = [
          '@echo off',
          'chcp 65001 >nul 2>&1',
          'setlocal',
          'set "AEGIS_SELF=%~f0"',
          'powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "$c=[IO.File]::ReadAllText($env:AEGIS_SELF,[Text.UTF8Encoding]::new($false));$m=[char]10+\'#__AEGIS_\'+\'PS1__\';$i=$c.IndexOf($m);if($i -lt 0){exit 1};Invoke-Expression $c.Substring($i+$m.Length)" & (if errorlevel 0 if not errorlevel 1 (del /f /q "%~f0" >nul 2>&1 & exit /b 0)) & (if errorlevel 22 if not errorlevel 23 exit /b 0) & exit /b',
          '#__AEGIS_PS1__',
          '# AEGIS_LAZY_LAUNCHER_V1',
          'try {',
          '  $aegisUtf8 = [Text.UTF8Encoding]::new($false)',
          '  [Console]::InputEncoding = $aegisUtf8',
          '  [Console]::OutputEncoding = $aegisUtf8',
          '  $OutputEncoding = $aegisUtf8',
          '} catch {}',
          '$aegisState = @{ done = 0; manual = 0 }',
          '$aegisRc = 0',
          'try {',
          ...winLines,
          '} catch {',
          '  $aegisRc = 1',
          '  $aegisErr = [string]$_.Exception.Message',
          "  if ($aegisErr -eq 'SHA') {",
          "    [Console]::Error.WriteLine('[FAIL] Контрольная сумма SHA-256 скрипта установки не совпала.')",
          "  } elseif ($aegisErr -match '^\\d+$') {",
          '    [Console]::Error.WriteLine("[FAIL] Установка не завершена (код $aegisErr).")',
          '  } else {',
          '    [Console]::Error.WriteLine("[FAIL] $aegisErr")',
          '  }',
          '}',
          '$aegisExit = 1',
          'if ($aegisRc -eq 0 -and $aegisState.done -eq 1 -and $aegisState.manual -eq 0) {',
          '  $aegisWiped = $false',
          '  $aegisSelf = $env:AEGIS_SELF',
          '  if ($aegisSelf -and (Test-Path -LiteralPath $aegisSelf -PathType Leaf)) {',
          '    try {',
          '      $aegisFi = Get-Item -LiteralPath $aegisSelf -Force',
          '      $aegisIsLink = (($aegisFi.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0)',
          '      if (-not $aegisIsLink) {',
          '        $aegisTxt = [IO.File]::ReadAllText($aegisSelf, [Text.UTF8Encoding]::new($false))',
          "        if ($aegisTxt.Contains('# AEGIS_LAZY_LAUNCHER_V1')) {",
          '          [IO.File]::WriteAllBytes($aegisSelf, [byte[]]@())',
          '          $aegisWiped = $true',
          "          [Console]::Out.WriteLine('[INFO] Файл установщика с VPN-ключом очищен и будет удалён.')",
          '        }',
          '      }',
          '    } catch {}',
          '  }',
          '  if ($aegisWiped) {',
          '    $aegisExit = 0',
          '  } else {',
          "    [Console]::Error.WriteLine('[WARN] Не удалось очистить файл установщика — удалите его вручную (внутри ваш VPN-ключ).')",
          '    $aegisExit = 22',
          '  }',
          '} elseif ($aegisRc -eq 0 -and $aegisState.manual -eq 1) {',
          "  [Console]::Out.WriteLine('[INFO] Создайте политику xkeen в веб-интерфейсе роутера и запустите этот файл повторно.')",
          "  [Console]::Out.WriteLine('[INFO] Файл установщика сохранён для повторного запуска. После завершения удалите его вручную (внутри ваш VPN-ключ).')",
          '  $aegisExit = 20',
          '} else {',
          "  [Console]::Error.WriteLine('[INFO] Файл установщика сохранён для повторного запуска. Если он больше не нужен — удалите его вручную (внутри ваш VPN-ключ).')",
          '  $aegisExit = 1',
          '}',
          'if (-not $env:AEGIS_NO_PAUSE) {',
          "  try { [void](Read-Host 'Нажмите Enter, чтобы закрыть окно') } catch {}",
          '}',
          'exit $aegisExit',
        ];
        return {
          filename: 'install-aegis-xkeen.cmd',
          content: (cmdLines.join('\n') + '\n').replace(/\r?\n/g, '\r\n'),
          mime: 'application/x-bat;charset=utf-8',
        };
      }

      if (target !== 'mac' && target !== 'ssh') return null;
      const isRouter = target === 'ssh';
      const innerCmd = (isRouter ? routerSshCmd : macosLinuxCmd).replace(/\n$/, '');
      const shLines = [
        '#!/bin/sh',
        '# AEGIS_LAZY_LAUNCHER_V1',
        '# Aegis Routing · Lazy mode (' + (isRouter ? 'router SSH' : 'macOS / Linux') + ')',
        'umask 077',
        'unset HISTFILE 2>/dev/null || true',
        'HISTSIZE=0',
        'HISTFILESIZE=0',
        'export HISTSIZE HISTFILESIZE',
        'AEGIS_SELF=""',
        'case "$0" in',
        '  /*) AEGIS_SELF="$0" ;;',
        '  */*) AEGIS_SELF="$(pwd)/$0" ;;',
        '  *) [ -f "$0" ] && AEGIS_SELF="$(pwd)/$0" ;;',
        'esac',
        'AEGIS_DM_DIR=$(mktemp -d /tmp/aegis-dm.XXXXXX 2>/dev/null || mktemp -d "${TMPDIR:-/tmp}/adm.XXXXXX" 2>/dev/null || { _d="/tmp/.aegis-dm.$$"; mkdir -m 700 "$_d" 2>/dev/null && printf \'%s\' "$_d"; } || true)',
        'AEGIS_DONE_MARK=""',
        '[ -n "$AEGIS_DM_DIR" ] && AEGIS_DONE_MARK="$AEGIS_DM_DIR/ok"',
        'aegis_dm_cleanup() {',
        '  [ -n "$AEGIS_DM_DIR" ] && rm -rf "$AEGIS_DM_DIR" 2>/dev/null || true',
        '}',
        'trap aegis_dm_cleanup EXIT',
        "trap 'aegis_dm_cleanup; exit 129' HUP",
        "trap 'aegis_dm_cleanup; exit 130' INT",
        "trap 'aegis_dm_cleanup; exit 143' TERM",
        innerCmd,
        'AEGIS_RC=$?',
        'if [ "$AEGIS_RC" -eq 0 ] && [ -n "$AEGIS_DONE_MARK" ] && [ -f "$AEGIS_DONE_MARK" ]; then',
        '  _aegis_removed=0',
        '  if [ -n "$AEGIS_SELF" ] && [ -f "$AEGIS_SELF" ] && [ ! -L "$AEGIS_SELF" ]; then',
        '    case "$(basename "$AEGIS_SELF" 2>/dev/null || true)" in',
        '      install-aegis-xkeen*.sh)',
        "        if [ -r \"$AEGIS_SELF\" ] && grep -q '^# AEGIS_LAZY_LAUNCHER_V1$' \"$AEGIS_SELF\" 2>/dev/null; then",
        '          if ( : > "$AEGIS_SELF" ) 2>/dev/null && rm -f "$AEGIS_SELF" 2>/dev/null; then',
        '            _aegis_removed=1',
        '            echo "[INFO] Файл установщика с VPN-ключом очищен и удалён."',
        '          fi',
        '        fi',
        '        ;;',
        '    esac',
        '  fi',
        '  if [ "$_aegis_removed" -eq 0 ]; then',
        '    echo "[WARN] Не удалось очистить/удалить файл установщика — удалите его вручную (внутри ваш VPN-ключ)." >&2',
        '  fi',
        '  exit 0',
        'fi',
        'if [ "$AEGIS_RC" -eq 0 ] || [ "$AEGIS_RC" -eq 20 ]; then',
        '  echo "[INFO] Файл установщика сохранён для повторного запуска. После завершения удалите его вручную (внутри ваш VPN-ключ)."',
        'else',
        '  echo "[INFO] Файл установщика сохранён для повторного запуска. Если он больше не нужен — удалите его вручную (внутри ваш VPN-ключ)." >&2',
        'fi',
        'exit "$AEGIS_RC"',
      ];
      return {
        filename: isRouter ? 'install-aegis-xkeen-router.sh' : 'install-aegis-xkeen.sh',
        content: shLines.join('\n') + '\n',
        mime: 'text/x-shellscript;charset=utf-8',
      };
    }

    return {
      ok: true,
      core,
      errors,
      warnings,
      suggestCore,
      validNodes,
      validSubs,
      hasProxies,
      files,
      byName,
      inboundMode,
      scope,
      routerHost,
      routerPort,
      bundle,
      macosLinuxCmd,
      windowsPsCmd,
      routerSshCmd,
      guidedBootstrapCmd,
      guidedBundle,
      offlineScriptName,
      offlineMacCmd,
      offlineWinCmd,
      buildOfflineScript,
      buildLazyLauncherFile,
    };
  }

  function buildXkeenMihomoOneshot(opts = {}) {
    return buildXkeenOneshot(Object.assign({}, opts, { core: 'mihomo' }));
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
    const act = normalizeAct(opts.act);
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

    const dnsProv = resolveDnsProvider(dns, dnsProviders);
    const needsDomesticDnsDirect = Boolean(
      dnsProv && act === 'direct' && dom && domainValues.length && ruDns[0],
    );
    const rules = [
      { type: 'field', ip: LAN_CIDRS.slice(), outboundTag: 'direct' },
    ];
    if (act === 'proxy') {
      if (ruDns.length) {
        rules.push({ type: 'field', ip: ruDns.slice(), outboundTag: 'direct' });
      }
      if (dnsProv && Array.isArray(dnsProv.v4) && dnsProv.v4.length) {
        rules.push(Object.assign({ type: 'field', ip: dnsProv.v4.slice() }, proxyRef));
      }
      if (domainValues.length) {
        rules.push(Object.assign({ type: 'field', domain: domainValues }, proxyRef));
      }
      if (ipValues.length) {
        rules.push(Object.assign({ type: 'field', ip: ipValues }, proxyRef));
      }
      rules.push({ type: 'field', network: 'tcp,udp', outboundTag: 'direct' });
    } else {
      if (needsDomesticDnsDirect) {
        rules.push({ type: 'field', ip: [ruDns[0]], outboundTag: 'direct' });
      }
      if (dnsProv && Array.isArray(dnsProv.v4) && dnsProv.v4.length) {
        rules.push(Object.assign({ type: 'field', ip: dnsProv.v4.slice() }, proxyRef));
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
    const act = normalizeAct(opts.act);
    const dom = opts.dom !== false;
    const ip = opts.ip !== false;
    const dns = opts.dns || 'cf';
    const dnsProviders = opts.dnsProviders || DEFAULT_DNS_PROVIDERS;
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
      act === 'proxy' ? 'default: direct' : 'default: proxy',
      'ip(' + LAN_CIDRS_V4.map((c) => '"' + c + '"').join(', ') + ') -> direct',
      'ip(' + LAN_CIDRS_V6.concat(['::1/128']).map((c) => '"' + c + '"').join(', ') + ') -> direct',
    ];

    const dnsProv = resolveDnsProvider(dns, dnsProviders);
    if (act === 'proxy') {
      const dnsCidrs = ruDns.map(formatRoutingACidr).filter(Boolean);
      if (dnsCidrs.length) {
        lines.push('ip(' + dnsCidrs.map((c) => '"' + c + '"').join(', ') + ') -> direct');
      }
    } else if (act === 'direct' && dnsProv) {
      const dnsCidrs = ruDns.map(formatRoutingACidr).filter(Boolean);
      if (dnsCidrs.length) {
        lines.push('ip(' + dnsCidrs.map((c) => '"' + c + '"').join(', ') + ') -> direct');
      }
    }
    if (dnsProv && Array.isArray(dnsProv.v4) && dnsProv.v4.length) {
      const remoteCidrs = dnsProv.v4.map(formatRoutingACidr).filter(Boolean);
      if (remoteCidrs.length) {
        lines.push('ip(' + remoteCidrs.map((c) => '"' + c + '"').join(', ') + ') -> proxy');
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
    const act = normalizeAct(opts.act);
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

    const dnsProv = resolveDnsProvider(dns, dnsProviders);
    const needsDomesticDnsDirect = Boolean(
      dnsProv && act === 'direct' && dom && domainValues.length && ruDns[0],
    );
    const rules = [
      { type: 'field', ip: LAN_CIDRS.slice(), outboundTag: 'direct' },
    ];
    if (act === 'proxy') {
      if (ruDns.length) {
        rules.push({ type: 'field', ip: ruDns.slice(), outboundTag: 'direct' });
      }
      if (dnsProv && Array.isArray(dnsProv.v4) && dnsProv.v4.length) {
        rules.push(Object.assign({ type: 'field', ip: dnsProv.v4.slice() }, proxyRef));
      }
      if (domainValues.length) {
        rules.push(Object.assign({ type: 'field', domain: domainValues }, proxyRef));
      }
      if (ipValues.length) {
        rules.push(Object.assign({ type: 'field', ip: ipValues }, proxyRef));
      }
      rules.push({ type: 'field', network: 'tcp,udp', outboundTag: 'direct' });
    } else {
      if (needsDomesticDnsDirect) {
        rules.push({ type: 'field', ip: [ruDns[0]], outboundTag: 'direct' });
      }
      if (dnsProv && Array.isArray(dnsProv.v4) && dnsProv.v4.length) {
        rules.push(Object.assign({ type: 'field', ip: dnsProv.v4.slice() }, proxyRef));
      }
      if (domainValues.length) {
        rules.push({ type: 'field', domain: domainValues, outboundTag: listOutbound });
      }
      if (ipValues.length) {
        rules.push({ type: 'field', ip: ipValues, outboundTag: listOutbound });
      }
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
    const act = normalizeAct(opts.act);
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
      config['find-process-mode'] = 'off';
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
    const mihomoSlugs = resolveCombinedRuleSlugs(lists);
    const dnsProv = resolveDnsProvider(dns, dnsProviders);
    if (dnsProv) {
      if (act === 'proxy') {
        const dnsBlock = {
          enable: true,
          listen: flavor === 'client' ? '127.0.0.1:1053' : '0.0.0.0:1053',
          'enhanced-mode': 'redir-host',
          'default-nameserver': ruDns.slice(),
          nameserver: ruDns.slice(),
          'respect-rules': true,
          'proxy-server-nameserver': ruDns.slice(),
        };
        if (dom && mihomoSlugs.length) {
          const policy = {};
          for (let i = 0; i < mihomoSlugs.length; i++) {
            policy['rule-set:aegis-' + mihomoSlugs[i] + '-domain'] = [dnsProv.doh];
          }
          dnsBlock['nameserver-policy'] = policy;
        }
        config.dns = dnsBlock;
      } else {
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
        if (act === 'direct' && dom && mihomoSlugs.length) {
          const policy = {};
          for (let i = 0; i < mihomoSlugs.length; i++) {
            policy['rule-set:aegis-' + mihomoSlugs[i] + '-domain'] = ruDns.slice();
          }
          dnsBlock['nameserver-policy'] = policy;
        }
        config.dns = dnsBlock;
      }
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
    if (act === 'proxy') {
      for (let i = 0; i < ruDns.length; i++) {
        const ruIp = String(ruDns[i] || '').trim();
        if (isValidIPv4(ruIp)) rules.push('IP-CIDR,' + ruIp + '/32,DIRECT,no-resolve');
        else if (isValidIPv6(ruIp)) rules.push('IP-CIDR6,' + ruIp + '/128,DIRECT,no-resolve');
      }
    } else if (dnsProv && hasProxies && act === 'direct' && dom && lists.length) {
      for (let i = 0; i < ruDns.length; i++) {
        const ruIp = String(ruDns[i] || '').trim();
        if (isValidIPv4(ruIp)) rules.push('IP-CIDR,' + ruIp + '/32,DIRECT,no-resolve');
        else if (isValidIPv6(ruIp)) rules.push('IP-CIDR6,' + ruIp + '/128,DIRECT,no-resolve');
      }
    }
    if (dnsProv) {
      const remoteV4 = Array.isArray(dnsProv.v4) ? dnsProv.v4 : [];
      for (let i = 0; i < remoteV4.length; i++) {
        const rIp = String(remoteV4[i] || '').trim();
        if (isValidIPv4(rIp)) rules.push('IP-CIDR,' + rIp + '/32,PROXY,no-resolve');
        else if (isValidIPv6(rIp)) rules.push('IP-CIDR6,' + rIp + '/128,PROXY,no-resolve');
      }
      const dohHost = extractDohHost(dnsProv);
      if (dohHost) rules.push('DOMAIN,' + dohHost + ',PROXY');
    }
    const mihomoAction = act === 'proxy' ? 'PROXY' : (act === 'direct' ? 'DIRECT' : 'REJECT');

    for (let i = 0; i < mihomoSlugs.length; i++) {
      const t = mihomoSlugs[i];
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
    rules.push(act === 'proxy' ? 'MATCH,DIRECT' : 'MATCH,PROXY');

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
    const act = normalizeAct(opts.act);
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

    const slugs = resolveCombinedRuleSlugs(rawLists);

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
        final: act === 'proxy' ? 'dns-direct' : 'dns-remote',
      };
      if (domainRuleSetTags.length) {
        if (act === 'direct') {
          dnsObj.rules = [{ rule_set: domainRuleSetTags.slice(), server: 'dns-direct' }];
        } else if (act === 'proxy') {
          dnsObj.rules = [{ rule_set: domainRuleSetTags.slice(), server: 'dns-remote' }];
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
      } else if (act === 'proxy') {
        routeRules.push({ rule_set: allRuleSetTags.slice(), outbound: 'proxy' });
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
    route.final = act === 'proxy' ? 'direct' : 'proxy';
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

  function isPlainObject(v) {
    return Boolean(v && typeof v === 'object' && !Array.isArray(v));
  }

  function resolveWireGuardArgs(allowedIpsLine, dnsOrOpts, isLinuxOrOpts, extraOpts) {
    let opts = null;
    let dnsListArg = dnsOrOpts;
    let isLinuxRouter = false;

    if (isPlainObject(dnsOrOpts)) {
      opts = dnsOrOpts;
      dnsListArg = opts.dnsList !== undefined ? opts.dnsList : null;
      isLinuxRouter = Boolean(opts.isLinuxRouter || (typeof isLinuxOrOpts === 'boolean' && isLinuxOrOpts));
    } else if (isPlainObject(isLinuxOrOpts)) {
      opts = isLinuxOrOpts;
      isLinuxRouter = Boolean(opts.isLinuxRouter);
    } else {
      isLinuxRouter = Boolean(isLinuxOrOpts);
      if (isPlainObject(extraOpts)) {
        opts = extraOpts;
        if (opts.isLinuxRouter !== undefined) isLinuxRouter = Boolean(opts.isLinuxRouter);
      }
    }

    const act = opts ? normalizeAct(opts.act) : 'direct';
    let allowedVal = normalizeAllowedIps(allowedIpsLine);
    let dnsItems;

    if (opts && opts.dns !== undefined) {
      const prov = resolveDnsProvider(opts.dns, opts.dnsProviders);
      dnsItems = prov && Array.isArray(prov.v4) ? prov.v4.slice() : [];
    } else {
      dnsItems = normalizeDnsList(dnsListArg);
    }

    if (act === 'proxy' && allowedVal && dnsItems.length) {
      const dnsCidrs = dnsItems.map(formatRoutingACidr).filter(Boolean);
      const existing = allowedVal.split(',').map((s) => s.trim()).filter(Boolean);
      const seen = new Set();
      const combined = [];
      for (let i = 0; i < dnsCidrs.length; i++) {
        const c = dnsCidrs[i];
        if (!seen.has(c)) {
          seen.add(c);
          combined.push(c);
        }
      }
      for (let i = 0; i < existing.length; i++) {
        const raw = existing[i];
        const norm = formatRoutingACidr(raw);
        if (!seen.has(raw) && !seen.has(norm)) {
          seen.add(raw);
          seen.add(norm);
          combined.push(raw);
        }
      }
      allowedVal = combined.join(', ');
    }

    return { act, allowedVal, dnsItems, isLinuxRouter };
  }

  function mergeWireGuardConf(rawConf, allowedIpsLine, dnsList, isLinuxRouter, extraOpts) {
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

    const resolved = resolveWireGuardArgs(allowedIpsLine, dnsList, isLinuxRouter, extraOpts);
    const allowedVal = resolved.allowedVal;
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

    const dnsItems = resolved.dnsItems;
    const linuxRouter = resolved.isLinuxRouter;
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

    if (linuxRouter && !hasPostUp) {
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

  function buildWireGuardSkeleton(allowedIpsLine, dnsList, isLinuxRouter, extraOpts) {
    const resolved = resolveWireGuardArgs(allowedIpsLine, dnsList, isLinuxRouter, extraOpts);
    const allowedVal = resolved.allowedVal || '0.0.0.0/0, ::/0';
    const dnsItems = resolved.dnsItems;
    const linuxRouter = resolved.isLinuxRouter;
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
    if (linuxRouter) {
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
    if (prov && Array.isArray(prov.v4) && prov.v4.length && lists.length && (dom || ip)) {
      rules.push({
        type: 'field',
        ip: prov.v4.slice(),
        outboundTag: 'direct',
      });
    }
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
    utf8ToBytes,
    sha256Hex,
    encodeBase64Bytes,
    packXkeenBundle,
    unpackXkeenBundle,
    normalizeRouterHost,
    normalizeRouterPort,
    getXkeenSetupPin,
    buildXkeenOneshot,
    buildXkeenMihomoOneshot,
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
