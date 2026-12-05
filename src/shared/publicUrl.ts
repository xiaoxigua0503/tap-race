export interface PublicUrlResolution {
  ok: boolean;
  publicUrl: string;
  source: 'env_public_url' | 'request_host' | 'blocked';
  blockedReason?: string;
}

const FORBIDDEN_EXACT_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  '::1',
  '[::1]',
]);

function isForbiddenHostname(hostname: string, allowExplicitPrivateIp: boolean): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host) return true;

  if (FORBIDDEN_EXACT_HOSTS.has(host)) {
    return true;
  }

  // Block AI Studio preview/dev hostnames and Google-hosted studio domains
  if (
    host.endsWith('.run.app') &&
    (host.startsWith('ais-dev-') || host.startsWith('ais-pre-'))
  ) {
    return true;
  }
  if (host === 'aistudio.google.com' || host.endsWith('.aistudio.google.com')) {
    return true;
  }

  // Block internal development suffixes
  if (
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.arpa')
  ) {
    return true;
  }

  // Check IPv4 literals
  const isIpv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
  if (isIpv4) {
    if (host.startsWith('127.') || host === '0.0.0.0') return true;
    const isPrivateIpv4 =
      host.startsWith('192.168.') ||
      host.startsWith('10.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);
    if (isPrivateIpv4) {
      return !allowExplicitPrivateIp;
    }
    return false;
  }

  // Single-label internal hostnames (e.g. "app", "web", "dev-container") have no dot
  if (!host.includes('.')) {
    return true;
  }

  return false;
}

function normalizeHttpUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Resolves the safe public base URL used to generate guest QR join links.
 * Never encodes AI Studio preview URLs, localhost, or internal development hostnames.
 */
export function resolvePublicJoinBaseUrl(params: {
  configuredPublicUrl?: string;
  requestProto?: string;
  requestHost?: string;
}): PublicUrlResolution {
  const rawConfigured = (params.configuredPublicUrl || '').trim();
  if (rawConfigured) {
    const parsed = normalizeHttpUrl(rawConfigured);
    if (!parsed) {
      return {
        ok: false,
        publicUrl: '',
        source: 'blocked',
        blockedReason: 'PUBLIC_URL không đúng định dạng http:// hoặc https://.',
      };
    }
    if (isForbiddenHostname(parsed.hostname, true)) {
      return {
        ok: false,
        publicUrl: '',
        source: 'blocked',
        blockedReason:
          'PUBLIC_URL đang trỏ tới localhost, tên miền nội bộ hoặc URL xem trước không hợp lệ cho QR.',
      };
    }
    const cleanOrigin = `${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/+$/, '')}`;
    return {
      ok: true,
      publicUrl: cleanOrigin,
      source: 'env_public_url',
    };
  }

  const rawHost = (params.requestHost || '').trim();
  if (rawHost) {
    const proto = params.requestProto === 'https' ? 'https' : 'http';
    const candidate = normalizeHttpUrl(`${proto}://${rawHost}`);
    if (candidate && !isForbiddenHostname(candidate.hostname, false)) {
      return {
        ok: true,
        publicUrl: `${candidate.protocol}//${candidate.host}`,
        source: 'request_host',
      };
    }
  }

  return {
    ok: false,
    publicUrl: '',
    source: 'blocked',
    blockedReason:
      'Chưa cấu hình PUBLIC_URL công khai (tránh tạo QR chứa localhost hoặc URL xem trước).',
  };
}

export function buildPlayerJoinUrl(baseUrl: string, roomCode: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanCode = encodeURIComponent(roomCode.trim().toUpperCase());
  return `${cleanBase}/join?room=${cleanCode}`;
}
