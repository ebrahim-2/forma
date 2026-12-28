#!/usr/bin/env python3
"""Verify an existing macOS Forma build and prepare archives from a clean checkout."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import sqlite3
import stat
import subprocess
import sys
import tempfile
import zipfile
import zlib

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_APP = ROOT / 'src-tauri/target/release/bundle/macos/Forma.app'
SAMPLES = {'roster', 'wayfare', 'service', 'field-notes', 'paper-post', 'relay', 'meridian'}
# Generated fixtures are pinned separately from their editable inputs.
BRIEF = '59d3e2bb450fac89865c3146c2a33088817a9ab860ae38e50b29d4f0bafd83e6'
FDL_INPUT = '1623eff099eac22ea54d25ff3a038d9b8437ec2d92ad161d58ef14d4c91cec19'
FDL_OUTPUT = '2e69759dd7a36b591ef1bcb4dae6da8fc6f30a1d2668affecb1da4236e5435b1'
DITTO = '/usr/bin/ditto'
CODESIGN = '/usr/bin/codesign'
XCRUN = '/usr/bin/xcrun'


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def run(*args):
    p = subprocess.run(args, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                       text=True, stdin=subprocess.DEVNULL)
    require(p.returncode == 0, p.stderr.strip() or 'Command failed: ' + str(args[0]))
    return (p.stdout or p.stderr).strip()


def git(*args):
    return run('git', '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', *args)


def sha(path):
    h = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()


def read(path):
    return json.loads(path.read_bytes())


def project(tag):
    require(sys.platform == 'darwin', 'Run release verification on macOS')
    require(Path(git('rev-parse', '--show-toplevel')).resolve() == ROOT, 'Run from the Forma repository')
    require(not git('status', '--porcelain=v1', '--untracked-files=all'), 'Commit all changes before packaging')
    head = git('rev-parse', '--verify', 'HEAD^{commit}')
    version = read(ROOT / 'package.json')['version']
    require(re.fullmatch(r'\d+\.\d+\.\d+', version), 'Expected a stable semantic version')
    lock = read(ROOT / 'package-lock.json')
    cfg = read(ROOT / 'src-tauri/tauri.conf.json')
    for other in [cfg['version'], lock['version'], lock['packages']['']['version']]:
        require(other == version, 'Version mismatch between Tauri and npm metadata')
    for name in ['Cargo.toml', 'Cargo.lock']:
        text = (ROOT / 'src-tauri' / name).read_text()
        require('name = "forma-desktop"\nversion = "' + version + '"' in text, name + ' version mismatch')
    if tag:
        require(tag == 'v' + version, 'Expected tag v' + version)
        ref = 'refs/tags/' + tag + '^{commit}'
        require(git('rev-parse', '--verify', ref) == head, 'Release tag does not point to HEAD')
    return version, head, cfg


def tree_checksum(sources):
    h = hashlib.sha256()
    for path in sorted(sources.rglob('*')):
        if path.is_file() and not path.name.startswith('.'):
            h.update((path.relative_to(sources).as_posix() + '\0' + sha(path)).encode())
    return h.hexdigest()


def verify_history(folder, rows):
    # Inspect raw blob data only. Never check out or execute files from the seed.
    config = (folder / 'config').read_text()
    require(all(line.strip() == '[core]' or re.fullmatch(
        r'\s*(repositoryformatversion|filemode|bare|ignorecase|precomposeunicode)\s*=\s*(0|true|false)',
        line) for line in config.splitlines()), 'Unexpected Git configuration in seed')
    args = ['--git-dir=' + str(folder)]
    head = rows[-1]['revision']
    require(git(*args, 'rev-parse', 'HEAD') == head, 'Unexpected sample HEAD')
    files = {'HEAD', 'config', 'refs/heads/main'}
    for entry in git(*args, 'rev-list', '--objects', '--no-object-names', head).splitlines():
        files.add('objects/' + entry[:2] + '/' + entry[2:])
    require({p.relative_to(folder).as_posix() for p in folder.rglob('*') if p.is_file()} == files,
            'Unexpected sample history files')
    for row in rows:
        revision = row['revision']
        require(git(*args, 'show', '-s', '--no-show-signature', '--format=%P', revision)
                == (row['parent'] or ''), 'Unexpected sample parent')
        identity = git(*args, 'show', '-s', '--no-show-signature', '--format=%an <%ae>', revision)
        require(identity == 'Forma <studio@localhost>', 'Unexpected sample author')
        entries = git(*args, 'ls-tree', '-rz', revision).split('\0')
        tree = {}
        for item in filter(None, entries):
            info, name = item.split('\t', 1)
            require(info.startswith('100644 blob '), 'Unsupported sample object')
            tree[name] = info.split()[2]
        # Read the loose objects directly so no external filters are involved.
        h = hashlib.sha256()
        for name, oid in sorted(tree.items()):
            inflater = zlib.decompressobj()
            raw = inflater.decompress((folder / 'objects' / oid[:2] / oid[2:]).read_bytes(), 9 * 1024 * 1024)
            require(inflater.eof and not inflater.unused_data, 'Invalid sample object')
            blob = raw.split(b'\0', 1)[1]
            require(hashlib.sha1(raw).hexdigest() == oid, 'Damaged sample object')
            if name == 'project.json':
                require(json.loads(blob) == json.loads(row['project']), 'Unexpected sample metadata')
            h.update((name + '\0' + hashlib.sha256(blob).hexdigest()).encode())
        require(h.hexdigest() == row['checksum'], 'Sample history and database disagree')


def consistency_check(data):
    """Match the compact peer audit saved by the sample's verification step."""
    counters = {'measured', 'compared', 'unpaired', 'total'}
    require(isinstance(data, dict) and set(data) == counters | {'typography', 'complete', 'findings'}
            and all(type(data[k]) is int and data[k] >= 0 for k in counters)
            and isinstance(data['complete'], bool), 'Unexpected Sera peer audit')
    typography = data['typography']
    require(isinstance(typography, dict) and set(typography) == {'checked', 'unsupported', 'limited'}
            and all(type(typography[k]) is int and typography[k] >= 0 for k in ('checked', 'unsupported'))
            and isinstance(typography['limited'], bool), 'Unexpected Sera typography audit')
    findings = data['findings']
    require(isinstance(findings, list) and len(findings) <= 8 and all(
        isinstance(f, dict) and set(f) == {'key', 'code', 'detail', 'repair'}
        and all(isinstance(v, str) for v in f.values()) for f in findings), 'Unexpected Sera audit finding')


