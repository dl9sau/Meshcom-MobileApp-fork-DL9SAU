# Changelog — MeshCom Mobile App (DL9SAU Fork)

Fork of the official MeshCom App (based on **4.27**). This file documents the
changes of this fork relative to upstream. The in-app version shows
`4.27-DL9SAU-g<hash>`.

## 4.27-DL9SAU (work in progress)

### ⭐ Important fixes

- **DM recipient is now shown.** Received direct messages display
  `sender → recipient`, so you can immediately tell whether a DM was actually
  addressed to you or just overheard — the DM tab also surfaces DMs sent to
  other stations. Previously only the sender was shown, which made foreign DMs
  look like they were meant for you.
- **Chat scrolling & long-press feel right now.** The message menu now opens
  **while the finger is still held** (native long-press feel, ~0.5 s) instead of
  only reacting on release — the old behaviour felt laggy and confusing. A finger
  move cancels the gesture, so scrolling never accidentally opens the menu.
- **VIA-routed messages are sorted correctly now.** Firmware **4.35p** (Jul 2026)
  added a *route-via-a-specific-node* feature: such messages carry a destination of
  the form **`>VIA-node,target`** followed by `:` (text) or `!` (position) — e.g.
  `OE1KFR-7>OE1KFR-1,*:hi` = a **broadcast via OE1KFR-1**. The **last segment is the
  real target** (`*` = broadcast, a number = talk group, else a recipient callsign);
  the VIA node(s) before it are routing. Our parser used to read the whole field, so
  a **broadcast landed in DMs** and a **DM addressed to you wasn't recognised as
  yours** (it vanished under *Hide others' DMs*). Now the **last segment decides**
  (handling both the `:` and `!` separators), and the VIA node stays visible in the
  *via* line in **[brackets]**, set apart from the actual RF relays
  (`🌐 via [OE1KFR-1] → DB0FRI-12`). As 4.35p spreads, these become common. (The
  upstream app fixed the same thing independently — same approach; it drops the VIA
  node from the display, we keep it bracketed.)

### Upstream protocol compatibility (2026-12-21)

- SN1/SN2 node settings registers are read; SN2 keys are merged back into the SN/SN1 stores.
- DM echo strips only the trailing `{NNN}` node PN counter, so `{` inside the text stays intact.
- AppLink status (`AL` answer: on/off, password set, IP/port) is recorded in the Wifi store;
  the fork has no LAN transport, so only the status/flags are kept (no LAN UI).
- Node config JSONs (G/W/I/IS1/IS2/SE/S1/SW/S2/SN/SN1/SA) get store defaults for
  missing/null/wrong-typed fields, and bad JSON no longer takes down a page
  (per-tab error boundary). MH/SN2/AL keep their own (fork-compatible) handling.
- **ACK revalidation against msgNr wrap:** an ACK now marks only the newest own
  message with that number, and only if it was received within the last hour.
  Old rows that reuse the number after a 1024-message counter wrap are no longer
  silently "acked". Optional ACK attribution (`ackCall`) from newer firmware is
  stored and, once set, never cleared.
- In-app version: `4.31-DL9SAU-g<hash>`.

### Features

**Chat**
- **Fremde DMs bleiben sichtbar (bewusste Fork-Entscheidung).** Upstream verwirft
  seit Commit `974b174` (2026-09-29, „drop DMs not addressed to the connected
  node (gateway relays third-party DMs)“) Dritt-DMs, die über ein Gateway
  hereinkommen, komplett. Wir behalten das Fork-Verhalten bei (Amateurfunk ist
  offener Funkdienst in offener Sprache): solche DMs werden **nicht** verworfen.
  Standard bei Neuinstallation bleibt **nur die an mich / von mir**
  (`dmShowAll` aus); wer mitlesen will, kann das wie bisher über „Show others'
  DMs (monitor)“ einschalten.
- **Reading up no longer gets yanked down.** When you've scrolled up to re-read,
  a new message **keeps your place** instead of auto-scrolling to the bottom. A
  small **↓ button** shows whenever you're scrolled up (also handy to get back down
  from the very top); when new messages have arrived below, it shows **how many**
  (a count on the button) — tap it (or scroll down yourself) to jump to the latest.
  Auto-scroll still follows along when you're already at the bottom.
- **Your reading position is remembered.** Each channel (ALL / DM / talk group)
  keeps its **own** scroll position — and returning to Chat **from another tab**
  (Map, Settings …) or **after the app was asleep** now keeps your place too,
  instead of the old reflex of jumping to the bottom. The ↓ count tells you if
  anything came in while you were away.
