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
