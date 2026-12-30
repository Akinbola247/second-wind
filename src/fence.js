// The test browser runs strangers' code on the Sprite that may use the connectors, which trust anything that Sprite sends.
// So the browser gets out through here only: to the revived app and to the public internet, never to an internal address.
import http from 'node:http';
import net from 'node:net';
import dns from 'node:dns';

const inside = { ipv4: new net.BlockList(), ipv6: new net.BlockList() }; // apart, because Node matches every IPv4 address against ::ffff:0:0
for (const [a, n] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
])
  inside.ipv4.addSubnet(a, n, 'ipv4');
for (const [a, n] of [
  ['::', 96],
  ['::ffff:0:0', 96],
  ['64:ff9b::', 96],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
])
  inside.ipv6.addSubnet(a, n, 'ipv6');
export const isInside = (ip) => {
  const kind = `ipv${net.isIP(ip)}`;
  return !inside[kind] || inside[kind].check(ip, kind);
};

// The address that was checked is the address that is used, so a name cannot change its answer in between.
const lookup = (host, o, cb) =>
  dns.lookup(host, { ...o, all: true }, (e, all = []) => {
    const ok = all.filter((x) => !isInside(x.address));
    if (e || !ok.length) return cb(e || new Error('internal address'));
    return o.all ? cb(null, ok) : cb(null, ok[0].address, ok[0].family);
  });

export async function fence(base) {
  const app = new URL(base),
    port = (u) => Number(u.port || (u.protocol === 'https:' ? 443 : 80)),
    own = `${app.hostname}:${port(app)}`;
  const way = (host, p) => {
    // how to connect, or null if it may not
    const bare = host
      .replace(/^\[|\]$/g, '')
      .replace(/\.$/, '')
      .toLowerCase();
    if (`${host.toLowerCase()}:${p}` === own) return { host: bare, port: p };
    if (/(^|\.)(internal|local|localhost)$/.test(bare) || (net.isIP(bare) && isInside(bare))) return null;
    return { host: bare, port: p, lookup };
  };
  const tunnels = new Set();
  const server = http.createServer((req, res) => {
    let u;
    try {
      u = new URL(req.url);
    } catch {
      return req.socket.destroy();
    }
    const to = u.protocol === 'http:' && way(u.hostname, port(u));
    if (!to) return req.socket.destroy();
    const { 'proxy-connection': _, ...headers } = req.headers;
    const up = http.request(
      {
        ...to,
        method: req.method,
        path: u.pathname + u.search,
        headers: { ...headers, host: u.host },
        agent: false,
        insecureHTTPParser: true,
      },
      (r) => {
        res.writeHead(r.statusCode, r.statusMessage, r.rawHeaders);
        r.on('error', () => res.destroy()).pipe(res);
      },
    );
    up.on('error', () => req.socket.destroy());
    res.on('close', () => up.destroy());
    req.pipe(up);
  });
  server.on('connect', (req, client, first) => {
    const m = /^(.+):(\d+)$/.exec(req.url),
      to = m && way(m[1], Number(m[2]));
    tunnels.add(client);
    client.on('error', () => {}).on('close', () => tunnels.delete(client));
    if (!to) return client.destroy();
    const up = net.connect(to, () => {
      client.write('HTTP/1.1 200 OK\r\n\r\n');
      up.write(first);
      up.pipe(client);
      client.pipe(up);
    });
    up.on('error', () => client.destroy()).on('close', () => client.destroy());
    client.on('close', () => up.destroy());
  });
  server.on('clientError', (_, s) => s.destroy());
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return {
    proxy: { server: `http://127.0.0.1:${server.address().port}`, bypass: '<-loopback>' },
    close: () => {
      server.close();
      server.closeAllConnections();
      for (const t of tunnels) t.destroy();
    },
  };
}
