# PSD → Spine browser tool

Standalone GitHub Pages application: https://spineanimator.github.io/scripts-psd-2-spine/

This repository contains the browser-side PSD/PSB parser and its SA Planner/Spine ZIP handoff. It uses `ag-psd`; Photoshop is not required and the archived JSX script is not executed here.

## Input modes

- Select or drop a local `.psd` file.
- Load a PSD/PSB from a direct HTTPS URL. The browser downloads it with CORS, omits credentials/cookies, validates the final URL, byte limit and PSD signature, then passes the resulting File through the same parser as a local upload.
- PSB remains experimental; PNG remains preview-only.

A URL must point to the file bytes, not an HTML share/preview page. The remote host must permit browser CORS requests. Private/local hosts, HTTP links, URL credentials and non-standard ports are rejected. No server-side URL proxy is used.

## Parser and safety invariants

- Hidden layers and hidden-folder descendants never become animation attachments.
- Hidden source records remain in provenance metadata.
- Visual composite agreement must satisfy the 87% floor; otherwise export remains blocked.
- The browser does not receive service bearer tokens.
- Generated ZIP must still be imported, saved/reopened and visually reviewed in licensed Spine Editor 4.3.26.

See `docs/SA_SOURCE_CONTRACT.md` and `docs/SA_JOB_API_V1.md` for the source and API boundaries.
