// Limited live-source smoke test. Writes no candidates or production data.
const { fetchMetadataPage } = require("../.production-worker/net.js");
const { extractLinks, extractMetadata } = require("../.production-worker/extract.js");
async function main() {
  let requests = 0;
  const source = {
    id: "12371", hosts: ["www.12371.cn", "news.12371.cn", "fuwu.12371.cn"],
    mode: "public_metadata", access_checked_at: new Date().toISOString(),
    access_evidence: "https://www.12371.cn/robots.txt", interval_seconds: 5
  };
  const reserve = async () => ++requests <= 6;
  const page = await fetchMetadataPage("https://www.12371.cn/special/dnfg/", source, reserve);
  const links = extractLinks(page.html, page.url, source.hosts);
  console.log(JSON.stringify({ source: page.url, requests, discovered: links.length, samples: links.slice(0, 3) }));
  const selected = links.find((item) => /\/20\d{2}\//.test(item.url));
  if (!selected) throw new Error("No real article link was found");
  const article = await fetchMetadataPage(selected.url, source, reserve);
  console.log(JSON.stringify({ requests, metadata: extractMetadata(article.html, article.url) }));
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