- **Repeated messages fold into one.** When someone (or you) resends the **same
  text** to the **same conversation** within **~10 minutes** — e.g. moving around
  looking for a better spot — it no longer piles up as duplicate lines. Instead the
  **original message is updated in place** with a **`#N`** counter and a **second
  timestamp** (`· #2 (14:23)`), and the view briefly **scrolls to it and flashes an
  orange ring** so you notice the update. The firmware gives every transmission a new
  message-id, so these aren't caught by the normal duplicate check — this is a display
  fold, **not** silent de-duplication: the same text sent deliberately later, or to a
  different channel, still stands on its own. Counts the window from the **first**
  send. (Works per channel and, for DMs, per exact sender+recipient.)
- **"── new messages ──" divider, and a ↓ button that reads the block with you.**
  A line marks the boundary between what you'd already seen and what's new, so you can
  orient at a glance — including after the app was asleep.
  If you've **scrolled up** to read, your position always wins: new messages never chase
  you down, they're surfaced by the divider and the ↓ count.
  If you're standing **at the bottom**, the channel's autoscroll setting decides — and
  that is the *only* thing it changes. Long-press a channel tab → **Autoscroll to
  newest** (default on):
  **on** = the view follows the conversation live, newest stays at the bottom.
  **off** = the view scrolls along only until the marker reaches the **top**, then stops.
  The marker stays as your "this is where I left off" anchor and the ↓ button shows how
  many are new — good for a busy channel like ALL, where you want to catch up at your
  own pace.
  The ↓ button first jumps to the **start of the new block**, then **pages down one
  screen per tap** so you can read through it. The count stays put while you page and the
  marker keeps marking the boundary even once it's above the viewport, so scrolling back
  up still shows the context.
  In **both** modes the marker marks the boundary until *you* claim to have read it —
  scroll to the bottom yourself, tap the input, or press ↓. The app can't tell whether
  you've actually seen a message that arrived while you were parked at the bottom, so a
  live arrival is **not** auto-cleared (that's what keeps a reconnect burst visible
  after the app has been asleep). After you catch up, the marker **lingers ~5 s** and
  fades. The boundary only appears where it can sit meaningfully: it's never parked
  above the very first visible message (a count spanning the whole list just means the
  whole list is new — e.g. in the DM tab with a narrowed To-callsign view), and it never
  displaces the **date row** — a day-boundary date panel stays visible on top of it when
  both meet, so overnight you still see yesterday/today at a glance.
- **Composing while scrolled up stays put.** Opening the keyboard (tap the input,
  *To*-callsign, or **Reply**), dismissing it, or closing a dialog no longer yanks you
  to the bottom — so you can keep a message you're **referring to** in view while you
  write. Your own sent message only jumps to the bottom if you were **already** there.
- **Sharper 🌐 "from the wider network" marker.** MeshCom's gateway flag alone
  over-reports "internet" — a gateway that merely *relays* a local HF message on its
  way to the server also sets it. The 🌐 now appears only when the **sender isn't a
  confirmed local HF station**: no globe if we've heard the sender directly (0 hops),
  hold a recent position for it, or it relayed an HF position (position packets aren't
  fed back from the internet, so their whole path is HF — and we learn those relays as
  local too). It also **self-corrects**: if a message showed the 🌐 but that sender
  *later* beacons on HF, the globe is removed retroactively.
