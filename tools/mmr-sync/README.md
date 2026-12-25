# Local MMR Sync Companion (experimental)

Steam's Dota Game Coordinator has account-private match history. This companion
requests only your own recent Match History and uses the actual `rank_change`
when both it and a positive `previous_rank` are present. No inferred MMR.
The GC is undocumented and may change. This is not a Valve product.

## Windows setup

1. Install Node.js 18+ (prefer a supported LTS) and clone/download the tracker branch.
2. From this folder run `npm install`, then `npm start`. This starts the
   background service only; it does not log in to Steam.
3. Open the local tracker URL printed in the terminal (or the deployed GitHub Pages
   tracker when it has the matching feature). Load your own Dota account.
4. In Overview > Steam MMR sync, click **Connect Steam**. Close Dota 2 before
   starting authorization. The local browser window displays Steam's QR; scan
   with Steam Mobile. Check the login prompt is the session you initiated.
5. Click **Allow MMR sync** after your account has been verified. The authorization
   window returns to the Tracker automatically; there is no terminal pairing code.
   Allow browser local-network access if prompted. The local URL is an alternative
   if the browser blocks cross-origin loopback requests.
6. Leave the Companion running. After Dota exits, it will attempt a sync.
   It checks for the local Dota process every 15 seconds and also checks Steam's
   game-blocked state. It does not use force or kick-playing-session. If a sync
   fails it retains the previous data; it retries after 15 minutes or next exit.
   The initial fetch is bounded to ten 20-match pages, at least 1.1 seconds apart.

Closing the Companion releases its Steam session. QR authorization is required
again for a new process; no Steam passwords or refresh tokens are stored to disk.
The loopback server listens only on 127.0.0.1:8765. QR/authentication endpoints
are local-origin only; the popup transfers a random read-only MMR capability
with account, window, origin and state checks. It does not expose Steam credentials
or allow remote login. Disconnect Steam in the Tracker revokes the local
capability and releases the Steam session when the Companion is reachable.
The tracker caches the recent rank records locally. Pairing is independent of
ordinary manual records and isn't exported in backups.

## Verification

`npm test` runs protocol, mocked GC transport, and local HTTP boundary tests
without a Steam login. The actual Steam session must be checked on a networked
Windows PC before deployment is considered verified. Compare recent exact
changes, including losses and zero values when present, to in-client Rank Change.
Low-confidence/suppressed records stay unknown. Do not approve deployment if a
logged-in Steam session is interrupted or a stored change disagrees with the client.

References: SteamTracking/GameTracking-Dota2 protobuf definitions;
DoctorMcKay node-steam-user and node-steam-session documented interfaces;
Lypheo/ShowMMR (GC history source behavior).
