# Multiplayer latency: investigation and implementation

Measured 2026-12-05. Original source baseline: `01e8930f11324db9954ee0aadd828ceb7d0a2594`. Changes are implemented and tested locally. **The VM has not been updated from this session.** No physical phone, the user's ISP, or VPN A/B was available. Production observations below are read-only measurements from this machine against the existing deployed version.

## Causes established in the code

1. Phone batching waited up to **130 ms**, followed by a **150 ms CSS width transition**. Server ACK could arrive correctly while the phone's progress display continued easing.
2. During racing, the server broadcast a full roster (including static character/appearance data) to every phone, host and projector, and sent personal states too. Personal-state construction repeatedly rebuilt/sorted the 100-player roster. Tap-triggered broadcasts added more work. This amplified traffic and CPU as participation grew.
3. Rejoining restored the server's `lastSeq`, but the phone restarted its sequence at zero. Fresh taps could be rejected as duplicates until that counter caught up. Pending batches also survived disconnect and normal Socket.IO emits could buffer offline taps.
4. Snapshots/ACKs lacked a stream/sequence gate. A delayed ACK could overwrite newer progress. Race positions used an exponential chase without a maximum settling deadline.
5. No evidence established that Caddy was the root cause. The repository's proxy forwards both polling and WebSocket; the production probe successfully upgraded here. Caddy explicitly supports automatic upgrade/tunnelling: [official reverse_proxy documentation](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy#streaming). The actual VM Caddyfile, its logs and VM CPU were not accessible, so no speculative proxy configuration change was made.

## Implemented flow

- Phone feedback remains immediate and local. Only **server-accepted** taps update the progress percentage. No predicted score or client-controlled ranking was introduced.
- Batch interval **40 ms**; at most **12** in-flight batches. Fresh local taps expire after **160 ms on WebSocket**, **800 ms on busy polling** (a polling POST legitimately stays busy for a round trip). Expired/overflow taps are dropped rather than replayed. No retransmission of old tap batches.
- `volatile` tap packets are submitted only while connected and transport writable. Disconnect, rejoin and round changes clear the outbox; hiding the page clears unsent taps without resetting sequence.
- A new server-issued **connection epoch** is required for taps after every join/reconnect; earlier epochs are invalid. Server supplies `nextTapSeq` on reconnect/reload. Token, active player socket, round, monotonic sequence, burst and sliding one-second rate limits remain server-validated. No client cumulative total is trusted.
- Full reliable state carries roster/appearance/configuration and critical transitions. Self-contained compact progress updates carry only IDs and authoritative motion/rank/finish fields. Phones receive their own tuple, not everyone's roster. Projector/host receive the shared compact state.
- Race publishing is capped at **80 ms**, dirty-driven, with a **500 ms heartbeat** when unchanged. Slow connections may lose intermediate volatile progress updates; the next tuple state replaces them. Critical full states and final results remain reliable.
- Per-room sequence and server timestamp accompany state and tap ACKs. A process/room stream ID prevents mixing restarted streams. Clients reject old/equal sequences and old streams until a fresh handshake.
- Host/projector publish the latest received state at most once per animation frame; static character references and unchanged player objects survive compact merges. Host rows are memoized. Canvas uses its existing shared loop; the newest target settles within **120 ms after that target is observed**, without queued tweens. Continuously moving players retain short smoothing; no extrapolated score.
- Timers, socket listeners, RAFs, diagnostics observers and event-loop monitors are disposed. Unauthorized `host:reset` no longer stops room timers before authorization.
- Appearance, QR flows, server finish ordering, Top 10 and podium remain on the existing authoritative engine.

## Before/after: same-machine application-delivery simulation

[Before raw results](latency/before.json) · [After raw results](latency/after.json).

