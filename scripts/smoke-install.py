"""Exercise trusted local release archives with a disposable home and project library."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time


def smoke(folder):
    root = Path(__file__).resolve().parents[1]
    info = json.loads((folder / 'release.json').read_text())
    tag = ['--tag', info['tag']] if info.get('tag') else []
    subprocess.run([sys.executable, root / 'scripts/release.py', 'verify', '--out', folder, *tag], check=True)
    with tempfile.TemporaryDirectory(prefix='Forma trial ') as directory:
        trial = Path(directory).resolve()
        home = trial / 'Home'
        home.mkdir()
        library = home / 'Design library'
        env = dict(os.environ, HOME=str(home), CODEX_HOME=str(home / '.codex'),
                   FORMA_HOME=str(library), npm_config_prefer_offline='true')
        env.setdefault('npm_config_cache', str(Path.home() / '.npm'))
        env.pop('FORMA_CODEX_BIN', None)
        for name in ['app', 'source']:
            subprocess.run(['/usr/bin/ditto', '-x', '-k', folder / info[name], trial], check=True)
        source = trial / ('Forma-' + info['version'])
        bundle = trial / 'Forma.app/Contents'
        shutil.copytree(bundle / 'Resources/seed', library)
        link = home / '.codex/skills/forma'

        def run(*args, **options):
            return subprocess.run(args, env=env, cwd=source, text=True, timeout=240, check=True, **options)

        run(source / 'Connect Forma.command')
        if not link.is_symlink() or not link.samefile(source / 'skills/forma'):
            raise RuntimeError('Skill did not resolve to this archive')
        run('npm', 'run', 'check')
        projects = json.loads(run(link / 'scripts/forma', 'list', capture_output=True).stdout)
        if len(projects) != 7:
            raise RuntimeError('Skill did not open all seven examples')
        # Exercise offline launch after disconnecting. Only the child we started is stopped.
        run(source / 'Disconnect Forma.command')
        if link.exists() or link.is_symlink() or not (library / 'projects/service').exists():
            raise RuntimeError('Unexpected disconnect result')
        with subprocess.Popen([bundle / 'MacOS/forma-desktop'], env=env, cwd=trial) as app:
            try:
                time.sleep(4)
                if app.poll() is not None:
                    raise RuntimeError('Desktop application exited during launch')
            finally:
                if app.poll() is None:
                    app.terminate()
                    try:
                        app.wait(timeout=10)
                    except subprocess.TimeoutExpired:
                        app.kill()
        print(json.dumps(dict(version=info['version'], commit=info['commit'], isolatedHome=True,
                              connected=True, projects=len(projects), disconnected=True,
                              launchSurvivedSeconds=4, machine='existing Mac')))


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit('Usage: python3 scripts/smoke-install.py /path/to/local-archive-folder')
    smoke(Path(sys.argv[1]).resolve())
