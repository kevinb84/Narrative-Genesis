import fs from "node:fs";

const env = Object.fromEntries(
  fs
    .readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => {
      const index = line.indexOf("=");
      return [line.slice(0, index), line.slice(index + 1)];
    }),
);

const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
  method: "POST",
  headers: {
    authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
    "content-type": "application/json",
    "http-referer": "http://localhost:3000",
    "x-title": "Narrative Genesis",
  },
  body: JSON.stringify({
    model: env.AI_MODEL,
    temperature: 0,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: 'Return JSON {"ok":true} only.' },
      { role: "user", content: "ping" },
    ],
  }),
});

const text = await response.text();
console.log(response.status, text.slice(0, 240).replace(/sk-or-[a-z0-9-]+/gi, "[key]"));
