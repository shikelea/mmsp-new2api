// SPDX-License-Identifier: AGPL-3.0-only
// Based on the earlier MIT-licensed MMSP integration; see NOTICE and compat/LICENSE.
// Standalone New API provider plugin. New API Plugin API v1; see docs/verification.md for tested host versions.
// No network calls, imports, credentials, or conversation caches in module scope.

// rc.51's provider picker dereferences models.length; its registry clones an
// omitted or empty list to nil (JSON null). Keep one explicit setup marker.
const SETUP_MODEL = "mmsp-fetch-models-first";

export const meta = {
  apiVersion: 1,
  key: "shikelea_mmsp",
  name: { en: "MMSP", zh: "MMSP 通用协议" },
  version: "1.0.0",
  author: { name: "shikelea", url: "https://github.com/shikelea" },
  website: "https://github.com/shikelea/mmsp-new2api",
  description: {
    en: "MMSP chat, vision input and tools through OpenAI Chat and Responses",
    zh: "通过 OpenAI Chat 和 Responses 接入 MMSP 文本、视觉输入与函数工具",
  },
  icon: "text:MMSP",
  // No provider default: each channel supplies its own MMSP API Base URL.
  // This is a UI compatibility marker, not an upstream model or route scope.
  models: ["mmsp-fetch-models-first"],
  keyHint: {
    en: "MMSP upstream API key, without the Bearer prefix",
    zh: "MMSP 上游 API Key，不含 Bearer 前缀",
  },
  relay: [
    {
      incoming_path: "/v1/chat/completions",
      upstream_path: "/stream",
      converter: "plugin",
    },
    {
      incoming_path: "/v1/responses",
      upstream_path: "/stream",
      converter: "plugin",
    },
    {
      incoming_path: "/v1/models",
      upstream_path: "/models",
      converter: "plugin",
    },
  ],
};

const CAPSULE_PREFIX = "mmsp_v1.";
// Matches New API rc.51's max-token request bound (MaxInt32 / 2).
const MAX_TOKENS = 1073741823;
const MAX_USAGE = 2147483647;

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function fail(message) {
  throw new Error("MMSP: " + message);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function textContent(content) {
  if (content === null || content === undefined) return "";
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) fail("message content must be a string or an array");
  return content.map(function (part) {
    if (part.type === "text" || part.type === "input_text" || part.type === "output_text") {
      if (typeof part.text !== "string") fail("text content must be a string");
      return part.text;
    }
    fail("this field accepts text only, received " + String(part.type));
  }).join("\n");
}

function contentItems(content, role) {
  if (content === null || content === undefined || content === "") return [];
  if (typeof content === "string") return [{ type: "text.done", text: content }];
  if (!Array.isArray(content)) fail("message content must be a string or an array");
  return content.map(function (part) {
    if (!isObject(part)) fail("invalid message content part");
    if (part.type === "text" || part.type === "input_text" || part.type === "output_text") {
      if (typeof part.text !== "string") fail("text content must be a string");
      return { type: "text.done", text: part.text };
    }
    if ((part.type === "image_url" || part.type === "input_image") && role === "user") {
      const url = typeof part.image_url === "string" ? part.image_url : part.image_url && part.image_url.url;
      if (typeof url !== "string" || !/^(https?:\/\/|data:image\/)/i.test(url)) {
        fail("image input requires an HTTP(S) URL or an image data URI");
      }
      return { type: "image_url.done", image_url: url };
    }
    fail("unsupported content part: " + String(part.type));
  });
}

function argumentsText(value) {
  const text = typeof value === "string" ? value : JSON.stringify(value === undefined ? {} : value);
  let parsed;
  try { parsed = JSON.parse(text); } catch (_) { fail("tool arguments must be valid JSON"); }
  if (!isObject(parsed)) fail("tool arguments must be a JSON object");
  // Validate without serializing parsed: large integer literals must keep every digit.
  return text;
}

function packItems(items) {
  return CAPSULE_PREFIX + utils.base64URL(JSON.stringify(items));
}

