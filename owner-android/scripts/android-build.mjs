import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const mode = process.argv[2] === 'release' ? 'release' : 'debug';
const rootDir = resolve(import.meta.dirname, '..');

const env = { ...process.env, CORDOVA_BUILD: '1' };

// Ensure JDK 17 is used on machines whose default JAVA_HOME points to JDK 11
function resolveJdk17() {
  const candidates = [
    env.JAVA_HOME,
    'C:\\Program Files\\Microsoft\\jdk-17.0.18.8-hotspot',
    'C:\\Program Files\\Eclipse Adoptium\\jdk-17.0.17.10-hotspot',
    'C:\\Program Files\\Android\\Android Studio\\jbr',
  ].filter(Boolean);

  for (const dir of candidates) {
    if (!existsSync(dir)) continue;
    const isOldJdk11 = /jdk-11/i.test(dir);
    if (!isOldJdk11) return dir;
  }
  return env.JAVA_HOME;
}

const jdkPath = resolveJdk17();
if (jdkPath) {
  env.JAVA_HOME = jdkPath;
  const binDir = join(jdkPath, 'bin');
  env.PATH = `${binDir}${process.platform === 'win32' ? ';' : ':'}${env.PATH || ''}`;
}

if (!env.ANDROID_HOME && env.ANDROID_SDK_ROOT && existsSync(env.ANDROID_SDK_ROOT)) {
  env.ANDROID_HOME = env.ANDROID_SDK_ROOT;
}
if (!env.ANDROID_HOME && process.platform === 'win32') {
  const defaultSdk = join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');
  if (existsSync(defaultSdk)) {
    env.ANDROID_HOME = defaultSdk;
    env.ANDROID_SDK_ROOT = defaultSdk;
  }
}

function run(command, args) {
  const res = spawnSync(command, args, {
    cwd: rootDir,
    env,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

console.log(`[owner-android] Building web bundle for Cordova (${mode})...`);
run('npm', ['run', 'build']);

if (!existsSync(join(rootDir, 'platforms', 'android'))) {
  console.error('[owner-android] Android platform not added yet. Run: cordova platform add android');
  process.exit(1);
}

if (mode === 'release') {
  const buildConfigPath = join(rootDir, 'build.json');
  if (!existsSync(buildConfigPath)) {
    console.error('[owner-android] Missing owner-android/build.json. Copy build.json.example and fill in keystore details.');
    process.exit(1);
  }

  console.log('[owner-android] Building signed release APK...');
  run('cordova', ['build', 'android', '--release', '--', '--packageType=apk', '--buildConfig=build.json']);

  const apkCandidates = [
    join(rootDir, 'platforms', 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'),
    join(rootDir, 'platforms', 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release-signed.apk'),
  ];
  const sourceApk = apkCandidates.find((p) => existsSync(p));
  if (!sourceApk) {
    console.error('[owner-android] Release APK build finished, but app-release.apk was not found.');
    process.exit(1);
  }

  const outDir = join(rootDir, 'dist-apk');
  mkdirSync(outDir, { recursive: true });
  const targetApk = join(outDir, 'owner-loyalty-signed.apk');
  copyFileSync(sourceApk, targetApk);
  console.log(`[owner-android] Signed APK ready at: ${targetApk}`);
} else {
  console.log('[owner-android] Building debug APK...');
  run('cordova', ['build', 'android', '--debug', '--', '--packageType=apk']);
}