Real Socket.IO clients connect locally. A deterministic FIFO scheduler adds each network leg's delay/jitter around tap and state/ACK delivery. Measurements use one local monotonic clock from input to receipt; they **exclude browser paint/CSS and are not kernel netem or production RTT**. Identical scenario/workload is used with a saved copy of the original server/client batching behavior and the changed implementation. Each short case runs about four seconds, ~34 taps at 8.5 taps/s.

| Simulated RTT; jitter per leg | Phone input→authoritative receipt p50/p95, before → after | Projector input→receipt p50/p95, before → after |
|---|---|---|
| 0 ms; 0 | 68.3/130.2 → 25.6/41.2 ms | 111.8/209.2 → 77.0/111.2 ms |
| 100 ms; ±8 | 164.7/225.7 → 122.9/139.2 ms | 203.7/306.8 → 166.8/194.5 ms |
| 300 ms; ±24 | 361.2/431.9 → 320.6/349.8 ms | 393.8/502.4 → 358.7/418.9 ms |
| 600 ms; ±48 | 674.9/757.6 → 624.1/670.7 ms | 718.8/830.1 → 656.3/752.1 ms |

The lab records server processing separately after the change: one-player tap processing p95 **0.1–0.3 ms**. The original version lacked this instrumentation, so no before/after server-processing claim is made.

A further **60-second, 511-tap** run at simulated 600 ms RTT ±48 ms/leg showed phone p50/p95 **623.3/690.9 ms** in the first half and **627.7/692.4 ms** in the second. All 511 taps appeared in authoritative state. This run showed no accumulating queue; it does not establish stability for every network. [Raw soak results](latency/soak-60s.json).

## 100-client localhost load

100 actual Socket.IO phone clients, plus host and projector, with staggered taps (~4/player/s), six-second measurement after GO. Full join traffic is outside the racing measurement. Socket.IO clients and server share a process, so event-loop figures include client parsing and instrumentation too; they are not a direct measurement of the deployed VM's server loop.

| Metric | Before | After |
|---|---:|---:|
| Total received state JSON across all recipients | 70,223,093 B/s | 457,947 B/s |
| Projector mean state payload | 66,812 B | 4,772 B |
| Projector broadcast cadence | 10.2 Hz | 12.3 Hz |
| Shared-process event-loop delay p95 | 205.13 ms | 20.53 ms |

JSON traffic is reduced about **99.35%**. These are payload bytes after JSON serialization, excluding Socket.IO/TCP/TLS framing, compression and tap ACKs. They are not NIC throughput. Event-loop sampling has a resolution floor; 20.53 ms does not mean a tap handler blocks for 20 ms.

`npm run loadtest` independently passed: all 100 styles retained (including reconnect), client 101 rejected, all 100 clients advanced/received state, server Top 3 completed. Existing engine tests verify duplicate sequences, stale rounds, rate caps, finish ordering and host credentials.

## Actual browser clients and disconnects

[Browser results](latency/browser.json) · [Phone screenshot](latency/phone-network-check.png) · [Projector screenshot](latency/projector-network-check.png) · [100-player lobby screenshot](latency/projector-100.png).

Two real headless Chrome pages run the production bundle, one at a 390×844 phone viewport and one projector at 1440×900. Both establish WebSocket through a local proxy. Ordered WebSocket TCP chunks receive per-direction delay/jitter; static HTTP requests are unthrottled. This deliberately avoids claiming Chrome HTTP emulation throttles WebSocket. DOM checks poll every 50 ms and therefore add observation granularity; eight serialized taps per case measure input through authoritative phone DOM update, not sustained tap throughput.

| Simulated RTT | Input→phone DOM p50/p95 |
|---|---:|
| 100 ms ±8/leg | 188/202 ms |
| 300 ms ±24/leg | 398/443 ms |
| 600 ms ±48/leg | 729/764 ms |