- **Clear (✕) on the To-Callsign field** — no more holding backspace to erase it.
- **DM live filter by the To-callsign.** In the DM tab, whatever you type in the
  *To* field **narrows the view to that conversation** — so you see just the dialog
  with the station you're writing to. It doubles as a **callsign lookup**: a partial
  `DL1AA` surfaces the matching messages so you can complete the call (`DL1AAB-12`).
  Case-insensitive, matches sender **or** recipient. The DM tab turns **yellow** while
  the filter is active (a reminder it's on; the green new-message marker still wins).
  Transient — **not saved**; clear the To field (the ✕) to see all DMs again.
- **Green "unread" dot on the Chat tab icon.** When a genuinely new message
  arrives while you're on another tab (Settings, Map, Mheard …), the bottom Chat
  icon gets a small green dot so you notice something's up — **regardless of
  whether that channel is muted or only beeps**, and **including the channel that
  happens to be the selected segment** (you're not actually looking at it while on
  another tab). It stays on as long as **any** channel is still unread (has a green
  segment marker) and only turns off once **all** channels are read; it mirrors the
  in-chat green segment markers exactly.
  **Not** shown for discarded channels or filter-blocked messages (an @mention of
  you still counts), and **never** triggered by the startup DB-fill — only real
  new live messages.
- **DM tab shows only your own DMs** by default (to/from you). Long-press the DM
  tab → *Show others' DMs* to reveal all overheard DM traffic (monitoring).
- **Compact one-line message header** (now the **default**): `sender (via …) ·time`,
  DMs also show the recipient. Toggle back to the legacy multi-line header in
  *Settings → Advanced Settings* (a **Message header: compact/legacy** button —
  compact is the blue default).
- Configurable **block filter** for channel messages — block by **callsign** or
  **text pattern**: `Wort` (whole word), `^start`, `end$`, `*wild*card`
  (case-insensitive, UTF-8/emoji/multi-line aware). Works in the **ALL/broadcast
  channel and every talk group**; **personal DMs and your own messages are never
  blocked**. You can add **any number of rules — one per line** — in the callsign
  and text fields separately. Manage in *Settings → Message Filter*, or use quick
  **Filter Call / Filter Message** on a message. (Removing a rule is done in
  Settings — a blocked message is hidden and can't be long-pressed.) Blocked
  messages also raise no notification. **Optional per-channel scope** as the first
  field of a rule (backward compatible — no prefix = all channels): `#ALL` / `#*`
  (only broadcast), `#262` (only TG 262), `#ALL,262` (those two), `#!60` (all but
  TG 60). E.g. `#!60 *Wetterbericht*` blocks "Wetterbericht" everywhere except the
  weather TG 60.
- **Allow list (whitelist) in addition to the deny rules.** A separate *Allow*
  field (same text notation). It **requires a `#channel` scope** — in that channel
  **only** messages matching an allow rule are kept, and an **allow match wins over
  a deny** — so `#60 *wetter*` keeps "Wetterbericht Berlin" in TG 60 even with a
  global deny `*etterb*`. A scopeless allow line is **ignored** (otherwise it would
  flip *every* channel into whitelist mode and hide almost everything). A `*` pattern
  with a scope turns content filters **off for those channels** — e.g. `#60,ALL *`
  = no content filtering in TG 60 and ALL (comma-separated scopes work everywhere).
  Check **sequence: callsign-deny → allow → text-deny** (callsign-deny runs first, so
  it stays the escape hatch to drop a spammer inside a whitelisted channel). Stored
  alongside the deny rules (`ftype='allow'` in the MsgFilters table).
- **Master on/off switch for the whole filter** (*Settings → Message Filter*, top).
  Off shows **everything** — callsign-deny, allow and text-deny all bypassed — with
  no rule deleted; flip it back on and your rules are exactly as before. Persisted as
  `filtersEnabled`; the chat view refreshes immediately on toggle. (This is the way
  to turn filtering off — no scopeless-allow trick needed.)
- **Per-channel notifications & visibility — long-press a channel tab.** One
  in-app menu per tab (All, DM, each talk group), so it works the same on Android
  and iOS with nothing stuck in the OS. A one-time hint points out the gesture.
  - **Notification level per channel** — `disabled` / `sound` / `sound and banner`.
    On Android these route to two OS notification channels (a *sound* one and a
    *sound + pop-up* one) you can further tune in Android settings; iOS has no
    channels, so it offers only `disabled` / `sound`. Muting keeps the green
    new-message indicator; a small **🔔** marks the tabs that notify. Quiet by
    default: **only DMs (and @mentions) notify**, ALL and talk groups are off until
    switched on. **DMs and @mentions always use "sound and banner".**
  - **Discard** (All / a talk group) — **hides** that channel's messages **and**
    its green indicator + beep, without de-configuring it; the tab is dimmed and
    the 🔔 is hidden (discard overrides notify).
  - **DM notifications are a tri-state**: **none / my DMs (and mentions) only /
    all DMs and mentions** (the last also beeps for overheard DMs).
  - **@mention notifications.** When someone mentions your callsign in a channel
    (`@DL9SAU`, `@DL9SAU:`, `@dl9sau-12`, case-insensitive, anywhere in the text),
    it **beeps through the channel's mute/discard** — a mention has priority. It's
    governed by the DM setting above (silent only when that's *none*), so there's
    no extra channel menu item to fiddle with.
  - **DM tab: "Show others' DMs"** (monitoring) lives here now (an **👁** marks
    it) — moved out of *Settings → Chat Display*. Your own DMs are always shown.
  - DMs and mentions match your **base callsign with any SSID** (`DL9SAU`,
    `DL9SAU-12`, `DL9SAU-13` all count as you) — senders may not know which device
    you're on, and you may run several.
  - **Mention in a discarded channel is surfaced.** A message that @mentions you
    stays **visible** (and gives the green new-message marker) even in a channel
    you've discarded — it already beeps, so instead of a ping with nothing to show,
    you can see who mentioned you. The channel's other messages stay hidden.
  - If you're **already viewing that channel** (app in front, chat open, same
    segment), a new message there raises **no system notification at all** — no
    banner, and **no entry in the notification shade** (you can already see it). If
    you've **touched or typed within the last 30 s** you're clearly watching, so it
    stays **fully silent**; only if it's been idle ≥ 30 s does it play a short
    **in-app beep** (just a sound, no notification) to catch your eye.
  - **Notifications no longer pile up.** Each channel keeps a **single** entry in
    the notification shade — a new message **replaces** the previous one instead of
    stacking dozens of old ones. Coming back to the app **clears** the shade, and
    **viewing a channel clears that channel's** entry (you've just read it).
- **Reply** appends a compact reference at the end of your text (mention style
  follows **MeshcomWebDesk** — `@call text`, **no colon**):
  - another person's channel message → **`@call [HH:MM] `** (mention + that
    message's time);
  - your own channel message → **`[HH:MM] `** (time only, no self-mention);
  - a DM (yours or the partner's) → **`[HH:MM] `** (recipient is already clear).
  The reference is **appended where you're typing**, so you can **interleave**:
  reply to one, type your answer, reply to another — each reference keeps **its own
  time** (`@call1 [t1] ack @call2 [t2] answer`). If you instead tap Reply several
  times **without typing anything between**, it collapses to a plain **`@call1
  @call2 ` mention list** (per-message times dropped, deduped). The @mention is
  matched anywhere in the text on receive, so referenced stations are still notified.
- **Tap** (short press) a DM message to **prefill the To-Callsign** with the
  conversation partner (their call if they wrote it, the recipient if you did).
- **Ack status is explicit now.** Your own messages keep the familiar *sent* (✓),
  *heard* (cloud) and *acked* (cloud+check) icons, but an own direct message that
  gets no ACK within **6 minutes** now flips to **unconfirmed** (⚠) instead of
  looking still-sent. When the firmware attributes the ACK (4.41a+), the
  acknowledging station (`ackCall`) is shown next to the icon.
- **Resend** for your own *unacknowledged* messages — sends directly, no retype.
  Offered until a real **ACK** arrives (cloud-with-check), so it stays available at
  the intermediate "heard via gateway" state (plain cloud, `ack` 1) — only a true
  acknowledgement (`ack` 2) hides it.
- **🌐 via Gateway** marker: messages that already travelled via an MQTT gateway
  (header byte 6, bit `0x80`) are flagged in the chat bubble. The marker now has a
  **nuance**: a gateway sets the bit on ~everything it relays, so it can't tell
  "reached me via internet" from "gatewayed upstream but I heard it on HF". If the
  whole message path (sender + via relays + VIA node) is in your **recent HF
  horizon** (sender heard directly, or every path node seen on HF in the last 24 h),
  the globe is shown **dimmed** — very likely local despite the bit. Solid globe =
  bit set and path not confirmable as local; no globe = definitely local (bit unset).

**Map & Heard**
- **"MY STATS" panel** — in the **Info** tab and as a floating panel on the map
  (📊 button). A quick, at-a-glance summary of what
  you've received **since connecting**: **`#msg`** (text messages from others,
  de-duplicated, split into **hf** = local RF vs **gw** = reached you from the wider
  network) and **`#pos`** (position beacons — always RF), so you can compare *user
  messages vs. beacon load* at a glance; **unique callsigns** heard (HF vs gw); and a
  **me** line — your own **`#msg` sent** and **`#pos` heard-back** (beacons of yours
  that came back over RF), plus **`#ack`**: how many of your messages came back
  confirmed, split the way the firmware itself reports it — **`repeated-only`** (your message
  came back over the air *and* nothing acknowledged it) against **`acked`**. The two are
  independent observations, not steps of one ladder: an acknowledgement arriving first
  suppresses the relay report, and a relay may never be acknowledged. Every ACK the app
  receives belongs to one of your own messages — the node only forwards it when it matches
  something you transmitted — so this reads as "how much of what I sent got through". Counts are de-duplicated (the firmware only forwards the
  first copy of each packet), so they're *unique* messages, not airtime. (What the
  firmware doesn't expose — packets you relayed, gateway throughput, airtime — isn't
  shown; noted as a firmware wishlist.)