function unpackItems(value) {
  if (typeof value !== "string" || value.slice(0, CAPSULE_PREFIX.length) !== CAPSULE_PREFIX) return null;
  let items;
  try { items = JSON.parse(utils.base64URLDecode(value.slice(CAPSULE_PREFIX.length))); }
  catch (_) { fail("invalid MMSP conversation state; keep encrypted_content/annotations unchanged"); }
  if (!Array.isArray(items) || items.length === 0) fail("invalid MMSP conversation state");
  for (const item of items) {
    if (!isObject(item) || !["text.done", "thinking.done", "tool_call.done"].includes(item.type)) {
      fail("unsupported item in MMSP conversation state");
    }
    if (item.type === "text.done" && typeof item.text !== "string") fail("invalid saved text");
    if (item.type === "thinking.done" && typeof item.thinking !== "string") fail("invalid saved reasoning");
    if (item.type === "tool_call.done") {
      if (typeof item.name !== "string" || typeof item.tool_call_id !== "string") fail("invalid saved tool call");
      argumentsText(item.arguments);
    }
  }
  return items;
}

function annotationItems(annotations) {
  if (!Array.isArray(annotations)) return null;
  for (const entry of annotations) {
    if (isObject(entry) && entry.type === "mmsp_fidelity") return unpackItems(entry.data);
  }
  return null;
}

function toolResult(id, content) {
  if (typeof id !== "string" || !id) fail("tool results require tool_call_id/call_id");
  const parts = contentItems(content, "user");
  const item = {
    type: "tool_result.done",
    tool_call_id: id,
    text: parts.filter(function (part) { return part.type === "text.done"; }).map(function (part) { return part.text; }).join("\n"),
  };
  const images = parts.filter(function (part) { return part.type === "image_url.done"; }).map(function (part) { return part.image_url; });
  if (images.length) item.images = images;
  return item;
}

function chatMessages(body, config) {
  if (!Array.isArray(body.messages) || body.messages.length === 0) fail("messages must be a non-empty array");
  const messages = [];
  const system = [];
  for (const message of body.messages) {
    if (!isObject(message)) fail("invalid message");
    if (message.role === "system" || message.role === "developer") {
      system.push(textContent(message.content));
      continue;
    }
    if (message.role === "tool") {
      messages.push({ role: "user", content_items: [toolResult(message.tool_call_id, message.content)] });
      continue;
    }
    if (message.role !== "user" && message.role !== "assistant") fail("unsupported role: " + String(message.role));
    let items = message.role === "assistant" ? annotationItems(message.annotations) : null;
    if (items === null) {
      items = [];
      const reasoning = message.reasoning_content === undefined ? message.reasoning : message.reasoning_content;
      if (message.role === "assistant" && typeof reasoning === "string" && reasoning) {
        items.push({ type: "thinking.done", thinking: reasoning });
      }
      items = items.concat(contentItems(message.content, message.role));
      if (message.tool_calls !== undefined && message.tool_calls !== null) {
        if (!Array.isArray(message.tool_calls)) fail("tool_calls must be an array");
        for (const call of message.tool_calls) {
          if (!isObject(call) || call.type !== "function" || !isObject(call.function)) fail("only function tool calls are supported");
          if (typeof call.id !== "string" || !call.id || typeof call.function.name !== "string" || !call.function.name) fail("tool calls require string id and name");
          items.push({ type: "tool_call.done", name: call.function.name, tool_call_id: call.id, arguments: argumentsText(call.function.arguments) });
        }
      }
    }
    if (items.length) messages.push({ role: message.role, content_items: items });
  }
  if (system.length) config.system_prompt = system.join("\n\n");
  return messages;
}

