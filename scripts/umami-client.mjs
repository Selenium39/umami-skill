const API_KEY_HEADER = 'x-umami-api-key';

function normalizeEndpoint(apiEndpoint) {
  return apiEndpoint.replace(/\/+$/, '');
}

function buildUrl(apiEndpoint, path, params) {
  const url = new URL(`${normalizeEndpoint(apiEndpoint)}/${path.replace(/^\//, '')}`);

  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null) {
        url.searchParams.set(key, String(value));
      }
    }
  }

  return url.toString();
}

export class UmamiClient {
  constructor({ apiEndpoint, token = null, apiKey = null }) {
    this.apiEndpoint = normalizeEndpoint(apiEndpoint);
    this.authToken = token;
    this.apiKey = apiKey;
  }

  setToken(token) {
    this.authToken = token;
  }

  getHeaders(extra = {}) {
    const headers = {
      accept: 'application/json',
      ...extra,
    };

    if (this.authToken) {
      headers.authorization = `Bearer ${this.authToken}`;
    }

    if (this.apiKey) {
      headers[API_KEY_HEADER] = this.apiKey;
    }

    return headers;
  }

  async request(method, path, { params, body } = {}) {
    const hasBody = body !== undefined;
    const url = method === 'GET' || method === 'DELETE'
      ? buildUrl(this.apiEndpoint, path, params)
      : buildUrl(this.apiEndpoint, path);

    try {
      const response = await fetch(url, {
        method,
        headers: this.getHeaders(hasBody ? { 'content-type': 'application/json' } : {}),
        ...(hasBody ? { body: JSON.stringify(body) } : {}),
      });

      const text = await response.text();
      let data = null;

      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = text;
        }
      }

      if (!response.ok) {
        return {
          ok: false,
          status: response.status,
          error: data ?? text,
        };
      }

      return {
        ok: true,
        status: response.status,
        data,
      };
    } catch (error) {
      return {
        ok: false,
        error: error?.message || String(error),
      };
    }
  }

  get(path, params) {
    return this.request('GET', path, { params });
  }

  post(path, body) {
    return this.request('POST', path, { body });
  }

  login(username, password) {
    return this.post('auth/login', { username, password });
  }

  getMyWebsites(params) {
    return this.get('me/websites', params);
  }

  getWebsiteStats(websiteId, params) {
    return this.get(`websites/${websiteId}/stats`, params);
  }

  getWebsitePageviews(websiteId, params) {
    return this.get(`websites/${websiteId}/pageviews`, params);
  }

  getWebsiteMetrics(websiteId, params) {
    return this.get(`websites/${websiteId}/metrics`, params);
  }

  getWebsiteActive(websiteId) {
    return this.get(`websites/${websiteId}/active`);
  }

  getEventDataStats(websiteId, params) {
    return this.get(`websites/${websiteId}/event-data/stats`, { websiteId, ...params });
  }

  getEventDataEvents(websiteId, params) {
    return this.get(`websites/${websiteId}/event-data/events`, { websiteId, ...params });
  }

  getEventDataFields(websiteId, params) {
    return this.get(`websites/${websiteId}/event-data/fields`, { websiteId, ...params });
  }
}
