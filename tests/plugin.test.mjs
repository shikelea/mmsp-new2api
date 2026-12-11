import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// These are the only host utilities the uploaded single-file plugin needs.
globalThis.utils = {
  base64URL(value) { return Buffer.from(value, "utf8").toString("base64url"); },
  base64URLDecode(value) { return Buffer.from(value, "base64url").toString("utf8"); },
};
const plugin = await import("../plugin.js");
const baseUrl = "https://mmsp.example.com/v1";
const model = "test-model";
const usage = { prompt_tokens: 412, cached_tokens: 120, thoughts_tokens: 31, response_tokens: 27 };

function deepFreeze(value) {
  if (value && typeof value === "object") {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

function request(body = {}, streaming = false, path = "/v1/chat/completions") {
  const defaults = path === "/v1/responses" ? { input: "Hello" } : { messages: [{ role: "user", content: "Hello" }] };
  return plugin.convertRequest({ path, baseUrl, config: {} }, deepFreeze({ body: { model, ...defaults, ...body }, model, stream: streaming }));
}

function delta(item) {
  return { role: "assistant", event_type: "delta", content_items: [item], usage_metadata: null, finish_reason: null };
}

function stop(reason = "stop", counts = usage) {
  return { role: "assistant", event_type: "stop", content_items: [], usage_metadata: counts, finish_reason: reason };
}

function replay(initial, events, path = "/v1/chat/completions") {
  let state = initial.state;
  const outputs = [];
  let body;
  for (const event of events) {
    const result = plugin.convertStreamEvent(deepFreeze({ path, baseUrl, config: {}, state: structuredClone(state) }), { data: typeof event === "string" ? event : JSON.stringify(event) });
    if (result.error) return { error: result.error, outputs, state };
    if (result.events) outputs.push(...result.events);
    if (result.body) body = result.body;
    if (result.state) state = result.state;
  }
  const eof = plugin.convertStreamEvent({ path, baseUrl, state }, { done: true });
  if (eof.error) return { error: eof.error, outputs, state };
  return { body, outputs, state: eof.state || state };
}

test("generic provider delegates its target to each channel's MMSP Base URL", () => {
  assert.equal(plugin.meta.apiVersion, 1);
  assert.equal(plugin.meta.key, "shikelea_mmsp");
  assert.equal(plugin.meta.baseUrl, undefined);
  assert.deepEqual(plugin.meta.relay.map(route => [route.incoming_path, route.upstream_path, route.converter]), [
    ["/v1/chat/completions", "/stream", "plugin"],
    ["/v1/responses", "/stream", "plugin"],
    ["/v1/models", "/models", "plugin"],
  ]);
  for (const channelBaseUrl of [baseUrl, "https://other.example.org/api/v1", "http://127.0.0.1:25752/v1"]) {
    const converted = plugin.convertRequest({ path: "/v1/chat/completions", baseUrl: channelBaseUrl, config: {} }, {
      model: "custom-model", stream: false, body: { messages: [{ role: "user", content: "Hi" }] },
    });
    assert.deepEqual(converted.body, { model: "custom-model", messages: [{ role: "user", content_items: [{ type: "text.done", text: "Hi" }] }], config: {} });
    assert.equal(converted.url, undefined);
    assert.equal(converted.path, undefined);
  }
});

test("Chat request maps system, developer, images and explicit zero/false parameters", () => {
  const result = request({
    messages: [
      { role: "system", content: "Be concise" },
      { role: "developer", content: [{ type: "text", text: "Use Chinese" }] },
      { role: "user", content: [{ type: "text", text: "Describe" }, { type: "image_url", image_url: { url: "https://example.com/cat.png", detail: "low" } }] },
    ],
    max_completion_tokens: 0, temperature: 0, reasoning_effort: "high", prompt_cache_key: "session-1",
    extra_body: { mmsp_config: { fast_mode: false, thinking_summary: false } },
  });
  assert.equal(result.stream, true);
  assert.deepEqual(result.body, {
    model,
    messages: [{ role: "user", content_items: [{ type: "text.done", text: "Describe" }, { type: "image_url.done", image_url: "https://example.com/cat.png" }] }],
    config: { max_tokens: 0, temperature: 0, thinking_level: "high", session_id: "session-1", fast_mode: false, thinking_summary: false, system_prompt: "Be concise\n\nUse Chinese" },
  });
});

test("tool definitions, selection, history and integer argument bytes survive", () => {
  const argumentsJson = '{"id":900719925474099312345,"city":"杭州"}';
  const result = request({
    messages: [
      { role: "user", content: "Weather?" },
      { role: "assistant", content: null, tool_calls: [{ id: "call_1", type: "function", function: { name: "weather", arguments: argumentsJson } }] },
      { role: "tool", tool_call_id: "call_1", content: "20 C" },
    ],
    tools: [{ type: "function", function: { name: "weather", description: "Get weather", parameters: { type: "object", properties: { city: { type: "string" } } } } }],
    tool_choice: { type: "function", function: { name: "weather" } },
  });
  assert.equal(result.body.messages[1].content_items[0].arguments, argumentsJson);
  assert.deepEqual(result.body.messages[2], { role: "user", content_items: [{ type: "tool_result.done", tool_call_id: "call_1", text: "20 C" }] });
  assert.deepEqual(result.body.config.tool_choice, ["weather"]);
  assert.equal(result.body.config.tools[0].parameters.properties.city.type, "string");
});

test("Responses request supports instructions, multimodal messages, tools and reasoning", () => {
  const result = request({
    instructions: "Answer briefly",
    input: [{ role: "user", content: [{ type: "input_text", text: "What is this?" }, { type: "input_image", image_url: "data:image/png;base64,AA==" }] }],
    tools: [{ type: "function", name: "inspect", parameters: { type: "object", properties: {} } }],
    tool_choice: { type: "function", name: "inspect" },
    reasoning: { effort: "minimal", summary: "auto" }, max_output_tokens: 100,
  }, false, "/v1/responses");
  assert.equal(result.state.protocol, "responses");
  assert.equal(result.body.config.system_prompt, "Answer briefly");
  assert.equal(result.body.config.thinking_level, "low");
  assert.equal(result.body.config.thinking_summary, true);
  assert.equal(result.body.config.max_tokens, 100);
  assert.deepEqual(result.body.config.tool_choice, ["inspect"]);
  assert.equal(result.body.messages[0].content_items[1].type, "image_url.done");
});

test("unsupported controls and invalid token bounds fail before a request is sent", () => {
  const cases = [
    [{ max_tokens: -1 }, "max tokens"], [{ max_completion_tokens: 1073741824 }, "max tokens"],
    [{ max_tokens: 1.5 }, "max tokens"], [{ n: 2 }, "n must"], [{ top_p: 0.8 }, "top_p"],
    [{ response_format: { type: "json_schema" } }, "strict JSON"],
    [{ tools: [{ type: "web_search" }] }, "function tools"],
    [{ extra_body: { mmsp_config: { max_tokens: 10 } } }, "unsupported mmsp_config"],
    [{ messages: [{ role: "user", content: [{ type: "input_audio" }] }] }, "unsupported content"],
  ];
  for (const [body, message] of cases) assert.throws(() => request(body), new RegExp(message));
  assert.throws(() => request({ previous_response_id: "resp_123" }, false, "/v1/responses"), /send the conversation/);
  assert.throws(() => request({ background: true }, false, "/v1/responses"), /background/);
});

test("model discovery retains IDs, deduplicates and converts documented model lists", () => {
  const context = { path: "/v1/models", baseUrl };
  const response = plugin.convertResponse(context, { status: 200, body: JSON.stringify({ object: "list", data: [{ id: "claude", created: 1, owned_by: "independent-provider" }, { id: "gpt" }, { id: "claude" }] }) });
  assert.deepEqual(response.body.data, [
    { id: "claude", object: "model", created: 1, owned_by: "independent-provider" },
    { id: "gpt", object: "model", created: 0, owned_by: "mmsp" },
  ]);
  assert.equal(plugin.convertResponse(context, { status: 200, body: "{\"models\":[\"m\"]}" }).body.data[0].id, "m");
  assert.equal(plugin.convertResponse(context, { status: 200, body: "[\"__proto__\",\"__proto__\"]" }).body.data.length, 1);
  assert.equal(plugin.convertResponse(context, { status: 200, body: "{}" }).error.status, 502);
});

test("streamed text is emitted once when MMSP repeats its complete .done item", () => {
  const result = replay(request({}, true), [delta({ type: "text.delta", text: "你" }), delta({ type: "text.delta", text: "好" }), delta({ type: "text.done", text: "你好" }), stop(), "[DONE]"]);
  assert.equal(result.error, undefined);
  assert.equal(result.outputs.filter(event => typeof event.data === "object").map(event => event.data.choices[0]?.delta.content || "").join(""), "你好");
  assert.equal(result.outputs.filter(event => event.data === "[DONE]").length, 1);
  assert.equal(result.outputs.at(-3).data.choices[0].finish_reason, "stop");
});

test(".done-only items and a final missing suffix are not lost", () => {
  const result = replay(request({}, true), [delta({ type: "text.delta", text: "Hel" }), delta({ type: "text.done", text: "Hello" }), delta({ type: "text.done", text: "!" }), stop()]);
  assert.equal(result.outputs.filter(event => typeof event.data === "object").map(event => event.data.choices[0]?.delta.content || "").join(""), "Hello!");
});

test("token usage includes cache reads and reasoning exactly once", () => {
  const result = replay(request(), [delta({ type: "text.done", text: "Hi" }), stop()]);
  assert.deepEqual(result.body.usage, {
    prompt_tokens: 532, completion_tokens: 58, total_tokens: 590,
    prompt_tokens_details: { cached_tokens: 120 }, completion_tokens_details: { reasoning_tokens: 31 },
  });
  const unknown = replay(request(), [delta({ type: "text.done", text: "Hi" }), stop("stop", { prompt_tokens: 10, cached_tokens: null, response_tokens: 5, thoughts_tokens: null })]);
  assert.equal(unknown.body.usage.total_tokens, 15);
});

test("invalid or overflowing usage is rejected instead of creating negative billing quantities", () => {
  for (const count of [-1, 1.5, 2147483648, "2"]) {
    const result = replay(request(), [delta({ type: "text.done", text: "Hi" }), stop("stop", { ...usage, prompt_tokens: count })]);
    assert.equal(result.error.status, 502);
    assert.match(result.error.message, /token count/);
  }
  assert.match(replay(request(), [stop("stop", { prompt_tokens: 2147483647, cached_tokens: 0, thoughts_tokens: 0, response_tokens: 1 })]).error.message, /billing range/);
});

test("MMSP explicit null and zero usage are preserved while missing counts are rejected", () => {
  for (const value of [0, null]) {
    const result = replay(request(), [delta({ type: "text.done", text: "Hi" }), stop("stop", { prompt_tokens: value, cached_tokens: value, thoughts_tokens: value, response_tokens: value })]);
    assert.equal(result.error, undefined);
    assert.equal(result.body.usage.total_tokens, 0);
  }
  for (const key of Object.keys(usage)) {
    const missing = { ...usage };
    delete missing[key];
    const result = replay(request(), [stop("stop", missing)]);
    assert.equal(result.error.status, 502);
    assert.match(result.error.message, new RegExp("missing " + key));
  }
});

test("streaming multiple tools keeps their distinct IDs, indexes and argument bytes", () => {
  const first = '{"large":900719925474099312345}';
  const result = replay(request({}, true), [
    delta({ type: "tool_call.delta", name: "one", tool_call_id: "call_a", arguments: first.slice(0, 10) }),
    delta({ type: "tool_call.delta", name: "", tool_call_id: "", arguments: first.slice(10) }),
    delta({ type: "tool_call.done", name: "one", tool_call_id: "call_a", arguments: first }),
    delta({ type: "tool_call.done", name: "two", tool_call_id: "call_b", arguments: "{}" }), stop("tool_call"),
  ]);
  const calls = result.outputs.flatMap(event => typeof event.data === "object" ? event.data.choices[0]?.delta.tool_calls || [] : []);
  assert.equal(calls.filter(call => call.index === 0).map(call => call.function.arguments).join(""), first);
  assert.deepEqual(calls.filter(call => call.id).map(call => [call.id, call.index, call.function.name]), [["call_a", 0, "one"], ["call_b", 1, "two"]]);
  assert.equal(result.outputs.at(-3).data.choices[0].finish_reason, "tool_calls");
});

test("Chat fidelity round-trips through annotations without changing the original tool ID", () => {
  const items = [
    { type: "thinking.done", thinking: "Consider", fidelity: { signature: "opaque-签名", unknown: [1, false] } },
    { type: "text.done", text: "Checking", fidelity: { phase: "commentary" } },
    { type: "tool_call.done", tool_call_id: "call_original", name: "lookup", arguments: "{}", fidelity: { signature: "tool-signature" } },
  ];
  const result = replay(request(), [...items.map(delta), stop("tool_call")]);
  const message = result.body.choices[0].message;
  assert.equal(message.tool_calls[0].id, "call_original");
  const next = request({ messages: [{ role: "user", content: "Check" }, message, { role: "tool", tool_call_id: "call_original", content: "OK" }] });
  assert.deepEqual(next.body.messages[1].content_items, items);
});

test("Chat streaming includes fidelity after the final content group", () => {
  const result = replay(request({}, true), [delta({ type: "thinking.done", thinking: "Think", fidelity: { signature: "sig" } }), delta({ type: "text.done", text: "Answer" }), stop()]);
  assert.equal(result.outputs.at(-3).data.choices[0].delta.annotations[0].type, "mmsp_fidelity");
});

test("Responses non-streaming output and encrypted state replay preserve interleaved MMSP items", () => {
  const items = [
    { type: "thinking.done", thinking: "Think", fidelity: { encrypted_content: "native-opaque", format: "vendor" } },
    { type: "text.done", text: "Let me check" },
    { type: "tool_call.done", name: "lookup", tool_call_id: "call_1", arguments: "{}" },
    { type: "thinking.done", thinking: "More", fidelity: { signature: "sig2" } },
  ];
  const result = replay(request({}, false, "/v1/responses"), [...items.map(delta), stop("tool_call")], "/v1/responses");
  assert.equal(result.body.object, "response");
  assert.equal(result.body.status, "completed");
  assert.equal(result.body.usage.input_tokens, 532);
  assert.equal(result.body.usage.output_tokens_details.reasoning_tokens, 31);
  const capsule = result.body.output.at(-1);
  assert.match(capsule.encrypted_content, /^mmsp_v1\./);
  const next = request({ input: [{ role: "user", content: "Check" }, ...result.body.output, { type: "function_call_output", call_id: "call_1", output: "OK" }] }, false, "/v1/responses");
  assert.deepEqual(next.body.messages[1].content_items, items);
  assert.deepEqual(next.body.messages[2].content_items, [{ type: "tool_result.done", tool_call_id: "call_1", text: "OK" }]);
  // Some clients put the reasoning capsule before the visible output.
  const reordered = request({ input: [{ role: "user", content: "Check" }, capsule, ...result.body.output.slice(0, -1), { type: "function_call_output", call_id: "call_1", output: "OK" }] }, false, "/v1/responses");
  assert.deepEqual(reordered.body.messages[1].content_items, items);
});

test("Responses SSE follows output-item lifecycle and has monotonic sequence numbers", () => {
  const result = replay(request({}, true, "/v1/responses"), [
    delta({ type: "thinking.delta", thinking: "Think" }), delta({ type: "thinking.done", thinking: "Think", fidelity: { signature: "sig" } }),
    delta({ type: "text.delta", text: "Hello" }), delta({ type: "text.done", text: "Hello" }),
    delta({ type: "tool_call.delta", name: "lookup", tool_call_id: "call_1", arguments: "{" }),
    delta({ type: "tool_call.done", name: "lookup", tool_call_id: "call_1", arguments: "{}" }), stop("tool_call"), "[DONE]",
  ], "/v1/responses");
  assert.equal(result.error, undefined);
  assert.equal(result.outputs[0].event, "response.created");
  assert.equal(result.outputs[1].event, "response.in_progress");
  assert.equal(result.outputs.at(-1).event, "response.completed");
  assert.deepEqual(result.outputs.map(event => event.data.sequence_number), result.outputs.map((_, index) => index));
  assert.equal(result.outputs.filter(event => event.event === "response.output_text.delta").map(event => event.data.delta).join(""), "Hello");
  assert.equal(result.outputs.filter(event => event.event === "response.function_call_arguments.delta").map(event => event.data.delta).join(""), "{}");
  const final = result.outputs.at(-1).data.response;
  assert.equal(final.output.filter(item => item.type === "function_call")[0].call_id, "call_1");
  assert.match(final.output.at(-1).encrypted_content, /^mmsp_v1\./);
  assert.equal(final.usage.total_tokens, 590);
});

test("length stops become Responses incomplete results", () => {
  const result = replay(request({}, true, "/v1/responses"), [delta({ type: "text.done", text: "Cut" }), stop("length")], "/v1/responses");
  assert.equal(result.outputs.at(-1).event, "response.incomplete");
  assert.equal(result.outputs.at(-1).data.response.incomplete_details.reason, "max_output_tokens");
  const chat = replay(request(), [delta({ type: "tool_call.done", name: "lookup", tool_call_id: "call", arguments: "{}" }), stop("length")]);
  assert.equal(chat.body.choices[0].finish_reason, "length");
});

test("separate requests cannot share conversation state", () => {
  const one = request();
  const two = request();
  const first = plugin.convertStreamEvent({ state: one.state }, { data: JSON.stringify(delta({ type: "text.delta", text: "A" })) });
  const second = plugin.convertStreamEvent({ state: two.state }, { data: JSON.stringify(delta({ type: "text.delta", text: "B" })) });
  const resultA = replay(first, [delta({ type: "text.done", text: "A" }), stop()]);
  const resultB = replay(second, [delta({ type: "text.done", text: "B" }), stop()]);
  assert.equal(resultA.body.choices[0].message.content, "A");
  assert.equal(resultB.body.choices[0].message.content, "B");
});

test("HTTP and in-stream upstream errors retain actionable status and message", () => {
  const httpError = plugin.convertResponse({ path: "/v1/models" }, { status: 401, body: JSON.stringify({ error: { type: "AuthenticationError", message: "Bad key" } }) });
  assert.equal(httpError.error.status, 401);
  assert.equal(httpError.error.message, "Bad key");
  const streamError = replay(request({}, true), [{ error: { type: "RateLimitError", message: "Slow down" } }]);
  assert.equal(streamError.error.status, 429);
  assert.equal(streamError.outputs.length, 0);
  assert.equal(plugin.convertResponse({ path: "/v1/chat/completions" }, { status: 200, body: "{}" }).error.code, "mmsp_invalid_response");
});

test("truncated, malformed and inconsistent streams never report successful completion", () => {
  const cases = [
    [delta({ type: "text.delta", text: "partial" }), "[DONE]"],
    [delta({ type: "text.delta", text: "partial" })],
    [delta({ type: "text.delta", text: "one" }), delta({ type: "text.done", text: "two" })],
    [delta({ type: "text.delta", text: "open" }), stop()],
    ["invalid JSON"], [{ no: "event type" }],
    [{ ...stop(), finish_reason: null }],
    [{ ...stop(), content_items: [{ type: "text.done", text: "lost" }] }],
    [delta({ type: "tool_call.done", name: "tool", tool_call_id: "call", arguments: "[1]" })],
    [delta({ type: "tool_call.delta", arguments: "{" })],
    [delta({ type: "inline_data.done", data: "AA==", mime_type: "image/png" })],
  ];
  for (const events of cases) {
    const result = replay(request({}, true), events);
    assert.equal(result.error.status, 502);
    assert.equal(result.outputs.some(event => event.data === "[DONE]"), false);
  }
  const missingId = replay(request({}, true, "/v1/responses"), [delta({ type: "tool_call.delta", arguments: "{" })], "/v1/responses");
  assert.match(missingId.error.message, /first tool item/);
  assert.equal(missingId.outputs.length, 0);
});

test("keep-alives do not create assistant output", () => {
  const initial = request({}, true);
  for (const input of [{ data: " " }, { data: ": keep-alive" }, { event: "ping", data: "ping" }]) {
    const result = plugin.convertStreamEvent({ state: initial.state }, input);
    assert.equal(result.events, undefined);
    assert.equal(result.state.started, false);
  }
});

test("portable fixture expectations also pass in Node", () => {
  const fixtures = JSON.parse(readFileSync(new URL("../fixture.json", import.meta.url), "utf8"));
  for (const entry of fixtures.cases) {
    if (entry.expectedError) assert.throws(() => plugin[entry.hook](...entry.args), new RegExp(entry.expectedError));
    else assert.deepEqual(plugin[entry.hook](...entry.args), entry.expected, entry.name);
  }
});
