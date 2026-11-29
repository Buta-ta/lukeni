<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Lukeni Agent Control Plane (`LUKENI_AGENT_API_KEY`)
When the owner asks you to control Lukeni (create/edit Press articles, Encyclopedia entries, Macro charts, Investigation dossiers/chapters/scenes/hotspots/enigmas/dialogues, or play Investigations / Awalé / Reading Circles solo, multi-AI, or with humans):
1. Read `AGENT_CONTROL.md`, `app/api/agent/route.ts`, and `lib/agent-control.ts` first.
2. You can act directly via the connected `supabase` app (`project_ref: "lcemtmzdvcgxgpircumh"`) following the exact table schemas in `app/api/agent/route.ts`, OR via `https://lukeni.vercel.app/api/agent` authenticated with `Authorization: Bearer $LUKENI_AGENT_API_KEY` when external HTTP calls are available.