- **Gateways are identified and marked orange on the map.** MeshCom never says which
  node is an MQTT gateway, but the `gw` bit plus the route path give it away: the bit is
  set only by a node that relays *as* a gateway or injects a message from the internet,
  never by a node for its own traffic. So a gatewayed message with **exactly one relay**
  proves that relay is a gateway, and one whose **sender is not confirmed local** was
  injected by the first relay in its path. Both cases are recorded; the ambiguous one
  (local sender, several relays) deliberately is not. Gateways get a **darkorange marker**
  — own station stays purple, direct neighbours green — and the node overlay gains a
  **`Relayed:`** line that says how much traffic a node carried for you — **`128 pkts (12 from internet)`** for
  *any* relay, not just gateways — the bracketed figure being the subset it fed in rather
  than picked up off the air. (The count of packets carrying the `gw` bit is deliberately not
  shown: the firmware sets that bit both for injecting and for merely repeating, so the
  number mixes the two and explains nothing.) Next to it, **`Heard via`** keeps counting
  unique *stations* — both units are now spelled out, because the two lines look alike. The all-time figure
  is rebuilt on startup from the stored messages, so it is there right after a restart.
  A **second, weaker detector** fills the gap the first one leaves open: whoever stands
  directly in front of a relay in a path was heard by it on RF — so a node that puts
  **more different senders on our air than the number of neighbours it advertises itself**
  (`/N` field, Mheard `NCNT`) must have fed some of them in from the internet. Sharpest at
  `N1`, where the second differing sender already gives it away; compared only inside the
  12 h its own list covers. That is a heuristic, not a proof, so it is kept out of the
  count and off the map colour — the overlay just says
  **`GW: probably (7 senders relayed, advertises 5)`**.
