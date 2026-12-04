"""transcribe.py を Kaggle で動かし、暗号化された結果を取り出して復号する。

使い方:
    uv run --project transcribe transcribe/run_kaggle.py <回> --kernel <ユーザー名>/<スラッグ> [--out <出力先>]

必要なもの: Kaggle CLI（認証済み）、openssl。

1. transcribe.py の写しを作り、引数（回、出力先、暗号化に使う証明書）を書き込む
2. 非公開・GPU・Internet ありのカーネルとして push する
3. 実行が終わるのを待ち、Output（暗号化された .p7m）を取り出す
4. 秘密鍵で復号し、<出力先>/transcript-<回>.json と .txt を書き出す

Kaggle Secrets は push したカーネルからは読めないので、Kaggle 側には認証情報を持たせない。
Kaggle の Output に残るのは暗号文だけで、復号に使う秘密鍵は Kaggle に渡さない。

暗号化に使う証明書は --cert（ファイル）か、環境変数 TRANSCRIBE_CERT（PEM の文字列）で渡す
（どちらもなければ transcribe/recipient.pem）。
秘密鍵は --key（ファイル）か、環境変数 TRANSCRIBE_PRIVATE_KEY（PEM の文字列）で渡す。
"""

import argparse
import json
import os
import subprocess
import tempfile
import time
from collections.abc import Callable
from pathlib import Path
from typing import Annotated

import typer

from transcribe import episode_key, output_names

HERE = Path(__file__).resolve().parent
SCRIPT = HERE / "transcribe.py"

CERT = HERE / "recipient.pem"  # 暗号化に使う証明書の既定
PLACEHOLDER = "PUSH_ARGS: list[str] = []"  # transcribe.py の実際の行（型注釈も含めて一致させる）

POLL_SEC = 30  # 実行状態を確かめる間隔（秒）
STATUS_RETRIES = 5  # 状態の確認が続けて何回失敗したらあきらめるか
START_GRACE_MIN = 5  # push してから実行が始まるのを待つ長さ（分）


def run(*cmd: str) -> str:
    """コマンドを実行し、標準出力を返す。"""
    return subprocess.run(cmd, check=True, capture_output=True, text=True).stdout


def build(workdir: Path, kernel: str, push_args: list[str]) -> None:
    """push するディレクトリ（transcribe.py の写しと kernel-metadata.json）を作る。"""
    source = SCRIPT.read_text(encoding="utf-8")
    if source.count(PLACEHOLDER) != 1:
        raise SystemExit(f"{SCRIPT.name} に「{PLACEHOLDER}」の行がちょうど 1 つありません")
    replaced = source.replace(PLACEHOLDER, f"PUSH_ARGS: list[str] = {push_args!r}")
    (workdir / SCRIPT.name).write_text(replaced, encoding="utf-8")
    slug = kernel.split("/", 1)[1]
    metadata = {
        "id": kernel,
        "title": slug,  # タイトルとスラッグが一致しないと push が失敗する
        "code_file": SCRIPT.name,
        "language": "python",
        "kernel_type": "script",
        "is_private": True,
        "enable_gpu": True,
        "enable_internet": True,
        "dataset_sources": [],
        "competition_sources": [],
        "kernel_sources": [],
    }
    (workdir / "kernel-metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")


def status(kernel: str) -> str:
    """kaggle kernels status の結果（COMPLETE、RUNNING など）。"""
    out = run("kaggle", "kernels", "status", kernel)
    return out.rsplit(".", 1)[-1].strip().strip('"').upper()


def wait(kernel: str, log: Callable[[str], None], timeout_min: int, pushed: bool = True) -> str:
    """実行が終わるのを待ち、最後の状態を返す。

    push の直後は、前の版の COMPLETE が返ることがあるので、まず QUEUED か RUNNING になるのを待つ
    （START_GRACE_MIN 分たっても一度もならなければ、そのときの状態を返す）。
    pushed=False（すでに push した版を待つだけ）のときは、終わった状態が返ればすぐ返す。
    状態の確認が一時的に失敗しても、STATUS_RETRIES 回続くまでは待ち続ける。
    """
    begin = time.monotonic()
    started, last, failures = not pushed, None, 0
    while time.monotonic() - begin < timeout_min * 60:
        try:
            s = status(kernel)
            failures = 0
        except subprocess.CalledProcessError as e:
            failures += 1
            reason = (e.stdout or e.stderr or "").strip().splitlines()[:1]
            log(f"状態を確認できませんでした（{failures}/{STATUS_RETRIES}）: {' '.join(reason)}")
            if failures >= STATUS_RETRIES:
                raise SystemExit("状態の確認が続けて失敗しました。Kaggle CLI の認証が切れていないか確かめてください"
                                 "（kaggle kernels list --mine）。--no-push で待つところからやり直せます")
            time.sleep(POLL_SEC)
            continue
        if s in ("QUEUED", "RUNNING"):
            if s != last:
                log(f"状態: {s}")  # QUEUED から RUNNING に変わった時刻で、GPU 待ちの長さがわかる
            started, last = True, s
        elif started or time.monotonic() - begin > START_GRACE_MIN * 60:
            return s
        time.sleep(POLL_SEC)
    raise SystemExit(f"{timeout_min} 分たっても終わりませんでした: {kernel}")


