import { describe, it, expect } from 'vitest';
import manifest from '@/app/manifest';
import { generateStaticParams, GET } from '@/app/serwist/[path]/route';

describe('PWA manifest and Serwist service worker route', () => {
  it('returns valid Prodexa PWA manifest with 192x192 and 512x512 icons', () => {
    const data = manifest();
    expect(data.name).toContain('Prodexa');
    expect(data.display).toBe('standalone');
    expect(data.start_url).toBe('/dashboard');
    const sizes = (data.icons || []).map(i => i.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
  });

  it('compiles app/sw.ts into sw.js via @serwist/turbopack', async () => {
    const params = await generateStaticParams();
    expect(params.some(p => p.path === 'sw.js')).toBe(true);

    const res = await GET(new Request('http://localhost/serwist/sw.js'), {
      params: Promise.resolve({ path: 'sw.js' }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('javascript');
    expect(res.headers.get('Service-Worker-Allowed')).toBe('/');

    const code = await res.text();
    expect(code).toContain('/~offline');
    expect(code).toContain('push');
    expect(code).toContain('notificationclick');
  });
});