- **How much of what a node sends do you actually hear** — a reception quota per node,
  from the one beacon with a dependable interval. Every node announces itself every
  **15 minutes** (the firmware `HEY`), and that interval is fixed: not smart-beaconed, not
  tied to movement, not affected by how chatty the node is. HEY never reaches the app as a
  packet — but the firmware writes a *heard* record for every RF reception and names the
  packet type in it, which is where the count comes from. So the node overlay and the
  **Heard list** gain **`HEY: 11/12 (92%) · relayed 3`**: what arrived against what should
  have, plus how many *foreign* announcements that node forwarded — i.e. how much it carries
  for the mesh. **Position beacons** get the same treatment (**`Pos rate: 8/10 (80%,
  ~30 min)`**), but their interval is estimated per node instead of assuming the 30-minute
  default — and where a node's spacing scatters (smart beaconing, movement) it says
  **`irregular (30-180 min)`** rather than invent a percentage — with the gap range
  that led to that verdict, so the word carries its own reason. It is not a quality
  judgement: it means "no honest percentage possible here", not "bad link". Both are upper bounds: a missing beacon
  can also be the sender's doing, so 100% means "nothing detectably lost". MY STATS gains a
  **`#hey`** line with the totals.
- **Long messages are put back in order** — the parts of a split message can arrive in any
  order over a mesh, and were then read that way. They are now sorted by their `(i/n xx)`
  marker and gathered where the FIRST part landed, so the message stays in the context it
  belongs to. Nothing is merged, dropped or invented: a missing part stays a visible gap,
  and one that arrives later slots into place.
- **Unacknowledged parts of a long direct message are resent automatically** — the node
  itself gives up after three tries in two minutes; the app follows with three more at
  **5, 15 and 40 minutes**, then stops. Only for direct messages (a channel message has no
  recipient acknowledgement, and guessing would fill the channel with duplicates), only for
  parts of a split message, only within the running session. It happens silently: the
  resent copy folds into the original line, which counts the attempts. Can be switched off
  in the settings.
- **MY STATS says how long it has been counting** — the heading reads
  **`totals since app start · 1d 23h 3min`**. A duration, not a start time: you can judge
  "is 200 packets a lot?" against it directly, without first working out the difference to
  the current clock.
