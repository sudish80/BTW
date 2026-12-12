import { sleep } from "../util.js";

// Works with no coding agent installed, so the app can be tried (and tested) anywhere.
export function createMockAdapter({ delayMs = 25 } = {}) {
  const state = new Map([
    ["mock-1", { name: "e-commerce-app", link: "working" }],
    ["mock-2", { name: "docs-site", link: "idle" }],
    ["mock-3", { name: "mobile-api", link: "working" }],
  ]);
  const answers = [
    "Your app has relational data: users, products and orders. I set the tables up in `db/schema.ts` so those links stay easy to manage as the shop grows.",
    "I’m wiring login into the checkout flow. Right now I’m editing `auth/session.ts` so a signed-in cart survives a refresh.",
    "Not at this size. The one risk is the orders list, so I added an index in `db/indexes.ts` and I’ll paginate it next.",
  ];
  let n = 0;
  return {
    name: "mock",
    setLink(id, link) {
      state.get(id).link = link;
    },
    async sessions() {
      return [...state].map(([id, s]) => ({ id, name: s.name, link: s.link }));
    },
    async btw({ sessionId, question, signal }, onDelta) {
      if (!state.has(sessionId)) throw new Error("Unknown session");
      if (/\bfail\b/i.test(question)) throw new Error("mock failure");
      const text = answers[n++ % answers.length];
      for (const w of text.split(" ")) {
        await sleep(delayMs, signal);
        onDelta(`${w} `);
      }
      return text;
    },
  };
}
