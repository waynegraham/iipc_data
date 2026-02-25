#!/usr/bin/env node

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const HELP = `
Cache OAI-PMH records into an Eleventy data JSON file.

Usage:
  node scripts/cache-oai.mjs --baseUrl <url> [options]

Options:
  --baseUrl <url>            OAI-PMH endpoint base URL
  --set <setSpec>            Optional OAI set filter
  --from <date>              Optional OAI from date
  --until <date>             Optional OAI until date
  --output <path>            Output JSON path (default: src/_data/oaiRecords.json)
  --timeoutMs <ms>           Fetch timeout in milliseconds (default: 30000)
  --help                     Show this help

Environment variable fallbacks:
  OAI_BASE_URL
  OAI_SET
  OAI_FROM
  OAI_UNTIL
  OAI_OUTPUT
  OAI_TIMEOUT_MS
`;

function parseArgs(argv) {
  const parsed = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      parsed.help = true;
      continue;
    }
    if (!arg.startsWith("--")) {
      throw new Error(`Unexpected argument: ${arg}`);
    }
    const key = arg.slice(2);
    const value = argv[i + 1];
    if (!value || value.startsWith("--")) {
      throw new Error(`Missing value for --${key}`);
    }
    parsed[key] = value;
    i += 1;
  }
  return parsed;
}

function buildUrl(baseUrl, params) {
  const url = new URL(baseUrl);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") {
      url.searchParams.set(k, v);
    }
  });
  return url.toString();
}

function extractFirst(xml, regex) {
  const match = xml.match(regex);
  return match ? match[1].trim() : null;
}

function extractAll(xml, regex) {
  const results = [];
  let match;
  while ((match = regex.exec(xml)) !== null) {
    results.push(match[1].trim());
  }
  return results;
}

function parseResumptionToken(xml) {
  const token = extractFirst(xml, /<resumptionToken\b[^>]*>([\s\S]*?)<\/resumptionToken>/i);
  return token && token.length > 0 ? token : null;
}

function decodeXmlEntities(value) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)));
}

function parseMetadataXml(metadataXml) {
  if (!metadataXml) {
    return {};
  }

  const rootMatch = metadataXml.trim().match(/^<([\w:.-]+)\b[^>]*>([\s\S]*?)<\/\1>$/);
  const body = rootMatch ? rootMatch[2] : metadataXml;
  const fieldRegex = /<([\w:.-]+)\b[^>]*>([\s\S]*?)<\/\1>/g;
  const metadata = {};
  let fieldMatch;

  while ((fieldMatch = fieldRegex.exec(body)) !== null) {
    const fieldName = fieldMatch[1].includes(":") ? fieldMatch[1].split(":")[1] : fieldMatch[1];
    const value = decodeXmlEntities(fieldMatch[2].trim());
    if (!value) {
      continue;
    }
    if (!metadata[fieldName]) {
      metadata[fieldName] = [];
    }
    metadata[fieldName].push(value);
  }

  return metadata;
}

function parseRecords(xml) {
  const records = [];
  const recordRegex = /<record\b[^>]*>([\s\S]*?)<\/record>/gi;
  let recordMatch;

  while ((recordMatch = recordRegex.exec(xml)) !== null) {
    const recordXml = recordMatch[1];
    const headerXml = extractFirst(recordXml, /<header\b[^>]*>([\s\S]*?)<\/header>/i) ?? "";
    const metadataXml = extractFirst(recordXml, /<metadata\b[^>]*>([\s\S]*?)<\/metadata>/i);
    const aboutBlocks = extractAll(recordXml, /<about\b[^>]*>([\s\S]*?)<\/about>/gi);

    const headerTagMatch = recordXml.match(/<header\b([^>]*)>/i);
    const headerAttrs = headerTagMatch ? headerTagMatch[1] : "";
    const isDeleted = /\bstatus\s*=\s*["']deleted["']/i.test(headerAttrs);

    records.push({
      identifier: extractFirst(headerXml, /<identifier\b[^>]*>([\s\S]*?)<\/identifier>/i),
      datestamp: extractFirst(headerXml, /<datestamp\b[^>]*>([\s\S]*?)<\/datestamp>/i),
      setSpecs: extractAll(headerXml, /<setSpec\b[^>]*>([\s\S]*?)<\/setSpec>/gi),
      status: isDeleted ? "deleted" : "active",
      metadata: parseMetadataXml(metadataXml),
      aboutXml: aboutBlocks
    });
  }

  return records;
}

async function fetchXml(url, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/xml, text/xml;q=0.9, */*;q=0.1" }
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText} for ${url}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timeout);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write(`${HELP}\n`);
    return;
  }

  const config = {
    baseUrl: args.baseUrl ?? process.env.OAI_BASE_URL,
    metadataPrefix: "oai_dc",
    set: args.set ?? process.env.OAI_SET,
    from: args.from ?? process.env.OAI_FROM,
    until: args.until ?? process.env.OAI_UNTIL,
    output: args.output ?? process.env.OAI_OUTPUT ?? "src/_data/oaiRecords.json",
    timeoutMs: Number(args.timeoutMs ?? process.env.OAI_TIMEOUT_MS ?? 30000)
  };

  if (!config.baseUrl) {
    throw new Error("Missing --baseUrl (or OAI_BASE_URL).");
  }
  if (!Number.isFinite(config.timeoutMs) || config.timeoutMs <= 0) {
    throw new Error("timeoutMs must be a positive number.");
  }

  const allRecords = [];
  let resumptionToken = null;
  let page = 0;

  do {
    page += 1;
    const url = resumptionToken
      ? buildUrl(config.baseUrl, {
          verb: "ListRecords",
          resumptionToken
        })
      : buildUrl(config.baseUrl, {
          verb: "ListRecords",
          metadataPrefix: config.metadataPrefix,
          set: config.set,
          from: config.from,
          until: config.until
        });

    process.stdout.write(`Fetching page ${page}: ${url}\n`);
    const xml = await fetchXml(url, config.timeoutMs);

    const errors = extractAll(xml, /<error\b[^>]*>([\s\S]*?)<\/error>/gi);
    if (errors.length > 0) {
      throw new Error(`OAI-PMH error(s): ${errors.join(" | ")}`);
    }

    const pageRecords = parseRecords(xml);
    const activeRecords = pageRecords.filter((record) => record.status !== "deleted");
    allRecords.push(...activeRecords);
    process.stdout.write(
      `  active records this page: ${activeRecords.length}/${pageRecords.length} (total: ${allRecords.length})\n`
    );

    resumptionToken = parseResumptionToken(xml);
  } while (resumptionToken);

  const outputPath = path.resolve(process.cwd(), config.output);
  await mkdir(path.dirname(outputPath), { recursive: true });

  await writeFile(outputPath, JSON.stringify(allRecords, null, 2), "utf8");
  process.stdout.write(`Wrote ${allRecords.length} records to ${outputPath}\n`);
}

main().catch((err) => {
  process.stderr.write(`${err.message}\n`);
  process.exitCode = 1;
});
