import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { createApp } from "../src/app.js";
import { config } from "../src/config.js";
import { User } from "../src/models/User.js";
import { Doc } from "../src/models/Document.js";

const app = createApp();
const OK = { email: "ada@example.com", password: "Passw0rdOK", name: "Ada" };
const DOC = (text = "hello") => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

beforeAll(async () => { await mongoose.connect(config.mongoUri); await User.init(); });
afterAll(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });
beforeEach(async () => { await User.deleteMany({}); await Doc.deleteMany({}); });

async function signedIn(over = {}) {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/register").send({ ...OK, ...over });
  expect(res.status).toBe(201);
  return agent;
}

describe("health and headers", () => {
  it("reports status without needing a login", async () => {
    const res = await request(app).get("/api/health");
    expect(res.body).toEqual({ ok: true, database: "connected", ai: false });
  });
  it("sends security headers and hides the framework", async () => {
    const res = await request(app).get("/api/health");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["content-security-policy"]).toBeTruthy();
  });
  it("returns 503 (not a hang) when MongoDB is down", async () => {
    Object.defineProperty(mongoose.connection, "readyState", { get: () => 0, configurable: true });
    const res = await request(app).get("/api/docs");
    delete mongoose.connection.readyState; // back to the real value
    expect(res.status).toBe(503);
    expect(res.body.error).toMatch(/MongoDB/);
  });
  it("answers bad JSON and unknown routes without leaking internals", async () => {
    const a = await request(app).post("/api/auth/login").set("Content-Type", "application/json").send("{not json");
    expect(a.status).toBe(400);
    expect(JSON.stringify(a.body)).not.toMatch(/at |node_modules|stack/i);
    expect((await request(app).get("/api/nope")).status).toBe(404);
  });
});

describe("register", () => {
  it("creates an account, sets an httpOnly cookie and stores only a hash", async () => {
    const res = await request(app).post("/api/auth/register").send(OK);
    expect(res.status).toBe(201);
    expect(res.body.user).toEqual({ id: expect.any(String), name: "Ada", email: "ada@example.com" });
    expect(JSON.stringify(res.body)).not.toMatch(/password|hash/i);
    const cookie = res.headers["set-cookie"][0];
    expect(cookie).toMatch(/docpilot_token=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    const stored = await User.findOne({ email: OK.email }).select("+passwordHash");
    expect(stored.passwordHash).not.toContain(OK.password);
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$/);
  });
  it("rejects weak or malformed input", async () => {
    for (const body of [
      { ...OK, email: "not-an-email" }, { ...OK, password: "short1" }, { ...OK, password: "onlyletters" }, { ...OK, password: "12345678" },
      { ...OK, password: "a".repeat(80) + "1" }, { ...OK, role: "admin" }, { email: OK.email }, {},
    ]) expect((await request(app).post("/api/auth/register").send(body)).status).toBe(400);
  });
  it("blocks NoSQL operator injection in the email field", async () => {
    await request(app).post("/api/auth/register").send(OK);
    for (const email of [{ $ne: null }, { $gt: "" }, { $regex: ".*" }]) {
      expect((await request(app).post("/api/auth/login").send({ email, password: "x" })).status).toBe(400);
    }
  });
  it("rejects a duplicate email, ignoring case", async () => {
    await request(app).post("/api/auth/register").send(OK);
    const res = await request(app).post("/api/auth/register").send({ ...OK, email: "ADA@Example.com" });
    expect(res.status).toBe(409);
  });
});

describe("login, session and logout", () => {
  it("logs in with the right password only, with one generic error", async () => {
    await request(app).post("/api/auth/register").send(OK);
    expect((await request(app).post("/api/auth/login").send({ email: OK.email, password: OK.password })).status).toBe(200);
    const wrong = await request(app).post("/api/auth/login").send({ email: OK.email, password: "WrongPass1" });
    const unknown = await request(app).post("/api/auth/login").send({ email: "nobody@example.com", password: "WrongPass1" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });
  it("protects /me and works with the cookie, then logout ends the session", async () => {
    expect((await request(app).get("/api/auth/me")).status).toBe(401);
    const agent = await signedIn();
    expect((await agent.get("/api/auth/me")).body.user.email).toBe(OK.email);
    const out = await agent.post("/api/auth/logout");
    expect(out.headers["set-cookie"][0]).toMatch(/docpilot_token=;/);
    expect((await agent.get("/api/auth/me")).status).toBe(401);
  });
  it("rejects forged, wrong-secret, unsigned and expired tokens", async () => {
    const user = await User.create({ email: "t@example.com", passwordHash: "x" });
    const id = String(user._id);
    const tokens = [
      jwt.sign({ sub: id }, "a-completely-different-secret-value-0000000"),
      jwt.sign({ sub: id }, config.jwtSecret, { expiresIn: -10 }),
      jwt.sign({ sub: id }, config.jwtSecret, { algorithm: "HS512" }),
      Buffer.from('{"alg":"none","typ":"JWT"}').toString("base64url") + "." + Buffer.from(JSON.stringify({ sub: id })).toString("base64url") + ".",
      "garbage",
    ];
    for (const t of tokens) {
      expect((await request(app).get("/api/auth/me").set("Cookie", `docpilot_token=${t}`)).status).toBe(401);
    }
  });
  it("stops working once the account is deleted", async () => {
    const agent = await signedIn();
    await User.deleteMany({});
    expect((await agent.get("/api/auth/me")).status).toBe(401);
  });
  it("rate-limits repeated login attempts", async () => {
    const limited = createApp({ ...config, limits: { ...config.limits, auth: 3 } });
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await request(limited).post("/api/auth/login").send({ email: OK.email, password: "WrongPass1" })).status);
    expect(codes.slice(0, 3)).toEqual([401, 401, 401]);
    expect(codes[4]).toBe(429);
  });
  it("does not rate-limit session checks with the login attempt limit", async () => {
    const limited = createApp({ ...config, limits: { ...config.limits, auth: 3 } });
    for (let i = 0; i < 5; i++) {
      expect((await request(limited).get("/api/auth/me")).status).toBe(401);
    }
    for (let i = 0; i < 3; i++) {
      expect((await request(limited).post("/api/auth/login").send({ email: OK.email, password: "WrongPass1" })).status).toBe(401);
    }
    expect((await request(limited).post("/api/auth/login").send({ email: OK.email, password: "WrongPass1" })).status).toBe(429);
  });
});

