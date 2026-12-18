/**
 * 本机局域网地址 → 手机 / 平板访问入口。
 *
 * 服务默认监听 0.0.0.0（局域网可见），同一 Wi-Fi 下的手机、平板
 * 用 http://<这台电脑的局域网IP>:<端口> 就能打开。
 */
import os from "node:os";

/** 本机局域网 IPv4 地址（排除回环 / 169.254 自分配地址） */
export function lanAddresses(): string[] {
  const out = new Set<string>();
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list ?? []) {
      if (ni.family !== "IPv4" || ni.internal) continue;
      if (ni.address.startsWith("169.254.")) continue;
      out.add(ni.address);
    }
  }
  return [...out];
}

/** http://<ip>:<port> 形式的访问地址 */
export function lanUrls(port: number): string[] {
  return lanAddresses().map((ip) => "http://" + ip + ":" + port);
}