function responseMessages(body, config) {
  if (body.previous_response_id) fail("previous_response_id is not stored by this plugin; send the conversation in input");
  if (body.background === true) fail("background Responses are not supported");
  if (typeof body.instructions === "string" && body.instructions) config.system_prompt = body.instructions;
  const input = typeof body.input === "string" ? [{ role: "user", content: body.input }] : body.input;
  if (!Array.isArray(input) || input.length === 0) fail("input must be text or a non-empty array");
  const messages = [];
  let pending = [];
  let restored = false;
  for (const entry of input) {
    if (!isObject(entry)) fail("Responses input must contain objects");
    if (entry.type === "reasoning" || entry.type === "function_call" || entry.role === "assistant") {
      const capsule = entry.type === "reasoning" ? unpackItems(entry.encrypted_content) : annotationItems(entry.annotations);
      if (capsule !== null) { pending = capsule; restored = true; continue; }
      if (restored) continue;
      if (entry.type === "reasoning") {
        const summary = (entry.summary || []).map(function (part) { return part.text || ""; }).join("");
        if (summary) pending.push({ type: "thinking.done", thinking: summary });
      } else if (entry.type === "function_call") {
        if (typeof entry.call_id !== "string" || !entry.call_id || typeof entry.name !== "string" || !entry.name) fail("function_call requires string call_id and name");
        pending.push({ type: "tool_call.done", name: entry.name, tool_call_id: entry.call_id, arguments: argumentsText(entry.arguments) });
      } else {
        pending = pending.concat(contentItems(entry.content, "assistant"));
      }
      continue;
    }
    if (pending.length) messages.push({ role: "assistant", content_items: pending });
    pending = [];
    restored = false;
    if (entry.type === "function_call_output") {
      messages.push({ role: "user", content_items: [toolResult(entry.call_id, entry.output)] });
    } else if (entry.role === "system" || entry.role === "developer") {
      const instruction = textContent(entry.content);
      config.system_prompt = config.system_prompt ? config.system_prompt + "\n\n" + instruction : instruction;
    } else if (entry.role === "user") {
      const items = contentItems(entry.content, "user");
      if (items.length) messages.push({ role: "user", content_items: items });
    } else {
      fail("unsupported Responses input: " + String(entry.type || entry.role));
    }
  }
  if (pending.length) messages.push({ role: "assistant", content_items: pending });
  return messages;
}