def review_check(rows, events, qa):
    workflow = ROOT / 'evaluation/workflow'
    planning = read(workflow / 'sera.json')
    assessment = read(workflow / 'sera-critique.json')
    require([e['kind'] for e in events] == ['work'] * 5 + ['review'], 'Unexpected Sera events')
    brief, design = rows
    entries = [json.loads(e['data']) for e in events]
    project_data = json.loads(design['project'])
    product = project_data['product']
    scope = ['service', project_data['brief'], product['mode'], product['audience'], project_data['platforms']]
    for n, (event, item) in enumerate(zip(events, entries)):
        rev = (brief if n < 3 else design)['revision']
        require(item['revision'] == rev == event['revision'] and item['id'] == event['id'],
                'Misplaced Sera event')
        if n < 5:
            require(item['choice'] is None and json.loads(item['scope']) == scope
                    and set(item) == {'revision', 'id', 'data', 'choice', 'scope', 'at'},
                    'Unexpected sample choice or data')
    require([e['data'] for e in entries[:3]] == planning, 'Unexpected Sera planning notes')
    check = entries[3]['data']
    require(set(check) == {'kind', 'summary', 'ok', 'at', 'cases', 'audited', 'counts', 'issues', 'consistency'}
            and len(check['issues']) <= 30 and all(set(issue) <= {'code', 'key', 'detail', 'repair'}
                                                for issue in check['issues']),
            'Unexpected Sera verification fields')
    consistency_check(check['consistency'])
    require(check['kind'] == 'verification' and check['ok'] and check['at'] == qa['at']
            and check['cases'] == len(qa['cases']) and check['audited'] > 0 and check['counts']['error'] == 0,
            'Missing or stale Sera verification')
    require(entries[4]['data'] == assessment and assessment['decision'] == 'present'
            and assessment['method'] == 'independent', 'Unexpected Sera assessment')
    invitation = entries[5]
    require(set(invitation) == {'id', 'revision', 'note', 'workId', 'at'}
            and invitation['workId'] == entries[4]['id'] and invitation['note'] == assessment['summary'],
            'Unexpected Sera review invitation')