At each RTT 100/300/600 ms, tests cut the proxy connection, cancel delayed writes, tap five times offline, reconnect, verify authoritative accepted taps remain eight, then verify one fresh tap gives exactly nine. Projector must display the same 9%; public projector must have no diagnostics. Additional checks cover host diagnostics, leaving and joining a different room without reloading, and the 100-player browser lobby. These are **browser clients, not a physical phone**. Read the raw browser file for measured DOM timings.

## Existing production route, before deployment

[Production read-only probe](latency/production-probe.jsonl). Eight application ACKs per transport via a nonexistent-room read-only lookup (old production does not implement the new ping event). This creates no room/player and sends no taps. Samples include transport negotiation/warm-up.

| Transport observed | Application RTT p50/p95 | Mean adjacent-sample jitter |
|---|---:|---:|
| WebSocket after successful polling upgrade | 313.9/1,319.3 ms | 216.9 ms |
| Polling only | 2,953.0/5,460.5 ms | 1,855.5 ms |

A separate direct no-proxy HTTPS health request succeeded; single-request TTFB was 1.737 s, including connection/TLS. This is not steady-state RTT. The default shell HTTP path also has an environment proxy; the direct health request explicitly bypassed it. Socket.IO probe used the Node client's HTTP path and no configured custom proxy.

**Inference:** this machine's route and/or polling request path contributes substantial delay beyond the application batching issue. Successful upgrade here does not prove upgrade works on the user's ISP. The VPN observation is consistent with changed routing/transport, but we did not perform VPN A/B or isolate ISP vs VM/proxy behavior. The code cannot remove a 300–600 ms physical/application round trip. No one-way delay was inferred by subtracting device clocks. There is no production-after measurement because the new version has not been deployed.

## Host diagnostics and repeatable validation

Open **Chẩn đoán kết nối** only on the private MC console. Public projector and production phone do not show technical data. Dev phone may opt in with `?netDebug=1`.

- Application ping/ACK p50/p95 and mean adjacent RTT jitter (last 60 samples), two-second probe interval when open.
- Current transport, upgrade success/failure, reconnect attempts, outstanding ACK count, elapsed local time since last state, sequence/server timestamp.
- Receive→next frame timing on the same client clock. This measures scheduling/commit, not GPU presentation or one-way network delay.
- Authenticated host-only server loop p95/max and latest build/publish time, full/compact frame counts. `JSON room frames` counts one room template per publish, **not** total egress to all clients. For aggregated traffic use the load lab.

Final validation passed: **25/25 tests**, TypeScript lint, production build, 100-client load test and the complete Chrome browser scenarios. Build emits the existing Vite warning about future native config loading (`__dirname` in the Vite configuration); it succeeds.

Commands:

```bash
npm run lint
npm test
npm run loadtest
npm run build
npm run latency:lab
npm run latency:browser  # needs google-chrome and built dist/
npm run net:probe -- https://taprace.34.143.202.145.sslip.io
NODE_ENV=production LATENCY_RTTS=600 LATENCY_DURATION_MS=60000 LATENCY_SKIP_LOAD=1 LATENCY_OUTPUT=docs/latency/soak-60s.json npx tsx scripts/latencyLab.ts
```

For before/after reproduction, preserve the original revision in a separate checkout with dependencies, then run the same lab using `LATENCY_SERVER_MODULE=/absolute/original-checkout/server.ts` and a distinct `LATENCY_OUTPUT`. Do not compare a dev/HMR baseline with a production after run.

Deploy server and built client together; reload tabs to negotiate protocol v2 and receive connection epochs. Older clients cannot submit valid taps to the changed server without the new epoch. Existing deployment is single-process, in-memory: restart clears rooms, so deploy between sessions. Validate the actual VM Caddy config before editing/reloading it. After deployment, use the host panel on the **same physical phone/network with VPN off and on**, record transport/upgrade, at least 30 RTT samples, snapshot gaps and VM CPU/loop figures. That remaining measurement is necessary to attribute the user's network-path difference.
