import { networkInterfaces } from 'node:os'

// 只绑定一个局域网接口。忽略虚拟机、VPN、隧道及公网地址。
export function lanAddress(interfaces = networkInterfaces()) {
  const candidates = []
  for (const [name, entries] of Object.entries(interfaces)) {
    if (/vpn|virtual|vmware|vethernet|tailscale|zerotier|tunnel|loopback|docker|bridge|wsl|tap-|utun/i.test(name)) continue
    for (const { family, internal, address } of entries || []) {
      if (internal || family !== 'IPv4') continue
      const [a, b] = address.split('.').map(Number)
      if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
          (a === 100 && b >= 64 && b <= 127)) {
        candidates.push({ address, wifi: /wi-?fi|wlan|无线|^wl/i.test(name) })
      }
    }
  }
  return candidates.find(c => c.wifi)?.address ?? candidates[0]?.address
}
