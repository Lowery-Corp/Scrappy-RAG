import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

const base = process.env.SCRAPPY_UI_BASE_URL || "http://127.0.0.1:5173";
const fileId = "11111111-1111-4111-8111-111111111111";
const id = (n) => `22222222-2222-4222-8222-${String(n).padStart(12, "0")}`;
const json = (body, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

function fixture() {
  return {
    authenticated: true, failChats: false, failFiles: false, failModels: false,
    failCreateFolder: false, failRename: false, failBlob: false, failUpload: false,
    failSync: false, failDelete: false, pendingUpload: false, failRetry: false,
    fileStatuses: {},
    streamError: false, failRegister: false, failLogin: false, delayRegister: false,
    delayChat1Messages: false, delayFileToggle: false, failFileToggle: false,
    delayMessageStream: false, failLogout: false, longMessages: false,
    delayFolderAction: false, delayRenameAction: false,
    calls: [], structure: { "report.pdf": null, folder: {} },
    files: [{ file_id: fileId, name: "report.pdf", status: "complete", storage_key: "home/report.pdf" }],
    chats: Array.from({ length: 61 }, (_, i) => ({
      id: i + 1, conversation_id: id(i + 1), conversation_name: `Chat ${i + 1}`,
      preview: `Preview ${i + 1}`, relevant_file_ids: i === 0 ? [fileId] : [],
      created_at: new Date(Date.UTC(2026, 0, 1) - i * 60_000).toISOString(),
      updated_at: new Date(Date.UTC(2026, 0, 1) - i * 60_000).toISOString(),
    })),
  };
}

async function setup(browser, state, viewport = { width: 1440, height: 900 }) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/env-config.js", (route) => route.fulfill({
    status: 200, contentType: "application/javascript",
    body: `window.__SCRAPPY_CONFIG__ = { apiUrl: "${base}" };`,
  }));
  await page.route("**/api/v1/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const method = req.method();
    state.calls.push(`${method} ${path}${url.search}`);
    if (path === "/api/v1/auth/me")
      return route.fulfill(json(state.authenticated
        ? { username: "tester@example.com", is_admin: true, permissions: ["read:admin"] }
        : { detail: "Unauthorized" }, state.authenticated ? 200 : 401));
    if (path === "/api/v1/auth/login") {
      state.loginPayload = req.postDataJSON();
      if (state.failLogin) return route.fulfill(json({ ok: false, message: "Invalid username or password" }, 401));
      state.authenticated = true;
      return route.fulfill(json({ username: "tester@example.com", is_admin: true, permissions: ["read:admin"] }));
    }
    if (path === "/api/v1/auth/register") {
      state.registerPayload = req.postDataJSON();
      if (state.delayRegister) await new Promise((resolve) => setTimeout(resolve, 350));
      const unavailable = state.failRegister === "unavailable";
      return route.fulfill(json(state.failRegister
        ? { ok: false, message: unavailable ? "Authentication service unavailable" : "Account already exists" }
        : { ok: true, message: "Created" }, state.failRegister ? (unavailable ? 502 : 409) : 200));
    }
    if (path === "/api/v1/auth/logout") {
      if (state.failLogout) return route.fulfill(json({ detail: "Unavailable" }, 503));
      state.authenticated = false;
      return route.fulfill(json({ ok: true }));
    }
    if (path === "/api/v1/models")
      return route.fulfill(json(state.failModels ? { detail: "Unavailable" } : {
        chat_models: ["local-chat", "openai:gpt-test"],
        embedding_models: ["local-embed", "openai:text-embedding-3-small"],
        default_chat_model: "local-chat", default_embedding_model: "local-embed",
        model_list_errors: [],
      }, state.failModels ? 502 : 200));
    if (path === "/api/v1/file")
      return route.fulfill(json(state.failFiles ? { detail: "Unavailable" } : { files: state.files }, state.failFiles ? 503 : 200));
    if (path === "/api/v1/conversations" && method === "GET") {
      if (state.failChats) return route.fulfill(json({ detail: "Unavailable" }, 503));
      let chats = state.chats;
      const before = url.searchParams.get("before_created_at");
      const beforeId = url.searchParams.get("before_conversation_id");
      if (before && beforeId) chats = chats.filter((chat) =>
        chat.created_at < before || (chat.created_at === before && chat.conversation_id < beforeId));
      else chats = chats.slice(Number(url.searchParams.get("offset") ?? 0));
      return route.fulfill(json(chats.slice(0, Number(url.searchParams.get("limit") ?? 50))));
    }
    const match = path.match(/^\/api\/v1\/conversations\/([^/]+)(?:\/(messages|files\/[^/]+))?$/);
    if (match) {
      const chat = state.chats.find((item) => item.conversation_id === match[1]);
      if (!match[2] && method === "GET") return route.fulfill(json(chat ?? { detail: "Missing" }, chat ? 200 : 404));
      if (!match[2] && method === "DELETE") {
        state.chats = state.chats.filter((item) => item !== chat);
        return route.fulfill(json({ ok: true }));
      }
      if (match[2] === "messages") {
        if (state.delayChat1Messages && match[1] === id(1)) {
          await new Promise((resolve) => setTimeout(resolve, 600));
        }
        if (state.longMessages && match[1] === id(1)) {
          return route.fulfill(json(Array.from({ length: 30 }, (_, index) => ({
            id: index + 1,
            message_text: `Long message ${index}: ${"Read this paragraph. ".repeat(10)}`,
            sender_is_agent: index % 2 === 1,
          }))));
        }
        return route.fulfill(json(match[1] === id(100) ? [
        { id: 998, message_text: "New question", sender_is_agent: false },
        { id: 999, message_text: "Stream reply", sender_is_agent: true },
      ] : [
        { id: 1, message_text: `Question ${match[1]}`, sender_is_agent: false },
        { id: 2, message_text: `Answer ${match[1]}`, sender_is_agent: true },
        ]));
      }
      if (match[2]?.startsWith("files/") && method === "POST") {
        if (state.delayFileToggle) await new Promise((resolve) => setTimeout(resolve, 500));
        if (state.failFileToggle) return route.fulfill(json({ detail: "Unavailable" }, 503));
        const selected = match[2].slice(6);
        chat.relevant_file_ids = chat.relevant_file_ids.includes(selected)
          ? chat.relevant_file_ids.filter((value) => value !== selected)
          : [...chat.relevant_file_ids, selected];
        return route.fulfill(json(chat));
      }
    }
    if (path === "/api/v1/conversations/stream" && method === "POST") {
      const chat = { id: 100, conversation_id: id(100), conversation_name: "New question",
        relevant_file_ids: [], created_at: new Date().toISOString() };
      state.chats.unshift(chat);
      const body = [
        `event: conversation\ndata: ${JSON.stringify(chat)}\n\n`,
        'event: delta\ndata: {"text":"Stream reply"}\n\n',
        `event: message\ndata: ${JSON.stringify({ id: 999, message_text: "Stream reply", sender_is_agent: true })}\n\n`,
        'event: done\ndata: {"ok":true}\n\n',
      ].join("");
      return route.fulfill({ status: 201, contentType: "text/event-stream", body });
    }
    if (path.endsWith("/messages/stream") && method === "POST") {
      if (state.delayMessageStream) await new Promise((resolve) => setTimeout(resolve, 500));
      const body = state.streamError
        ? 'event: error\ndata: {"detail":"Model unavailable"}\n\n'
        : 'event: user_message\ndata: {"id":501,"message_text":"Question","sender_is_agent":false}\n\n'
          + 'event: delta\ndata: {"text":"Reply"}\n\n'
          + 'event: message\ndata: {"id":502,"message_text":"Reply","sender_is_agent":true}\n\n'
          + 'event: done\ndata: {"ok":true}\n\n';
      return route.fulfill({ status: 201, contentType: "text/event-stream", body });
    }
    if (path === "/api/v1/blob/folder" && method === "GET") {
      if (state.failBlob) return route.fulfill(json({ detail: "Storage unavailable" }, 503));
      const parts = (url.searchParams.get("folder_path") || "/").split("/").filter(Boolean);
      let node = state.structure;
      for (const part of parts) node = node?.[part];
      if (!node || typeof node !== "object") return route.fulfill(json({ detail: "Folder does not exist" }, 404));
      const folderPath = parts.length ? `/${parts.join("/")}/` : "/";
      const entries = Object.entries(node).filter(([name]) => name).sort(([nameA, valueA], [nameB, valueB]) =>
        Number(typeof valueB === "object" && valueB !== null) - Number(typeof valueA === "object" && valueA !== null)
          || nameA.localeCompare(nameB));
      const offset = Number(url.searchParams.get("offset") || 0);
      const limit = Number(url.searchParams.get("limit") || 100);
      return route.fulfill(json({
        items: entries.slice(offset, offset + limit).map(([name, value]) => ({
          name, path: `${folderPath}${name}`, type: value && typeof value === "object" ? "folder" : "file",
          metadata: { status: state.fileStatuses[name] || "complete", file_id: id(99), file_size_bytes: 256, created_at: "2026-01-01T00:00:00Z" },
        })),
        total: entries.length, next_offset: offset + limit < entries.length ? offset + limit : null,
      }));
    }
    if (path === "/api/v1/blob" && method === "GET")
      return route.fulfill(json(state.failBlob ? { detail: "Storage unavailable" } : { bucket_structure: state.structure, file_metadata: {
        "/report.pdf": { status: "complete", file_size_bytes: 256, created_at: "2026-01-01T00:00:00Z" },
      } }, state.failBlob ? 503 : 200));
    if (path === "/api/v1/blob/sync") return route.fulfill(json(
      state.failSync ? { detail: "Sync unavailable" } : { ok: true }, state.failSync ? 503 : 200));
    if (path === "/api/v1/blob/folder") {
      if (state.delayFolderAction) await new Promise((resolve) => setTimeout(resolve, 350));
      if (state.failCreateFolder) return route.fulfill(json({ detail: "Storage unavailable" }, 503));
      state.structure[url.searchParams.get("folder_path").split("/").filter(Boolean).at(-1)] = {};
      return route.fulfill(json({ ok: true }));
    }
    if (path === "/api/v1/blob/rename") {
      if (state.delayRenameAction) await new Promise((resolve) => setTimeout(resolve, 350));
      if (state.failRename) return route.fulfill(json({ detail: "Rename unavailable" }, 503));
      const source = url.searchParams.get("source_path").split("/").filter(Boolean).at(-1);
      const destination = url.searchParams.get("destination_path").split("/").filter(Boolean).at(-1);
      state.structure[destination] = state.structure[source];
      delete state.structure[source];
      return route.fulfill(json({ ok: true }));
    }
    if (path === "/api/v1/blob/upload") {
      if (state.failUpload) return route.fulfill(json({ detail: "Upload unavailable" }, 503));
      const filename = (req.postData()?.match(/filename="([^"]+)"/)?.[1] || "uploaded.pdf").split("/").at(-1);
      const folderParts = (url.searchParams.get("file_path") || "/").split("/").filter(Boolean);
      let target = state.structure;
      for (const part of folderParts) target = target[part] ??= {};
      if (Object.hasOwn(target, filename)) return route.fulfill(json({ detail: "A file with this path already exists" }, 409));
      target[filename] = null;
      state.fileStatuses[filename] = state.pendingUpload ? "uploaded" : "processing";
      return route.fulfill(json({ ok: true, file_id: id(99), processing_status: state.pendingUpload ? "pending" : "queued" }));
    }
    if (path.startsWith("/api/v1/blob/retry/") && method === "POST") {
      if (state.failRetry) return route.fulfill(json({ detail: "Processing is unavailable. Please retry shortly." }, 503));
      for (const name of Object.keys(state.fileStatuses)) state.fileStatuses[name] = "processing";
      return route.fulfill(json({ ok: true, processing_status: "queued" }));
    }
    if (path === "/api/v1/blob/delete" || path === "/api/v1/blob/bulk-delete") {
      if (state.failDelete) return route.fulfill(json({ detail: "Delete unavailable" }, 503));
      const key = path.endsWith("bulk-delete") ? "folder_path" : "file_path";
      delete state.structure[url.searchParams.get(key).split("/").filter(Boolean).at(-1)];
      return route.fulfill(json({ ok: true }));
    }
    return route.fulfill(json({ detail: `Unmocked: ${method} ${path}` }, 404));
  });
  return { page, errors };
}

