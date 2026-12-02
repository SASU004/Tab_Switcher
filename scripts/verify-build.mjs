import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = join(rootDir, 'dist');

const failures = [];
const checks = [];

function check(label, condition, detail) {
  if (condition) {
    checks.push(label);
    return true;
  }

  failures.push(detail ? `${label}: ${detail}` : label);
  return false;
}

function read(file) {
  return readFileSync(join(distDir, file), 'utf8');
}

function assertClassicScript(file) {
  const source = read(file);

  try {
    new vm.Script(source, { filename: file });
    check(`${file} parses as a classic script`, true);
  } catch (error) {
    check(`${file} parses as a classic script`, false, error.message);
  }

  check(`${file} has no static import`, !/\bimport\s+[^(]/.test(source));
  check(`${file} has no static export`, !/\bexport\s+(default|const|let|var|function|class|\{|\*)/.test(source));
  check(`${file} has no dynamic import()`, !/\bimport\s*\(/.test(source));
  check(`${file} has no require() call`, !/\brequire\s*\(/.test(source));

  return source;
}

if (!existsSync(distDir)) {
  console.error('dist/ does not exist. Run `npm run build` first.');
  process.exit(1);
}

for (const file of ['manifest.json', 'serviceWorker.js', 'contentScript.js', 'options.html']) {
  check(`dist/${file} exists`, existsSync(join(distDir, file)));
}

if (existsSync(join(distDir, 'src'))) {
  check('dist/src is not left behind', false);
}

if (failures.length === 0) {
  const manifest = JSON.parse(read('manifest.json'));

  check('manifest_version is 3', manifest.manifest_version === 3);
  check(
    'permissions are exactly tabs, storage, scripting, activeTab',
    JSON.stringify([...manifest.permissions].sort()) ===
      JSON.stringify(['activeTab', 'scripting', 'storage', 'tabs']),
    JSON.stringify(manifest.permissions),
  );
  check('no host permissions are requested', manifest.host_permissions === undefined);
  check(
    'incognito is not_allowed',
    manifest.incognito === 'not_allowed',
    JSON.stringify(manifest.incognito),
  );
  check(
    'minimum_chrome_version is 112 or newer',
    typeof manifest.minimum_chrome_version === 'string' &&
      Number.parseInt(manifest.minimum_chrome_version, 10) >= 112,
    JSON.stringify(manifest.minimum_chrome_version),
  );
  check(
    'service worker is classic serviceWorker.js',
    manifest.background?.service_worker === 'serviceWorker.js' && manifest.background?.type === undefined,
  );
  check('options page is options.html', manifest.options_ui?.page === 'options.html');
  check('action has no popup', manifest.action !== undefined && manifest.action.default_popup === undefined);
  check('open-switcher command is declared', manifest.commands?.['open-switcher'] !== undefined);
  check(
    'open-switcher default shortcut is Alt+Q',
    manifest.commands?.['open-switcher']?.suggested_key?.default === 'Alt+Q',
    JSON.stringify(manifest.commands?.['open-switcher']?.suggested_key),
  );
  check(
    'no static content_scripts are declared',
    manifest.content_scripts === undefined,
  );

  const optionsHtml = read('options.html');
  const assetRefs = [...optionsHtml.matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
  for (const assetRef of assetRefs) {
    if (assetRef.startsWith('/assets/')) {
      check(
        `options.html asset ${assetRef} exists`,
        existsSync(join(distDir, assetRef.slice(1))),
      );
    }
  }

  const optionsScriptRef = assetRefs.find((assetRef) => assetRef.endsWith('.js'));
  if (optionsScriptRef) {
    const optionsSource = read(optionsScriptRef.slice(1));
    check(
      'options bundle registers all five themes',
      ['aero-glass', 'windows-fluent', 'macos-frost', 'midnight', 'minimal'].every((theme) =>
        optionsSource.includes(theme),
      ),
    );
    check(
      'options bundle applies theme CSS variables',
      optionsSource.includes('--theme-selection-bg') &&
        optionsSource.includes('--theme-blur') &&
        optionsSource.includes('selectedThemeName'),
    );
  }

  const serviceWorkerSource = assertClassicScript('serviceWorker.js');
  const contentScriptSource = assertClassicScript('contentScript.js');

  for (const [file, source] of [
    ['serviceWorker.js', serviceWorkerSource],
    ['contentScript.js', contentScriptSource],
  ]) {
    check(`${file} has no eval()`, !/\beval\s*\(/.test(source));
    check(`${file} has no new Function()`, !/\bnew\s+Function\s*\(/.test(source));
    check(`${file} has no source map reference`, !/sourceMappingURL/.test(source));
  }

  check(
    'contentScript.js mounts a Shadow DOM host',
    contentScriptSource.includes('attachShadow') && contentScriptSource.includes('tab-switcher-overlay-host'),
  );
  check(
    'contentScript.js embeds the Tailwind stylesheet',
    contentScriptSource.includes('box-sizing:border-box') || contentScriptSource.includes('box-sizing: border-box'),
  );
  check(
    'inlined stylesheet scopes theme tokens to :host for Shadow DOM',
    contentScriptSource.includes(':host') && contentScriptSource.includes('var(--background)'),
  );
  check(
    'inlined stylesheet includes the placeholder utilities',
    contentScriptSource.includes('.pointer-events-auto') && contentScriptSource.includes('.rounded-lg'),
  );

  check(
    'serviceWorker.js registers the action click handler',
    serviceWorkerSource.includes('onClicked'),
  );
  check(
    'serviceWorker.js registers tab/window lifecycle tracking',
    serviceWorkerSource.includes('onActivated') && serviceWorkerSource.includes('onFocusChanged'),
  );
  check(
    'serviceWorker.js persists MRU order and reconstructs on startup',
    serviceWorkerSource.includes('mruOrder') && serviceWorkerSource.includes('onStartup'),
  );
  check(
    'serviceWorker.js attempts thumbnail capture on command',
    serviceWorkerSource.includes('captureVisibleTab'),
  );
  check(
    'serviceWorker.js keeps the thumbnail cache session-scoped',
    serviceWorkerSource.includes('thumbnail:') && serviceWorkerSource.includes('onUpdated'),
  );

  const distFiles = readdirSync(distDir, { recursive: true }).filter(
    (file) => typeof file === 'string' && statSync(join(distDir, file)).isFile(),
  );
  console.log(`dist files: ${distFiles.sort().join(', ')}`);
}

console.log(`\n${checks.length} checks passed.`);

if (failures.length > 0) {
  console.error('\nBuild verification failed:');
  for (const failure of failures) {
    console.error(` - ${failure}`);
  }
  process.exit(1);
}

console.log('Build verification passed.');
