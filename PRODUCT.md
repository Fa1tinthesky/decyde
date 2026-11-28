# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Static HTML/CSS/JS served from localhost. The existing map in `graphics/map.html` uses Leaflet 1.9.4 with Esri Dark Gray tiles (CARTO needs an API key). The incident replay extends this map (approach A, chosen 2026-11-28). It must be served from `http://localhost:8000`: Verhaert Connect's CORS allows that origin, which the browser needs to publish alerts.

## Users

- **Primary user (real product):** security and operations staff in a **cable operator's control room**, at a grid operator or telecom / pipeline cable owner (e.g. Fingrid, Elering, Cinia, Arelion). They watch their own subsea assets and decide when to escalate to the coast guard.
- **Pitch audience (now):** judges at the 12th CASSINI Hackathon, Prague, 27–29 Nov 2026. They score relevance (must use Copernicus / Galileo / EGNOS), innovation (customer and business) and team, a third each. The demo gets about 2 minutes, clicked live by a presenter.

## Product Purpose

Detect ships that threaten Baltic seabed infrastructure (telecom and power cables, gas pipelines, offshore wind export cables) early enough to act. That means loitering, slow drifting or dragging an anchor over a cable. Success: an operator gets a trustworthy alert before a cut, or at least before the second cut. In the Yi Peng 3 case (Nov 2024), about 18 hours passed between the first cut and the second.

## Positioning

- **Layered evidence, not one feed.**
  - AIS behaviour rules raise a suspicion.
  - A network of listening buoys (hydrophones) confirms it acoustically: the buoys tell an anchor dropped from an anchor dragging, and hear ships that switched AIS off.
  - Copernicus Sentinel-1 radar and Kinéis Kin'Trust63 give a position independent of AIS, against spoofing.
  - Galileo OSNMA gives authenticated positioning for our own buoys.
- **Built on EU space infrastructure, at an affordable price.** Windward, the main incumbent, sells into the same compliance need. This product is EU-sovereign, built on open data, and priced for mid-size operators.
- **Keeps working when networks fail.** The buoys report over the Kinéis satellite link (~400 MHz uplink, verified) plus other bands (e.g. LoRa 868 MHz relay between buoys), so a single jammer can't silence them. Buoys going silent is itself an alarm.

## Operating Context

- **Control room:** alerts at levels CLEAR / WATCH / WARNING / ALERT, delivered as push and web notifications through Verhaert Connect (AllThingsTalk) and its Glance mobile app. Evidence is kept for courts and insurers: lawyers, prosecutors (cf. the Eagle S jurisdiction case) and insurers.
- **Regulatory driver:** the EU CER Directive. Critical entities were designated from 17 Jul 2026 and need a resilience plan covering detection by about May 2027.
- **Pitch setting:** a laptop on the venue projector (~1920×1080, viewed from several metres in a lit room). The presenter clicks scenes live, within a 2-minute budget:
  - **Core:** Yi Peng 3 as it happened, then the same night with the system.
  - **Bonus:** jamming attack.
  - **Q&A extras:** dark ship, spoofed position.

## Capabilities and Constraints

- **Working today:**
  - A live AIS snapshot from Digitraffic, which covers Finnish waters only.
  - A rule funnel: 999 ships → 106 flagged by the naive rule → 13 cargo ships and tankers. An anchorage-zone rule is still missing.
  - Cable, pipeline and wind-farm layers (TeleGeography, EMODnet).
  - A Verhaert Connect virtual device, "C-Lion1 (Helsinki-Rostock)", with assets `alert_level` (0–3), `alert_message`, `ships_over_cable`, `nearest_ship` and `ship_location`, published by `att/cablewatch_att.py`. A rule on it sends push notifications to phones.
- **Kinéis kit:** a Seeeduino Lotus (Grove kit, which has a sound sensor that stands in for a hydrophone) with a KIM1 shield. It sends straight to Verhaert Connect.
  - Payload: exactly 23 bytes.
  - About 96 bytes per hour, because a satellite passes roughly hourly (figure from the hackathon team).
  - It only works outdoors during a pass.
  - Planned packed payload, 9 bytes: type, level and battery bucket (5 % steps, 31 = USB/unknown) in one byte, peak, count, minutes since event, temperature, sequence number.
- **Concept only, not built:** the hydrophone buoys, the multi-band relay and the jamming localisation.
- **Historical AIS:** the Danish archive (aisdata.ais.dk) is live, but probably doesn't reach the cut sites east of Gotland. The Yi Peng 3 track is reconstructed from public reports unless real positions are obtained.
- **Undecided:** the final product name, pricing (hypothesis only), buoy density and placement, and anchorage-zone data.

## Brand Commitments

- **Name:** "Cable Watch" is a working title. The final name is still open, so don't build identity around it.
- **Assets:** no logo or brand colours exist yet.

## Evidence on Hand

- **Pitch graphics** in `graphics/`: `1-baltic-map.png`, `2-how-ships-hide.png`, `3-how-it-works.png`, `4-false-alarm-funnel.png`, plus their HTML sources.
- **Data** in `graphics/data/`: AIS snapshot (27 Nov 2026), cables, pipelines, wind farms, flagged ships (106 → 13).
- **Customer research:** `customers.md` (prospects by tier, with sources). Kinéis questions: `kineis-questions.md`, `kineis-pricing-questions.md`.
- **Sourced incident facts:**
  - Estlink 2: €50–60M repair, 7+ months outage, €105M claim.
  - Yi Peng 3: cut BCS East-West Interlink and C-Lion1, 17–18 Nov 2024.
  - Fitburg / Elisa: Dec 2025 – Jan 2026.
  - Offshore wind: cables are ~80 % of insurance claim value.
- **Absent, never fabricate:**
  - customers or testimonials
  - measured detection accuracy
  - real buoy hardware
  - real Yi Peng 3 AIS positions (until downloaded)
  - validated pricing
  - Kinéis coverage of the Baltic

## Product Principles

1. **Fewer, truer alarms.** A control room drowns in false positives. Every layer exists to turn a suspicion into confirmed evidence, not to add noise.
2. **Honest about what's real.** Reconstructed tracks, simulated scenes and concept hardware are always labelled as such, for judges and for customers.
3. **Act before the second cut.** Time to a decision is the metric that matters: show the hours an alert buys.
4. **Resilient by design.** Assume jamming, spoofing and dark ships. Silence and inconsistency are signals in their own right.
5. **EU space at the core.** Copernicus, Galileo and Kinéis are load-bearing, not decoration.

## Accessibility & Inclusion

The pitch demo must be legible on a projector from several metres in a lit room: large type, high contrast, and no meaning carried by colour alone (alert levels also get text labels).
