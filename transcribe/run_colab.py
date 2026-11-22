"""transcribe.py を Google Colab の GPU で動かし、結果を取り出す。

使い方:
    uv run --project transcribe transcribe/run_colab.py <回> [--out <出力先>]

必要なもの: Colab CLI（google-colab-cli）と、Colab のスコープ付きの Application Default Credentials（README.md を参照）。

1. colab run で、新しい VM（GPU あり）に transcribe.py をアップロードして実行する（引数はそのまま渡せる）
2. VM の /tmp/out から transcript-<回>.json と .txt を取り出し、<出力先> に書き出す
3. 成功しても失敗しても VM を返す

Colab の VM は返すと消え、Kaggle の Output のように残る場所がないため暗号化はしない。
"""

import argparse
import os
import subprocess
import sys
from pathlib import Path
from typing import Annotated, Any

import typer

from transcribe import OUT_DIR, episode_key, output_names

SCRIPT = Path(__file__).resolve().parent / "transcribe.py"

GPU = "T4"  # 無料枠で使える GPU


def check_episode(value: str) -> str:
    """<回> の形を確かめる（transcribe.py の episode_key のエラーを Typer のエラーにする）。"""
    try:
        return episode_key(value)
    except argparse.ArgumentTypeError as e:
        raise typer.BadParameter(str(e)) from None


def colab(*args: str, check: bool = True, **kwargs: Any) -> subprocess.CompletedProcess[str]:
    return subprocess.run(["colab", "--auth", "adc", *args], stdin=subprocess.DEVNULL, check=check, text=True,
                          **kwargs)


def main(
    episode: Annotated[str, typer.Argument(callback=check_episode,
                                           help="回番号（タイトルの「#99」）か、番号のない回は公開日（YYYY-MM-DD）")],
    out: Annotated[Path, typer.Option(help="出力先のディレクトリ")] = Path("out"),
    timeout_min: Annotated[int, typer.Option(help="実行が終わるのを待つ長さの上限（分）。20分ほどの回で4分ほど")] = 60,
) -> None:
    """transcribe.py を Colab で動かし、結果を取り出す。"""
    session = f"onairdo-{episode}-{os.getpid()}"
    names = output_names(episode)
    try:
        # --keep: 終わったあとに結果を取り出すため、VM を残しておく（finally で返す）
        # --timeout 0: 既定では30秒出力がないと失敗扱いになり、ReazonSpeech を入れる間に引っかかる
        colab("run", "--gpu", GPU, "--keep", "--timeout", "0", "-s", session, str(SCRIPT), episode,
              timeout=timeout_min * 60)
        out.mkdir(parents=True, exist_ok=True)
        for name in names:
            colab("download", "-s", session, str(OUT_DIR / name), str(out / name))
    except subprocess.TimeoutExpired:
        sys.exit(f"{timeout_min} 分たっても終わりませんでした")
    except subprocess.CalledProcessError as e:
        sys.exit(f"Colab での実行が失敗しました（{' '.join(e.cmd[3:5])}）")
    finally:
        colab("stop", "-s", session, check=False, capture_output=True)
    print(f"{out} に保存した: {', '.join(names)}")


if __name__ == "__main__":
    typer.run(main)
