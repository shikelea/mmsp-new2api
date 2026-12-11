import assert from "node:assert/strict";
import test from "node:test";

const plugin = await import("../plugin.js");
const plugins = [plugin];
const setupModel = "mmsp-fetch-models-first";

// A consumer-contract regression, not a mounted React UI or a Go runtime test.
// Exact rc.51 behavior:
// pkg/jsplugin/registry.go: cloneMeta uses append([]string(nil), meta.Models...).
// controller/task_plugin.go: GetTaskPluginOptions returns that slice as models.
// channel-provider-picker.tsx: count: option.plugin.models.length.
function rc51Options(metas) {
  return JSON.parse(JSON.stringify(metas.map(meta => ({
    plugin: { key: meta.key, models: meta.models?.length ? [...meta.models] : null },
  }))));
}

function pickerModelCounts(options) {
  return options.map(option => option.plugin.models.length);
}

test("rc.51 picker reproduces the null-list crash and accepts repaired manifests", () => {
  for (const meta of [{ key: "old-mmsp" }, { key: "empty-mmsp", models: [] }]) {
    assert.throws(() => pickerModelCounts(rc51Options([meta])), TypeError);
    // One old enabled entry crashes the whole list, even next to a fixed plugin.
    assert.throws(() => pickerModelCounts(rc51Options([plugin.meta, meta])), TypeError);
  }
  assert.deepEqual(pickerModelCounts(rc51Options(plugins.map(entry => entry.meta))), plugins.map(() => 1));
});

test("the setup marker cannot be sent as an upstream inference model", () => {
  for (const entry of plugins) {
    assert.deepEqual(entry.meta.models, [setupModel]);
    for (const path of ["/v1/chat/completions", "/v1/responses"]) {
      const content = path === "/v1/responses" ? { input: "Hello" } : { messages: [{ role: "user", content: "Hello" }] };
      for (const modelField of [{ model: setupModel }, {}]) {
        assert.throws(() => entry.convertRequest({ path, config: {} }, {
          ...modelField, body: { model: setupModel, ...content }, stream: false,
        }), /真实模型 ID/);
      }
    }
  }
});

test("the compatibility marker does not restrict real models or replace model discovery", () => {
  for (const entry of plugins) {
    assert.ok(entry.meta.relay.every(route => route.models === undefined));
    assert.equal(entry.meta.relay.find(route => route.incoming_path === "/v1/models").upstream_path, "/models");
    for (const model of ["independent-model", "some-provider/custom-model"]) {
      for (const path of ["/v1/chat/completions", "/v1/responses"]) {
        const content = path === "/v1/responses" ? { input: "Hello" } : { messages: [{ role: "user", content: "Hello" }] };
        const result = entry.convertRequest({ path, config: {} }, { model, body: content, stream: false });
        assert.equal(result.body.model, model);
      }
    }
    const result = entry.convertResponse({ path: "/v1/models" }, { status: 200, body: '{"data":[{"id":"independent-model"}]}' });
    assert.deepEqual(result.body.data.map(model => model.id), ["independent-model"]);
  }
});