def seed_check(seed):
    require(all(not p.is_symlink() for p in seed.rglob('*')), 'Unexpected link in seed')
    require({p.name for p in seed.iterdir()} == {'projects', 'previews', 'reports'}, 'Unexpected seed contents')
    for group in seed.iterdir():
        require({p.name for p in group.iterdir()} == SAMPLES, 'Only the seven examples may ship')
    for name in sorted(SAMPLES):
        project_dir = seed / 'projects' / name
        require({p.name for p in project_dir.iterdir()} == {'records.sqlite', 'history.git'},
                'Unexpected sample content')
        dbpath = project_dir / 'records.sqlite'
        db = sqlite3.connect(dbpath.as_uri() + '?mode=ro&immutable=1', uri=True)
        db.row_factory = sqlite3.Row
        try:
            db.execute('PRAGMA trusted_schema=OFF')
            require(db.execute('PRAGMA quick_check').fetchone()[0] == 'ok', 'Damaged sample database')
            tables = {r[0] for r in db.execute("SELECT name FROM sqlite_schema WHERE type='table'")}
            require(tables == {'revisions', 'events', 'assets', 'dependencies'}
                    and db.execute('SELECT COUNT(*) FROM assets').fetchone()[0] == 0, 'Unexpected sample records')
            events = db.execute('SELECT * FROM events ORDER BY seq').fetchall()
            rows = db.execute('SELECT * FROM revisions ORDER BY seq').fetchall()
        finally:
            db.close()
        requests = (['example-service-brief'] if name == 'service' else []) + ['example-' + name]
        require([r['request'] for r in rows] == requests, 'Unexpected seed revisions')
        require(all(re.fullmatch('[0-9a-f]{40}', r['revision']) for r in rows), 'Invalid seed revision')
        require(rows[0]['parent'] is None, 'Unexpected prior history')
        if name == 'service':
            require(rows[1]['parent'] == rows[0]['revision'] and rows[0]['checksum'] == BRIEF,
                    'Unexpected Sera brief')
        else:
            require(not events, 'Unexpected sample feedback')
        revision = rows[-1]['revision']
        sources = ROOT / 'examples' / ('motion' if name == 'paper-post' else name)
        source = tree_checksum(sources)
        if name == 'field-notes':
            require(source == FDL_INPUT, 'Review changed FDL fixture before packaging')
            source = FDL_OUTPUT
        require(source == rows[-1]['checksum'], 'Stale bundled example: ' + name)
        verify_history(project_dir / 'history.git', rows)
        report = seed / 'reports' / name / revision
        require({p.name for p in report.parent.iterdir()} == {revision}, 'Unexpected report revision')
        qa = read(report / 'report.json')
        require(qa['ok'] and qa['revision'] == revision and qa['cases'], 'Missing or failing QA')
        images = {'report.json'}
        for case in qa['cases']:
            image = case['screenshot']
            require(case['status'] == 'passed' and re.fullmatch(r'[\w.-]+\.png', image)
                    and (report / image).is_file(), 'Missing example screenshot')
            images.add(image)
        require({p.name for p in report.iterdir()} == images, 'Unexpected report asset')
        previews = seed / 'previews' / name
        expected = {r['revision'] + '/' + d['id'] + '.html'
                    for r in rows for d in json.loads(r['project'])['directions']}
        require({p.relative_to(previews).as_posix() for p in previews.rglob('*') if p.is_file()} == expected,
                'Unexpected or missing sample preview')
        if name == 'service':
            review_check(rows, events, qa)