function requestConfig(body, responses) {
  const config = {};
  const tokens = responses ? body.max_output_tokens : (body.max_completion_tokens === undefined ? body.max_tokens : body.max_completion_tokens);
  if (tokens !== undefined && tokens !== null) {
    if (!Number.isInteger(tokens) || tokens < 0 || tokens > MAX_TOKENS) fail("max tokens is outside New API's supported range");
    config.max_tokens = tokens;
  }
  if (body.temperature !== undefined && body.temperature !== null) {
    if (typeof body.temperature !== "number" || !Number.isFinite(body.temperature)) fail("invalid temperature");
    config.temperature = body.temperature;
  }
  if (body.n !== undefined && body.n !== 1) fail("n must be 1");
  if (body.top_p !== undefined && body.top_p !== null && body.top_p !== 1) fail("MMSP does not expose top_p");
  for (const field of ["frequency_penalty", "presence_penalty"]) {
    if (body[field] !== undefined && body[field] !== null && body[field] !== 0) fail("MMSP does not expose " + field);
  }
  if (body.stop && (!Array.isArray(body.stop) || body.stop.length)) fail("MMSP does not expose stop sequences");
  if (body.logprobs === true || body.top_logprobs > 0) fail("MMSP does not expose logprobs");
  const format = responses ? body.text && body.text.format : body.response_format;
  if (format && format.type !== "text") fail("MMSP does not expose strict JSON/JSON-schema output");
  const reasoning = isObject(body.reasoning) ? body.reasoning : {};
  const effort = body.reasoning_effort === undefined ? reasoning.effort : body.reasoning_effort;
  if (effort !== undefined && effort !== null) config.thinking_level = effort === "minimal" ? "low" : effort;
  if (reasoning.summary !== undefined) config.thinking_summary = reasoning.summary !== null && reasoning.summary !== "none" && reasoning.summary !== false;
  if (body.service_tier === "priority") config.fast_mode = true;
  else if (body.service_tier && body.service_tier !== "auto" && body.service_tier !== "default") fail("unsupported service_tier");
  if (typeof body.prompt_cache_key === "string" && body.prompt_cache_key) config.session_id = body.prompt_cache_key;
  if (Array.isArray(body.tools) && body.tools.length) {
    config.tools = body.tools.map(function (tool) {
      if (!isObject(tool) || tool.type !== "function") fail("only function tools are supported; hosted/custom tools require a separate adapter");
      const fn = responses ? tool : tool.function;
      if (!isObject(fn) || typeof fn.name !== "string" || !fn.name) fail("function tool name is required");
      const parameters = fn.parameters === undefined ? { type: "object", properties: {} } : fn.parameters;
      if (!isObject(parameters)) fail("tool parameters must be a JSON schema object");
      const result = { name: fn.name, parameters: clone(parameters) };
      if (typeof fn.description === "string") result.description = fn.description;
      return result;
    });
  }
  const choice = body.tool_choice;
  if (typeof choice === "string") {
    if (!["auto", "none", "required"].includes(choice)) fail("unsupported tool_choice");
    config.tool_choice = choice;
  }
  else if (isObject(choice) && choice.type === "function") {
    const name = responses ? choice.name : choice.function && choice.function.name;
    if (typeof name !== "string" || !name) fail("named tool_choice requires a function name");
    config.tool_choice = [name];
  } else if (choice !== undefined && choice !== null) fail("unsupported tool_choice");
  const extra = isObject(body.extra_body) ? body.extra_body.mmsp_config : undefined;
  if (extra !== undefined) {
    if (!isObject(extra)) fail("extra_body.mmsp_config must be an object");
    for (const key of Object.keys(extra)) {
      if (!["thinking_level", "thinking_summary", "prompt_caching", "session_id", "fast_mode", "trace_id"].includes(key)) fail("unsupported mmsp_config field: " + key);
      config[key] = extra[key];
    }
  }
  if (config.thinking_level !== undefined && !["none", "low", "medium", "high", "xhigh", "max"].includes(config.thinking_level)) fail("invalid thinking level");
  if (config.prompt_caching !== undefined && !["enable", "disable", "enhance"].includes(config.prompt_caching)) fail("invalid prompt_caching");
  for (const key of ["thinking_summary", "fast_mode"]) {
    if (config[key] !== undefined && typeof config[key] !== "boolean") fail(key + " must be boolean");
  }
  for (const key of ["session_id", "trace_id"]) {
    if (config[key] !== undefined && typeof config[key] !== "string") fail(key + " must be a string");
  }
  return config;
}

export function convertRequest(ctx, request) {
  if (!isObject(request.body)) fail("a JSON request body is required");
  const body = request.body;
  const responses = ctx.path === "/v1/responses";
  if (!responses && ctx.path !== "/v1/chat/completions") fail("unsupported API path");
  const model = request.model || body.model;
  if (typeof model !== "string" || !model) fail("model is required");
  if (model === SETUP_MODEL) fail("请先获取或填写上游真实模型 ID，并删除 mmsp-fetch-models-first 占位项 / Fetch or enter a real upstream model ID and remove the setup marker");
  const config = requestConfig(body, responses);
  const messages = responses ? responseMessages(body, config) : chatMessages(body, config);
  if (!messages.length) fail("no sendable messages");
  return {
    body: { model: model, messages: messages, config: config },
    stream: true, // MMSP is always SSE, including non-streaming OpenAI clients.
    state: {
      protocol: responses ? "responses" : "chat",
      streaming: request.stream === true,
      model: model,
      // Initialize response identity only when reading the response. Request
      // descriptors remain deterministic for portable host fixture checks.
      id: "",
      created: 0,
      started: false,
      finished: false,
      sequence: 0,
      active: null,
      items: [],
      output: [],
      toolCount: 0,
    },
  };
}

