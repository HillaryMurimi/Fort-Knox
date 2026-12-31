import {
  assertStatusSurface,
  assertDomainStatus,
} from "./status-visual-checks.mjs";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import mongoose from "../../backend/node_modules/mongoose/index.js";
import { MongoMemoryReplSet } from "../../backend/node_modules/mongodb-memory-server/index.js";
import { MongoInstance } from "../../backend/node_modules/mongodb-memory-server-core/lib/util/MongoInstance.js";
const root = fileURLToPath(new URL("../../..", import.meta.url)),
  backend = fileURLToPath(new URL("../../backend", import.meta.url)),
  frontend = fileURLToPath(new URL("..", import.meta.url));
const prepare = MongoInstance.prototype.prepareCommandArgs;
MongoInstance.prototype.prepareCommandArgs = function () {
  return [
    ...prepare.call(this),
    ...(process.platform === "win32" ? [] : ["--nounixsocket"]),
  ];
};
const temporaryRoot = tmpdir();
const children = [];
const deliveredCodes = new Map();
async function revenueFixture(child, type) {
  const id = randomUUID();
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { child.off('message', receive); reject(new Error('Private revenue fixture timed out')); }, 60000);
    function receive(message) {
      if (message?.type !== 'PCC_TEST_REVENUE_RESULT' || message.id !== id) return;
      clearTimeout(timeout); child.off('message', receive);
      if (message.error) reject(new Error(message.error)); else resolve(message);
    }
    child.on('message', receive); child.send({ type, id });
  });
}
async function deliveredCode(channel) {
  const end = Date.now() + 5000;
  while (Date.now() < end) {
    if (deliveredCodes.has(channel)) return deliveredCodes.get(channel);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("Test delivery did not reach the private harness");
}
async function verifyDualChannel(page) {
  const proof = page.getByRole('dialog', { name: 'Confirm administrator identity', exact: true });
  await proof.waitFor();
  deliveredCodes.delete('EMAIL'); deliveredCodes.delete('SMS');
  await proof.getByLabel('Current password', { exact: true }).fill(password);
  const stepUp = page.waitForResponse(r => r.url().endsWith('/auth/admin-mfa/step-up') && r.request().method() === 'POST');
  await proof.getByRole('button', { name: 'Verify identity', exact: true }).click();
  assert.ok((await stepUp).ok(), 'Administrator identity verification returned ' + (await stepUp).status());
  await proof.getByLabel('Email verification code', { exact: true }).fill(await deliveredCode('EMAIL'));
  await proof.getByRole('button', { name: 'Verify email', exact: true }).click();
  await proof.getByLabel('SMS verification code', { exact: true }).fill(await deliveredCode('SMS'));
  await proof.getByRole('button', { name: 'Complete identity verification', exact: true }).click();
  await proof.getByRole('button', { name: 'Continue', exact: true }).click();
}

let mongo, browser, page, webState, forbiddenSalesSends = 0;
const runtimeErrors = [];
const apiPort = Number(process.env.PCC_SALES_TEST_API_PORT ?? 9016),
  webPort = Number(process.env.PCC_SALES_TEST_WEB_PORT ?? 3016),
  origin = "http://127.0.0.1:" + webPort,
  password = randomBytes(24).toString("hex");
// Fast hosted browsers otherwise burst this combined journey past the real
// 300/minute IP budget. Share pacing across every browser identity; forward
// original requests unchanged and keep every status/security assertion intact.
let apiDispatch = Promise.resolve(), nextApiAt = 0;
const authenticationTimes = [];
async function pacedContext(options = {}) {
  const context = await browser.newContext(options);
  await context.route(`http://127.0.0.1:${apiPort}/**`, async route => {
    apiDispatch = apiDispatch.then(async () => {
      // Both administrator sessions share the server's 30/minute auth budget.
      const auth = new URL(route.request().url()).pathname.startsWith('/api/v1/auth/');
      if (auth && authenticationTimes.length >= 27)
        nextApiAt = Math.max(nextApiAt, authenticationTimes.shift() + 61000);
      const delay = Math.max(0, nextApiAt - performance.now());
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      if (auth) authenticationTimes.push(performance.now());
      nextApiAt = performance.now() + 250; // At most 240/minute, leaving fixture headroom.
    });
    await apiDispatch;
    await route.continue();
  });
  return context;
}
function start(cwd, args, env) {
  const child = spawn(process.execPath, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: [
      "ignore",
      "pipe",
      "pipe",
      ...(args.includes("scripts/serve-sales-demo-test.ts") ? ["ipc"] : []),
    ],
  });
  children.push(child);
  child.on("message", (message) => {
    if (message?.type === 'PCC_TEST_SALES_DELIVERY_FORBIDDEN') forbiddenSalesSends += 1;
    if (message?.type === "PCC_TEST_MFA_DELIVERY")
      deliveredCodes.set(message.channel, message.code);
  });
  let log = "";
  child.stdout.on("data", (chunk) => {
    log += chunk;
  });
  child.stderr.on("data", (chunk) => {
    log += chunk;
  });
  child.on("exit", () => {
    void writeFile(
      temporaryRoot +
        "/pcc-sales-browser-" +
        (cwd.endsWith("backend") ? "api" : "web") +
        ".log",
      log,
    );
  });
  return { child, log: () => log };
}
async function ready(url, processState) {
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    if (processState.child.exitCode !== null)
      throw new Error("Test server exited: " + processState.log().slice(-3000));
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* Wait for local server startup. */
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(
    "Server startup timed out: " + processState.log().slice(-3000),
  );
}
try {
  mongo = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    binary: process.env.MONGOMS_SYSTEM_BINARY
      ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY }
      : {},
  });
  const api = start(
    backend,
    ["--import", "tsx", "scripts/serve-sales-demo-test.ts"],
    {
      NODE_ENV: "test",
      PORT: String(apiPort),
      MONGODB_URI: mongo.getUri("sales-browser-test"),
      JWT_ACCESS_SECRET:
        "browser-test-access-secret-at-least-thirty-two-characters",
      JWT_REFRESH_SECRET:
        "browser-test-refresh-secret-at-least-thirty-two-characters",
      WEB_ORIGIN: origin,
      PCC_SALES_TEST_PASSWORD: password,
      LOG_LEVEL: "fatal",
    },
  );
  await ready("http://127.0.0.1:" + apiPort + "/api/v1/health", api);
  const web = start(
    frontend,
    [
      "node_modules/next/dist/bin/next",
      "dev",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(webPort),
    ],
    {
      NODE_ENV: "development",
      PCC_BROWSER_TEST_BUILD: "sales",
      NEXT_PUBLIC_API_URL: "http://127.0.0.1:" + apiPort + "/api/v1",
      NEXT_PUBLIC_DEV_AUTH_BYPASS: "false",
      NEXT_PUBLIC_DEV_DEMO_MODE: "false",
    },
  );
  webState = web;
  await ready(origin + "/login", web);
  browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH }
      : {}),
    args: [
      "--no-sandbox",
      ...(process.env.PCC_SALES_TEST_SINGLE_PROCESS === "true"
        ? ["--single-process", "--no-zygote"]
        : []),
    ],
  });
  const browserContext = await pacedContext({
    viewport: { width: 1440, height: 1000 },
  });
  page = await browserContext.newPage();
  const errors = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
    runtimeErrors.push(error.message);
  });
  await page.goto(origin + "/login");
  await page
    .getByRole("tab", { name: "Email + Password", exact: true })
    .click();
  await page
    .getByLabel("Email", { exact: true })
    .fill("platform-browser@example.test");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole('heading', { name: 'Choose how to verify', exact: true }).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('property-command-center.auth.session')), null);
  const partial = await page.context().newPage();
  await partial.goto(origin + '/platform');
  await partial.getByRole('button', { name: 'Continue', exact: true }).waitFor();
  assert.ok(partial.url().includes('/login'), 'Password-only navigation must not open platform screens');
  await partial.close();
  await page.getByRole('button', { name: "Send SMS code", exact: false }).click();
  await page.getByRole('heading', { name: "Verify your phone", exact: true }).waitFor();
  const incomplete = await page.context().newPage();
  await incomplete.goto(origin + '/platform');
  await incomplete.getByRole('button', { name: 'Continue', exact: true }).waitFor();
  assert.ok(incomplete.url().includes('/login'), 'Pending OTP navigation must not open platform screens');
  await incomplete.close();
  await page.getByLabel("SMS verification code").fill(await deliveredCode("SMS"));
  await page.getByRole('button', { name: "Verify phone and sign in", exact: true }).click();
  await page.waitForURL((url) => url.pathname !== "/login");
  await page.goto(origin + "/sales-success");
  await page.getByRole("heading", { name: "AI Sales & Customer Success", exact: true }).waitFor();
  await page.getByText("Create lead", { exact: true }).click();
  await page.getByLabel("Customer / company", { exact: true }).fill("Customer Success Browser");
  await page.getByLabel("Email", { exact: true }).fill("success-browser@example.test");
  await page.getByLabel('Phone (international format)', { exact: true }).fill('+254700009142');
  await page.getByLabel("Estimated units", { exact: true }).fill("120");
  await page.getByLabel("Customer needs", { exact: true }).fill("Needs tenant migration assistance across three properties.");
  await page.getByRole("button", { name: "Create customer", exact: true }).click();
  await page.getByRole("heading", { name: "Customer Success Browser", exact: true }).waitFor();
  // Isolated persisted legacy evidence exercises the real monitor API and UI.
  // Restore the customer before the unrelated outreach journey begins.
  const evidenceDb = await mongoose.createConnection(mongo.getUri('sales-browser-test')).asPromise();
  const evidenceOrg = new mongoose.Types.ObjectId(), evidenceInvoice = new mongoose.Types.ObjectId();
  try {
    await evidenceDb.collection('organizations').insertOne({ _id: evidenceOrg, name: 'Incomplete evidence fixture', status: 'ACTIVE', createdAt: new Date(), onboarding: { invoiceId: evidenceInvoice, paymentVerifiedAt: new Date(), unitCount: 50 } });
    await evidenceDb.collection('subscriptioninvoices').insertOne({ _id: evidenceInvoice, organizationId: evidenceOrg, status: 'PAID', provider: 'PAYSTACK', providerInvoiceId: 'no-processed-proof', currency: 'KES', totalMinor: 1000000, amountPaid: 10000, paidAt: new Date() });
    await evidenceDb.collection('salesleads').updateOne({ name: 'Customer Success Browser' }, { $set: { organizationId: evidenceOrg } });
  } finally { await evidenceDb.close(); }
  await page.getByLabel("Qualification", { exact: true }).selectOption("Qualified");
  await page.getByRole("button", { name: "Save customer", exact: true }).click();
  await page.getByText(/Qualified.*UNKNOWN/).waitFor();
  await page.getByText('Payment evidence incomplete', { exact: true }).waitFor();
  await page.getByText('Not verified active', { exact: true }).waitFor();
  for (const theme of ['light', 'dark']) {
    await page.evaluate(t => { document.documentElement.classList.remove('light', 'dark'); document.documentElement.classList.add(t); }, theme);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      // Desktop-to-mobile resize animates the closed navigation offscreen.
      await page.waitForFunction(() => document.querySelector('aside')?.getBoundingClientRect().right <= 1);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Incomplete payment evidence fits ' + width);
      await page.getByText('Payment evidence incomplete', { exact: true }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: temporaryRoot + `/pcc-m4-payment-evidence-${theme}-${width}.png` });
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  const cleanupEvidenceDb = await mongoose.createConnection(mongo.getUri('sales-browser-test')).asPromise();
  try {
    await cleanupEvidenceDb.collection('salesleads').updateOne({ name: 'Customer Success Browser', organizationId: evidenceOrg }, { $unset: { organizationId: '' } });
    await cleanupEvidenceDb.collection('subscriptioninvoices').deleteOne({ _id: evidenceInvoice });
    await cleanupEvidenceDb.collection('organizations').deleteOne({ _id: evidenceOrg });
  } finally { await cleanupEvidenceDb.close(); }
  await page.getByLabel("Add customer note", { exact: true }).fill("Customer asked for a guided migration briefing next Tuesday.");
  await page.getByRole("button", { name: "Save note to shared history", exact: true }).click();
  await page.getByText("Customer asked for a guided migration briefing next Tuesday.", { exact: true }).waitFor();
  await page.getByText("Schedule meeting", { exact: true }).click();
  await page.getByLabel("Starts", { exact: true }).fill("2026-11-15T10:00");
  await page.getByLabel("Ends", { exact: true }).fill("2026-11-15T11:00");
  await page.getByLabel("Description and customer requirements", { exact: true }).fill("Review migration of 120 units and address customer objections.");
  await page.getByRole("button", { name: "Schedule internal meeting", exact: true }).click();
  await page.getByLabel("Meeting status", { exact: true }).waitFor();
  await page.getByText('External calendar: Not connected', { exact: true }).click();
  await page.getByText(/A manual scheduled meeting has no external confirmation/).waitFor();
  const unavailableCalendar = page.waitForResponse(r => r.url().includes('/calendar/availability?') && r.request().method() === 'GET');
  await page.getByRole('button', { name: 'Check actual availability', exact: true }).click();
  assert.equal((await unavailableCalendar).status(), 503, 'Disabled optional calendar must not invent available slots');
  await page.getByText('This operation is currently unavailable for maintenance.', { exact: true }).waitFor();
  for (const width of [390, 834]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(350);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Calendar review fits ' + width);
    await page.screenshot({ path: temporaryRoot + `/pcc-calendar-review-${width}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByLabel("Outcome, objections and promised actions", { exact: true }).fill("Meeting completed. Customer requests a migration plan.");
  await page.getByRole("button", { name: "Record outcome", exact: true }).click();
  await page.getByText(/DEMO.*COMPLETED/).waitFor();
  const outreachPanel = page.getByRole('region', { name: 'Customer outreach', exact: true });
  await outreachPanel.waitFor();
  await outreachPanel.getByText('Business delivery readiness', { exact: true }).click();
  await outreachPanel.getByText(/Sending prerequisites: Unavailable/).waitFor();
  await outreachPanel.getByText('Record explicit consent or opt-out', { exact: true }).click();
  assert.equal(await outreachPanel.getByRole('button', { name: 'Record consent evidence', exact: true }).count(), 1);
  assert.equal(await outreachPanel.getByText('No recorded channel-specific consent. A CRM checkbox alone does not permit delivery.', { exact: true }).count(), 1);
  // Unknown-token confirmation exercises the actual public preference route without changing a contact or sending.
  const preferenceContext = await pacedContext(), preference = await preferenceContext.newPage();
  let preferenceWrites = 0;
  preference.on('request', r => { if (r.url().includes('/outreach/unsubscribe') && r.method() === 'POST') preferenceWrites += 1; });
  await preference.goto(origin + '/sales/unsubscribe/' + 'a'.repeat(43));
  await preference.getByRole('button', { name: 'Confirm stop sales updates', exact: true }).waitFor();
  assert.equal(preferenceWrites, 0, 'Opening an unsubscribe link must not mutate preferences');
  await preference.getByRole('button', { name: 'Confirm stop sales updates', exact: true }).click();
  await preference.getByText('Sales updates have been stopped where this request matched an invitation.', { exact: true }).waitFor();
  assert.equal(preferenceWrites, 1); await preferenceContext.close();
  for (const theme of ["light", "dark"]) {
    await page.evaluate(t => { document.documentElement.classList.remove("light", "dark"); document.documentElement.classList.add(t); }, theme);
    for (const width of [390, 834, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(350);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Customer workspace fits " + width);
      await page.screenshot({ path: temporaryRoot + `/pcc-success-${theme}-${width}.png`, fullPage: true });
    }
  }
  await page.getByRole("button", { name: "AI Agents", exact: true }).click();
  await page.getByRole("heading", { name: "Lead Researcher", exact: true }).waitFor();
  assert.equal(await page.getByText(/NOT CONFIGURED.*instructions v1/).count(), 8);
  await page.getByRole('button', { name: 'Campaigns', exact: true }).click();
  await page.getByLabel('Campaign name', { exact: true }).fill('Browser owner campaign');
  await page.getByLabel('Revenue team code (optional)').fill('east-region');
  await page.getByLabel('Description', { exact: true }).fill('Controlled browser campaign for customer invitation verification.');
  await page.getByLabel('Target audience', { exact: true }).fill('Property owners requesting a migration briefing');
  await page.getByLabel('Market', { exact: true }).fill('Kenya');
  const localDate = n => new Date(n - new Date(n).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  await page.getByLabel('Start (your local time)', { exact: true }).fill(localDate(Date.now() - 60000));
  await page.getByLabel('End (your local time)', { exact: true }).fill(localDate(Date.now() + 86400000));
  await page.getByLabel('Message for review', { exact: true }).fill('Explore Dapinni plans and request a guided demonstration.');
  await page.getByLabel('Lead selection criteria', { exact: true }).fill('Manually reviewed customers who requested a demonstration');
  await page.getByRole('button', { name: 'Save draft campaign', exact: true }).click();
  const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Browser owner campaign', exact: true }) });
  await card.getByText('Revenue team · east-region', { exact: true }).waitFor();
  await card.waitFor();
  for (const [action, state] of [['SUBMIT', 'PENDING APPROVAL'], ['APPROVE', 'APPROVED'], ['ACTIVATE', 'ACTIVE']]) {
    await card.getByRole('combobox', { name: 'Campaign action', exact: true }).selectOption(action);
    await card.getByLabel('Review reason', { exact: true }).fill('Reviewed the exact campaign scope, content and limits.');
    await card.getByRole('button', { name: 'Apply reviewed action', exact: true }).click();
    if (action === 'APPROVE') {
      await verifyDualChannel(page);
      await card.getByRole('button', { name: 'Apply reviewed action', exact: true }).click();
    }
    await card.getByText(state, { exact: true }).waitFor();
  }
  await page.getByRole('button', { name: 'Revenue', exact: true }).click();
  await page.getByRole('heading', { name: 'Revenue Command Center', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Current month', exact: true }).click();
  await page.getByText('No targets configured.', { exact: false }).waitFor();
  const allocation = page.getByRole('region', { name: 'Acquisition cash by agent and team' });
  await allocation.getByText('Unallocated', { exact: true }).waitFor();
  await allocation.getByText('No verified assignments in this period.').waitFor();
  const experimentPanel = page.getByRole('region', { name: 'A/B experiment designs', exact: true });
  await experimentPanel.getByRole('button', { name: 'New design' }).click();
  for (const [name, value] of Object.entries({
    name: 'Browser setup comparison', hypothesis: 'A shorter checklist improves paid activation.',
    audience: 'New referral registrations', exclusions: 'Existing paying organizations',
    control: 'Full checklist', treatment: 'Short checklist', baselineSource: 'Planning assumption for review',
    stopCriteria: 'Stop on missing evidence or consent change.', baselineBps: '1000', minimumLiftBps: '500',
    enrollmentDays: '30',
  })) await experimentPanel.locator('[name="' + name + '"]').fill(value);
  await experimentPanel.getByRole('button', { name: 'Submit design', exact: true }).click();
  await experimentPanel.locator('summary').getByText('Browser setup comparison', { exact: true }).click();
  await experimentPanel.getByText('686 organizations per group', { exact: true }).waitFor();
  await experimentPanel.getByText(/different platform administrator/).waitFor();
  assert.equal(await experimentPanel.getByRole('button', { name: 'Record decision' }).count(), 0);
  assert.equal(await experimentPanel.getByRole('button', { name: 'Assign next demo' }).count(), 0);
  const reviewerContext = await pacedContext({ viewport: { width: 390, height: 844 } });
  try {
    const reviewer = await reviewerContext.newPage();
    reviewer.on('pageerror', error => { errors.push(error.message); runtimeErrors.push(error.message); });
    await reviewer.goto(origin + '/login');
    await reviewer.getByRole('tab', { name: 'Email + Password', exact: true }).click();
    await reviewer.getByLabel('Email', { exact: true }).fill('reviewer-browser@example.test');
    await reviewer.getByLabel('Password', { exact: true }).fill(password);
    await reviewer.getByRole('button', { name: 'Continue', exact: true }).click();
    deliveredCodes.delete('SMS');
    await reviewer.getByRole('button', { name: 'Send SMS code' }).click();
    await reviewer.getByLabel('SMS verification code').fill(await deliveredCode('SMS'));
    await reviewer.getByRole('button', { name: 'Verify phone and sign in', exact: true }).click();
    await reviewer.waitForURL(url => url.pathname !== '/login');
    await reviewer.goto(origin + '/sales-success');
    await reviewer.getByRole('button', { name: 'Revenue', exact: true }).click();
    const designs = reviewer.getByRole('region', { name: 'A/B experiment designs' });
    const summary = designs.locator('summary').getByText('Browser setup comparison', { exact: true });
    await summary.click();
    await designs.getByRole('combobox', { name: 'Decision', exact: true }).selectOption('APPROVED');
    await designs.getByLabel(/Review reason/).fill('Checked assumptions and safety rules for the synthetic rehearsal.');
    await designs.getByRole('checkbox').check();
    const decide = designs.getByRole('button', { name: 'Record decision' });
    await decide.click();
    await verifyDualChannel(reviewer);
    await decide.click();
    await designs.getByText('Design decision recorded.').waitFor();
    await decide.waitFor({ state: 'detached' });
    await summary.click();
    const rehearsal = designs.getByRole('region', { name: 'Assignment rehearsal' });
    for (const count of [1, 2]) {
      await rehearsal.getByRole('button', { name: 'Assign next demo' }).click();
      await rehearsal.getByText(count + ' of 200 demo slots assigned').waitFor();
    }
    assert.deepEqual(await rehearsal.locator('dd').allTextContents(), ['1', '1']);
    const view = rehearsal.getByRole('region', { name: 'Assigned variant' });
    const previewNext = rehearsal.getByRole('button', { name: 'Open next preview' });
    await previewNext.click();
    await view.getByRole('button', { name: 'Dismiss' }).click();
    await rehearsal.getByText('0 of 2 previews confirmed', { exact: true }).waitFor();
    const seenVariants = [];
    for (const position of [1, 2]) {
      await previewNext.click();
      const heading = await view.getByRole('heading').innerText();
      assert.match(heading, new RegExp('^Demo slot ' + position + ' · (Control|Treatment)$'));
      const text = heading.endsWith('Control') ? 'Full checklist' : 'Short checklist';
      await view.getByText(text, { exact: true }).waitFor();
      seenVariants.push(text);
      assert.ok(await reviewer.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Preview fits 390');
      await view.getByRole('button', { name: 'Confirm preview' }).click();
      await rehearsal.getByText(position + ' of 2 previews confirmed', { exact: true }).waitFor();
    }
    assert.deepEqual(seenVariants.sort(), ['Full checklist', 'Short checklist']);
    assert.equal(await previewNext.count(), 0);
    await rehearsal.getByText('Confirmed by group · Control 1 · Treatment 1').waitFor();
    assert.ok(await reviewer.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Assignment controls fit 390');
    await rehearsal.getByRole('button', { name: 'Stop rehearsal' }).click();
    await rehearsal.getByRole('button', { name: 'Confirm stop' }).click();
    await rehearsal.getByText('An administrator stopped this rehearsal.').waitFor();
    await rehearsal.getByText('2 of 2 previews confirmed', { exact: true }).waitFor();
    assert.equal(await rehearsal.getByRole('button', { name: 'Assign next demo' }).count(), 0);
  } finally { await reviewerContext.close(); }
  await page.getByRole('button', { name: 'New target', exact: true }).click();
  await page.getByLabel('Target name', { exact: true }).fill('Browser verified collections');
  await page.getByLabel('Calendar period start (Nairobi)', { exact: true }).fill('2020-01-01');
  await page.getByLabel('Base quota (currency units)', { exact: true }).fill('10000.01');
  await page.getByLabel('Reason for this target or revision', { exact: true }).fill('Controlled browser verification of exact planning assumptions.');
  await page.getByRole('button', { name: 'Create target', exact: true }).click();
  await page.getByRole('heading', { name: 'Browser verified collections', exact: true }).waitFor();
  await page.getByText('Actual: KES 0.00', { exact: true }).waitFor();
  assert.equal(await page.getByText('KES 100,000.10', { exact: true }).count(), 1, '10x stretch preserves cents');
  await page.getByRole('button', { name: 'Revise target', exact: true }).click();
  await page.getByLabel('Metric', { exact: true }).selectOption('NEW_MRR');
  await page.getByLabel('Reason for this target or revision', { exact: true }).fill('Review unavailable historical movement evidence explicitly.');
  await page.getByRole('button', { name: 'Save target revision', exact: true }).click();
  await page.getByText('Actual: Unavailable', { exact: true }).waitFor();
  assert.equal(await page.getByText('Attainment unavailable', { exact: true }).count(), 4);
  await page.getByLabel('History from', { exact: true }).fill('2025-01');
  await page.getByLabel('History through', { exact: true }).fill('2025-02');
  await page.getByRole('button', { name: 'Load history', exact: true }).click();
  await page.getByText('No retained movement sources.', { exact: true }).waitFor();
  await page.getByRole('region', { name: 'Monthly MRR bridges', exact: true }).getByText(/no ledger baseline/).first().waitFor();
  // Explicit retained evidence fixture in this disposable database, not a mocked API.
  const historyDb = await mongoose.createConnection(mongo.getUri('sales-browser-test')).asPromise();
  const reviewOrg = new mongoose.Types.ObjectId();
  try {
    const org = reviewOrg, sub = new mongoose.Types.ObjectId(), contract = new mongoose.Types.ObjectId();
    await historyDb.collection('organizations').insertOne({ _id: org, name: 'Browser ledger owner', slug: 'browser-ledger', status: 'ACTIVE' });
    await historyDb.collection('organizationcontracts').insertOne({ _id: contract, organizationId: org, status: 'SIGNED' });
    let previousEvent;
    for (const [sequence, month, before, after, kind] of [[1, '01', '0', '1000001', 'ACTIVATION'], [2, '02', '1000001', '1500001', 'EXPANSION']]) {
      const id = new mongoose.Types.ObjectId(), invoice = new mongoose.Types.ObjectId(), proof = new mongoose.Types.ObjectId(), at = new Date(`2025-${month}-05T12:00:00Z`), reference = `browser-ledger-${sequence}`;
      await historyDb.collection('subscriptioninvoices').insertOne({ _id: invoice, organizationId: org, subscriptionId: sub, invoiceNumber: reference, currency: 'KES', provider: 'PAYSTACK', providerInvoiceId: reference, status: 'PAID', paidAt: at, totalMinor: Number(after), amountPaid: Number(after) / 100, commercialSnapshot: { monthlyMinor: Number(after), currency: 'KES' }, ...(sequence === 1 ? { contractId: contract } : { originContractId: contract }) });
      await historyDb.collection('billingevents').insertOne({ _id: proof, organizationId: org, provider: 'PAYSTACK', type: 'INVOICE_PAID', status: 'PROCESSED', externalReference: reference, payload: { authorization_code: 'never-return-this-test-secret' } });
      await historyDb.collection('subscriptionmovements').insertOne({ _id: id, organizationId: org, subscriptionId: sub, sequence, kind, effectiveAt: at, recordedAt: at, currency: 'KES', previousMinor: before, newMinor: after, paidThrough: new Date('2099-01-01'), previousEventId: previousEvent, sourceKey: `paid:${invoice}`, sourceKind: 'VERIFIED_PAYMENT', sourceReference: reference, invoiceId: invoice, contractId: contract, billingEventId: proof, completeFromStart: true, gaps: [], dataset: 'LIVE' });
      if (sequence === 1) {
        const cohort = { organizationId: org, status: 'UNATTRIBUTED', reason: 'NO_CONSENTED_REFERRAL', observedAt: at };
        await historyDb.collection('salesattributions').insertMany([
          { ...cohort, milestone: 'REGISTERED' },
          { ...cohort, milestone: 'PAYMENT_VERIFIED', sourceOccurredAt: at, invoiceId: invoice, contractId: contract, subscriptionId: sub },
        ]);
      }
      previousEvent = id;
    }
  } finally { await historyDb.close(); }
  await page.getByRole('button', { name: 'Refresh evidence', exact: true }).click();
  const bridges = page.getByRole('region', { name: 'Monthly MRR bridges', exact: true });
  await bridges.getByText('KES 15,000.01', { exact: true }).waitFor();
  assert.equal(await bridges.getByText('Reconciled', { exact: true }).count(), 2);
  const retentionChecks = page.getByRole('region', { name: 'Monthly retention checks' })
    .locator('details').filter({ hasText: '2025-02' });
  await retentionChecks.getByText('2025-02 · 1 active · KES 15,000.01', { exact: true }).click();
  await retentionChecks.getByText('Before selected range', { exact: true }).waitFor();
  await retentionChecks.getByText('KES 0.00', { exact: true }).waitFor();
  assert.equal(await retentionChecks.getByText('KES 15,000.01', { exact: true }).count(), 2);
  const expandedCohort = page.getByRole('region', { name: 'Retention cohorts', exact: true }).getByRole('row').filter({ hasText: '149.99%' });
  await expandedCohort.getByText('KES 5,000.00', { exact: true }).waitFor();
  assert.equal(await expandedCohort.getByText('KES 10,000.01', { exact: true }).count(), 2);
  await page.getByRole('region', { name: 'Retention cohorts', exact: true }).getByText('149.99%', { exact: true }).waitFor(); // Exact 1500001 / 1000001, truncated rather than rounded.
  await page.getByRole('button', { name: 'Inspect source 2', exact: true }).click();
  const movementDialog = page.getByRole('dialog', { name: 'Movement evidence', exact: true });
  await movementDialog.getByText('browser-ledger-2', { exact: true }).first().waitFor();
  assert.ok(!(await movementDialog.textContent()).includes('never-return-this-test-secret'));
  await page.keyboard.press('Escape');
  await movementDialog.waitFor({ state: 'hidden' });
  assert.equal(await page.getByRole('button', { name: 'Inspect source 2', exact: true }).evaluate(e => e === document.activeElement), true, 'Source dialog restores focus');
  // Pair a qualified assignment with the legacy January payment. Exercise the
  // same API and exact totals as the operator without changing the legacy row.
  const creditDb = await mongoose.createConnection(mongo.getUri('sales-browser-test')).asPromise();
  const creditOrg = new mongoose.Types.ObjectId(), creditLink = new mongoose.Types.ObjectId();
  try {
    const oid = () => new mongoose.Types.ObjectId();
    const organizationId = creditOrg, subscriptionId = oid(), contractId = oid(), invoiceId = oid(), billingEventId = oid();
    const winningLinkId = creditLink, leadId = oid(), campaignId = oid(), at = new Date('2025-01-06T12:00:00Z');
    await creditDb.collection('organizations').insertOne({ _id: organizationId, slug: 'credit-browser', status: 'ACTIVE', createdAt: at });
    await creditDb.collection('organizationsubscriptions').insertOne({ _id: subscriptionId, organizationId, provider: 'PAYSTACK', status: 'EXPIRED' });
    await creditDb.collection('organizationcontracts').insertOne({ _id: contractId, organizationId, status: 'SIGNED' });
    await creditDb.collection('subscriptioninvoices').insertOne({ _id: invoiceId, organizationId, subscriptionId, contractId,
      invoiceNumber: 'browser-credit', currency: 'KES', provider: 'PAYSTACK', providerInvoiceId: 'browser-credit',
      status: 'PAID', paidAt: at, totalMinor: 77777, amountPaid: 777.77 });
    await creditDb.collection('billingevents').insertOne({ _id: billingEventId, organizationId, provider: 'PAYSTACK', type: 'INVOICE_PAID',
      eventId: 'browser-credit', status: 'PROCESSED', externalReference: 'browser-credit', processedAt: at,
      payload: { invoiceId: String(invoiceId), contractId: String(contractId), currency: 'KES', totalMinor: 77777 } });
    await creditDb.collection('salestrackinglinks').insertOne({ _id: winningLinkId, campaignId, leadId, agent: 'SALES_OUTREACH', tokenHash: String(oid()) });
    const cohort = { organizationId, status: 'ATTRIBUTED', reason: 'CONSENTED_REFERRAL_AND_VERIFIED_OWNER', observedAt: at,
      leadId, journeyId: oid(), firstCampaignId: campaignId, lastCampaignId: campaignId, referralCampaignId: campaignId,
      winningLinkId, evidenceLinkIds: [winningLinkId], creditAgent: 'SALES_OUTREACH', creditTeam: 'east-region' };
    await creditDb.collection('salesattributions').insertMany([
      { ...cohort, milestone: 'REGISTERED', sourceOccurredAt: at },
      { ...cohort, milestone: 'PAYMENT_VERIFIED', sourceOccurredAt: at, invoiceId, billingEventId, subscriptionId, contractId },
    ]);
  } finally { await creditDb.close(); }
  await page.getByLabel('From (Nairobi)', { exact: true }).fill('2025-01-01');
  await page.getByLabel('Through (Nairobi)', { exact: true }).fill('2025-01-31');
  await page.getByRole('button', { name: 'Apply period', exact: true }).click();
  await allocation.getByText('east-region · 1 payment', { exact: true }).waitFor();
  await allocation.getByText('KES 10,000.01', { exact: true }).waitFor();
  await allocation.getByText('KES 10,777.78', { exact: true }).waitFor();
  const baseline = page.getByRole('region', { name: 'Referral conversion baseline' });
  await baseline.getByText(/referral or billing evidence could not be reconciled/).waitFor();
  assert.equal(await baseline.getByText('Withheld', { exact: true }).count(), 3);
  const claims = page.getByRole('region', { name: 'Conversion evidence', exact: true });
  const orgFilter = claims.getByLabel('Organization ID (optional)');
  await orgFilter.fill(String(new mongoose.Types.ObjectId()));
  await claims.getByRole('button', { name: 'Review claims' }).click();
  await claims.getByText(/No retained commercial claims found/).waitFor();
  await orgFilter.fill(String(reviewOrg));
  await claims.getByRole('button', { name: 'Review claims' }).click();
  await claims.getByText('The original claim has no billing event link.', { exact: true }).waitFor();
  await claims.getByText('Source references', { exact: true }).click();
  await claims.getByText('Unavailable', { exact: true }).waitFor();
  assert.ok(!(await claims.textContent()).includes('never-return-this-test-secret'));
  for (const theme of ['light', 'dark']) {
    await page.evaluate(t => { document.documentElement.classList.remove('light', 'dark'); document.documentElement.classList.add(t); }, theme);
    for (const width of [320, 390, 834, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.evaluate(() => window.scrollTo(0, 0));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Revenue workspace fits ' + width);
      const targetControls = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Revenue targets', exact: true }) });
      assert.ok(await targetControls.evaluate(section => [...section.querySelectorAll('button')].every(button => {
        const parent = button.parentElement.getBoundingClientRect(), bounds = button.getBoundingClientRect();
        return bounds.left >= parent.left - 1 && bounds.right <= parent.right + 1 && button.scrollWidth <= button.clientWidth + 1;
      })), 'Revenue target controls stay inside their panel at ' + width);
      await page.waitForTimeout(350); // Allow the existing responsive navigation transition to settle before visual capture.
      await page.screenshot({ path: temporaryRoot + `/pcc-revenue-${theme}-${width}.png`, fullPage: true });
    }
  }
  await page.getByRole('button', { name: 'Campaigns', exact: true }).click();
  // The isolated acquisition receipt has no movement ledger. Remove only this
  // fixture before testing the complete-history prerequisite for agent review.
  const cleanupCredit = await mongoose.createConnection(mongo.getUri('sales-browser-test')).asPromise();
  try {
    for (const name of ['salesattributions', 'subscriptioninvoices', 'billingevents', 'organizationcontracts', 'organizationsubscriptions']) {
      await cleanupCredit.collection(name).deleteMany({ organizationId: creditOrg });
    }
    await cleanupCredit.collection('salestrackinglinks').deleteOne({ _id: creditLink });
    await cleanupCredit.collection('organizations').deleteOne({ _id: creditOrg });
  } finally { await cleanupCredit.close(); }
  // Real queue, leased worker and exact-evidence approval, with a private controlled model.
  const revenuePrepared = await revenueFixture(api.child, 'PCC_TEST_REVENUE_PREPARE');
  await page.getByRole('button', { name: 'AI Agents', exact: true }).click();
  const retentionCard = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Retention & Experience Agent', exact: true }) });
  await retentionCard.getByText('AVAILABLE · instructions v1', { exact: true }).waitFor();
  const onboardingCard = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Onboarding Success Agent', exact: true }) });
  await onboardingCard.getByText('The model receives setup progress and consent status.', { exact: false }).waitFor();
  await retentionCard.getByText('Your objective stays in the internal review record.', { exact: false }).waitFor();
  await retentionCard.getByLabel('Customer ID', { exact: true }).fill(revenuePrepared.leadId);
  await retentionCard.getByLabel('Task objective', { exact: true }).fill('Review verified cancellation internally without contacting the customer.');
  await retentionCard.getByLabel('Closed Nairobi month', { exact: true }).fill('2026-07');
  await retentionCard.getByLabel('Supervise this workload', { exact: false }).check();
  await retentionCard.getByRole('button', { name: 'Queue task', exact: true }).click();
  await page.getByRole('heading', { name: 'Execution detail', exact: true }).waitFor();
  const recovery = await revenueFixture(api.child, 'PCC_TEST_REVENUE_INTERRUPT');
  const workload = page.getByRole('region', { name: 'Workload stage and recovery', exact: true });
  await workload.getByText('Recovery decision: RETRY', { exact: true }).waitFor();
  // Respect the retained randomized backoff even if a fast poll displays it early.
  await page.waitForTimeout(Math.max(0, Date.parse(recovery.retryAt) - Date.now()) + 25);
  await workload.getByLabel('Workload operation', { exact: true }).selectOption('RETRY');
  await workload.getByLabel('Operational reason', { exact: true }).fill('Retry the verified replayable read stage within its policy.');
  await workload.getByRole('button', { name: 'Review workload operation', exact: true }).click();
  const operationDialog = page.getByRole('dialog', { name: 'Confirm workload operation', exact: true });
  await operationDialog.getByRole('button', { name: 'Confirm operation', exact: true }).click();
  await operationDialog.waitFor({ state: 'hidden' });
  await revenueFixture(api.child, 'PCC_TEST_REVENUE_WORK');
  const reviewEvidence = page.getByRole('region', { name: 'Verified revenue review evidence', exact: true });
  await reviewEvidence.waitFor();
  await reviewEvidence.getByRole('button', { name: /Inspect movement/ }).first().click();
  const reviewDialog = page.getByRole('dialog', { name: 'Revenue proposal source', exact: true });
  await reviewDialog.getByText('Billing proof: PROCESSED', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await reviewDialog.waitFor({ state: 'hidden' });
  assert.equal(await reviewEvidence.getByRole('button', { name: /Inspect movement/ }).first().evaluate(e => e === document.activeElement), true, 'Revenue review source restores focus');
  for (const theme of ['light', 'dark']) {
    await page.evaluate(t => { document.documentElement.classList.remove('light', 'dark'); document.documentElement.classList.add(t); }, theme);
    for (const width of [320, 390, 834, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.waitForTimeout(350);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Agent evidence workspace fits ' + width);
      await reviewEvidence.scrollIntoViewIfNeeded();
      await page.screenshot({ path: temporaryRoot + `/pcc-revenue-review-${theme}-${width}.png` });
    }
  }
  await page.getByLabel('Decision', { exact: true }).selectOption('APPROVE');
  await page.getByLabel('Review reason', { exact: true }).fill('Reviewed retained sources and internal-only purpose.');
  await page.getByRole('button', { name: 'Record exact-payload decision', exact: true }).click();
  await page.getByText(/Review: COMPLETED/).waitFor();
  // A second workload exercises the non-replayable provider boundary through the real worker.
  await retentionCard.getByLabel('Task objective', { exact: true }).fill('Inspect a controlled provider interruption without retrying the external call.');
  await retentionCard.getByRole('button', { name: 'Queue task', exact: true }).click();
  await workload.getByText('Generation 0 \u00b7 attempt 0/3', { exact: true }).waitFor();
  await revenueFixture(api.child, 'PCC_TEST_REVENUE_UNKNOWN');
  await workload.getByText(/Recovery decision: OUTCOME UNKNOWN/).waitFor();
  assert.equal(await workload.locator('option[value=RETRY], option[value=RESUME]').count(), 0, 'Unknown provider outcomes cannot be retried');
  await workload.getByLabel('Workload operation', { exact: true }).selectOption('CLOSE');
  await workload.getByLabel('Operational reason', { exact: true }).fill('Controlled provider outcome remains unknown; closed without replay.');
  await workload.getByRole('button', { name: 'Review workload operation', exact: true }).click();
  await operationDialog.getByRole('button', { name: 'Confirm operation', exact: true }).click();
  await operationDialog.waitFor({ state: 'hidden' });
  await workload.getByText(/Recorded FAILED/).waitFor();
  await page.getByRole('button', { name: 'Campaigns', exact: true }).click();
  const fixtureDb = await mongoose.createConnection(mongo.getUri('sales-browser-test')).asPromise();
  try {
    const customer = await fixtureDb.collection('salesleads').findOne({ name: 'Customer Success Browser' });
    assert.ok(customer);
    await card.getByRole('button', { name: 'Manage invitations', exact: true }).click();
    await page.getByLabel('Customer ID', { exact: true }).fill(String(customer._id));
    await page.getByLabel('Expires (your local time)', { exact: true }).fill(localDate(Date.now() + 3600000));
    await page.getByRole('button', { name: 'Create invitation for active campaign', exact: true }).click();
    const generated = page.getByLabel('Generated invitation link', { exact: true });
    await generated.waitFor();
    const invitationHref = await generated.inputValue();
    assert.match(invitationHref, /\/r\/[\w-]{43}$/);
    const publicContext = await pacedContext();
    const invite = await publicContext.newPage();
    invite.on('pageerror', e => runtimeErrors.push(e.message));
    try {
      await invite.goto(invitationHref);
      await invite.getByRole('button', { name: 'Allow analytics and continue', exact: true }).waitFor();
      assert.equal(await fixtureDb.collection('acquisitionjourneys').countDocuments({ salesTrackingConsentAt: { $exists: true } }), 0);
      for (const theme of ['light', 'dark']) {
        await invite.evaluate(t => { document.documentElement.classList.remove('light', 'dark'); document.documentElement.classList.add(t); }, theme);
        for (const width of [390, 834, 1440]) {
          await invite.setViewportSize({ width, height: 1000 });
          assert.ok(await invite.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
          await invite.screenshot({ path: temporaryRoot + `/pcc-invitation-${theme}-${width}.png`, fullPage: true });
        }
      }
      await invite.getByRole('link', { name: 'Continue without analytics', exact: true }).click();
      await invite.waitForURL(url => url.pathname === '/plans');
      assert.equal(await fixtureDb.collection('acquisitionjourneys').countDocuments({ salesTrackingConsentAt: { $exists: true } }), 0);
      await invite.goto(invitationHref);
      await invite.getByRole('button', { name: 'Allow analytics and continue', exact: true }).click();
      await invite.waitForURL(url => url.pathname === '/plans');
      assert.equal(await fixtureDb.collection('acquisitionjourneys').countDocuments({ salesTrackingConsentAt: { $exists: true } }), 1);
    } finally { await publicContext.close(); }
    // Controlled persisted research evidence exercises the review/import UI; no search or model request is made.
    const adminFixture = await fixtureDb.collection('users').findOne({ email: 'platform-browser@example.test' });
    const sourceUrl = 'https://research.example.com/company-services', now = new Date(), expiry = new Date(Date.now() + 86400000);
    const source = [{ title: 'Controlled public business reference', url: sourceUrl, excerpt: 'Unverified source excerpt for a manually reviewed test prospect.', provider: 'BRAVE', retrievedAt: now }];
    const proposed = { tool: 'LEAD_PROPOSAL', text: 'Review this sourced prospect before importing verified CRM estimates.', subject: null, reason: 'Controlled permitted-source example', sourceUrls: [sourceUrl] };
    const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
    const run = await fixtureDb.collection('salesagentruns').insertOne({ agent: 'LEAD_RESEARCHER', leadId: customer._id, requestedBy: adminFixture._id, serviceIdentity: 'sales:LEAD_RESEARCHER', objective: 'Review controlled source provenance', instructionVersion: 1, status: 'COMPLETED', attempt: 1, commandId: randomUUID(), commandHash: hash(proposed), researchQuery: 'public property company services', researchSources: source, researchHash: hash(source), researchExpiresAt: expiry, output: { summary: 'Controlled sourced proposal', evidence: ['Public reference, unverified business facts'], confidence: 'LOW', limitation: 'No verified contact or consent.', action: proposed }, createdAt: now, updatedAt: now });
    await fixtureDb.collection('salesagentapprovals').insertOne({ runId: run.insertedId, generation: 1, leadId: customer._id, requestedBy: adminFixture._id, tool: 'LEAD_PROPOSAL', payload: proposed, payloadHash: hash(proposed), status: 'APPROVED', requiredPermission: 'sales.leads.read', risk: 'HIGH', expiresAt: expiry, decisionBy: adminFixture._id, decisionAt: now, createdAt: now, updatedAt: now });
    await fixtureDb.collection('salesagents').updateOne({ key: 'LEAD_RESEARCHER' }, { $setOnInsert: { key: 'LEAD_RESEARCHER', enabled: false, paused: true, revision: 0, instructionVersion: 1, maxDailyRuns: 20, maxOutputTokens: 1500, maxDailyTokens: 50000, dailyBudgetMicroUsd: 0, importRevision: 0, dailyRuns: 0, reservedTokens: 0, reservedMicroUsd: 0, usedTokens: 0, createdAt: now, updatedAt: now } }, { upsert: true });
    await page.getByRole('button', { name: 'AI Agents', exact: true }).click();
    await page.getByRole('button').filter({ hasText: 'LEAD RESEARCHER' }).first().click();
    const researchForm = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Import reviewed prospect', exact: true }) });
    await researchForm.waitFor();
    await researchForm.getByLabel('Reviewed company / customer name', { exact: true }).fill('Research Browser Prospect');
    await researchForm.getByLabel('Public business email (optional)', { exact: true }).fill('research-browser@example.test');
    await researchForm.getByLabel('Reviewed property estimate', { exact: true }).fill('2');
    await researchForm.getByLabel('Reviewed unit estimate', { exact: true }).fill('40');
    await researchForm.getByLabel('Known customer needs', { exact: true }).fill('Reviewed need for an owner migration briefing.');
    await page.getByText('Permitted-source evidence (unverified)', { exact: true }).click();
    for (const width of [390, 834, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Research review fits ' + width);
      await page.getByRole('region', { name: 'Research evidence review', exact: true }).screenshot({ path: temporaryRoot + `/pcc-research-review-${width}.png` });
    }
    const importedResponse = page.waitForResponse(r => r.url().endsWith('/import-customer') && r.request().method() === 'POST');
    await researchForm.getByRole('button', { name: 'Import with unknown consent', exact: true }).click();
    const imported = await importedResponse; assert.equal(imported.status(), 201, await imported.text());
    const importedCustomer = await fixtureDb.collection('salesleads').findOne({ name: 'Research Browser Prospect' });
    assert.equal(importedCustomer.consent, 'UNKNOWN'); assert.equal(importedCustomer.sourceUrl, sourceUrl);
    await page.getByRole('button', { name: 'Campaigns', exact: true }).click();
    await page.getByLabel('Campaign name', { exact: true }).fill('Browser SMS review campaign');
    await page.getByLabel('Description', { exact: true }).fill('Controlled SMS draft review; no provider delivery is permitted.');
    await page.getByLabel('Target audience', { exact: true }).fill('Owners who explicitly requested an SMS briefing');
    await page.getByLabel('Market', { exact: true }).fill('Kenya');
    await page.getByLabel('Channel', { exact: true }).selectOption('SMS');
    await page.getByLabel('Start (your local time)', { exact: true }).fill(localDate(Date.now() - 60000));
    // Friday evening requests defer to Monday under the real weekday policy.
    // Review a seven-day fixture window so that valid scheduling survives weekends.
    await page.getByLabel('End (your local time)', { exact: true }).fill(localDate(Date.now() + 7 * 86400000));
    await page.getByLabel('Message for review', { exact: true }).fill('Your requested product briefing is ready.');
    await page.getByLabel('Lead selection criteria', { exact: true }).fill('Explicitly reviewed SMS requests only');
    await page.getByLabel('Budget (micro USD)', { exact: true }).fill('10000');
    await page.getByRole('button', { name: 'Save draft campaign', exact: true }).click();
    const smsCard = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Browser SMS review campaign', exact: true }) });
    for (const [action, state] of [['SUBMIT', 'PENDING APPROVAL'], ['APPROVE', 'APPROVED'], ['ACTIVATE', 'ACTIVE']]) {
      await smsCard.getByLabel('Campaign action', { exact: true }).selectOption(action);
      await smsCard.getByLabel('Review reason', { exact: true }).fill('Reviewed controlled SMS content and conservative limits.');
      await smsCard.getByRole('button', { name: 'Apply reviewed action', exact: true }).click();
      await smsCard.getByText(state, { exact: true }).waitFor();
    }
    const smsCampaign = await fixtureDb.collection('salescampaigns').findOne({ name: 'Browser SMS review campaign' }); assert.ok(smsCampaign);
    await page.getByRole('button', { name: 'Customers', exact: true }).click();
    await page.getByRole('heading', { name: 'Customer Success Browser', exact: true }).waitFor();
    const smsPanel = page.getByRole('region', { name: 'Customer outreach', exact: true });
    await smsPanel.getByText('Record explicit consent or opt-out', { exact: true }).click();
    await smsPanel.getByLabel('Channel', { exact: true }).selectOption('SMS');
    await smsPanel.getByLabel('Evidence of request', { exact: true }).fill('Controlled browser owner explicitly requested an SMS product briefing.');
    const consentResponse = page.waitForResponse(r => r.url().endsWith('/consents') && r.request().method() === 'POST');
    await smsPanel.getByRole('button', { name: 'Record consent evidence', exact: true }).click();
    const recordedConsent = await consentResponse; assert.equal(recordedConsent.status(), 201, await recordedConsent.text());
    await smsPanel.getByText('Prepare outreach for review', { exact: true }).click();
    await smsPanel.getByLabel('Approved campaign ID', { exact: true }).fill(String(smsCampaign._id));
    assert.equal(await smsPanel.getByLabel('Subject (email only)', { exact: true }).inputValue(), '');
    await smsPanel.getByLabel('Message', { exact: true }).fill('Your requested product briefing is ready.');
    const draftResponse = page.waitForResponse(r => r.url().endsWith('/messages') && r.request().method() === 'POST');
    await smsPanel.getByRole('button', { name: 'Prepare draft', exact: true }).click();
    const draftResult = await draftResponse; assert.equal(draftResult.status(), 201, await draftResult.text());
    await smsPanel.getByRole('button', { name: 'Review message', exact: true }).click();
    const smsPreview = smsPanel.getByRole('article', { name: 'Exact message review', exact: true });
    await smsPreview.getByText(/SMS encoding: GSM7; segments: 1/).waitFor();
    assert.ok((await smsPreview.locator('pre').textContent()).includes('Reply STOP to opt out.'));
    await smsPreview.getByLabel('Decision', { exact: true }).selectOption('SUBMIT');
    await smsPreview.getByLabel('Review reason', { exact: true }).fill('Submit the exact controlled SMS draft for separate human approval.');
    const submittedResponse = page.waitForResponse(r => r.url().endsWith('/decisions') && r.request().method() === 'POST');
    await smsPreview.getByRole('button', { name: 'Save message decision', exact: true }).click();
    assert.equal((await submittedResponse).status(), 200);
    const smsMessage = await fixtureDb.collection('salesmessages').findOne({ leadId: customer._id, channel: 'SMS' });
    assert.equal(smsMessage.status, 'PENDING_APPROVAL'); assert.equal(smsMessage.providerMessageId, undefined);
    assert.equal(await fixtureDb.collection('notifications').countDocuments({ type: 'SALES_OUTREACH' }), 0);
    const requestedAt = new Date(Date.now()+2*3600000).toISOString();
    await page.getByLabel('Requested next contact, ISO date with offset', { exact: true }).fill(requestedAt);
    const updateCustomer = page.waitForResponse(r => r.url().endsWith('/customers/'+customer._id) && r.request().method() === 'PATCH');
    await page.getByRole('button', { name: 'Save customer', exact: true }).click();
    assert.equal((await updateCustomer).status(), 200);
    const followPanel = page.getByRole('region', { name: 'Customer follow-ups', exact: true });
    await followPanel.getByText('Create a customer follow-up policy', { exact: true }).click();
    await followPanel.getByLabel('Policy name', { exact: true }).fill('Browser requested followup policy');
    await followPanel.getByLabel('Approved campaign', { exact: true }).selectOption(String(smsCampaign._id));
    await followPanel.getByLabel('Recorded trigger', { exact: true }).selectOption('CUSTOMER_REQUESTED');
    await followPanel.getByLabel('Draft preparation', { exact: true }).selectOption('HUMAN_TEMPLATE');
    await followPanel.getByLabel('Initial delay, hours', { exact: true }).fill('1');
    await followPanel.getByLabel('Expires after days', { exact: true }).fill('7');
    await followPanel.getByRole('group', { name: 'Step 1, distinct content', exact: true }).getByLabel('Message body', { exact: true }).fill('Your requested product briefing is available.');
    await followPanel.getByRole('group', { name: 'Step 2, distinct content', exact: true }).getByLabel('Message body', { exact: true }).fill('Would a guided inventory review help?');
    const createdPolicy = page.waitForResponse(r => r.url().endsWith('/followups/policies') && r.request().method() === 'POST');
    await followPanel.getByRole('button', { name: 'Create draft policy', exact: true }).click();
    assert.equal((await createdPolicy).status(), 201);
    await followPanel.getByText('Review exact policy content', { exact: true }).click();
    const policyReview = followPanel.getByRole('article').filter({ hasText: 'Browser requested followup policy' });
    await policyReview.getByLabel('Policy decision', { exact: true }).selectOption('ACTIVATE');
    await policyReview.getByLabel('Policy review reason', { exact: true }).fill('Reviewed this customer, exact distinct texts, cadence and fresh message review.');
    const activatePolicy = page.waitForResponse(r => r.url().includes('/followups/policies/') && r.url().endsWith('/decisions') && r.request().method() === 'POST');
    await policyReview.getByRole('button', { name: 'Record policy decision', exact: true }).click();
    assert.equal((await activatePolicy).status(), 200);
    await policyReview.getByLabel('Policy review reason', { exact: true }).waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('select[aria-label="Policy decision"]')].every(select => select.value === ''));
    assert.equal(await policyReview.getByLabel('Policy review reason', { exact: true }).inputValue(), '');
    const policyRecord = await fixtureDb.collection('salesfollowuppolicies').findOne({ name: 'Browser requested followup policy' }); assert.ok(policyRecord);
    await followPanel.getByText('Enroll an eligible follow-up', { exact: true }).click();
    await followPanel.getByLabel('Approved follow-up policy', { exact: true }).selectOption(String(policyRecord._id));
    await followPanel.getByLabel('Enrollment evidence', { exact: true }).fill('Customer requested a bounded sequence after this controlled product briefing.');
    const enrolled = page.waitForResponse(r => r.url().endsWith('/customers/'+customer._id+'/followups') && r.request().method() === 'POST');
    await followPanel.getByRole('button', { name: 'Enroll follow-up', exact: true }).click();
    const enrolledResponse = await enrolled;
    assert.equal(enrolledResponse.status(), 201, await enrolledResponse.text());
    await followPanel.getByText('Review sequence controls', { exact: true }).click();
    await followPanel.getByLabel('Sequence action', { exact: true }).selectOption('PAUSE');
    await followPanel.getByLabel('Review context', { exact: true }).fill('Pause this controlled sequence for an explicit review before any draft preparation.');
    const pauseSequence = page.waitForResponse(r => r.url().includes('/followups/') && r.url().endsWith('/controls') && r.request().method() === 'POST');
    await followPanel.getByRole('button', { name: 'Apply sequence control', exact: true }).click();
    assert.equal((await pauseSequence).status(), 200);
    await page.waitForFunction(() => [...document.querySelectorAll('select[aria-label="Sequence action"]')].every(select => select.value === ''));
    assert.equal(await followPanel.getByLabel('Review context', { exact: true }).inputValue(), '');
    assert.equal((await fixtureDb.collection('salesfollowups').findOne({ leadId: customer._id })).status, 'PAUSED');
    assert.equal(await fixtureDb.collection('salesmessages').countDocuments({ followUpId: { $exists: true } }), 0);
    assert.equal(await fixtureDb.collection('notifications').countDocuments({ type: 'SALES_OUTREACH' }), 0);
    for (const width of [390, 834]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(350);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'SMS and follow-up review fit ' + width);
      await page.screenshot({ path: temporaryRoot + `/pcc-sms-review-${width}.png`, fullPage: true });
      await followPanel.screenshot({ path: temporaryRoot + `/pcc-followup-review-${width}.png` });
    }
  } finally { await fixtureDb.close(); }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(origin + "/sales-demo");
  await page
    .getByLabel("Prospect / company name")
    .fill("Acacia Discovery Portfolio");
  await page.getByRole("button", { name: "Prepare demo", exact: true }).click();
  await page
    .getByRole("heading", { name: "Acacia Discovery Portfolio", exact: true })
    .waitFor();
  async function action(name) {
    const kinds = { 'Simulate payment': 'SIMULATE_PAYMENT', 'Simulate tenant reporting a leak': 'REPORT_LEAK', 'Triage request': 'TRIAGE', 'Assign caretaker / contractor': 'ASSIGN', 'Submit simulated quotation': 'QUOTE', 'Approve maintenance': 'APPROVE_MAINTENANCE', 'Start work': 'START_WORK', 'Complete repair': 'COMPLETE_REPAIR', 'After evidence': 'READ_EVIDENCE', 'Simulate 02:14 AM security event': 'SIMULATE_SECURITY', 'Retrieve incident evidence': 'READ_EVIDENCE', 'Investigate incident': 'INVESTIGATE_INCIDENT', 'Escalate response': 'ESCALATE_INCIDENT', 'Resolve incident': 'RESOLVE_INCIDENT' };
    assert.ok(kinds[name], 'Browser action must identify its actual command');
    const done = page.waitForResponse(
      (r) => r.url().includes('/sales/demos/') && r.url().endsWith('/commands') && r.request().method() === 'POST' && r.request().postDataJSON()?.kind === kinds[name],
    );
    await page.getByRole("button", { name, exact: true }).click();
    const response = await done;
    assert.equal(response.status(), 200, await response.text());
    return (await response.json()).data;
  }
  await page.getByRole("button", { name: /Outstanding/ }).click();
  await page
    .getByRole("button", { name: "Investigate A01", exact: true })
    .click();
  await page.getByRole("region", { name: "Tenancy investigation" }).waitFor();
  await assertDomainStatus(page, "OVERDUE", "sales", "blocked");
  const paid = await action("Simulate payment");
  await assertDomainStatus(page, "PAID", "sales", "completed");
  assert.equal(paid.summary.outstandingMinor, 46400000);
  assert.equal(paid.summary.overdueTenants, 16);
  await page
    .getByRole("button", { name: /Outstanding/ })
    .filter({ hasText: "464,000" })
    .waitFor();
  await page.getByLabel("Investigate a problem").selectOption("MAINTENANCE");
  await action("Simulate tenant reporting a leak");
  for (const [name, status, semantic] of [
    ["Triage request", "TRIAGED", "processing"],
    ["Assign caretaker / contractor", "ASSIGNED", "processing"],
    ["Submit simulated quotation", "APPROVAL_REQUIRED", "review"],
    ["Approve maintenance", "APPROVED", "success"],
    ["Start work", "IN_PROGRESS", "processing"],
    ["Complete repair", "COMPLETED", "completed"],
  ]) {
    await action(name);
    await assertDomainStatus(page, status, "maintenance", semantic);
    const current = page
      .getByRole("list", { name: "Repair progress" })
      .locator('[aria-current="step"][data-semantic="' + semantic + '"]');
    await current.waitFor();
    assert.ok(
      (await current.textContent()).includes(status.replaceAll("_", " ")),
      "The current pipeline stage follows the saved repair state",
    );
  }
  await page.getByText("COMPLETED", { exact: true }).first().waitFor();
  await action("After evidence");
  await page.getByRole("heading", { name: "Evidence retained" }).waitFor();
  // Critical view: genuine keyboard focus, named controls, labels and no viewport spill.
  const sizes = [
    { width: 1440, height: 1000 },
    { width: 834, height: 1112 },
    { width: 390, height: 844 },
  ];
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => {
      document.documentElement.classList.remove("light", "dark");
      document.documentElement.classList.add(t);
    }, theme);
    for (const size of sizes) {
      await page.setViewportSize(size);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({
        path: temporaryRoot + `/pcc-sales-${theme}-${size.width}.png`,
        fullPage: true,
      });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth + 1,
        ),
        "Sales cockpit must fit viewport " +
          JSON.stringify(
            await page.evaluate(() => ({
              width: innerWidth,
              scroll: document.documentElement.scrollWidth,
              nodes: [...document.querySelectorAll("main *")]
                .filter((e) => e.getBoundingClientRect().right > innerWidth + 1)
                .slice(0, 12)
                .map((e) => ({
                  tag: e.tagName,
                  cls: e.className,
                  width: e.getBoundingClientRect().width,
                  text: e.textContent.slice(0, 80),
                })),
            })),
          ),
      );
      await page.screenshot({
        path: temporaryRoot + `/pcc-sales-${theme}-${size.width}.png`,
        fullPage: true,
      });
      await assertStatusSurface(page);
      const unnamed = await page
        .locator("main button:visible")
        .evaluateAll(
          (elements) =>
            elements.filter(
              (e) => !e.textContent.trim() && !e.getAttribute("aria-label"),
            ).length,
        );
      assert.equal(unnamed, 0, "Critical controls require accessible names");
    }
  }
  await page.setViewportSize(sizes[0]);
  await page.getByRole("button", { name: "Reset demo", exact: true }).focus();
  assert.equal(
    await page
      .getByRole("button", { name: "Reset demo", exact: true })
      .evaluate((e) => e === document.activeElement),
    true,
  );
  await page.keyboard.press("Enter");
  await page
    .getByText("Demo restored to its deterministic starting state.", {
      exact: true,
    })
    .waitFor();
  await page
    .getByRole("button", { name: /Outstanding/ })
    .filter({ hasText: "500,000" })
    .waitFor();
  await page
    .getByRole("button", { name: "Investigate A01", exact: true })
    .click();
  await action("Simulate payment");
  await page
    .getByRole("button", { name: "Start guided pilot", exact: true })
    .click();
  await page
    .getByLabel("Verified owner account email")
    .fill("pilot-browser@example.test");
  await page
    .getByRole("button", {
      name: "Prepare guided pilot workspace",
      exact: true,
    })
    .click();
  await page
    .getByRole("link", { name: "Open prepared pilot workspace" })
    .click();
  await page.waitForURL(
    (url) =>
      url.pathname === "/pilot" && url.searchParams.has("organizationId"),
  );
  await page
    .getByRole("heading", { name: "Acacia Discovery Portfolio", exact: true })
    .waitFor();
  const pilotUrl = page.url();
  const pilotOrg = new URL(pilotUrl).searchParams.get("organizationId");
  assert.ok(
    pilotOrg,
    "The prepared pilot must identify its private organization",
  );
  const csv =
    "propertyName,propertyCode,address,city,propertyType,buildingName,buildingCode,floorName,floorLevel,unitCode,unitType,monthlyRentMinor,depositMinor,openingBalanceMinor,tenantFirstName,tenantLastName,tenantPhone,tenancyStart,tenancyEnd\nAcacia Court,ACACIA,Kilimani,Nairobi,APARTMENT,Block A,A,Ground Floor,0,A01,TWO_BEDROOM,2500000,2500000,1200000,Amina,Wambui,+254711009776,2026-01-01,\n";
  await page.getByLabel("Upload portfolio CSV").setInputFiles({
    name: "portfolio.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await page
    .getByRole("button", { name: "Validate and preview", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm and import 1 units", exact: true })
    .click();
  await page.getByText("71% ready", { exact: true }).waitFor();
  await page
    .getByText("Investigate your largest outstanding balance", { exact: true })
    .waitFor();
  for (const size of sizes) {
    await page.setViewportSize(size);
    await page.evaluate(() => window.scrollTo(0, 0));
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
      "Pilot must fit viewport",
    );
  }
  await page.setViewportSize(sizes[0]);
  await page.goto(origin + "/sales-demo");
  await page
    .getByLabel("Prospect / company name")
    .fill("Nyota Executive Residences");
  await page
    .getByLabel("Primary pain", { exact: true })
    .selectOption("SECURITY");
  await page.getByRole("button", { name: "Prepare demo", exact: true }).click();
  await page
    .getByRole("heading", { name: "Nyota Executive Residences", exact: true })
    .waitFor();
  await page.getByRole("button", { name: /Outstanding/ }).click();
  await page
    .getByRole("button", { name: "Investigate A01", exact: true })
    .click();
  await action("Simulate payment");
  await page.getByLabel("Investigate a problem").selectOption("SECURITY");
  await action("Simulate 02:14 AM security event");
  await action("Retrieve incident evidence");
  await assertDomainStatus(page, "OPEN", "incident", "attention");
  await action("Investigate incident");
  await assertDomainStatus(page, "INVESTIGATING", "incident", "processing");
  await action("Escalate response");
  await assertDomainStatus(page, "ESCALATED", "incident", "blocked");
  await action("Resolve incident");
  await assertDomainStatus(page, "RESOLVED", "incident", "completed");
  await page
    .getByRole("button", { name: "Start guided pilot", exact: true })
    .click();
  await page.getByLabel("Verified owner account email").waitFor();
  await page.goto(origin + "/sales-intelligence");
  await page
    .getByRole("heading", { name: "Which value moments create customers?" })
    .waitFor();
  await page
    .locator("main")
    .getByText("Acacia Discovery Portfolio", { exact: true })
    .waitFor();
  // A separate owner session proves readiness from actual private pilot activity.
  const ownerContext = await pacedContext({ viewport: sizes[0] });
  const ownerPage = await ownerContext.newPage();
  ownerPage.on("pageerror", (error) => errors.push(error.message));
  await ownerPage.goto(origin + "/login");
  await ownerPage
    .getByRole("tab", { name: "Email + Password", exact: true })
    .click();
  await ownerPage
    .getByLabel("Email", { exact: true })
    .fill("pilot-browser@example.test");
  await ownerPage.getByLabel("Password", { exact: true }).fill(password);
  deliveredCodes.delete("EMAIL");
  const ownerLogin = ownerPage.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/auth/login") &&
      response.request().method() === "POST",
  );
  await ownerPage
    .getByRole("button", { name: "Continue", exact: true })
    .click();
  let ownerResponse = await ownerLogin;
  for (let attempt = 0; ownerResponse.status() === 429 && attempt < 3; attempt++) {
    // The public and authentication limiters have independent windows. Honor
    // each Retry-After instead of assuming that one cooldown clears both.
    const retryAfter = Number(ownerResponse.headers()['retry-after']);
    assert.ok(Number.isFinite(retryAfter) && retryAfter > 0 && retryAfter <= 60, 'A bounded authentication cooldown must be provided');
    await new Promise(resolve => setTimeout(resolve, (retryAfter + 1) * 1000));
    await ownerPage.getByLabel('Password', { exact: true }).fill(password);
    const retry = ownerPage.waitForResponse(r => r.url().endsWith('/api/v1/auth/login') && r.request().method() === 'POST');
    await ownerPage.getByRole('button', { name: 'Continue', exact: true }).click();
    ownerResponse = await retry;
  }
  assert.equal(ownerResponse.status(), 200, await ownerResponse.text());
  const ownerChallenge = (await ownerResponse.json()).data;
  assert.equal(
    ownerChallenge.accountOtpRequired,
    true,
    "Password alone must not grant landlord access",
  );
  assert.equal(ownerChallenge.challenge.developmentCode, undefined, "No OTP is exposed in the API response");
  await ownerPage
    .getByLabel("Verification code", { exact: true })
    .fill(await deliveredCode("EMAIL"));
  const ownerVerified = ownerPage.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/auth/account-otp/verify") &&
      response.request().method() === "POST",
  );
  await ownerPage
    .getByRole("button", { name: "Verify and sign in", exact: true })
    .click();
  const verifiedResponse = await ownerVerified;
  assert.equal(verifiedResponse.status(), 200);
  const ownerSession = (await verifiedResponse.json()).data;
  assert.ok(
    ownerSession.accessToken && ownerSession.user._id,
    "Owner must finish the normal password and phone proof",
  );
  await ownerPage.waitForURL((url) => url.pathname !== "/login");
  await ownerPage.goto(pilotUrl);
  await ownerPage.getByText("71% ready", { exact: true }).waitFor();
  const reviewed = ownerPage.waitForResponse(
    (response) =>
      response.url().includes("/pilot/insight") &&
      response.request().method() === "POST",
  );
  await ownerPage
    .getByRole("button", { name: "Investigate this exposure", exact: true })
    .click();
  assert.equal((await reviewed).status(), 200);
  await ownerPage.waitForURL((url) => url.pathname !== "/pilot");
  await ownerPage.goto(pilotUrl);
  await ownerPage
    .getByLabel("Staff email", { exact: true })
    .fill("caretaker-browser@example.test");
  await ownerPage
    .getByRole("button", { name: "Prepare staff invitation", exact: true })
    .click();
  await ownerPage.getByText("86% ready", { exact: true }).waitFor();
  const apiBase = "http://127.0.0.1:" + apiPort + "/api/v1";
  const ownerHeaders = { Authorization: "Bearer " + ownerSession.accessToken };
  async function ownerCall(method, path, data) {
    const response = await ownerContext.request.fetch(apiBase + path, {
      method,
      headers: ownerHeaders,
      ...(data ? { data } : {}),
    });
    assert.ok(
      response.ok(),
      `Owner workflow failed: ${method} ${path} (${response.status()})`,
    );
    return (await response.json()).data;
  }
  const units = await ownerCall("GET", `/organizations/${pilotOrg}/units`);
  assert.equal(units.length, 1);
  const repair = await ownerCall(
    "POST",
    `/organizations/${pilotOrg}/maintenance`,
    {
      unitId: units[0]._id,
      title: "Kitchen pipe repair",
      description: "Actual isolated pilot request",
      category: "PLUMBING",
      priority: "HIGH",
    },
  );
  for (const [transition, body] of [
    ["triage", {}],
    ["assign", { assignedToUserId: ownerSession.user._id }],
    ["quote", { quoteAmount: 18000 }],
    ["approve", {}],
    ["progress", { status: "IN_PROGRESS" }],
    ["progress", { status: "COMPLETED", actualAmount: 18000 }],
  ])
    await ownerCall("POST", `/maintenance/${repair._id}/${transition}`, body);
  await ownerPage
    .getByRole("button", { name: "Refresh progress", exact: true })
    .click();
  await ownerPage.getByText("100% ready", { exact: true }).waitFor();
  await ownerPage
    .getByText(
      "Activation milestone reached: your operation is configured and a core workflow is completed.",
      { exact: true },
    )
    .waitFor();
  const progress = await ownerCall(
    "GET",
    `/sales/organizations/${pilotOrg}/pilot`,
  );
  assert.equal(progress.readiness.complete, true);
  assert.equal(progress.value.completedRepairs, 1);
  assert.equal(progress.value.approvalsCompleted, 1);
  assert.equal(progress.value.meaningfulInsights, 2);
  assert.notEqual(
    progress.commercialState,
    "ACTIVE",
    "Readiness must never bypass signed and paid activation",
  );
  await ownerPage
    .getByRole("link", { name: "Review agreement and activation", exact: true })
    .click();
  await ownerPage.waitForURL((url) => url.pathname === "/onboarding");
  await ownerPage
    .getByRole("heading", { name: "Activate your Command Center", exact: true })
    .waitFor();
  await ownerPage
    .getByText("Your prepared property records stay in this workspace.", {
      exact: false,
    })
    .waitFor();
  await ownerContext.close();
  assert.equal(errors.length, 0, errors.join("\n"));
  assert.equal(forbiddenSalesSends, 0, 'Controlled browser drafts must never invoke a sales delivery adapter');
  console.log(
    JSON.stringify({
      status: "PASSED",
      journeys: [
        'separate reviewer step-up, balanced synthetic assignment, preview dismissal, confirmations and terminal stop at 390px',
        'fixed-sample experiment proposal and independent review boundary',
        'verified revenue review: queued Job, retained source drill-down, exact-evidence internal approval and no outbound',
        'revenue target creation, exact stretch amounts, audited revision and unavailable historical MRR',
        "Control state transitions",
        "Fort Knox security and evidence",
        "guided pilot validation, import and owner activation milestone",
        "existing commercial activation handoff without paid-access bypass",
        "sales conversion intelligence", "customer creation, qualification, notes and meeting outcomes", "unavailable calendar with actual server guard and no invented availability", "campaign approval and consented first-party invitations", "controlled sourced-prospect review and CRM import", "unavailable email readiness and explicit public opt-out confirmation", "controlled SMS consent and exact draft review without dispatch", "follow-up policy review, enrollment, pause and safe decision-form reset without dispatch",
      ],
      viewports: sizes,
      themes: ["light", "dark"],
      keyboard: true,
      consoleErrors: errors.length,
    }),
  );
} catch (error) {
  if (page) {
    await mkdir(frontend + "/test-results", { recursive: true });
    await page
      .screenshot({
        path: frontend + "/test-results/sales-workflow-failure.png",
        fullPage: true,
      })
      .catch(() => {});
    console.error(
      "Workflow page:",
      page.url(),
      "Runtime errors:",
      runtimeErrors,
    );
  }
  if (browser) {
    for (const [index, tab] of browser
      .contexts()
      .flatMap((c) => c.pages())
      .entries()) {
      console.error(
        "Open tab:",
        index,
        tab.url(),
        await tab.title().catch(() => "Unavailable"),
      );
      await tab
        .screenshot({
          path: frontend + "/test-results/sales-failure-tab-" + index + ".png",
          fullPage: true,
        })
        .catch(() => {});
    }
  }
  if (webState) console.error("Frontend startup:", webState.log().slice(-3000));
  throw error;
} finally {
  await browser?.close();
  for (const child of children) child.kill("SIGTERM");
  await Promise.all(
    children.map((child) =>
      child.exitCode !== null
        ? Promise.resolve()
        : new Promise((resolve) => {
            child.once("exit", resolve);
            setTimeout(() => {
              child.kill("SIGKILL");
              resolve();
            }, 5000);
          }),
    ),
  );
  await mongo?.stop();
}
