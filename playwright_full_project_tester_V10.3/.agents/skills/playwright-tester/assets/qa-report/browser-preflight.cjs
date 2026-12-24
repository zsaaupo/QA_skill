const { execFileSync } = require('node:child_process');
const { mkdirSync } = require('node:fs');
const { dirname, resolve } = require('node:path');
const { parseArgs } = require('node:util');

const engines = new Set(['chromium', 'firefox', 'webkit']);
const branded = /^(?:chrome|msedge)(?:-beta|-dev|-canary)?$/;
const missingBrowser = /Executable (?:doesn't|does not) exist at|Chromium distribution '[^']+' is not found/i;
const probePage = 'data:text/html,<title>QA browser ready</title>';

function launchSettings(project) {
  const use = project.use || {};
  const browserName = use.browserName;
  const launchOptions = use.launchOptions || {};
  if (!project.name || !engines.has(browserName)) {
    throw new Error('Each browser plan entry needs a name and a supported Playwright engine.');
  }
  return {
    browserName,
    options: {
      ...launchOptions,
      channel: use.channel ?? launchOptions.channel,
      headless: use.headless ?? launchOptions.headless ?? true,
      timeout: 15_000,
    },
  };
}

function installCommand(project, { browserName, options }) {
  if (project.installCommand) {
    const command = project.installCommand;
    if (!Array.isArray(command) || !command.length || command.some(arg => typeof arg !== 'string' || !arg)) {
      throw new Error('installCommand must be an executable and argument array.');
    }
    return command;
  }
  if (options.executablePath) return null;
  const target = options.channel || browserName;
  if (!engines.has(target) && !(project.installSystem === true && branded.test(target))) return null;
  const cli = resolve(dirname(require.resolve('playwright/package.json')), 'cli.js');
  return [process.execPath, cli, 'install', target];
}

async function probe(playwright, { browserName, options }) {
  const browser = await playwright[browserName].launch(options);
  try {
    const page = await browser.newPage();
    await page.goto(probePage, { timeout: 8_000 });
    if (await page.title() !== 'QA browser ready') throw new Error('Browser did not render the preflight page.');
    return browser.version();
  } finally {
    await browser.close();
  }
}

async function check(playwright, project, installMissing) {
  const settings = launchSettings(project);
  let version;
  try {
    version = await probe(playwright, settings);
  } catch (error) {
    if (!missingBrowser.test(error.message)) throw error;
    if (!installMissing) throw new Error('Browser missing. Browser installation is disabled.\n' + error.message);
    const command = installCommand(project, settings);
    if (!command) throw new Error('Browser missing. Configure an authorized installer or select the installed executable.\n' + error.message);
    const [file, ...args] = command;
    console.log('[QA browser] Installing ' + project.name);
    execFileSync(file === 'node' ? process.execPath : file, args, { stdio: 'inherit', timeout: 600_000, windowsHide: true });
    version = await probe(playwright, settings);
  }
  console.log('[QA browser] ' + project.name + ' ' + version + ' launched (' + (settings.options.headless ? 'headless' : 'headed') + ').');
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { 'install-missing': { type: 'boolean' } },
  });
  if (positionals.length !== 1) throw new Error('Usage: node qa/report/browser-preflight.cjs <browser-plan.cjs> [--install-missing]');
  const projects = require(resolve(positionals[0]));
  if (!Array.isArray(projects) || !projects.length) throw new Error('Select at least one browser in the QA browser plan.');

  if (process.platform === 'win32') {
    const temp = resolve('.qa/browser-tmp');
    mkdirSync(temp, { recursive: true });
    Object.assign(process.env, { TEMP: temp, TMP: temp, TMPDIR: temp });
  }
  const playwright = require('playwright');
  for (const project of projects) {
    try {
      await check(playwright, project, values['install-missing']);
    } catch (error) {
      console.error('[QA browser] ' + project.name + ': ' + error.message);
      process.exitCode = 1;
    }
  }
}

main().catch(error => {
  console.error('[QA browser] ' + error.message);
  process.exitCode = 1;
});