function upstreamError(response, payload) {
  const error = isObject(payload) && payload.error !== undefined ? payload.error : payload;
  const detail = isObject(error) ? error : {};
  const type = typeof detail.type === "string" ? detail.type : "upstream_error";
  const candidate = detail.status_code || detail.status || (isObject(payload) && payload.status_code);
  let status = response.status >= 400 && response.status <= 599 ? response.status : 502;
  if (Number.isInteger(candidate) && candidate >= 400 && candidate <= 599) status = candidate;
  else if (/authentication|invalid.*key|unauthorized/i.test(type)) status = 401;
  else if (/ratelimit|rate_limit/i.test(type)) status = 429;
  else if (/permission|forbidden/i.test(type)) status = 403;
  const message = typeof detail.message === "string" ? detail.message : (typeof error === "string" ? error : "MMSP upstream returned HTTP " + response.status);
  return { error: { status: status, message: message.slice(0, 4096), type: type, code: typeof detail.code === "string" ? detail.code : "mmsp_upstream_error" } };
}

export function convertResponse(ctx, response) {
  let payload;
  try { payload = JSON.parse(response.body); } catch (_) { payload = null; }
  if (response.status < 200 || response.status >= 300 || (isObject(payload) && payload.error)) return upstreamError(response, payload);
  if (ctx.path === "/v1/models") {
    const source = Array.isArray(payload) ? payload : payload && (payload.data || payload.models);
    if (!Array.isArray(source)) return { error: { status: 502, message: "MMSP returned an invalid model list", code: "mmsp_invalid_models" } };
    const models = [];
    const seen = new Set();
    for (const entry of source) {
      const id = typeof entry === "string" ? entry : entry && entry.id;
      if (typeof id !== "string" || !id || seen.has(id)) continue;
      seen.add(id);
      const owner = isObject(entry) && typeof entry.owned_by === "string" && entry.owned_by ? entry.owned_by : "mmsp";
      models.push({ id: id, object: "model", created: Number.isInteger(entry.created) ? entry.created : 0, owned_by: owner });
    }
    return { body: { object: "list", data: models } };
  }
  return { error: { status: 502, message: "Expected an MMSP SSE response from /stream", code: "mmsp_invalid_response" } };
}

function usageCounts(raw) {
  if (!isObject(raw)) fail("MMSP stop event is missing usage_metadata");
  const values = {};
  for (const key of ["prompt_tokens", "cached_tokens", "thoughts_tokens", "response_tokens"]) {
    if (raw[key] === undefined) fail("MMSP stop usage_metadata is missing " + key);
    const value = raw[key] === null ? 0 : raw[key];
    if (!Number.isInteger(value) || value < 0 || value > MAX_USAGE) fail("invalid upstream token count: " + key);
    values[key] = value;
  }
  const input = values.prompt_tokens + values.cached_tokens;
  const output = values.thoughts_tokens + values.response_tokens;
  if (input + output > MAX_USAGE) fail("upstream token total exceeds the supported billing range");
  return {
    prompt_tokens: input,
    completion_tokens: output,
    total_tokens: input + output,
    prompt_tokens_details: { cached_tokens: values.cached_tokens },
    completion_tokens_details: { reasoning_tokens: values.thoughts_tokens },
  };
}

function chatChunk(state, delta, finish) {
  return {
    id: state.id, object: "chat.completion.chunk", created: state.created, model: state.model,
    choices: [{ index: 0, delta: delta, finish_reason: finish === undefined ? null : finish }],
  };
}

function responseEvent(state, type, fields) {
  const data = { type: type, sequence_number: state.sequence++ };
  for (const key of Object.keys(fields)) data[key] = fields[key];
  return { event: type, data: data };
}

function responseEnvelope(state, status, usage, reason) {
  const result = {
    id: state.id, object: "response", created_at: state.created, status: status,
    error: null, incomplete_details: reason ? { reason: reason } : null,
    model: state.model, output: status === "in_progress" ? [] : state.output,
    parallel_tool_calls: true, tool_choice: "auto", tools: [],
    usage: usage ? {
      input_tokens: usage.prompt_tokens,
      input_tokens_details: usage.prompt_tokens_details,
      output_tokens: usage.completion_tokens,
      output_tokens_details: usage.completion_tokens_details,
      total_tokens: usage.total_tokens,
    } : null,
    store: false,
  };
  return result;
}

