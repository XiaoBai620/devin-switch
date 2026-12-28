"""把"GitHub 下载的 ZIP 解压目录"里的改动同步到带 .git 的克隆,之后在克隆里提交/发布。

用法: python scripts/sync_to_clone.py [源目录=当前目录] [克隆目录=桌面\\devin-switch-release]
克隆不存在就自动 clone,存在就 git pull --ff-only。克隆里有未提交改动、或源目录版本号低于克隆时中止。
"""
import json
import shutil
import subprocess
import sys
from pathlib import Path

REPO = 'https://github.com/XiaoBai620/devin-switch.git'
SKIP = {'.git', 'node_modules'}
SKIP_FILES = {'accounts.local.txt'}


def git(clone, *args):
    return subprocess.run(['git', '-C', str(clone), *args], check=True, capture_output=True, text=True).stdout.strip()


def version(root):
    return tuple(int(n) for n in json.loads((root / 'package.json').read_text(encoding='utf8'))['version'].split('.'))


def files(root):
    return {p.relative_to(root) for p in root.rglob('*') if p.is_file() and not SKIP & set(p.relative_to(root).parts)
            and p.suffix != '.vsix' and p.name not in SKIP_FILES}


def main():
    src = Path(sys.argv[1] if len(sys.argv) > 1 else '.').resolve()
    clone = Path(sys.argv[2] if len(sys.argv) > 2 else Path.home() / 'Desktop' / 'devin-switch-release').resolve()
    if src == clone:
        sys.exit('源目录就是克隆目录,无需同步')
    if not clone.exists():
        subprocess.run(['git', 'clone', REPO, str(clone)], check=True)
    elif git(clone, 'status', '--porcelain'):
        sys.exit(f'克隆 {clone} 里有未提交的改动,先处理再同步')
    else:
        git(clone, 'pull', '--ff-only')
    if version(src) < version(clone):
        sys.exit(f'源目录版本 {version(src)} 低于克隆 {version(clone)}:这份 ZIP 不是最新的,请重新下载 ZIP 再改')
    for rel in files(src):
        dst = clone / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src / rel, dst)
    for rel in files(clone) - files(src):
        (clone / rel).unlink()
    git(clone, 'add', '-A')
    print(git(clone, 'diff', '--cached', '--stat', '--ignore-space-at-eol') or '没有差异')


main()
