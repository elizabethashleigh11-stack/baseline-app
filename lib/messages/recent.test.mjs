import test from "node:test";
import assert from "node:assert/strict";
import { getRequestedApprovedMessages } from "./recent.ts";

test("only recently sent final_text values can be used as context", async () => {
  const calls = [];
  const query = {
    select(...args) { calls.push(["select", ...args]); return this; },
    eq(...args) { calls.push(["eq", ...args]); return this; },
    not(...args) { calls.push(["not", ...args]); return this; },
    order(...args) { calls.push(["order", ...args]); return this; },
    limit(count) {
      calls.push(["limit", count]);
      return Promise.resolve({
        data: [{ final_text: "Approved recent message" }, { final_text: "Another sent message" }],
        error: null,
      });
    },
  };
  const supabase = { from(table) { calls.push(["from", table]); return query; } };

  assert.deepEqual(
    await getRequestedApprovedMessages(supabase, "user-1", ["Approved recent message"]),
    ["Approved recent message"]
  );
  assert.ok(calls.some((call) => call[0] === "select" && call[1] === "final_text"));
  assert.ok(calls.some((call) => call[0] === "eq" && call[1] === "sender_id" && call[2] === "user-1"));
  assert.ok(calls.some((call) => call[0] === "limit" && call[1] === 5));
  assert.equal(await getRequestedApprovedMessages(supabase, "user-1", ["Raw unsent draft"]), null);
  assert.equal(await getRequestedApprovedMessages(supabase, "user-1", Array(6).fill("Approved recent message")), null);
  assert.equal(await getRequestedApprovedMessages(supabase, "user-1", [null]), null);
  assert.deepEqual(await getRequestedApprovedMessages(supabase, "user-1", []), []);
});