async function check(name, task) {
  try {
    await task();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}: ${error?.name || "Error"}`);
    throw error;
  }
}

const browser = await chromium.launch({
  headless: true, executablePath: process.env.SCRAPPY_TEST_CHROME, args: ["--no-sandbox"],
});
try {
  await check("About page guides visitors and fits desktop and mobile", async () => {
    const state = fixture();
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/about`);
    await page.getByRole("heading", { level: 1, name: "From scattered files to clearer answers." }).waitFor();
    assert.equal(await page.getByRole("heading", { level: 1 }).count(), 1);
    await page.getByRole("link", { name: /Open file store/ }).waitFor();
    await page.getByRole("link", { name: "Start a chat" }).waitFor();
    assert.equal(await page.getByRole("heading", { level: 1 }).evaluate((element) => getComputedStyle(element).color), "rgb(244, 234, 214)");
    assert.equal(await page.getByRole("link", { name: /Go to file store/ }).evaluate((element) => getComputedStyle(element).backgroundColor), "rgb(244, 234, 214)");
    await page.screenshot({ path: "/tmp/scrappy-about-desktop.png", fullPage: true });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.screenshot({ path: "/tmp/scrappy-about-dark.png", fullPage: true });
    await page.emulateMedia({ colorScheme: "light" });
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(overflow <= 1, `About page overflows at ${width}px by ${overflow}px`);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: "/tmp/scrappy-about-mobile.png", fullPage: true });
    await page.getByRole("link", { name: /Open file store/ }).click();
    await page.waitForURL("**/store");
    assert.deepEqual(errors, []);
    await page.close();

    const visitor = fixture(); visitor.authenticated = false;
    const { page: guestPage, errors: guestErrors } = await setup(browser, visitor, { width: 390, height: 844 });
    await guestPage.goto(`${base}/about`);
    await guestPage.getByRole("link", { name: /Create an account/ }).waitFor();
    await guestPage.getByRole("link", { name: "See how it works" }).click();
    await guestPage.waitForURL("**/about#how-it-works");
    await guestPage.getByRole("link", { name: /Create an account/ }).click();
    await guestPage.waitForURL("**/user/create");
    assert.deepEqual(guestErrors, []);
    await guestPage.close();
  });

  await check("account and access pages follow the About layout at mobile and desktop widths", async () => {
    const guest = fixture(); guest.authenticated = false;
    const { page, errors } = await setup(browser, guest);
    for (const [route, heading, screenshot] of [
      ["/user/login", "Welcome back", "/tmp/scrappy-login-editorial.png"],
      ["/user/create", "Create your account", "/tmp/scrappy-register-editorial.png"],
    ]) {
      await page.goto(`${base}${route}`);
      await page.getByRole("heading", { level: 1, name: heading }).waitFor();
      await page.screenshot({ path: screenshot, fullPage: true });
      for (const width of [320, 390, 768]) {
        await page.setViewportSize({ width, height: 844 });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(overflow <= 1, `${route} overflows at ${width}px by ${overflow}px`);
        if (width === 390) await page.screenshot({ path: screenshot.replace(".png", "-mobile.png"), fullPage: true });
      }
      await page.setViewportSize({ width: 1440, height: 900 });
    }
    assert.deepEqual(errors, []);
    await page.close();

    const signedIn = fixture();
    const { page: accessPage, errors: accessErrors } = await setup(browser, signedIn);
    await accessPage.goto(`${base}/auth/admin`);
    await accessPage.getByRole("heading", { level: 1, name: "Admin workspace" }).waitFor();
    await accessPage.screenshot({ path: "/tmp/scrappy-admin-editorial.png", fullPage: true });
    await accessPage.goto(`${base}/unauthorized`);
    await accessPage.getByRole("heading", { level: 1, name: "Access restricted" }).waitFor();
    await accessPage.getByRole("link", { name: /Return to About/ }).waitFor();
    assert.deepEqual(accessErrors, []);
    await accessPage.close();
  });

  await check("file store and chat layouts fit small and medium screens", async () => {
    const state = fixture();
    const { page, errors } = await setup(browser, state, { width: 320, height: 844 });
    for (const [route, heading] of [["/store", "File store"], ["/chat/new", "New Conversation"]]) {
      await page.goto(`${base}${route}`);
      await page.getByRole("heading", { level: 1, name: heading }).waitFor();
      for (const width of [320, 390, 768, 1024]) {
        await page.setViewportSize({ width, height: 844 });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(overflow <= 1, `${route} overflows at ${width}px by ${overflow}px`);
      }
      await page.setViewportSize({ width: 320, height: 844 });
    }
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("mobile navigation, protected route, and login", async () => {
    const state = fixture(); state.authenticated = false;
    const { page, errors } = await setup(browser, state, { width: 390, height: 844 });
    await page.goto(`${base}/store`);
    await page.getByRole("heading", { name: "Welcome back" }).waitFor();
    await page.getByLabel("Open menu").click();
    await page.getByLabel("Close menu").click();
    await page.getByLabel("Username").fill("tester@example.com");
    await page.getByLabel("Password").fill("test-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByLabel("Open menu").click();
    await page.getByRole("link", { name: "File Store", exact: true }).waitFor();
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("failed authentication does not log the submitted password", async () => {
    const state = fixture(); state.authenticated = false; state.failLogin = true;
    const { page, errors } = await setup(browser, state);
    const logs = [];
    page.on("console", (message) => logs.push(message.text()));
    await page.goto(`${base}/user/login`);
    await page.getByLabel("Username").fill("tester@example.com");
    await page.getByLabel("Password").fill("S3cret-password!");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByText("Invalid username or password").waitFor();
    assert.equal(logs.some((message) => message.includes("S3cret-password!")), false);
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("account creation validation, API rejection, and retry", async () => {
    const state = fixture(); state.authenticated = false; state.failRegister = true;
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/user/create`);
    await page.getByRole("heading", { name: "Create your account" }).waitFor();
    await page.getByRole("button", { name: "Create Account" }).click();
    assert.equal(await page.getByRole("textbox", { name: "Username" }).evaluate((input) => input.validity.valueMissing), true);
    await page.getByRole("textbox", { name: "Username" }).fill("invalid-email");
    await page.getByLabel("Password", { exact: true }).fill("Password1!");
    await page.getByLabel("Confirm Password").fill("Password1!");
    await page.getByRole("button", { name: "Create Account" }).click();
    assert.equal(await page.getByRole("textbox", { name: "Username" }).evaluate((input) => input.validity.typeMismatch), true);
    assert.equal(state.calls.some((call) => call.includes("/auth/register")), false);
    await page.getByRole("textbox", { name: "Username" }).fill("tester@example.com");
    await page.getByLabel("Password", { exact: true }).fill("Password1!");
    await page.getByLabel("Confirm Password").fill("Different1!");
    await page.getByRole("button", { name: "Create Account" }).click();
    await page.getByRole("alert").getByText("Passwords don't match").waitFor();
    assert.equal(state.calls.some((call) => call.includes("/auth/register")), false);
    await page.getByLabel("Password", { exact: true }).fill("weak");
    await page.getByLabel("Confirm Password").fill("weak");
    await page.getByRole("button", { name: "Create Account" }).click();
    await page.getByRole("alert").getByText(/Password must be at least 8 characters/).waitFor();
    assert.equal(state.calls.some((call) => call.includes("/auth/register")), false);
    await page.getByLabel("Password", { exact: true }).fill("Password²!");
    await page.getByLabel("Confirm Password").fill("Password²!");
    await page.getByRole("button", { name: "Create Account" }).click();
    await page.getByRole("alert").getByText(/Password must be at least 8 characters/).waitFor();
    assert.equal(state.calls.some((call) => call.includes("/auth/register")), false);
    await page.getByLabel("Password", { exact: true }).fill("Password1!");
    await page.getByLabel("Confirm Password").fill("Password1!");
    await page.getByRole("button", { name: "Create Account" }).click();
    await page.getByRole("alert").getByText("Account already exists").waitFor();
    assert.equal(await page.getByText("Error: Account already exists").count(), 0);
    state.failRegister = false;
    await page.getByRole("button", { name: "Create Account" }).click();
    await page.waitForURL("**/about");
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("registration reports a Scrappy backend dependency failure", async () => {
    const state = fixture(); state.authenticated = false; state.failRegister = "unavailable";
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/user/create`);
    await page.getByRole("textbox", { name: "Username" }).fill("tester@example.com");
    await page.getByLabel("Password", { exact: true }).fill("Pass123!");
    await page.getByLabel("Confirm Password").fill("Pass123!");
    await page.getByRole("button", { name: "Create Account" }).click();
    await page.getByRole("alert").getByText("Authentication service unavailable").waitFor();
    assert.equal(await page.getByRole("alert").count(), 1);
    assert.equal(state.calls.filter((call) => call.includes("POST /api/v1/auth/register")).length, 1);
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("registration preserves password and blocks repeated submissions", async () => {
    const state = fixture(); state.authenticated = false; state.delayRegister = true;
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/user/create`);
    await page.getByRole("textbox", { name: "Username" }).fill("tester@example.com");
    await page.getByLabel("Password", { exact: true }).fill(" ééééééé1! ");
    await page.getByLabel("Confirm Password").fill(" ééééééé1! ");
    await page.getByRole("button", { name: "Create Account" }).click();
    assert.equal(await page.getByRole("button", { name: "Creating Account..." }).isDisabled(), true);
    await page.getByLabel("Confirm Password").press("Enter");
    await page.waitForURL("**/about");
    assert.equal(state.calls.filter((call) => call.includes("POST /api/v1/auth/register")).length, 1);
    assert.equal(state.registerPayload.password, " ééééééé1! ");
    assert.equal(state.loginPayload.password, state.registerPayload.password);
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("registration explains when account creation succeeds but sign-in fails", async () => {
    const state = fixture(); state.authenticated = false; state.failLogin = true;
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/user/create`);
    await page.getByRole("textbox", { name: "Username" }).fill("tester@example.com");
    await page.getByLabel("Password", { exact: true }).fill("Pass123!");
    await page.getByLabel("Confirm Password").fill("Pass123!");
    await page.getByRole("button", { name: "Create Account" }).click();
    await page.getByRole("alert").getByText("Account created, but automatic sign-in failed. Please sign in.").waitFor();
    await page.getByRole("link", { name: "Sign in here" }).click();
    await page.waitForURL("**/user/login");
    assert.equal(state.calls.filter((call) => call.includes("POST /api/v1/auth/register")).length, 1);
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("chat switch, model selection, upload link, and pagination", async () => {
    const state = fixture();
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/chat/${id(1)}`);
    await page.locator("section").getByText(`Answer ${id(1)}`, { exact: true }).waitFor();
    assert.equal(await page.locator("html").getAttribute("class"), "dark");
    assert.equal(await page.getByRole("heading", { level: 1, name: "Chat 1" }).evaluate((element) => getComputedStyle(element).color), "rgb(244, 234, 214)");
    await page.screenshot({ path: "/tmp/scrappy-chat-orange-desktop.png", fullPage: true });
    const model = page.getByRole("combobox", { name: "Chat model" });
    assert.equal(await model.locator("option").count(), 2);
    await model.selectOption("openai:gpt-test");
    assert.equal(await page.getByText("Local models may take a little time to load before responding.").count(), 0);
    await model.selectOption("local-chat");
    await page.getByText("Local models may take a little time to load before responding.").waitFor();
    assert.equal(await page.getByRole("combobox", { name: "Embedding model" }).count(), 0);
    await page.getByText("Chat 2", { exact: true }).click();
    await page.locator("section").getByText(`Answer ${id(2)}`, { exact: true }).waitFor();
    assert.equal(await page.locator("section").getByText(`Answer ${id(1)}`, { exact: true }).count(), 0);
    assert.equal(state.calls.some((call) => call.includes("before_created_at")), false);
    await page.getByRole("link", { name: "Upload" }).click();
    await page.waitForURL("**/store");
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("chat sidebar folds, restores state, and gives the thread more width", async () => {
    const state = fixture();
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/chat/${id(1)}`);
    await page.locator("section").getByText(`Answer ${id(1)}`, { exact: true }).waitFor();
    const sidebar = page.locator('aside[aria-label="Chats sidebar"]');
    const list = page.getByRole("button", { name: "Load older chats" }).locator("..");
    await list.evaluate((element) => { element.scrollTop = Math.max(0, element.scrollTop - 100); });
    const savedScrollTop = await list.evaluate((element) => element.scrollTop);
    const expandedWidth = (await page.locator("section").boundingBox()).width;
    await page.getByRole("button", { name: "Collapse chats sidebar" }).click();
    await page.getByRole("button", { name: "Expand chats sidebar" }).waitFor();
    assert.ok((await sidebar.boundingBox()).width < 100);
    assert.ok((await page.locator("section").boundingBox()).width > expandedWidth + 200);
    await page.locator("section").getByText(`Answer ${id(1)}`, { exact: true }).waitFor();
    await page.getByRole("button", { name: "Expand chats sidebar" }).click();
    await page.getByRole("button", { name: "Collapse chats sidebar" }).waitFor();
    assert.ok(Math.abs((await list.evaluate((element) => element.scrollTop)) - savedScrollTop) <= 2);
    await page.getByRole("button", { name: "Collapse chats sidebar" }).click();
    await page.reload();
    await page.getByRole("button", { name: "Expand chats sidebar" }).waitFor();
    await page.getByRole("button", { name: "Expand chats sidebar" }).click();
    await page.getByRole("button", { name: "Collapse chats sidebar" }).waitFor();
    await page.getByRole("button", { name: /^Chat 1 / }).waitFor();
    await page.getByPlaceholder("Search loaded chats").fill("Chat 1");
    await page.getByRole("button", { name: "Collapse chats sidebar" }).click();
    await page.getByRole("button", { name: "Expand chats sidebar" }).click();
    assert.equal(await page.getByPlaceholder("Search loaded chats").inputValue(), "Chat 1");
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("chat delete action becomes visible on keyboard focus", async () => {
    const state = fixture();
    const { page, errors } = await setup(browser, state, { width: 1440, height: 900 });
    await page.goto(`${base}/chat/${id(1)}`);
    const chat = page.getByRole("button", { name: /^Chat 1 / });
    await chat.waitFor();
    await chat.focus();
    await page.keyboard.press("Tab");
    const action = page.getByRole("button", { name: "Delete Chat 1", exact: true });
    assert.equal(await action.evaluate((element) => document.activeElement === element), true);
    const opacity = await action.evaluate((element) => Number(getComputedStyle(element).opacity));
    assert.equal(opacity, 1, `Focused chat delete action is transparent (${opacity})`);
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("mobile chat sidebar folds to a compact bar", async () => {
    const state = fixture();
    const { page, errors } = await setup(browser, state, { width: 390, height: 844 });
    await page.goto(`${base}/chat/new`);
    await page.getByRole("heading", { name: "Chats" }).waitFor();
    await page.screenshot({ path: "/tmp/scrappy-chat-orange-mobile.png", fullPage: true });
    const welcomeBounds = await page.getByRole("heading", { name: "Answers start with your documents." }).boundingBox();
    assert.ok(welcomeBounds && welcomeBounds.y >= 0 && welcomeBounds.y + welcomeBounds.height <= 844,
      `Chat welcome text is outside the mobile viewport: ${JSON.stringify(welcomeBounds)}`);
    const guidanceBounds = await page.getByText(/Choose a ready file, pick a model/).boundingBox();
    assert.ok(guidanceBounds && guidanceBounds.y + guidanceBounds.height <= 844,
      `Chat guidance is outside the mobile viewport: ${JSON.stringify(guidanceBounds)}`);
    const sidebar = page.locator('aside[aria-label="Chats sidebar"]');
    const expandedHeight = (await sidebar.boundingBox()).height;
    await page.getByRole("button", { name: "Collapse chats sidebar" }).click();
    await page.getByRole("button", { name: "Expand chats sidebar" }).waitFor();
    assert.ok((await sidebar.boundingBox()).height < expandedHeight - 100);
    const chooserBounds = await page.getByRole("button", { name: "Choose documents" }).boundingBox();
    assert.ok(chooserBounds && chooserBounds.y + chooserBounds.height <= 844);
    await page.getByRole("button", { name: "New chat" }).click();
    await page.waitForURL("**/chat/new");
    await page.getByRole("button", { name: "Expand chats sidebar" }).click();
    await page.getByRole("heading", { name: "Chats" }).waitFor();
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("late messages from a previous chat cannot replace the active chat", async () => {
    const state = fixture(); state.delayChat1Messages = true;
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/chat/${id(1)}`);
    await page.getByRole("button", { name: /^Chat 2 / }).click();
    await page.locator("section").getByText(`Answer ${id(2)}`, { exact: true }).waitFor();
    await page.waitForTimeout(700);
    assert.equal(await page.locator("section").getByText(`Answer ${id(1)}`, { exact: true }).count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("store renders model choices and files", async () => {
    const state = fixture();
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/store`);
    const model = page.getByRole("combobox", { name: "Embedding model" });
    await model.selectOption("openai:text-embedding-3-small");
    await page.getByText("report.pdf").waitFor();
    await page.screenshot({ path: "/tmp/scrappy-store-desktop.png", fullPage: true });
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("file selection does not follow folder navigation", async () => {
    const state = fixture();
    state.structure = { "root.txt": null, nested: { "child.txt": null } };
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/store`);
    await page.getByRole("checkbox", { name: "Select root.txt" }).check();
    await page.getByText("nested", { exact: true }).click();
    await page.getByRole("checkbox", { name: "Select child.txt" }).waitFor();
    assert.equal(await page.getByRole("checkbox", { name: "Select child.txt" }).isChecked(), false);
    assert.equal(await page.getByRole("button", { name: /Delete 1/ }).count(), 0);
    await page.getByRole("button", { name: "Home" }).click();
    await page.getByRole("checkbox", { name: "Select root.txt" }).waitFor();
    assert.equal(await page.getByRole("checkbox", { name: "Select root.txt" }).isChecked(), false);
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("store paginates the current folder", async () => {
    const state = fixture();
    state.structure = Object.fromEntries(Array.from({ length: 120 }, (_, index) => [`item-${String(index).padStart(3, "0")}.txt`, null]));
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/store`);
    await page.getByRole("button", { name: "Load more files" }).waitFor();
    assert.equal(await page.getByRole("checkbox", { name: "Select item-119.txt" }).count(), 0);
    await page.getByRole("button", { name: "Load more files" }).click();
    await page.getByRole("checkbox", { name: "Select item-119.txt" }).waitFor();
    assert.equal(state.calls.some((call) => call === "GET /api/v1/blob"), false);
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("directory upload preserves nested paths and duplicate basenames", async () => {
    const state = fixture();
    const directory = await mkdtemp(join(tmpdir(), "scrappy-folder-upload-"));
    const root = join(directory, "research");
    await mkdir(join(root, "a"), { recursive: true });
    await mkdir(join(root, "b"), { recursive: true });
    await writeFile(join(root, "a", "report.pdf"), "%PDF-1.7\nA");
    await writeFile(join(root, "b", "report.pdf"), "%PDF-1.7\nB");
    const { page, errors } = await setup(browser, state);
    try {
      await page.goto(`${base}/store`);
      await page.getByRole("button", { name: "Upload", exact: true }).click();
      const chooserPromise = page.waitForEvent("filechooser");
      await page.getByRole("button", { name: "Upload Folder" }).click();
      await (await chooserPromise).setFiles(root);
      await page.getByText("research", { exact: true }).waitFor();
      assert.equal(state.calls.some((call) => decodeURIComponent(call).includes("file_path=/research/a/")), true);
      assert.equal(state.calls.some((call) => decodeURIComponent(call).includes("file_path=/research/b/")), true);
      assert.deepEqual(state.structure.research?.a, { "report.pdf": null });
      assert.deepEqual(state.structure.research?.b, { "report.pdf": null });
      await page.getByText("research", { exact: true }).click();
      await page.getByText("a", { exact: true }).click();
      await page.getByText("report.pdf", { exact: true }).waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
      await rm(directory, { recursive: true, force: true });
    }
  });

  await check("older chats load only after reaching the top", async () => {
    const state = fixture();
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/chat/${id(1)}`);
    await page.getByRole("button", { name: "Load older chats" }).waitFor();
    assert.equal(state.calls.some((call) => call.includes("before_created_at")), false);
    const list = page.getByRole("button", { name: "Load older chats" }).locator("..");
    await list.hover();
    await page.mouse.wheel(0, -10000);
    await page.waitForTimeout(300);
    assert.equal(state.calls.some((call) => call.includes("before_created_at")), true);
    await page.getByRole("button", { name: /^Chat 60 / }).waitFor();
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("new chat sends and displays streamed reply", async () => {
    const state = fixture();
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/chat/new`);
    await page.getByRole("button", { name: "New", exact: true }).click();
    await page.getByRole("textbox", { name: "Message" }).fill("New question");
    await page.getByRole("button", { name: "Send" }).click();
    await page.waitForURL(`**/chat/${id(100)}`);
    await page.locator("section").getByText("Stream reply", { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("independent chat loading, retry, and model errors", async () => {
    const state = fixture(); state.failChats = true; state.failModels = true;
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/chat/new`);
    await page.getByRole("alert").getByText("Could not load chats.").waitFor();
    await page.getByText("report.pdf", { exact: true }).waitFor();
    await page.getByText("Model list unavailable").waitFor();
    state.failChats = false; state.failModels = false;
    await page.getByRole("button", { name: "Retry" }).click();
    await page.getByRole("button", { name: /^Chat 1 / }).waitFor();
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("file store create, rename, upload, search, sync, and delete", async () => {
    const state = fixture();
    const { page, errors } = await setup(browser, state);
    page.on("dialog", (dialog) => dialog.accept());
    await page.goto(`${base}/store`);
    await page.getByRole("combobox", { name: "Embedding model" }).selectOption("openai:text-embedding-3-small");
    await page.getByRole("button", { name: /New folder/ }).click();
    await page.getByPlaceholder("Folder name").fill("research");
    await page.getByRole("dialog").getByRole("button", { name: "Create" }).click();
    await page.getByText("research", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Rename research" }).click();
    await page.getByRole("dialog").locator("input").fill("notes");
    await page.getByRole("dialog").getByRole("button", { name: "Rename" }).click();
    await page.getByText("notes", { exact: true }).waitFor();
    await page.getByRole("checkbox", { name: "Select notes" }).check();
    await page.getByRole("button", { name: "Open", exact: true }).click();
    await page.getByRole("heading", { name: "This folder is empty" }).waitFor();
    await page.getByRole("button", { name: "Home" }).click();
    await page.getByText("notes", { exact: true }).click();
    await page.getByRole("heading", { name: "This folder is empty" }).waitFor();
    await page.getByRole("button", { name: "Home" }).click();
    await page.getByRole("button", { name: "Upload", exact: true }).click();
    const chooserPromise = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Upload Files" }).click();
    const chooser = await chooserPromise;
    await chooser.setFiles({ name: "uploaded.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n") });
    await page.getByText("uploaded.pdf", { exact: true }).waitFor();
    await page.getByPlaceholder("Search loaded files").fill("report");
    assert.equal(await page.getByText("uploaded.pdf", { exact: true }).count(), 0);
    await page.getByPlaceholder("Search loaded files").clear();
    await page.getByRole("button", { name: /Sync storage/ }).click();
    await page.getByRole("checkbox", { name: "Select report.pdf" }).check();
    await page.getByRole("button", { name: /Delete 1/ }).click();
    await page.getByText("report.pdf", { exact: true }).waitFor({ state: "detached" });
    assert.equal(state.calls.some((call) => call.includes("POST /api/v1/blob/folder")), true);
    assert.equal(state.calls.some((call) => call.includes("POST /api/v1/blob/rename")), true);
    assert.equal(state.calls.some((call) => call.includes("POST /api/v1/blob/upload") && decodeURIComponent(call).includes("embedding_model=openai:text-embedding-3-small")), true);
    assert.equal(state.calls.some((call) => call.includes("POST /api/v1/blob/sync")), true);
    assert.equal(state.calls.some((call) => call.includes("DELETE /api/v1/blob/delete")), true);
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("failed folder actions keep dialogs open with retryable errors", async () => {
    const state = fixture(); state.failCreateFolder = true;
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/store`);
    await page.getByRole("button", { name: /New folder/ }).click();
    await page.getByRole("textbox", { name: "Folder name" }).fill("retry-folder");
    await page.getByRole("dialog").getByRole("button", { name: "Create" }).click();
    await page.getByRole("dialog").getByRole("alert").getByText("Storage unavailable").waitFor();
    state.failCreateFolder = false;
    await page.getByRole("dialog").getByRole("button", { name: "Create" }).click();
    await page.getByText("retry-folder", { exact: true }).waitFor();
    state.failRename = true;
    await page.getByRole("button", { name: "Rename retry-folder" }).click();
    await page.getByRole("textbox", { name: "New name" }).fill("recovered-folder");
    await page.getByRole("dialog").getByRole("button", { name: "Rename" }).click();
    await page.getByRole("dialog").getByRole("alert").getByText("Rename unavailable").waitFor();
    state.failRename = false;
    await page.getByRole("dialog").getByRole("button", { name: "Rename" }).click();
    await page.getByText("recovered-folder", { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("slow folder actions reject duplicate submissions", async () => {
    const state = fixture(); state.delayFolderAction = true; state.delayRenameAction = true;
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/store`);
    await page.getByRole("button", { name: /New folder/ }).click();
    await page.getByRole("textbox", { name: "Folder name" }).fill("once");
    await page.getByRole("dialog").getByRole("button", { name: "Create" }).click();
    assert.equal(await page.getByRole("dialog").getByRole("button", { name: "Create" }).isDisabled(), true);
    await page.getByRole("textbox", { name: "Folder name" }).press("Enter");
    await page.getByText("once", { exact: true }).waitFor();
    assert.equal(state.calls.filter((call) => call.includes("POST /api/v1/blob/folder")).length, 1);
    await page.getByRole("button", { name: "Rename once" }).click();
    await page.getByRole("textbox", { name: "New name" }).fill("once-renamed");
    await page.getByRole("dialog").getByRole("button", { name: "Rename" }).click();
    assert.equal(await page.getByRole("dialog").getByRole("button", { name: "Rename" }).isDisabled(), true);
    await page.getByRole("textbox", { name: "New name" }).press("Enter");
    await page.getByText("once-renamed", { exact: true }).waitFor();
    assert.equal(state.calls.filter((call) => call.includes("POST /api/v1/blob/rename")).length, 1);
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("file store load and upload failures show recovery controls", async () => {
    const state = fixture(); state.failBlob = true;
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/store`);
    await page.getByRole("alert").getByText("Could not load files. Storage unavailable").waitFor();
    state.failBlob = false;
    await page.getByRole("button", { name: "Refresh files" }).click();
    await page.getByText("report.pdf", { exact: true }).waitFor();
    state.failUpload = true;
    await page.getByRole("button", { name: "Upload", exact: true }).click();
    const chooserPromise = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Upload Files" }).click();
    const chooser = await chooserPromise;
    await chooser.setFiles({ name: "failed.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n") });
    await page.getByRole("alert").getByText("Could not upload failed.pdf: Upload unavailable").waitFor();
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("uploaded files disclose queue failures and support processing retry", async () => {
    const state = fixture(); state.pendingUpload = true; state.failRetry = true;
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/store`);
    await page.getByRole("button", { name: "Upload", exact: true }).click();
    const chooserPromise = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Upload Files" }).click();
    await (await chooserPromise).setFiles({ name: "pending.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n") });
    await page.getByRole("alert").getByText(/Processing could not start for pending.pdf/).waitFor();
    await page.getByRole("button", { name: "Retry processing pending.pdf" }).click();
    await page.getByRole("alert").getByText(/Processing is unavailable/).waitFor();
    state.failRetry = false;
    await page.getByRole("button", { name: "Retry processing pending.pdf" }).click();
    await page.getByRole("button", { name: "Retry processing pending.pdf" }).waitFor({ state: "detached" });
    assert.equal(state.calls.filter((call) => call.includes("POST /api/v1/blob/retry/")).length, 2);
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("file row keeps filename, metadata and both actions reachable at narrow widths", async () => {
    const state = fixture();
    state.structure = { "pending.pdf": null };
    state.fileStatuses["pending.pdf"] = "failed";
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/store`);
    const row = page.locator(".group").filter({ has: page.getByText("pending.pdf", { exact: true }) });
    await row.waitFor();
    for (const width of [320, 1050, 1051]) {
      await page.setViewportSize({ width, height: 844 });
      const geometry = await row.evaluate((element) => {
        const cells = [...element.children];
        const rect = (node) => node.getBoundingClientRect();
        const name = rect(cells[1]);
        const size = rect(cells[2]);
        const status = rect(cells[3]);
        const actions = [...cells[6].querySelectorAll("button")].map(rect);
        const bounds = rect(element);
        return { nameWidth: name.width, sizeWidth: size.width, statusWidth: status.width,
          actions: actions.map((button) => ({ left: button.left, right: button.right, width: button.width })),
          left: bounds.left, right: bounds.right,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      assert.ok(geometry.nameWidth >= 70, `${width}px filename width: ${JSON.stringify(geometry)}`);
      assert.ok(geometry.sizeWidth >= 20 && geometry.statusWidth >= 55, `${width}px metadata hidden`);
      assert.equal(geometry.actions.length, 2);
      assert.ok(geometry.actions.every((button) => button.width >= 45 && button.left >= geometry.left - 1 && button.right <= geometry.right + 1), `${width}px action clipped`);
      assert.ok(geometry.actions[0].right <= geometry.actions[1].left + 1, `${width}px actions overlap`);
      assert.ok(geometry.overflow <= 1, `${width}px page overflows by ${geometry.overflow}`);
    }
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("file store sync and delete failures retain recoverable items", async () => {
    const state = fixture(); state.failSync = true; state.failDelete = true;
    const { page, errors } = await setup(browser, state);
    page.on("dialog", (dialog) => dialog.accept());
    await page.goto(`${base}/store`);
    await page.getByText("report.pdf", { exact: true }).waitFor();
    await page.getByRole("button", { name: /Sync storage/ }).click();
    await page.getByRole("alert").getByText("Could not sync storage. Sync unavailable").waitFor();
    state.failSync = false;
    await page.getByRole("button", { name: "Refresh files" }).click();
    await page.getByRole("alert").waitFor({ state: "detached" });
    await page.getByRole("checkbox", { name: "Select report.pdf" }).check();
    await page.getByRole("button", { name: /Delete 1/ }).click();
    await page.getByRole("alert").getByText("Could not delete selected items. Delete unavailable").waitFor();
    await page.getByText("report.pdf", { exact: true }).waitFor();
    state.failDelete = false;
    await page.getByRole("checkbox", { name: "Select report.pdf" }).check();
    await page.getByRole("button", { name: /Delete 1/ }).click();
    await page.getByText("report.pdf", { exact: true }).waitFor({ state: "detached" });
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("chat file toggle, message error, search, and multi-select delete", async () => {
    const state = fixture(); state.streamError = true;
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/chat/${id(1)}`);
    await page.getByRole("heading", { name: "Selected Files" }).waitFor();
    await page.getByRole("button", { name: /report.pdf/ }).click();
    assert.equal(state.calls.some((call) => call.includes(`/conversations/${id(1)}/files/${fileId}`)), true);
    await page.getByPlaceholder("Search loaded chats").fill("Chat 2");
    assert.equal(await page.getByRole("button", { name: /^Chat 1 / }).count(), 0);
    await page.getByPlaceholder("Search loaded chats").clear();
    await page.getByRole("textbox", { name: "Message" }).fill("Question");
    await page.getByRole("button", { name: "Send" }).click();
    await page.locator("section").getByText("Model unavailable", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Select", exact: true }).click();
    await page.getByRole("checkbox", { name: "Select Chat 2", exact: true }).check();
    page.on("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Delete (1)" }).click();
    await page.getByRole("button", { name: /^Chat 2 / }).waitFor({ state: "detached" });
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("late chat file updates do not change another chat", async () => {
    for (const failure of [false, true]) {
      const state = fixture(); state.delayFileToggle = true; state.failFileToggle = failure;
      const { page, errors } = await setup(browser, state);
      await page.goto(`${base}/chat/${id(1)}`);
      await page.getByRole("button", { name: "Remove report.pdf from chat" }).click();
      await page.getByRole("button", { name: /^Chat 2 / }).click();
      await page.getByRole("button", { name: "Add report.pdf to chat" }).waitFor();
      await page.waitForTimeout(650);
      assert.equal(await page.getByRole("button", { name: "Add report.pdf to chat" }).count(), 1);
      assert.deepEqual(errors, []);
      await page.close();
    }
  });

  await check("drafts and pending sends stay with their chat", async () => {
    const state = fixture(); state.delayMessageStream = true;
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/chat/${id(1)}`);
    await page.getByRole("textbox", { name: "Message" }).fill("Draft for one");
    await page.getByRole("button", { name: /^Chat 2 / }).click();
    await page.waitForURL(`**/chat/${id(2)}`);
    await page.waitForFunction(() => document.querySelector("textarea")?.value === "");
    assert.equal(await page.getByRole("textbox", { name: "Message" }).inputValue(), "");
    await page.getByRole("textbox", { name: "Message" }).fill("Draft for two");
    await page.getByRole("button", { name: /^Chat 1 / }).click();
    await page.waitForURL(`**/chat/${id(1)}`);
    await page.waitForFunction(() => document.querySelector("textarea")?.value === "Draft for one");
    assert.equal(await page.getByRole("textbox", { name: "Message" }).inputValue(), "Draft for one");
    await page.getByRole("button", { name: "Send" }).click();
    await page.getByRole("button", { name: /^Chat 2 / }).click();
    await page.waitForURL(`**/chat/${id(2)}`);
    await page.waitForFunction(() => document.querySelector("textarea")?.value === "Draft for two");
    assert.equal(await page.getByRole("textbox", { name: "Message" }).inputValue(), "Draft for two");
    assert.equal(await page.getByRole("button", { name: "Send" }).isDisabled(), false);
    await page.waitForTimeout(650);
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("streaming does not pull a reader away from older messages", async () => {
    const state = fixture(); state.longMessages = true;
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/chat/${id(1)}`);
    await page.locator("section").getByText(/Long message 29:/).waitFor();
    const thread = page.locator("section .overflow-y-auto").first();
    await thread.evaluate((element) => { element.scrollTop = 0; });
    await page.getByRole("button", { name: "Jump to latest" }).waitFor();
    await page.getByRole("textbox", { name: "Message" }).fill("New question");
    await page.getByRole("button", { name: "Send" }).click();
    await page.locator("section").getByText("Reply", { exact: true }).waitFor();
    assert.ok(await thread.evaluate((element) => element.scrollTop) < 100);
    await page.getByRole("button", { name: "Jump to latest" }).click();
    assert.ok(await thread.evaluate((element) => element.scrollTop) > 100);
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("mobile document chooser is reachable without scrolling", async () => {
    const state = fixture();
    const { page, errors } = await setup(browser, state, { width: 390, height: 844 });
    await page.goto(`${base}/chat/new`);
    const chooser = page.getByRole("button", { name: "Choose documents" });
    const bounds = await chooser.boundingBox();
    assert.ok(bounds && bounds.y + bounds.height <= 844, `Chooser is below viewport: ${JSON.stringify(bounds)}`);
    await chooser.click();
    await page.getByRole("dialog", { name: "Choose documents" }).getByRole("button", { name: "Add report.pdf to chat" }).click();
    await page.getByRole("dialog", { name: "Choose documents" }).getByRole("button", { name: "Close" }).click();
    await page.getByRole("button", { name: /Documents \(1\): report.pdf/ }).waitFor();
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("cancelled chat deletion and failed logout keep the session", async () => {
    const state = fixture(); state.failLogout = true;
    const { page, errors } = await setup(browser, state);
    await page.goto(`${base}/chat/${id(1)}`);
    page.on("dialog", (dialog) => dialog.dismiss());
    await page.getByRole("button", { name: "Delete Chat 2", exact: true }).click();
    await page.getByRole("button", { name: /^Chat 2 / }).waitFor();
    assert.equal(state.calls.some((call) => call === `DELETE /api/v1/conversations/${id(2)}`), false);
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("alert").getByText("Could not sign out. Please try again.").waitFor();
    await page.reload();
    await page.getByRole("button", { name: /^Chat 1 / }).waitFor();
    assert.deepEqual(errors, []);
    await page.close();
  });

  await check("mobile layout, navigation, and sign-out", async () => {
    const state = fixture();
    const { page, errors } = await setup(browser, state, { width: 390, height: 844 });
    await page.goto(`${base}/store`);
    await page.getByRole("heading", { name: "File store" }).waitFor();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow <= 1, `Mobile page overflows by ${overflow}px`);
    await page.screenshot({ path: "/tmp/scrappy-store-mobile.png", fullPage: true });
    await page.getByLabel("Open menu").click();
    await page.getByRole("link", { name: "Document Chat" }).click();
    await page.waitForURL("**/chat/new");
    await page.getByLabel("Open menu").click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("heading", { name: "Welcome back" }).waitFor();
    assert.deepEqual(errors, []);
    await page.close();
  });
} finally {
  await browser.close();
}