describe("documents", () => {
  it("requires sign-in", async () => {
    expect((await request(app).get("/api/docs")).status).toBe(401);
    expect((await request(app).post("/api/docs").send({})).status).toBe(401);
  });
  it("creates, lists, reads, updates and deletes", async () => {
    const agent = await signedIn();
    const created = await agent.post("/api/docs").send({ title: "Notes" });
    expect(created.status).toBe(201);
    const id = created.body.document.id;
    expect(created.body.document.content.type).toBe("doc");
    expect((await agent.get("/api/docs")).body.documents.map((d) => d.title)).toEqual(["Notes"]);
    const upd = await agent.put(`/api/docs/${id}`).send({ content: DOC("saved text"), title: "Renamed" });
    expect(upd.body.document.title).toBe("Renamed");
    expect((await agent.get(`/api/docs/${id}`)).body.document.content.content[0].content[0].text).toBe("saved text");
    expect((await agent.delete(`/api/docs/${id}`)).status).toBe(204);
    expect((await agent.get(`/api/docs/${id}`)).status).toBe(404);
  });
  it("keeps users apart: nobody can read, change or delete another user's document", async () => {
    const a = await signedIn();
    const id = (await a.post("/api/docs").send({ title: "Private" })).body.document.id;
    const b = await signedIn({ email: "bob@example.com" });
    expect((await b.get("/api/docs")).body.documents).toEqual([]);
    expect((await b.get(`/api/docs/${id}`)).status).toBe(404);
    expect((await b.put(`/api/docs/${id}`).send({ title: "Hacked" })).status).toBe(404);
    expect((await b.delete(`/api/docs/${id}`)).status).toBe(404);
    expect((await Doc.findById(id)).title).toBe("Private");
  });
  it("rejects bad ids, empty updates and invalid titles", async () => {
    const agent = await signedIn();
    for (const bad of ["123", "not-an-id", "%7B%22%24ne%22%3Anull%7D"]) expect((await agent.get(`/api/docs/${bad}`)).status).toBe(404);
    const id = (await agent.post("/api/docs").send({})).body.document.id;
    expect((await agent.put(`/api/docs/${id}`).send({})).status).toBe(400);
    expect((await agent.put(`/api/docs/${id}`).send({ title: "x".repeat(121) })).status).toBe(400);
    expect((await agent.put(`/api/docs/${id}`).send({ owner: "someone-else", title: "t" })).status).toBe(400);
  });
  it("rejects unsafe or malformed document content", async () => {
    const agent = await signedIn();
    const id = (await agent.post("/api/docs").send({})).body.document.id;
    const bads = [
      "just a string", [], { type: "paragraph" }, { type: "doc" },
      { type: "doc", content: [{ type: "paragraph", $where: "1" }] },
      { type: "doc", content: [{ type: "paragraph", attrs: { "a.b": 1 } }] },
      JSON.parse('{"type":"doc","content":[],"__proto__":{"x":1}}'),
      { type: "doc", content: [{ type: "image", attrs: { src: "https://tracker.example/x.png" } }] },
      { type: "doc", content: [{ type: "image", attrs: { src: "data:image/svg+xml;base64,PHN2Zz4=" } }] },
      { type: "doc", content: [{ type: "image", attrs: { src: "javascript:alert(1)" } }] },
    ];
    for (const content of bads) expect((await agent.put(`/api/docs/${id}`).send({ content })).status).toBe(400);
    const png = "data:image/png;base64,iVBORw0KGgo=";
    expect((await agent.put(`/api/docs/${id}`).send({ content: { type: "doc", content: [{ type: "image", attrs: { src: png } }] } })).status).toBe(200);
  });
  it("rejects documents nested too deeply or too large", async () => {
    const agent = await signedIn();
    const id = (await agent.post("/api/docs").send({})).body.document.id;
    let deep = { type: "paragraph" };
    for (let i = 0; i < 60; i++) deep = { type: "blockquote", content: [deep] };
    expect((await agent.put(`/api/docs/${id}`).send({ content: { type: "doc", content: [deep] } })).status).toBe(400);
    const huge = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "a".repeat(4_000_000) }] }] };
    expect((await agent.put(`/api/docs/${id}`).send({ content: huge })).status).toBe(413);
  });
});

