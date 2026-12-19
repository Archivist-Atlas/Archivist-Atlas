import { readFileSync, writeFileSync } from "node:fs";

const USERNAME = process.env.GITHUB_USERNAME || "Archivist-Atlas";
const TOKEN = process.env.GITHUB_TOKEN;
const README_PATH = "README.md";
const START_MARKER = "<!-- PINNED-REPOS:START -->";
const END_MARKER = "<!-- PINNED-REPOS:END -->";

if (!TOKEN) {
  console.error("Missing GITHUB_TOKEN environment variable.");
  process.exit(1);
}

const query = `
  query($login: String!) {
    user(login: $login) {
      pinnedItems(first: 6, types: REPOSITORY) {
        nodes {
          ... on Repository {
            name
            description
            url
            homepageUrl
            stargazerCount
            primaryLanguage {
              name
              color
            }
          }
        }
      }
    }
  }
`;

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderCard(repo, spacerWidth) {
  const name = escapeHtml(repo.name);
  const url = escapeHtml(repo.url);
  const desc = escapeHtml(repo.description || "Projet développé avec des agents IA.");
  const badges = [];

  if (repo.primaryLanguage?.name) {
    const lang = encodeURIComponent(repo.primaryLanguage.name);
    const color = (repo.primaryLanguage.color || "#38bdf8").replace(/^#/, "");
    badges.push(
      `        <img src="https://img.shields.io/static/v1?label=Lang&message=${lang}&color=${color}&labelColor=0f172a&style=flat-square" alt="${escapeHtml(repo.primaryLanguage.name)}" />`
    );
  }

  const stars = Number(repo.stargazerCount ?? 0);
  const starAlt = stars === 1 ? "1 star" : `${stars} stars`;
  badges.push(
    `        <img src="https://img.shields.io/static/v1?label=%E2%98%85&message=${stars}&color=1e293b&labelColor=0f172a&style=flat-square" alt="${starAlt}" />`
  );

  return [
    `    <td valign="top">`,
    `      <img src="./assets/spacer.svg" width="${spacerWidth}" height="1" alt="" />`,
    `      <h3><a href="${url}">${name}</a></h3>`,
    `      <p>${desc}</p>`,
    `      <p>`,
    ...badges,
    `      </p>`,
    `    </td>`,
  ].join("\n");
}

function renderTable(repos) {
  if (!repos.length) {
    return `<p><em>Aucun projet épinglé pour le moment.</em></p>`;
  }

  const cols = repos.length === 1 ? 1 : repos.length === 2 || repos.length === 4 ? 2 : 3;
  const spacerWidth = Math.floor(900 / cols);
  const rows = [];

  for (let i = 0; i < repos.length; i += cols) {
    const slice = repos.slice(i, i + cols);
    const cells = slice.map((repo) => renderCard(repo, spacerWidth));
    while (cells.length < cols) {
      cells.push(`    <td valign="top">\n      <img src="./assets/spacer.svg" width="${spacerWidth}" height="1" alt="" />\n    </td>`);
    }
    rows.push(`  <tr>\n${cells.join("\n")}\n  </tr>`);
  }

  return `<table>\n${rows.join("\n")}\n</table>`;
}

async function main() {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
      "User-Agent": "Archivist-Atlas-Pinned-Sync",
    },
    body: JSON.stringify({ query, variables: { login: USERNAME } }),
  });

  if (!res.ok) {
    throw new Error(`GitHub GraphQL error: ${res.status} ${await res.text()}`);
  }

  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(`GraphQL errors: ${JSON.stringify(json.errors)}`);
  }

  const repos = (json.data?.user?.pinnedItems?.nodes || []).filter(Boolean);
  const tableHtml = renderTable(repos);

  const readme = readFileSync(README_PATH, "utf8");
  const startIdx = readme.indexOf(START_MARKER);
  const endIdx = readme.indexOf(END_MARKER);

  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    throw new Error(`Markers ${START_MARKER} / ${END_MARKER} not found in ${README_PATH}.`);
  }

  const before = readme.slice(0, startIdx + START_MARKER.length);
  const after = readme.slice(endIdx);
  const updated = `${before}\n${tableHtml}\n${after}`;

  if (updated !== readme) {
    writeFileSync(README_PATH, updated, "utf8");
    console.log(`Updated ${README_PATH} with ${repos.length} pinned repo(s).`);
  } else {
    console.log("No changes detected in pinned repos.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
