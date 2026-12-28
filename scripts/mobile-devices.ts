import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync, closeSync, copyFileSync, existsSync, mkdirSync, openSync,
  readFileSync, readdirSync, writeFileSync,
} from 'node:fs'
import { arch, homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const bundle = 'dev.forma.mobile.sera'
export const fixture = join(import.meta.dirname, '../evaluation/mobile')
const execute = (cmd: string, args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) =>
  execFileSync(cmd, args, { timeout: 150000, encoding: 'utf8', ...options }).trim()
const digest = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex')
export type Run = { work: string; dir: string; run: string }

export async function ios({ work, dir, run }: Run) {
  const udid = process.env.FORMA_IOS_UDID?.trim().toUpperCase()
  assert(udid && /^[A-F0-9]{8}-(?:[A-F0-9]{4}-){3}[A-F0-9]{12}$/.test(udid),
    'Set FORMA_IOS_UDID to the UDID of an available iPhone simulator')
  const app = join(dir, 'Sera.app')
  mkdirSync(app)
  copyFileSync(join(fixture, 'ios/Info.plist'), join(app, 'Info.plist'))
  execute('xcrun', [
    '--sdk', 'iphonesimulator', 'swiftc', '-module-cache-path', join(work, 'build/swiftcache'),
    '-parse-as-library', '-target', (arch() === 'arm64' ? 'arm64' : 'x86_64') + '-apple-ios17.0-simulator',
    join(fixture, 'ios/Sera.swift'), '-o', join(app, 'Sera'),
  ])
  execute('codesign', ['--sign', '-', '--force', app])
  const build = 'ios-' + digest(join(app, 'Sera'))
  const sim = (...args: string[]) => execute('xcrun', ['simctl', ...args])
  const line = sim('list', 'devices', 'available').split('\n').find(row => row.includes('(' + udid + ')'))
  assert(line && line.trimStart().startsWith('iPhone '), 'Configured iPhone simulator unavailable')
  const device = line.slice(0, line.indexOf('(' + udid + ')')).trim()
  if (line.includes('(Shutdown)')) sim('boot', udid)
  else assert(/\((Booted|Booting)\)/.test(line), 'Shared simulator is unavailable')
  sim('bootstatus', udid)
  sim('install', udid, app)
  execute('xcrun', ['simctl', 'launch', '--terminate-running-process', udid, bundle], {
    env: { ...process.env, SIMCTL_CHILD_FORMA_RUN: run },
  })
  const files = join(sim('get_app_container', udid, bundle, 'data'), 'Documents')
  const path = join(files, run)
  for (let i = 0; i < 100 && !existsSync(path + '.json'); i++) await sleep(250)
  assert(existsSync(path + '.json'), 'iOS fixture did not finish within 25 seconds')
  copyFileSync(path + '.json', join(dir, 'native.json'))
  copyFileSync(path + '.png', join(dir, 'conflict.png'))
  return { build, device: device + ' Simulator' }
}

async function getEmulator(work: string, avd: string) {
  // Never guess a port or use a connected physical phone.
  const list = () => execute('adb', ['devices']).split('\n')
    .map(line => /^(emulator-\d+)\s+(\S+)/.exec(line)).filter(row => row !== null)
  const name = (serial: string) => execute('adb', ['-s', serial, 'emu', 'avd', 'name']).split(/\r?\n/)[0]
  if (!list().length) {
    assert(execute('emulator', ['-list-avds']).split(/\r?\n/).includes(avd), 'Required shared AVD missing')
    const active = execute('ps', ['-axo', 'command=']).split('\n').some(line =>
      /(?:qemu-system|emulator).*?-avd\s+(\S+)/.exec(line)?.[1] === avd)
    if (!active) {
      const fd = openSync(join(work, 'emulator.log'), 'a', 0o600)
      const emulator = spawn('emulator', ['-avd', avd, '-no-snapshot'], {
        detached: true, stdio: ['ignore', fd, fd],
      })
      emulator.unref()
      closeSync(fd)
    }
  }
  for (let attempt = 0; attempt < 120; attempt++) {
    for (const entry of list()) {
      const [, serial, status] = entry
      if (status !== 'device' || name(serial) !== avd) continue
      if (execute('adb', ['-s', serial, 'shell', 'getprop', 'sys.boot_completed']) === '1') return serial
    }
    await sleep(1000)
  }
  throw Error('Shared ' + avd + ' is unavailable or still offline')
}

function apk({ work, dir }: Run) {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || join(homedir(), 'Library/Android/sdk')
  const tools = join(sdk, 'build-tools/36.0.0')
  const platform = join(sdk, 'platforms/android-36/android.jar')
  const unsigned = join(dir, 'unsigned.apk')
  const aligned = join(dir, 'aligned.apk')
  const output = join(dir, 'Sera.apk')
  const classes = join(dir, 'classes')
  mkdirSync(classes)
  execute(join(tools, 'aapt2'), ['link', '--manifest', join(fixture, 'android/AndroidManifest.xml'), '-I', platform, '-o', unsigned])
  execute('javac', ['--release', '11', '-encoding', 'UTF-8', '-classpath', platform, '-d', classes,
    join(fixture, 'android/Sera.java'), join(fixture, 'android/Proof.java')])
  const compiled = join(classes, 'dev/forma/mobile/sera')
  execute(join(tools, 'd8'), ['--lib', platform, '--min-api', '34', '--output', dir,
    ...readdirSync(compiled).filter(name => name.endsWith('.class')).map(name => join(compiled, name))])
  execute('zip', ['-q', unsigned, 'classes.dex'], { cwd: dir })
  execute(join(tools, 'zipalign'), ['-f', '4', unsigned, aligned])
  // A disposable test identity for this work directory only. Never use release credentials.
  const key = join(work, 'sera-fixture-debug.p12')
  const credentials = { ...process.env, FORMA_FIXTURE_PASSWORD: 'sample-only' }
  if (!existsSync(key)) {
    execute('keytool', ['-genkeypair', '-keystore', key, '-storetype', 'PKCS12', '-storepass:env', 'FORMA_FIXTURE_PASSWORD',
      '-alias', 'sera', '-keyalg', 'RSA', '-validity', '3650', '-dname', 'CN=Forma Fixture'], { env: credentials })
    chmodSync(key, 0o600)
  }
  execute(join(tools, 'apksigner'), ['sign', '--ks', key, '--ks-pass', 'env:FORMA_FIXTURE_PASSWORD',
    '--out', output, aligned], { env: credentials })
  return output
}

export async function android(input: Run) {
  const avd = process.env.FORMA_ANDROID_AVD?.trim()
  assert(avd && /^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/.test(avd), 'Set FORMA_ANDROID_AVD to the name of an existing API 36 AVD')
  const output = apk(input)
  const serial = await getEmulator(input.work, avd)
  const adb = (...args: string[]) => execute('adb', ['-s', serial, ...args])
  assert.equal(adb('shell', 'getprop', 'ro.build.version.sdk'), '36')
  // Don't take the foreground away from another shared-device run.
  const launcher = adb('shell', 'cmd', 'package', 'resolve-activity', '--brief', '-a', 'android.intent.action.MAIN',
    '-c', 'android.intent.category.HOME').split('\n').at(-1)!.split('/')[0]
  let idle = false
  for (let i = 0; i < 10; i++) {
    const foreground = adb('shell', 'dumpsys', 'window').match(/mCurrentFocus=Window\{[^}]*? u\d+ ([\w.]+)\//)?.[1]
    if (foreground === bundle || foreground === launcher) {
      idle = true
      break
    }
    await sleep(1000)
  }
  assert(idle, 'Shared Android emulator busy or locked. Retry when the launcher is visible.')
  const result = adb('install', '-r', output)
  assert(result.includes('Success'), result)
  const test = adb('shell', 'am', 'instrument', '-w', '-e', 'run', input.run, bundle + '/.Proof')
  assert(test.includes('report=' + input.run), test || 'Missing instrumentation report')
  for (const [suffix, local] of [['json', 'native.json'], ['png', 'conflict.png']]) {
    const body = execFileSync('adb', ['-s', serial, 'exec-out', 'run-as', bundle, 'cat', 'files/' + input.run + '.' + suffix],
      { timeout: 10000, maxBuffer: 16 * 1024 * 1024 })
    writeFileSync(join(input.dir, local), body)
  }
  return { build: 'android-' + digest(output), device: 'Android API 36 emulator' }
}