def kernel_log(outdir: Path) -> list[str]:
    """取り出したログから、transcribe.py が出した行だけを返す。"""
    lines = []
    for path in outdir.glob("*.log"):
        for entry in json.loads(path.read_text(encoding="utf-8")):
            text = entry.get("data", "").rstrip()
            if text.startswith("[") or "空き" in text or "Error" in text or "Traceback" in text:
                lines.append(text)
    return lines


def decrypt(src: Path, dest: Path, key_path: Path, cert_path: Path) -> None:
    run("openssl", "cms", "-decrypt", "-binary", "-inform", "DER",
        "-in", str(src), "-out", str(dest), "-inkey", str(key_path), "-recip", str(cert_path))


def check_episode(value: str) -> str:
    """<回> の形を確かめる（transcribe.py の episode_key のエラーを Typer のエラーにする）。"""
    try:
        return episode_key(value)
    except argparse.ArgumentTypeError as e:
        raise typer.BadParameter(str(e)) from None


def check_kernel(value: str) -> str:
    if "/" not in value:
        raise typer.BadParameter("<ユーザー名>/<スラッグ> の形で指定してください")
    return value


def main(
    episode: Annotated[str, typer.Argument(callback=check_episode,
                                           help="回番号（タイトルの「#99」）か、番号のない回は公開日（YYYY-MM-DD）")],
    kernel: Annotated[str, typer.Option(envvar="KAGGLE_KERNEL", callback=check_kernel,
                                        help="カーネルの ID（<ユーザー名>/<スラッグ>）")],
    cert: Annotated[Path | None, typer.Option(
        help=f"暗号化に使う証明書のファイル（なければ環境変数 TRANSCRIBE_CERT の PEM、それもなければ {CERT.name}）")] = None,
    key: Annotated[Path | None, typer.Option(
        help="復号に使う秘密鍵のファイル（なければ環境変数 TRANSCRIBE_PRIVATE_KEY の PEM）")] = None,
    out: Annotated[Path, typer.Option(help="出力先のディレクトリ")] = Path("out"),
    timeout_min: Annotated[int, typer.Option(
        help="実行が終わるのを待つ長さの上限（分）。バッチ実行は混むと GPU 待ちで長く待たされる")] = 240,
    no_push: Annotated[bool, typer.Option(
        "--no-push", help="push せず、すでに push した版が終わるのを待って取り出す（待っている途中で止まったとき用）")] = False,
) -> None:
    """transcribe.py を Kaggle で動かし、結果を取り出す。"""
    if not key and not os.environ.get("TRANSCRIBE_PRIVATE_KEY"):
        raise typer.BadParameter("--key か、環境変数 TRANSCRIBE_PRIVATE_KEY を指定してください", param_hint="--key")
    if cert:
        cert_pem = cert.read_text(encoding="utf-8")
    elif os.environ.get("TRANSCRIBE_CERT"):
        cert_pem = os.environ["TRANSCRIBE_CERT"]
    elif CERT.exists():
        cert_pem = CERT.read_text(encoding="utf-8")
    else:
        raise typer.BadParameter(f"--cert か、環境変数 TRANSCRIBE_CERT を指定してください（{CERT.name} もありません）",
                                 param_hint="--cert")

    started = time.monotonic()

    def log(msg: str) -> None:
        print(f"[{time.monotonic() - started:6.1f}s] {msg}", flush=True)

    with tempfile.TemporaryDirectory() as tmp_name:
        tmp = Path(tmp_name)
        push_dir, out_dir = tmp / "push", tmp / "output"
        push_dir.mkdir()
        out_dir.mkdir()

        if not no_push:
            build(push_dir, kernel, [episode, "--out", "/kaggle/working",
                                          "--encrypt-for", cert_pem])
            log(run("kaggle", "kernels", "push", "-p", str(push_dir)).strip())

        final = wait(kernel, log, timeout_min, pushed=not no_push)
        log(f"状態: {final}")
        run("kaggle", "kernels", "output", kernel, "-p", str(out_dir))
        for line in kernel_log(out_dir):
            print("  |", line)
        if final != "COMPLETE":
            raise SystemExit(f"Kaggle での実行が失敗しました（{final}）")

        encrypted = [out_dir / f"{name}.p7m" for name in output_names(episode)]
        encrypted = [p for p in encrypted if p.exists()]
        if not encrypted:
            raise SystemExit("Output に暗号化された結果がありません")
        key_path = key
        if key_path is None:
            key_path = tmp / "key.pem"
            key_path.touch(mode=0o600)
            key_path.write_text(os.environ["TRANSCRIBE_PRIVATE_KEY"], encoding="utf-8")
        cert_path = tmp / "cert.pem"
        cert_path.write_text(cert_pem, encoding="utf-8")
        out.mkdir(parents=True, exist_ok=True)
        for src in encrypted:
            decrypt(src, out / src.name.removesuffix(".p7m"), key_path, cert_path)
        log(f"{out} に復号した: {', '.join(p.name.removesuffix('.p7m') for p in encrypted)}")


if __name__ == "__main__":
    typer.run(main)
