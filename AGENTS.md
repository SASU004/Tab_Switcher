# Tab Switcher V2 — Project Rules

## Architecture
- Follow `REBUILD_PLAN.md` as the authoritative architecture.
- Stack: React, TypeScript, Vite, Tailwind CSS, shadcn/ui, Framer Motion.
- Target: Chrome Extension Manifest V3.
- Keep browser-specific APIs behind the browser adapter.
- No Rust or WebAssembly unless explicitly approved.

## Development Rules
- Implement only the requested phase.
- Do not implement future phases prematurely.
- Never rewrite working code without a technical reason.
- Prefer minimal changes over unnecessary abstractions.
- Reuse existing components and dependencies.
- Do not duplicate existing functionality.
- Do not reread the entire architecture document unnecessarily. Read only relevant sections.
- Do not generate lengthy explanations or documentation unless requested.

## Git Rules
- Work exclusively on branch `version-2`.
- Never modify Version 1.
- Never commit or push automatically.
- Report changed files and verification results.

## Token Efficiency
- Inspect selectively, not recursively.
- Avoid dumping entire files into context.
- Use targeted searches and relevant code ranges.
- Do not repeatedly explain previously established architecture.
- Keep progress reports concise.
- Do not repeat the task instructions in responses.
- Ask before expanding scope.

## Quality
- TypeScript strict mode.
- Validate production builds after meaningful changes.
- Add tests for important logic.
- Fix errors instead of hiding or suppressing them.
- Preserve Manifest V3 compliance.