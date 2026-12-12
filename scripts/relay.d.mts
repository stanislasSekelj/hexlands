/** See relay.mjs. `server` is a Node HTTP server; only its events are used. */
export function attachRelay(server: { on(event: string, listener: (...args: any[]) => void): unknown }): { rooms: Map<string, unknown>; close(): void };
/** A relay on a port of its own. Port 0 takes any free one. */
export function serveRelay(port?: number, host?: string): Promise<{ port: number; close(): Promise<void> }>;
/** This computer's addresses on the local network, for a port. */
export function lanUrls(port: number): string[];
