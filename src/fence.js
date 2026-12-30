// The test browser runs strangers' code on the Sprite that may use the connectors, which trust anything that Sprite sends.
// So the browser gets out through here only: to the revived app and to the public internet, never to an internal address.
import http from 'node:http';
import net from 'node:net';
import dns from 'node:dns';

const inside = { ipv4: new net.BlockList(), ipv6: new net.BlockList() }; // apart, because Node matches every IPv4 address against ::ffff:0:0
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) inside.ipv4.addSubnet(a, n, 'ipv4');
for (const [a, n] of [['::', 96], ['::ffff:0:0', 96], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) inside.ipv6.addSubnet(a, n, 'ipv6');
export const isInside = (ip) => { const kind = `ipv${net.isIP(ip)}`; return !inside[kind] || inside[kind].check(ip, kind); };

// The address that was checked is the address that is used, so a name cannot change its answer in between.
const lookup = (host, o, cb) => dns.lookup(host, { ...o, all: true }, (e, all = []) => {
  const ok = all.filter((x) => !isInside(x.address));
  if (e || !ok.length) return cb(e || new Error('internal address'));
  return o.all ? cb(null, ok) : cb(null, ok[0].address, ok[0].family);
});

