# iipc_data (Eleventy)

Minimal Eleventy setup with source files in `src`.

## Project structure

- `src/`: Eleventy input directory
- `src/_includes/`: reusable template partials
- `src/_layouts/`: page layouts
- `src/_data/`: global data files
- `_site/`: generated output (build artifacts)

## Prerequisites

- Node.js 18+
- pnpm

## Install

```bash
pnpm install
```

## Run local dev server

```bash
pnpm dev
```

## Build static site

```bash
pnpm build
```

Output is written to `_site/`.

## Cache OAI-PMH records for Eleventy

This project includes a script that walks an OAI-PMH collection via `ListRecords`,
follows `resumptionToken` pagination, filters out deleted records, and writes a
top-level JSON array for direct 11ty consumption.

### Run against the IIPCM collection

```bash
pnpm cache:oai --baseUrl "https://digital.library.unt.edu/explore/collections/IIPCM/oai/"
```

Output file:

- `src/_data/oaiRecords.json`

### Script options

```bash
pnpm cache:oai --help
```

Supported options:

- `--baseUrl <url>` (required): OAI-PMH endpoint base URL
- `--set <setSpec>` (optional): OAI set filter
- `--from <date>` (optional): OAI from date
- `--until <date>` (optional): OAI until date
- `--output <path>` (optional): output JSON path, default `src/_data/oaiRecords.json`
- `--timeoutMs <ms>` (optional): fetch timeout, default `30000`

Notes:

- Metadata format is fixed to `oai_dc`.
- `oaiRecords.json` is a top-level array of active records.
- Each record contains parsed `metadata` JSON (not raw XML).