- **Booked talk groups per node** (`Grp: 232, 2321`) — the talk groups a node has
  subscribed to (from the firmware `R=` field) are shown in the **map node overlay**
  and the **Mheard list**, and persist across restarts (ported from upstream: a
  `groups` column on Positions, mirrored into the runtime store like hops/path).
- Node detail overlay reworked: **Age**, **Dist** (km to you), **SNR/RSSI** (for
  directly heard nodes), **Hops**, **Path** (origin dropped, wrapped after 2
  calls, `direct` for direct nodes), **#pos / #msg** counters and — for directly
  heard nodes only — the **Neighbours** count (`current (max N)`, same as the
  Heard list). Empty sensor values (0 / n.a.) are hidden.
- **Relay-neighbour count** fallback when the firmware reports `NCNT = 0`: shows
  the nodes relayed via that neighbour as **`current (max N)`** — the live count
  for this session plus the all-time total, which is reconstructed on startup from
  the stored positions so a restart no longer drops it to a low value (`≈N` when
  the two are equal). The firmware neighbour count now has **two sources** — the
  Mheard `NCNT` and the position `N` field — and the **larger value wins** (before
  the relay fallback kicks in).
- **Full hop path on the map.** The map's line toggle (FAB) now draws, when a
  node is selected, that node's **whole route** as a line — `you → neighbour → …
  → origin` (green), instead of only the line to your direct neighbour. Hops with
  an unknown position are **bridged with a grey dashed segment**. The map
  **auto-fits** to the path (nodes at `0.00/0.00` are treated as unknown, so they
  never distort the zoom). With no node selected the toggle still shows the
  neighbour overview. Clicking a node re-targets the line to it (updates live as
  new packets change the route), and closing the info card keeps the line so it
  no longer hides the hops. While a path is shown the info card is **compact**
  (Age, Dist, Lat/Lon, Alt, Hops, Path, Close — plus **SNR/RSSI for a direct
  link**) to free up the map.
- Tab renamed to **"Heard Direct Nodes"**.

**Settings**
- **GW TGs (last 24h) hint** above the group slots: a merged, numeric, ascending
  list of the talk groups other nodes have broadcast in the last 24 h — a discovery
  aid (esp. for newcomers) to pick which TGs to subscribe to. Read-only; never
  touches your slots.
- **Node command console** (*Advanced Settings*): send a raw **`--command`** to the
  node like the web/serial CLI — one free field (`--` is prepended if you omit it).
  The node's `--…` reply is shown below with a green ✓, or *no response* on timeout.
- **Message header chooser moved** to *Advanced Settings* as a button
  (**compact** = blue default / **legacy** = outline), out of the old *Chat Display*
  section.
- Clearer *GPS-Position* button labels: **GPS-Chip**, **SmartBeaconing (track
  on) / Fixed Pos Interval (track off)**, **Send POS LoRa-APRS**, **GPS-Status**.
- **Node UTC-Time-Offset: "From phone" button.** Instead of typing the offset by
  hand (and forgetting to change it at the DST switch — a manual `1` in summer put
  every node time 1 h off), one tap fills it from the phone's own time zone, which
  already reflects the current location *and* daylight saving, then sends it to
  the node.
- **Group Subscription labels (memory aid).** Each slot now accepts an optional
  text label after the number, e.g. `262 DL` or `9 local (rf-only)` — a reminder
  of what a talk group is. **Only the number is ever sent to the node**; the label
  is stored app-locally **keyed by TG number** (not per slot), so it never attaches
  to the wrong group when a slot changes. A label **sticks to its number**: it
  survives slot changes and is restored when you re-enter that number. Typing just
  the number (e.g. `9`) **keeps** its label; `9 -` **clears** it; Reset wipes all.
  Empty slots show example placeholders (MeshCom TG numbers): `9 local (rf-only)`,
  `20 DACH`, `262 DL`, `232 OE`. (Labels are device-local — the firmware has no
  label field.)
- **Repurposing a group slot clears its old messages.** Changing a slot to a
  *different* number (e.g. `20` → `21`) or setting it to `0` deletes the previous
  TG's stored messages — they were received under the old number and are stale for
  that slot. A pure **label change** (same number) keeps the messages; a slot swap
  (a number that just moves to another slot) keeps them too.

**App / Build**
- **Foreground service to keep the mesh alive in the background.** While the BLE
  node is connected a foreground service runs (quiet persistent "MeshCom background"
  notification), so the **BLE connection stays up and no messages are lost** — the
  backlog is delivered when you reopen. It uses the **`location`** service type
  (honest: MeshCom already uses GPS for beaconing, so beaconing keeps running too)
  and asks for the location permission when you switch it on — Android refuses a
  location-type service without it (**no tracking**). On Android 11 and older that
  grant already exists, because BLE scanning itself requires it there.
  Built on the MIT `@capawesome-team/capacitor-android-foreground-service` plugin.
  *Live* background notifications have a hard limit though — see **Known / parked**.
- **Keep screen on (monitoring mode)** — *Settings → Advanced Settings*. Keeps the
  screen lit while MeshCom is open, so the WebView JS is never paused → messages and
  notifications come through **live, without any Doze gap**. Costs battery (screen
  stays on); off by default. Built on the MIT `@capacitor-community/keep-awake`
  plugin (`FLAG_KEEP_SCREEN_ON`, no extra permission, no tracking).
- **Capacitor 8** (upgraded from 7, aligned with upstream) — new SDK/plugin baseline.
- App version shows the fork id + short git hash: `4.27-DL9SAU-g<hash>`.
- GitHub Actions workflow builds a debug APK named
  `Meshcom-<version>-DL9SAU-g<hash>.apk`.
- **Stable debug signing** (committed keystore): a new build **installs over the
  previous one without uninstalling** — the database and BLE PIN are kept.
- **Single rolling release** at a fixed `wip-latest` tag: always the newest build,
  at a stable link, so the Releases list can't show a stale build on top (GitHub
  sorts that list by tag name, not by date). The git hash stays in the APK name
  and release title.
- Real MeshCom icon generated in CI + fork app name **"MeshCom DL9SAU"**.
- **Own package name `de.dl9sau.meshcom`**, so the fork **installs next to the
  original app** instead of replacing it — upstream's `io.ionic.meshcom` made Android
  treat both as the same app, and testers had to uninstall the official one first.
  One-time cost when moving from an older fork build: the old install stays behind as
  a separate app and receives no further updates, and settings (including the Android
  notification settings) have to be made again. The message database is not carried
  over either — **and with it the stored BLE PIN**: if your node has a BLE code set,
  the first connection attempt ends in "Node disconnected" until you re-enter the code
  with the **key icon** next to the device name on the Connect page. That hint is now
  part of the disconnect message.
- **BLE scanning works on Android 12 and newer.** The scan permission is now declared
  as `neverForLocation`, matching what the app already told the Bluetooth plugin.
  Without it Android silently withheld every scan result unless the location
  permission was granted — the app asked only for "Nearby devices", so the device
  list simply stayed **empty, without any error**. Android 11 and older are
  unaffected (they have no such permission and keep asking for location).
- **No more empty bars above and below the app on Android 15+.** The system-bar area
  was reserved twice — once by the edge-to-edge plugin, which insets the web view
  itself, and once by Ionic, which added safe-area padding to header and tab bar
  because of `viewport-fit=cover`. The latter is gone.
- **About / Open Source Licenses** on the Info tab: author credit
  (*Thomas Osterried DL9SAU &lt;dl9sau@darc.de&gt;*), links to the fork, the
  upstream app (rainerfritz), the MeshCom project and the MIT firmware, plus an
  attribution note for the bundled free/open-source libraries (fulfilling the MIT
  notice duty).

### Fixes

- **DM with an empty To field no longer eats your message.** If you composed a
  (long) DM but forgot to fill the *To* callsign and hit Send, the text was sent as
  a plain channel message **to ALL** (publicly!) and the box cleared — your private
  DM was gone *and* broadcast. Now Send is **blocked**, the **text is kept**, the
  cursor **jumps to the To field**, and a short toast says to add a recipient.
- **No more empty / whitespace-only broadcasts.** Sending a blank (or spaces-only)
  message no longer posts an empty message to ALL. Outgoing text is cleaned first:
  each line is **right-trimmed** (trailing spaces/tabs removed) and trailing blank
  lines dropped, while **leading indentation is kept** (e.g. `  ^typo at pos 3`). If
  nothing but whitespace remains, nothing is sent.
- **Log button dead after sleep/tab-switch.** The Info-tab *Log* modal had no
  `onDidDismiss`, so when it was closed by anything other than its *Close* button
  (leaving the tab, the resume lifecycle, hardware back) the `isOpen` state stayed
  `true`. Pressing *Log* again then set it to `true` once more — a no-op — so the
  window never reopened (the button only flashed). It now resets the state on every
  dismiss.
- **Notifications were silent.** The Android channel referenced a bundled custom
  sound (`morse_r.wav`) that never made it into the build, so the channel was
  created without a sound — and channel settings are immutable once created. The
  channels are now recreated (fresh ids) using the **default notification sound**,
  so notifications actually beep. Also: a proper **white notification icon** (the
  logo silhouette) is generated in CI, replacing the generic "i" fallback.
- Message action menu: **Direct Message is greyed out on your own messages** (you
  can't DM yourself; on a group message it used to prefill the group number).
  **Copy Text** moved further down, below the primary actions.
- Map overlay: the **Close** button is now shown in the collapsed ("Less")
  state too, not only when expanded.
- Map overlay: **buttons (Close / More / DM) now react on the first tap.** The map
  was treating a touch on the card as the start of a pan and swallowed the click
  (the button flashed but nothing happened, often needing 2–3 taps). The overlay
  is marked `pigeon-drag-block` / `pigeon-click-block`, and the buttons detect the
  tap themselves on `touchend` (with a small movement tolerance) instead of
  relying on the browser's flaky synthesized click on a small target.
- Connect: after changing the BLE PIN on a connected node (`--btcode`), show a
  hint to close/reopen the app if reconnect fails (the node needs a moment to
  apply the new code, which an immediate reconnect can race).
- Chat: dropped the redundant origin (sender) from the `via:` path — it equals
  the from-call already shown, so only the intermediate hops are listed now.
- Message filter: Unicode-aware whole-word boundaries (patterns starting/ending
  with punctuation or containing umlauts/emoji now match correctly); trim the
  callsign before the block-list lookup.
- Mheard: `Dist: -1` (firmware "unknown" sentinel) → `n.a.`; `#pos` and `#msg`
  aligned on one row.