def inspect_app(app, metadata, signed=False):
    version, _, cfg = metadata
    require(app.is_dir() and not app.is_symlink() and app.name == 'Forma.app', 'Expected a local Forma.app')
    for path in app.rglob('*'):
        require(not path.is_symlink() and (path.is_dir() or path.is_file()), 'Unexpected bundle link or object')
    contents = app / 'Contents'
    plist = plistlib.loads((contents / 'Info.plist').read_bytes())
    expected = {'CFBundleIdentifier': cfg['identifier'], 'CFBundleShortVersionString': version,
                'CFBundleVersion': version, 'CFBundleExecutable': 'forma-desktop',
                'CFBundleName': 'Forma', 'LSMinimumSystemVersion': cfg['bundle']['macOS']['minimumSystemVersion']}
    for name, value in expected.items():
        require(plist.get(name) == value, name + ' mismatch, rebuild release app')
    binary = contents / 'MacOS/forma-desktop'
    require(os.access(binary, os.X_OK) and b'FORMA_RESULT ' not in binary.read_bytes(),
            'Expected a production desktop build. Run npm run desktop:build after desktop:check.')
    arch = sorted(run('/usr/bin/lipo', '-archs', binary).split())
    require(arch and set(arch) <= {'arm64', 'x86_64'}, 'Unexpected CPU architecture')
    run(CODESIGN, '--verify', '--deep', '--strict', '--all-architectures', app)
    details = run(CODESIGN, '--display', '--verbose=4', app)
    require('runtime)' in details, 'Missing hardened runtime')
    if signed:
        require('Authority=Developer ID Application:' in details and 'Timestamp=' in details,
                'Expected a timestamped Developer ID signature')
        run(XCRUN, 'stapler', 'validate', app)
        run('/usr/sbin/spctl', '--assess', '--type', 'execute', app)
    else:
        require('Signature=adhoc' in details, 'Use the regular ad hoc desktop build as input')
    resources = contents / 'Resources'
    require(sha(resources / 'LICENSE') == sha(ROOT / 'LICENSE'), 'License mismatch')
    notices = 'Third-Party.txt'
    require(sha(resources / notices) == sha(ROOT / 'src-tauri' / notices), 'Third-party notices mismatch')
    seed_check(resources / 'seed')
    return '-'.join(arch)


def archive_source(path, head, prefix):
    entries = git('ls-tree', '-r', '--full-tree', '-z', head).split('\0')
    names = set()
    for entry in entries:
        if not entry:
            continue
        info, name = entry.split('\t', 1)
        require(info.startswith(('100644 blob ', '100755 blob ')), 'Unexpected source link or submodule')
        require(not re.search(r'(^|/)(\.env([.-].*)?|\.forma|\.desktop-build|node_modules|target|\.npmrc|'
                              r'credentials|dist)(/|$)|\.(p12|p8|pem|key|mobileprovision|sqlite|jks)$', name, re.I),
                'Review unexpected tracked file: ' + name)
        names.add(prefix + name)
    git('-c', 'core.autocrlf=false', 'archive', '--format=zip', '-9', '--prefix=' + prefix,
        '--output=' + str(path), head)
    with zipfile.ZipFile(path) as archive:
        files = {i.filename for i in archive.infolist() if not i.is_dir()}
        require(files == names and archive.testzip() is None, 'Incomplete or corrupt source archive')
        require(archive.comment.decode() == head, 'Source archive revision mismatch')


def archive_local(app, path):
    # Fixed timestamps, modes, order and compression. No Finder or filesystem metadata.
    with zipfile.ZipFile(path, 'x') as archive:
        for f in sorted(app.rglob('*')):
            if f.is_file():
                entry = zipfile.ZipInfo(f.relative_to(app.parent).as_posix(), (2000, 1, 1, 0, 0, 0))
                entry.create_system = 3
                entry.external_attr = (stat.S_IFREG | (0o755 if os.access(f, os.X_OK) else 0o644)) << 16
                archive.writestr(entry, f.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)


