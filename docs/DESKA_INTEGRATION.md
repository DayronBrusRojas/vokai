# Deska integration

Checked on 2026-12-10 against [Build panels](https://www.deska.dev/docs/build-panels), [SDK](https://www.deska.dev/docs/panel-sdk), [MCP](https://www.deska.dev/docs/panel-mcp), [coding agents](https://deska.dev/docs/coding-agents), [recipes](https://deska.dev/docs/panel-recipes), [manifest](https://www.deska.dev/docs/panel-manifest), and [artifacts](https://www.deska.dev/docs/artifacts).

## Mode A · Native panel

1. The panel stores a small source request and calls `deska.agent.offer` with structured data. It can offer before a connected task exists.
2. The user invokes Send to task and confirms exactly what will go. With an existing connection it becomes a task message. Otherwise Deska prepares a new-task draft for the user to start. A panel offer cannot press Send to task, start a run, choose a provider silently, or assume credentials.
3. The authorized task interprets the passage and uses allowed tools. A locally installed and enabled panel exposes its explicitly declared MCP actions. `submit_deck` is a typed write and returns acknowledgment only. The panel registers `agent.action` before readiness, checks the matching source and request ID, and stores it through the SDK.
4. The full panel can later offer a URL as data. A supervised task with authorized web access may fetch it and return limited verified evidence. The Phase 1 probe sends and verifies pasted text only. Deck editing and study UI come later.

The `agent` permission is incompatible with network hosts, embeds, signed-in embeds, account and open URL. This carries across versions of a package ID. Rooms and sync can be allowed by Deska, but the probe uses only `agent`. No remote scripts, direct database, cookies, hosted app embeds or remote model fetch in this mode. Mobile and remote panels do not get a connected task in the documented scenario. Use approved local assets and notes, with user-controlled export.

The SDK 7+ reference lists 50 MB per package for JSON storage and 32 MB per value. Trial storage is 5 MB, and older SDKs have lower call limits. The file API lists 32 MB per file, 256 MB or 2,000 files per package, and 1 GB across panels on the device. Treat these as ceilings and use `storage.usage()` at runtime. Storage is device-local and last-writer-wins. Use per-deck keys before concurrent multi-deck support. Files are binary blobs, referenced by ID in JSON. An MCP image input accepts supported images up to 10 MB. General audio delivery cannot be assumed through an image-only MCP file field. A panel can import authorized WAVs from a user file picker and store those through `deska.files`. The local Kokoro model alone exceeds practical package limits.

## Mode B · Standalone

Next.js controls account scope, jobs, adapters and PostgreSQL reads and writes. It uses only credentials or explicit official consent obtained for the integration. It can share domain schemas and prompt versions with the task exchange. Deska account and tool permissions do not extend into the website.

## Probe and delivery status

The local package is in [deska/spike](../deska/spike). No panel with MCP was installed and allowed in this session, and the available tools enumerate and call installed panels without a load/install operation. The protocol test invokes a fake host and verifies matching request, evidence rejection and idempotent replay. It does not verify desktop transport.

For the live check, load `deska/spike` in **Build a panel → Load a folder**, use the documented action test, and allow MCP before trying a supervised task. Prepare the sample, send it with the Deska confirmation, then submit the result through `submit_deck`. Reopen the panel and verify persisted content. Record the live trace separately. Distribution is via the Community Panels review flow with screenshots and version increments. The Deska documentation artifact is separate from the panel package and MCP.

## Phase 2 and Phase 3 status

Vokai is standalone (`Next.js` + `PostgreSQL` + `worker`). In Phase 3, additional Deska panel, Community Panels or live MCP integration work is **paused from the critical path** so effort stays focused on phonetic precision, hybrid conceptual visuals, editorial UI, and free-tier provider flexibility. The existing `deska/spike` package, manifest and protocol unit test remain intact and untouched for future Phase 4 reactivation. Local browser verification uses `deska_runtime` (`preview_*`), separately from the panel protocol.