- Build: declared the missing **date-fns** dependency; added the missing
  **BPIN** default in `ConfigObject`; use **JDK 21** (Capacitor 7 requirement).

**Storage / persistence**
- The **Heard list** and per-node **hops/path** now **survive an app restart**
  (new Mheard table; hops/via columns on Positions) instead of being lost.
- **Configurable retention per category** (*Settings → Data Retention*, days,
  `0 = unlimited`): ALL/broadcast, talk groups (TGs), *DMs: for me*, *DMs: others*,
  positions (map) and the Heard list — each with its own value. Saving prunes
  immediately. Own callsign is persisted so DMs for me can be told apart from
  others'. Positions are kept **7 days** by default (a week-long trip keeps all
  collected map nodes), while the Heard list and others' DMs stay at **2 days**
  so they reflect what's heard *now*.

### Known / parked

- **Live notifications while the phone is deep-asleep — an Android limitation that
  needs a redesign beyond this fork.** This concerns the **Android** OS specifically:
  with the screen off, Android's **Doze** suspends and eventually evicts the app's
  **WebView / JavaScript** entirely (overnight it is a full cold reload on reopen).
  Everything that turns an incoming packet into a notification lives in that
  WebView/JS today — **BLE receive, frame parsing (what is it: ALL / talk-group /
  DM), the per-channel notification level, mute / discard, @mention, and the
  block / allow filters.** The **foreground service keeps the process (and the BLE
  link) alive, but not the WebView JS** — so during deep sleep a message is received
  natively, queued, and only parsed + notified once the app is reopened.
  - **The fix is an Android architecture change (upstream territory, not a fork
    add-on):** move the whole **receive → parse → decide → notify** pipeline into the
    **native foreground process (Kotlin)**, so an incoming BLE frame is parsed and the
    notification posted **natively, without the WebView**. i.e. the message parsing
    (classify the message, look up the channel's signalling level, is it discarded,
    filters, …) has to move out of the WebUI into that native service.
  - **Tried, does NOT close the gap:** the MIT `@capawesome` foreground-service plugin
    (keeps the process, not the JS); a partial wake lock (does not un-pause the
    WebView); Android's wake-on-BLE `PendingIntent` (only for advertisement **scans**,
    not a **connected GATT** stream — which is what MeshCom uses); **Keep screen on**
    (works reliably, but the screen stays lit → battery, not for overnight).
  - **iOS differs:** Core Bluetooth's `bluetooth-central` background mode can wake the
    app for a known peripheral, so the approach there would not be the same as Android.
  - Shipped mitigations available today (see *App / Build*): the **foreground service**
    (keeps BLE alive, no message loss) and **Keep screen on** (reliable live signalling
    while the app is open).