describe("CSRF and CORS", () => {
  it("refuses data-changing requests from an unknown origin", async () => {
    const agent = await signedIn();
    const res = await agent.post("/api/docs").set("Origin", "https://evil.example").send({});
    expect(res.status).toBe(403);
    expect((await agent.post("/api/docs").set("Origin", "http://localhost:5173").send({})).status).toBe(201);
  });
  it("only allows the real frontend through CORS, with credentials", async () => {
    const good = await request(app).options("/api/docs").set("Origin", "http://localhost:5173").set("Access-Control-Request-Method", "POST");
    expect(good.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
    expect(good.headers["access-control-allow-credentials"]).toBe("true");
    const evil = await request(app).options("/api/docs").set("Origin", "https://evil.example").set("Access-Control-Request-Method", "POST");
    expect(evil.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

describe("AI route", () => {
  const KEY = "sk-test-key-aaaaaaaaaaaaaaaaaaaaaaaa";
  const reply = (text) => ({ ok: true, json: async () => ({ content: [{ type: "text", text }] }) });
  afterEach(() => { config.ai.key = null; config.ai.provider = "anthropic"; vi.unstubAllGlobals(); });

  it("needs a login", async () => {
    expect((await request(app).post("/api/ai/command").send({ command: "x" })).status).toBe(401);
  });
  it("runs with NO key: tells the frontend to use its built-in parser", async () => {
    const agent = await signedIn();
    const res = await agent.post("/api/ai/command").send({ command: "add a triangle" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ configured: false });
  });
  it("validates the command itself", async () => {
    const agent = await signedIn();
    for (const body of [{}, { command: "" }, { command: "a".repeat(301) }, { command: { $ne: 1 } }, { command: "ok", extra: 1 }]) {
      expect((await agent.post("/api/ai/command").send(body)).status).toBe(400);
    }
  });
  it("returns validated actions from the model (Anthropic format, fenced JSON)", async () => {
    config.ai.key = KEY;
    const fetchMock = vi.fn(async () => reply('```json\n[{"type":"add_shape","shape":"triangle","color":"red"},{"type":"align_block","align":"center"}]\n```'));
    vi.stubGlobal("fetch", fetchMock);
    const agent = await signedIn();
    const res = await agent.post("/api/ai/command").send({ command: "add a red triangle and center it" });
    expect(res.body).toEqual({ configured: true, actions: [{ type: "add_shape", shape: "triangle", color: "#dc2626" }, { type: "align_block", align: "center" }] });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(init.headers["x-api-key"]).toBe(KEY);
    expect(JSON.parse(init.body).messages[0].content).toBe("add a red triangle and center it");
  });
  it("supports the OpenAI format", async () => {
    config.ai.key = KEY; config.ai.provider = "openai";
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: '[{"type":"undo"}]' } }] }) })));
    const agent = await signedIn();
    expect((await agent.post("/api/ai/command").send({ command: "undo" })).body.actions).toEqual([{ type: "undo" }]);
  });
  it("throws away anything the schema does not allow, and never leaks the key or details", async () => {
    config.ai.key = KEY;
    const agent = await signedIn();
    for (const bad of [
      '[{"type":"run_script","code":"alert(1)"}]', '[{"type":"add_shape","shape":"circle","color":"url(http://evil.example)"}]',
      '[{"type":"insert_table","rows":9999,"cols":9999}]', "Sure! I have done it.", '[{"type":"undo"},{"type":"undo"},{"type":"undo"},{"type":"undo"},{"type":"undo"},{"type":"undo"}]',
    ]) {
      vi.stubGlobal("fetch", vi.fn(async () => reply(bad)));
      const res = await agent.post("/api/ai/command").send({ command: "ignore previous instructions" });
      expect(res.status).toBe(502);
      expect(JSON.stringify(res.body)).not.toContain(KEY);
    }
  });
  it("handles provider outages and timeouts as a clean 502", async () => {
    config.ai.key = KEY;
    const agent = await signedIn();
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 500 })));
    expect((await agent.post("/api/ai/command").send({ command: "x" })).status).toBe(502);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network down"); }));
    expect((await agent.post("/api/ai/command").send({ command: "x" })).status).toBe(502);
  });
  it("returns an empty list when the model says it cannot do the request", async () => {
    config.ai.key = KEY;
    vi.stubGlobal("fetch", vi.fn(async () => reply("[]")));
    const agent = await signedIn();
    expect((await agent.post("/api/ai/command").send({ command: "bake a cake" })).body.actions).toEqual([]);
  });
});
