// The harness's fixed loopback ports, which Vite proxies to (e2e/playwright.config.ts). `hirsel
// dev` gives each Place an OS-assigned port, so the harness relays the two Place ports.
export const PORTS = { api: 5392, directory: 5393, repo: 5394, github: 5395 } as const
