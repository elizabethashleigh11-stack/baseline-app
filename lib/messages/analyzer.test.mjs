import test from "node:test";
import assert from "node:assert/strict";
import { analyzeDraft } from "./analyzer.ts";

const indirectNote =
  "This reads like a rhetorical or indirect question, which can create unnecessary conflict. To protect your communication baseline, please ask a direct logistical question or state your logistical need.";

test("fallback flags indirect questions and produces sendable neutral rewrites", async () => {
  const previousKey = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  try {
    for (const draft of [
      "Doesn't she play on the team?",
      "Don’t you know the time?",
      "Isn't practice today?",
      "Wouldn't that be better?",
      "Shouldn't we know?",
      "Why would you do that?",
      "Are you seriously going?",
      "Since when is practice canceled?",
      "Talk her out of going?",
      "Talk her out of going? Doesn't she play on the team?",
    ]) {
      const analysis = await analyzeDraft(draft);
      assert.equal(analysis.flagged, true, draft);
      assert.ok(analysis.flags.includes("Manipulative"), draft);
      assert.equal(analysis.isIndirectQuestion, true, draft);
      assert.equal(analysis.note, indirectNote, draft);
      assert.notEqual(analysis.suggestedRewrite, draft);
      assert.equal((await analyzeDraft(analysis.suggestedRewrite)).flagged, false);
    }

    assert.equal(
      (await analyzeDraft("Doesn't she play on the team?")).suggestedRewrite,
      "Please confirm whether attendance is required for this event."
    );
    for (const draft of [
      "What time should we plan for soccer pickup on Thursday?",
      "Please confirm whether attendance is required for this event.",
    ]) {
      const analysis = await analyzeDraft(draft);
      assert.equal(analysis.flagged, false, draft);
      assert.equal(analysis.isIndirectQuestion, false, draft);
    }
    assert.ok(
      (await analyzeDraft("You're literally always late.")).flags.includes(
        "Absolutes"
      )
    );
  } finally {
    if (previousKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previousKey;
  }
});

test("model receives approved context and indirect classification cannot bypass the hard stop", async () => {
  const previousKey = process.env.OPENAI_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.OPENAI_API_KEY = "test-key";
  try {
    globalThis.fetch = async (_url, init) => {
      const payload = JSON.parse(init.body);
      assert.match(payload.messages[0].content, /Never accuse the sender/);
      assert.deepEqual(JSON.parse(payload.messages[1].content), {
        recentMessages: ["Pickup is at 3 PM."],
        draft: "What time is pickup?",
      });

      return Response.json({
        choices: [{
          message: {
            content: JSON.stringify({
              flagged: false,
              flags: [],
              isIndirectQuestion: true,
              suggestedRewrite: "Please confirm the pickup time.",
            }),
          },
        }],
      });
    };

    const analysis = await analyzeDraft("What time is pickup?", [
      "Pickup is at 3 PM.",
    ]);
    assert.equal(analysis.flagged, true);
    assert.ok(analysis.flags.includes("Manipulative"));
    assert.equal(analysis.isIndirectQuestion, true);
    assert.equal(analysis.note, indirectNote);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previousKey;
  }
});

test("model cannot clear a deterministic hard stop or return a flagged rewrite", async () => {
  const previousKey = process.env.OPENAI_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.OPENAI_API_KEY = "test-key";
  try {
    globalThis.fetch = async () =>
      Response.json({
        choices: [{
          message: {
            content: JSON.stringify({
              flagged: false,
              flags: [],
              isIndirectQuestion: false,
              suggestedRewrite: "Don't you know?",
            }),
          },
        }],
      });

    const analysis = await analyzeDraft("Doesn't she play on the team?");
    assert.equal(analysis.flagged, true);
    assert.ok(analysis.flags.includes("Manipulative"));
    assert.equal(analysis.isIndirectQuestion, true);
    assert.equal(
      analysis.suggestedRewrite,
      "Please confirm whether attendance is required for this event."
    );
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previousKey;
  }
});