def extract_verified(archive, tmp, metadata, signed):
    names = set()
    with zipfile.ZipFile(archive) as z:
        require(sum(i.file_size for i in z.infolist()) < 512 * 1024 * 1024, 'Oversize archive')
        for item in z.infolist():
            name = item.filename.rstrip('/')
            components = name.split('/')
            kind = stat.S_IFMT(item.external_attr >> 16)
            require(components[0] in (['Forma.app', '__MACOSX'] if signed else ['Forma.app'])
                    and not {'', '.', '..'}.intersection(components) and '\\' not in name and ':' not in name
                    and kind in [0, stat.S_IFREG, stat.S_IFDIR] and name.casefold() not in names,
                    'Unsafe archive member')
            names.add(name.casefold())
        require(z.testzip() is None, 'Bad archive CRC')
    dest = tmp / 'extracted'
    dest.mkdir()
    run(DITTO, '-x', '-k', archive, dest)
    return inspect_app(dest / 'Forma.app', metadata, signed)


def sign_copy(app, tmp, args, metadata):
    copy = tmp / 'Forma.app'
    run(DITTO, app, copy)
    run(CODESIGN, '--force', '--sign', args.identity, '--options', 'runtime', '--timestamp', copy)
    run(CODESIGN, '--verify', '--deep', '--strict', copy)
    details = run(CODESIGN, '--display', '--verbose=4', copy)
    require('Authority=' + args.identity in details, 'Unexpected Developer ID certificate')
    upload = tmp / 'submission.zip'
    run(DITTO, '-c', '-k', '--keepParent', copy, upload)
    result = json.loads(run(XCRUN, 'notarytool', 'submit', upload, '--keychain-profile',
                            args.profile, '--wait', '--output-format', 'json'))
    require(result.get('status') == 'Accepted', 'Apple rejected submission ' + str(result.get('id')))
    run(XCRUN, 'stapler', 'staple', copy)
    inspect_app(copy, metadata, signed=True)
    return copy


def checksums(folder, names):
    return ''.join(sha(folder / name) + '  ' + name + '\n' for name in sorted(names))


def manifest(metadata, tag, arch, signed):
    version, head, cfg = metadata
    prefix = 'Forma-' + version
    label = 'notarized' if signed else 'local-adhoc'
    return dict(version=version, commit=head, tag=tag, bundle=cfg['identifier'], architecture=arch,
                signature=label, source=prefix + '-source.zip',
                app=f'{prefix}-macOS-{arch}-{label}.zip')