function beginStream(state, events) {
  if (state.started) return;
  if (!state.id) {
    const now = Date.now();
    const nonce = now.toString(36) + Math.random().toString(36).slice(2, 10);
    state.id = (state.protocol === "responses" ? "resp_mmsp_" : "chatcmpl-mmsp-") + nonce;
    state.created = Math.floor(now / 1000);
  }
  state.started = true;
  if (!state.streaming) return;
  if (state.protocol === "chat") events.push({ data: chatChunk(state, { role: "assistant", content: "" }) });
  else {
    events.push(responseEvent(state, "response.created", { response: responseEnvelope(state, "in_progress", null, null) }));
    events.push(responseEvent(state, "response.in_progress", { response: responseEnvelope(state, "in_progress", null, null) }));
  }
}

function startGroup(state, kind, item, events) {
  if (state.active) {
    if (state.active.kind !== kind) fail("MMSP content groups interleaved before .done");
    return state.active;
  }
  const index = state.output.length;
  const active = { kind: kind, value: "", index: index, id: "", name: "", announced: false, toolIndex: state.toolCount };
  if (kind === "tool_call") {
    active.id = item.tool_call_id || "";
    active.name = item.name || "";
    if (typeof active.id !== "string" || !active.id || typeof active.name !== "string" || !active.name) {
      fail("first tool item is missing tool_call_id/name");
    }
  }
  if (state.protocol === "responses") {
    active.itemId = (kind === "text" ? "msg_" : kind === "thinking" ? "rs_" : "fc_") + state.id + "_" + index;
    if (kind === "text") active.output = { type: "message", id: active.itemId, role: "assistant", status: "in_progress", content: [] };
    else if (kind === "thinking") active.output = { type: "reasoning", id: active.itemId, summary: [] };
    else active.output = { type: "function_call", id: active.itemId, call_id: active.id, name: active.name, arguments: "", status: "in_progress" };
    if (state.streaming) {
      events.push(responseEvent(state, "response.output_item.added", { output_index: index, item: clone(active.output) }));
      if (kind === "text") events.push(responseEvent(state, "response.content_part.added", { item_id: active.itemId, output_index: index, content_index: 0, part: { type: "output_text", text: "", annotations: [] } }));
      if (kind === "thinking") events.push(responseEvent(state, "response.reasoning_summary_part.added", { item_id: active.itemId, output_index: index, summary_index: 0, part: { type: "summary_text", text: "" } }));
    }
  }
  state.active = active;
  return active;
}

function emitDelta(state, active, fragment, events) {
  if (state.protocol === "chat") {
    if (!state.streaming) return;
    if (active.kind === "text" || active.kind === "thinking") {
      if (fragment) {
        const delta = {};
        delta[active.kind === "text" ? "content" : "reasoning_content"] = fragment;
        events.push({ data: chatChunk(state, delta) });
      }
    } else {
      const call = { index: active.toolIndex, function: { arguments: fragment } };
      if (!active.announced) {
        if (!active.id || !active.name) fail("tool delta is missing tool_call_id/name");
        call.id = active.id;
        call.type = "function";
        call.function.name = active.name;
        active.announced = true;
      }
      if (fragment || call.id) events.push({ data: chatChunk(state, { tool_calls: [call] }) });
    }
  } else if (state.streaming && fragment) {
    const fields = { item_id: active.itemId, output_index: active.index, delta: fragment };
    if (active.kind === "text") fields.content_index = 0;
    if (active.kind === "thinking") fields.summary_index = 0;
    events.push(responseEvent(state,
      active.kind === "text" ? "response.output_text.delta" : active.kind === "thinking" ? "response.reasoning_summary_text.delta" : "response.function_call_arguments.delta",
      fields));
  }
}

