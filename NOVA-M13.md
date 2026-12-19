# PDF MASTER · NOVA / Milestone 13

This is an integrated frontend redesign of the supplied M12 source. It keeps the original 40 tool manifests, document processing engines, routes, API, dependencies and lockfile. Planned modules remain marked Planned; the browser-only build continues to hide local AI.

## Run on Windows

1. Extract the entire ZIP into a NEW folder (keep M12 as a backup).
2. Stop the old M12 local server with Ctrl+C in its terminal.
3. Open the new `PDF-MASTER-1000X-M13` folder. Run `Setup.cmd` (Python 3.11+, supported Node 22.13+ or 24+ and internet needed for the first setup).
4. Run `Start.cmd`. Open http://127.0.0.1:5173/dashboard.
5. Use Ctrl+K to find a registered tool. The sun/moon switch changes the theme; the lightning switch turns animations off/on. Both themes remain supported. Preferences and favorites use the original local storage keys.

For development, after installation, use the existing `npm --prefix frontend run dev` and backend development instructions in README.md. No additional animation library is required.

## Changes

- Responsive app sidebar, sticky command bar, page entrance transitions, animated ambient lighting.
- Dashboard and Home rebuilt with CSS 3D floating documents, orbit rings, animated highlights, quick-launch shortcuts, live registry counts, favorites, query-string search and category cards with cursor spotlights/tilt.
- Native modal command palette supports Ctrl/Cmd+K, arrow navigation, Enter, Escape and mouse selection.
- Existing Preview, Editor, AI, workflows, batch, settings, connection and tool screens share the new theme. Existing upload, progress and result UI receives motion/styling; underlying operations are unchanged. Workflow editor remains the original sequential step builder, not a new drag-and-drop canvas.
- Explicit animation toggle and OS reduced-motion preference; no fake processing statistics or new tool implementations.

## Validation and limits

- The original source files were compared byte-for-byte against M12: only three existing frontend UI files changed; two NOVA files and this guide were added. All 40 tool manifests and all backend and processing engine files match the original.
- Modified TSX files passed TypeScript transpile/syntax checks using an installed compiler. This does not replace full typechecking, bundling or browser testing.
- Full `npm ci`/build could not be performed in the sandbox because npm registry DNS resolution failed. Backend test discovery also encountered a missing qdrant_client dependency. Run Setup.cmd on your machine to complete dependency installation, backend tests and frontend build. No end-to-end execution or browser verification of this integrated project is claimed.

## M13 smoke test checklist

- Dashboard renders; change theme, toggle motion, search Merge, favorite a module, filter Favorites.
- Ctrl+K → search Merge PDFs → Enter; back to dashboard; direct /editor and /preview routes work.
- Load a small non-sensitive PDF; preview, rotate, merge two PDFs and download outputs.
- Run batch and workflow operations with sample PDFs; local AI requires the original local model and setup.
- Resize to mobile width; open/close navigation; check keyboard accessibility.