def verify(folder, metadata, tag, tmp, publishing=False):
    info = read(folder / 'release.json')
    arch = info['architecture']
    require(arch in ['arm64', 'arm64-x86_64', 'x86_64'], 'Invalid architecture')
    signed = info['signature'] == 'notarized'
    require(not publishing or signed, 'Publishing requires a notarized bundle')
    expected = manifest(metadata, tag, arch, signed)
    require(info == expected, 'Manifest, signature type or revision mismatch')
    names = ['release.json', info['source'], info['app']]
    require({p.name for p in folder.iterdir()} == set(names + ['SHA256SUMS'])
            and all(p.is_file() and not p.is_symlink() for p in folder.iterdir()), 'Unexpected release inputs')
    require((folder / 'SHA256SUMS').read_text() == checksums(folder, names), 'SHA-256 mismatch')
    reference = tmp / 'reference.zip'
    archive_source(reference, metadata[1], 'Forma-' + metadata[0] + '/')
    require(sha(reference) == sha(folder / info['source']), 'Source differs from the clean commit')
    actual = extract_verified(folder / info['app'], tmp, metadata, signed)
    require(actual == arch, 'Unexpected architecture after extraction')
    return info


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    subs = parser.add_subparsers(dest='mode', required=True)
    for mode in ['local', 'package', 'notarize', 'verify', 'prerelease', 'publish']:
        sub = subs.add_parser(mode)
        sub.add_argument('--out', type=Path, required=True, help='Release folder outside the repository')
        if mode in ['local', 'package', 'notarize']:
            sub.add_argument('--app', type=Path, default=DEFAULT_APP)
        if mode != 'local':
            sub.add_argument('--tag', required=mode != 'verify')
        if mode == 'notarize':
            sub.add_argument('--identity', required=True)
            sub.add_argument('--profile', required=True)
            sub.add_argument('--confirm-notarize', required=True)
        if mode in ['publish', 'prerelease']:
            sub.add_argument('--repo', required=True)
            sub.add_argument('--confirm-publish', required=True)
    args = parser.parse_args()
    tag = getattr(args, 'tag', None)
    metadata = project(tag)
    folder = args.out.resolve()
    require(ROOT not in [folder, *folder.parents], 'Choose a folder outside the checkout')
    uploading = args.mode in ['publish', 'prerelease']
    if uploading:
        require(re.fullmatch(r'[\w.-]+/[\w.-]+', args.repo)
                and args.confirm_publish == args.repo + '@' + tag, 'Confirm OWNER/REPO@TAG')
    if args.mode == 'notarize':
        require(args.confirm_notarize == tag and re.fullmatch(r'Developer ID Application: .+ \([A-Z0-9]{10}\)', args.identity)
                and re.fullmatch(r'[\w .][\w .-]{0,127}', args.profile), 'Confirm tag, Developer ID and profile')
    with tempfile.TemporaryDirectory(prefix='forma-package-', dir=folder.parent) as d:
        tmp = Path(d)
        if args.mode == 'verify' or uploading:
            info = verify(folder, metadata, tag, tmp, publishing=args.mode == 'publish')
            if uploading:
                remote = run('gh', 'api', 'repos/' + args.repo + '/commits/' + tag, '--jq', '.sha')
                require(remote == metadata[1], 'Remote tag mismatch')
                flags = ['--generate-notes', '--title', 'Forma ' + tag]
                if args.mode == 'prerelease':
                    require(info['signature'] == 'local-adhoc' and info['architecture'] == 'arm64',
                            'The preview channel expects a locally signed Apple silicon package')
                    notes = (
                        '**Developer preview for Apple silicon, macOS 13 or newer.** '
                        'The ZIP is ad hoc signed. Apple has not notarized this app. '
                        'macOS may block it. If so, use the browser setup or build from source.\n\n'
                        'Try Meridian to compare three trail booking flows. Open Relay to follow a delayed '
                        'launch. Explore light and dark modes, Quick actions, live SVGs and Google Fonts.\n\n'
                        '[Requirements and setup](https://github.com/' + args.repo + '/blob/' + tag +
                        '/README.md#quick-start) · [Interactive demo](https://ebrahim-2.github.io/forma/)'
                    )
                    flags = ['--prerelease', '--latest=false', '--title', 'Forma ' + tag +
                             ' · Mac developer preview', '--notes', notes]
                run('gh', 'release', 'create', tag, '--repo', args.repo, '--verify-tag',
                    *flags, *sorted(folder.iterdir()))
        else:
            require(not folder.exists(), 'Choose an unused output folder')
            app = args.app.absolute()
            arch = inspect_app(app, metadata)
            signed = args.mode == 'notarize'
            info = manifest(metadata, tag, arch, signed)
            stage = tmp / 'stage'
            stage.mkdir()
            archive_source(stage / info['source'], metadata[1], 'Forma-' + metadata[0] + '/')
            if signed:
                notarized = sign_copy(app, tmp, args, metadata)
                run(DITTO, '-c', '-k', '--keepParent', notarized, stage / info['app'])
            else:
                archive_local(app, stage / info['app'])
            (stage / 'release.json').write_text(json.dumps(info, indent=2) + '\n')
            names = [info['source'], info['app'], 'release.json']
            (stage / 'SHA256SUMS').write_text(checksums(stage, names))
            verify(stage, metadata, tag, tmp)
            require(metadata == project(tag) and not folder.exists(), 'Checkout or destination changed')
            stage.rename(folder)
    print(json.dumps(dict(info, output=str(folder), verified=True, published=uploading), indent=2))


if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError, KeyError, sqlite3.Error, zipfile.BadZipFile, zlib.error) as error:
        sys.exit('Release stopped. ' + str(error))