function finishGroup(state, active, item, events) {
  const field = active.kind === "text" ? "text" : active.kind === "thinking" ? "thinking" : "arguments";
  const complete = item[field];
  if (typeof complete !== "string" || complete.slice(0, active.value.length) !== active.value) fail("MMSP .done does not match the preceding deltas");
  if (active.kind === "tool_call") {
    if (active.id && item.tool_call_id !== active.id) fail("tool_call_id changed within a content group");
    if (active.name && item.name !== active.name) fail("tool name changed within a content group");
    active.id = item.tool_call_id;
    active.name = item.name;
    if (!active.id || !active.name) fail("completed tool call is missing id/name");
    argumentsText(complete);
  }
  emitDelta(state, active, complete.slice(active.value.length), events);
  active.value = complete;
  state.items.push(clone(item));
  if (state.protocol === "responses") {
    const fields = { item_id: active.itemId, output_index: active.index };
    if (active.kind === "text") {
      const part = { type: "output_text", text: complete, annotations: [] };
      active.output.content = [part];
      active.output.status = "completed";
      if (state.streaming) {
        events.push(responseEvent(state, "response.output_text.done", { item_id: active.itemId, output_index: active.index, content_index: 0, text: complete }));
        events.push(responseEvent(state, "response.content_part.done", { item_id: active.itemId, output_index: active.index, content_index: 0, part: part }));
      }
    } else if (active.kind === "thinking") {
      const part = { type: "summary_text", text: complete };
      active.output.summary = [part];
      if (state.streaming) {
        events.push(responseEvent(state, "response.reasoning_summary_text.done", { item_id: active.itemId, output_index: active.index, summary_index: 0, text: complete }));
        events.push(responseEvent(state, "response.reasoning_summary_part.done", { item_id: active.itemId, output_index: active.index, summary_index: 0, part: part }));
      }
    } else {
      active.output.call_id = active.id;
      active.output.name = active.name;
      active.output.arguments = complete;
      active.output.status = "completed";
      fields.arguments = complete;
      if (state.streaming) events.push(responseEvent(state, "response.function_call_arguments.done", fields));
    }
    state.output.push(active.output);
    if (state.streaming) events.push(responseEvent(state, "response.output_item.done", { output_index: active.index, item: active.output }));
  }
  if (active.kind === "tool_call") state.toolCount++;
  state.active = null;
}

function finishStream(state, event, events) {
  if (state.active) fail("MMSP stopped before completing a content group");
  if (!Array.isArray(event.content_items) || event.content_items.length !== 0) fail("MMSP stop event must have empty content_items");
  if (!["stop", "length", "tool_call", "unknown"].includes(event.finish_reason)) fail("MMSP stop event is missing a valid finish_reason");
  const usage = usageCounts(event.usage_metadata);
  const hasFidelity = state.items.some(function (item) { return item.fidelity !== undefined && item.fidelity !== null; });
  const reason = event.finish_reason === "length" ? "length" : event.finish_reason === "tool_call" || state.toolCount ? "tool_calls" : "stop";
  if (state.protocol === "chat") {
    const annotations = hasFidelity ? [{ type: "mmsp_fidelity", data: packItems(state.items) }] : null;
    if (state.streaming) {
      const delta = annotations ? { annotations: annotations } : {};
      events.push({ data: chatChunk(state, delta, reason) });
      events.push({ data: { id: state.id, object: "chat.completion.chunk", created: state.created, model: state.model, choices: [], usage: usage } });
      events.push({ data: "[DONE]" });
    } else {
      const text = state.items.filter(function (item) { return item.type === "text.done"; }).map(function (item) { return item.text; }).join("");
      const thinking = state.items.filter(function (item) { return item.type === "thinking.done"; }).map(function (item) { return item.thinking; }).join("");
      const calls = state.items.filter(function (item) { return item.type === "tool_call.done"; }).map(function (item) {
        return { id: item.tool_call_id, type: "function", function: { name: item.name, arguments: item.arguments } };
      });
      const message = { role: "assistant", content: text || (calls.length ? null : "") };
      if (thinking) message.reasoning_content = thinking;
      if (calls.length) message.tool_calls = calls;
      if (annotations) message.annotations = annotations;
      state.finalBody = { id: state.id, object: "chat.completion", created: state.created, model: state.model, choices: [{ index: 0, message: message, finish_reason: reason }], usage: usage };
    }
  } else {
    if (hasFidelity) {
      const index = state.output.length;
      const item = { type: "reasoning", id: "rs_" + state.id + "_state", summary: [], encrypted_content: packItems(state.items) };
      state.output.push(item);
      if (state.streaming) {
        events.push(responseEvent(state, "response.output_item.added", { output_index: index, item: { type: "reasoning", id: item.id, summary: [] } }));
        events.push(responseEvent(state, "response.output_item.done", { output_index: index, item: item }));
      }
    }
    const status = event.finish_reason === "length" ? "incomplete" : "completed";
    const body = responseEnvelope(state, status, usage, status === "incomplete" ? "max_output_tokens" : null);
    if (state.streaming) events.push(responseEvent(state, "response." + status, { response: body }));
    else state.finalBody = body;
  }
  state.finished = true;
}

export function convertStreamEvent(ctx, input) {
  if (!isObject(ctx.state)) return { error: { status: 502, message: "Missing MMSP request state", code: "mmsp_missing_state" } };
  const state = clone(ctx.state);
  if (state.finished) return { state: state };
  if (input.done === true || (typeof input.data === "string" && input.data.trim() === "[DONE]")) {
    return { error: { status: 502, message: "MMSP stream ended without a stop event", code: "mmsp_incomplete_stream" } };
  }
  if (typeof input.data !== "string") return { error: { status: 502, message: "Expected an MMSP JSON SSE event", code: "mmsp_invalid_stream" } };
  if (!input.data.trim() || input.data.charAt(0) === ":" || input.event === "ping" || input.event === "keep-alive") return { state: state };
  let event;
  try { event = JSON.parse(input.data); }
  catch (_) { return { error: { status: 502, message: "Invalid JSON in MMSP stream", code: "mmsp_invalid_stream" } }; }
  if (isObject(event) && event.error) return upstreamError({ status: 502 }, event);
  if (!isObject(event) || (event.event_type !== "delta" && event.event_type !== "stop")) {
    return { error: { status: 502, message: "Unrecognized MMSP event", code: "mmsp_invalid_stream" } };
  }
  const events = [];
  try {
    beginStream(state, events);
    if (event.event_type === "stop") finishStream(state, event, events);
    else {
      if (!Array.isArray(event.content_items) || event.content_items.length !== 1) fail("each MMSP delta must contain one content item");
      const item = event.content_items[0];
      if (!isObject(item) || typeof item.type !== "string") fail("invalid MMSP content item");
      const match = /^(text|thinking|tool_call)\.(delta|done)$/.exec(item.type);
      if (!match) fail("this adapter supports text, reasoning and function tools; received " + item.type);
      const active = startGroup(state, match[1], item, events);
      if (match[2] === "done") finishGroup(state, active, item, events);
      else {
        const field = match[1] === "text" ? "text" : match[1] === "thinking" ? "thinking" : "arguments";
        const fragment = item[field] === undefined || item[field] === null ? "" : item[field];
        if (typeof fragment !== "string") fail("MMSP deltas must contain string fragments");
        if (match[1] === "tool_call") {
          if (item.tool_call_id && active.id && item.tool_call_id !== active.id) fail("tool_call_id changed within a content group");
          if (item.name && active.name && item.name !== active.name) fail("tool name changed within a content group");
          if (item.tool_call_id) active.id = item.tool_call_id;
          if (item.name) active.name = item.name;
        }
        active.value += fragment;
        emitDelta(state, active, fragment, events);
      }
    }
  } catch (error) {
    return { error: { status: 502, message: String(error.message || error).slice(0, 4096), code: "mmsp_conversion_error" } };
  }
  if (state.finished && !state.streaming) {
    const body = state.finalBody;
    delete state.finalBody;
    return { body: body, state: state };
  }
  if (events.length) return { events: events, state: state };
  return { state: state };
}
