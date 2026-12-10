"""ON-AIRDO の 1 回分の音声を、ReazonSpeech（nemo-v2）で文字起こしする。

使い方:
    python transcribe.py <回> [--out <出力先>] [--encrypt-for <証明書の PEM>]

GPU、ffmpeg、numpy、openssl がある環境（Colab や Kaggle の VM）で動かす。動かし方は README.md を参照。
<回> は回番号（タイトルの「#99」）か、番号のない回は公開日（UTC の YYYY-MM-DD）で指定する。
RSS からその回の音声を取得し、<出力先>/transcript-<回>.json と .txt を書き出す。

ReazonSpeech は VM の Python 環境へ直接インストールせず、仮想環境（venv）に導入して別プロセスで実行する。
Colab の実行機能はスクリプトを Jupyter カーネル内で動かすため、カーネルがすでに読み込んでいるパッケージ（packaging など）と、
pip で後から上書き・更新したパッケージが同一プロセス内で混在する。これにより、Colab では packaging の `_TrimmedRelease` に関する
ImportError などが起きる。
これを防ぐため、システム側のパッケージ（torch など）を参照できる仮想環境（`python -m venv --system-site-packages`）を作成して
ReazonSpeech を入れ、スクリプトのコピーをその仮想環境の `python` で別プロセスとして再実行する。Kaggle 環境でも同様の処理を行う。
なお、uv で作成した仮想環境はシステム側のパッケージを利用せず torch などを再インストールしようとするため、標準の `venv` と `pip` を使う。

文字起こしは番組の内容そのものなので、公開される場所や、実行後も残る場所に読める形で置かない。
結果を残る場所から取り出すしかないとき（run_kaggle.py。Kaggle の Output に残る）は、--encrypt-for で暗号化して置く。

区切り方:
    ReazonSpeech は長い音声をまとめて渡すと、発話の区間を丸ごと飛ばしたり、区間の時刻を残したまま
    中身だけを落としたりする。15〜25 秒ずつに区切るとほとんど起きない。
    番組は BGM が流れ続けていて無音がほとんどないので、音量の閾値ではなく、
    その範囲で相対的に一番静かな瞬間（話の切れ目）で区切る。
    それでも 1 回に 1 か所ほど抜けることがあるので、空きだけを区切り直して 1 度取り直す。
"""

import argparse
import email.utils
import inspect
import json
import linecache
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.request
import wave
import xml.etree.ElementTree as ET
from datetime import timezone
from pathlib import Path
from typing import TYPE_CHECKING, Any, TypedDict

if TYPE_CHECKING:
    from collections.abc import Callable

    import numpy as np

# 既定の出力先パス
OUT_DIR = Path("/tmp/out")

# venv の中で動かし直すとき、子プロセスに venv のパスを渡す環境変数。あれば venv の中で動いている
VENV_ENV = "TRANSCRIBE_VENV"
# 子プロセスに、親が動き始めた時刻（time.monotonic）を渡す環境変数。ログの経過時間を通しで数えるため
STARTED_ENV = "TRANSCRIBE_STARTED"

# kernels push で動かすときは引数を渡せないので、run_kaggle.py が push 用の写しでこの行を書き換える。
# 引数なしで実行されたときだけ使う。
PUSH_ARGS: list[str] = []

RSS_URL = "https://anchor.fm/s/fe6f8048/podcast/rss"
REAZONSPEECH = "git+https://github.com/reazon-research/ReazonSpeech.git#subdirectory=pkg/nemo-asr"

MIN_LEN = 15  # 1 回に文字起こしする長さの最短（秒）
MAX_LEN = 25  # 1 回に文字起こしする長さの最長（秒）。この間で一番静かな瞬間で区切る
FRAME = 0.05  # 音の大きさを測る単位（秒）
QUIET_SEC = 0.3  # この長さの平均で静かさを比べる（一瞬の小さい音より、短い間を優先する）

GAP_WARN = 12  # この秒数以上の空きを、取りこぼしの疑いとして取り直し、残ったものを記録する
RETRY_PAD = 3  # 空きを取り直すとき、前後に広げる長さ（秒）
SPEECH_CPS = 6  # 発話 1 秒あたりのおおよその文字数。中身が抜けた区間の判定に使う


class Segment(TypedDict):
    """文字起こしの区間（時刻は回の先頭からの秒）。"""

    start: float
    end: float
    text: str


# 取りこぼしの疑いがある空き（"from" は予約語なので、関数の形で定義する）
Gap = TypedDict("Gap", {"from": float, "to": float})


def run(*cmd: str) -> str:
    """コマンドを実行し、標準出力を返す。"""
    return subprocess.run(cmd, check=True, capture_output=True, text=True).stdout


def stream(*cmd: str, env: dict[str, str] | None = None) -> None:
    """コマンドを実行し、出力を 1 行ずつ print し直す。

    Jupyter のカーネルからは、子プロセスが直接書いた出力が見えないことがあるので、受け取って書き直す。
    """
    with subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=env) as proc:
        assert proc.stdout is not None
        for line in proc.stdout:
            print(line, end="", flush=True)
    if proc.returncode:
        raise subprocess.CalledProcessError(proc.returncode, cmd)


def own_source() -> str:
    """このスクリプトのソース。

    ファイルとして動いているときは __file__ から読む。
    Jupyter のセルとして動いているときは __file__ がないが、IPython がセルのソースを linecache に入れている。
    """
    file = globals().get("__file__")
    if file and Path(file).is_file():
        source = Path(file).read_text(encoding="utf-8")
    else:
        frame = inspect.currentframe()
        source = "".join(linecache.getlines(frame.f_code.co_filename)) if frame else ""
    if "def own_source" not in source:
        raise SystemExit("venv で動かし直すための、このスクリプトのソースを取得できませんでした")
    return source


def run_in_venv(argv: list[str], started: float, log: "Callable[[str], None]") -> None:
    """venv を作って ReazonSpeech を入れ、このスクリプトの写しをその venv の python で動かす。"""
    # 取得できないときに、インストールを待たずに止まるよう、先に取得する
    source = own_source()
    venv = Path(tempfile.mkdtemp(prefix="transcribe-venv-"))
    # --without-pip: ensurepip のない Python でも作れるようにする。pip はシステムのものを venv から使う
    run(sys.executable, "-m", "venv", "--without-pip", "--system-site-packages", str(venv))
    python = str(venv / "bin" / "python")
    stream(python, "-m", "pip", "install", "-q", "--disable-pip-version-check", REAZONSPEECH)
    log("ReazonSpeech を venv に入れた")
    script = venv / "transcribe.py"
    script.write_text(source, encoding="utf-8")
    env = {**os.environ, VENV_ENV: str(venv), STARTED_ENV: repr(started), "PYTHONUNBUFFERED": "1"}
    stream(python, str(script), *argv, env=env)


def episode_key(value: str) -> str:
    """<回> の引数の形を確かめる（回番号か、公開日の YYYY-MM-DD）。"""
    if not re.fullmatch(r"\d+|\d{4}-\d{2}-\d{2}", value):
        raise argparse.ArgumentTypeError("回番号（99）か公開日（2026-11-19）で指定してください")
    return value


def output_names(episode: str) -> tuple[str, str]:
    """書き出すファイルの名前（JSON とテキスト）。"""
    return f"transcript-{episode}.json", f"transcript-{episode}.txt"


def find_episode(key: str) -> tuple[str, str]:
    """RSS から回番号か公開日（UTC）が key の回を探し、(タイトル, 音声の URL) を返す。"""
    with urllib.request.urlopen(RSS_URL, timeout=30) as res:
        root = ET.fromstring(res.read())
    for item in root.iterfind("channel/item"):
        title = item.findtext("title", "")
        m = re.search(r"#\s*(\d+)", title)
        date = email.utils.parsedate_to_datetime(item.findtext("pubDate", "")).astimezone(timezone.utc).date().isoformat()
        enclosure = item.find("enclosure")
        if enclosure is not None and ((m and str(int(m.group(1))) == key) or date == key):
            return title, enclosure.get("url", "")
    raise SystemExit(f"RSS に {key} の回が見つかりません")


def to_wav(url: str, workdir: Path) -> tuple[Path, float]:
    """音声を取得し、16kHz モノラルの wav にして、そのパスと長さ（秒）を返す。"""
    src, wav = workdir / "episode.audio", workdir / "episode.wav"
    urllib.request.urlretrieve(url, src)
    run("ffmpeg", "-y", "-loglevel", "error", "-i", str(src), "-ac", "1", "-ar", "16000", str(wav))
    src.unlink()
    duration = float(run("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(wav)))
    return wav, duration


def loudness(wav: Path) -> "np.ndarray":
    """FRAME 秒ごとの音の大きさ（QUIET_SEC 秒の移動平均をとった平均二乗値）。"""
    import numpy as np

    with wave.open(str(wav)) as w:
        rate = w.getframerate()
        samples = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32)
    size = int(rate * FRAME)
    power = (samples[: len(samples) // size * size].reshape(-1, size) ** 2).mean(axis=1)
    k = max(1, round(QUIET_SEC / FRAME))
    return np.convolve(power, np.ones(k) / k, mode="same")


def cut_points(start: float, end: float, power: "np.ndarray") -> list[float]:
    """[start, end) を区切る位置の一覧（start と end を含む）。
    いまの位置から MIN_LEN〜MAX_LEN 秒先のうち、一番静かな瞬間で区切る。"""
    cuts = [start]
    while end - cuts[-1] > MAX_LEN:
        lo = int((cuts[-1] + MIN_LEN) / FRAME)
        hi = int((cuts[-1] + MAX_LEN) / FRAME)
        cuts.append(round((lo + int(power[lo:hi].argmin())) * FRAME, 2))
    cuts.append(end)
    return cuts


def transcribe_chunks(model: Any, wav: Path, cuts: list[float], workdir: Path) -> list[Segment]:
    """cuts で区切った音声を 1 つずつ文字起こしし、区間（時刻は回の先頭から）の一覧を返す。"""
    from reazonspeech.nemo.asr import audio_from_path, transcribe

    clip = workdir / "clip.wav"
    segments: list[Segment] = []
    for a, b in zip(cuts, cuts[1:]):
        run("ffmpeg", "-y", "-loglevel", "error", "-ss", str(a), "-t", str(b - a), "-i", str(wav), str(clip))
        for s in transcribe(model, audio_from_path(str(clip))).segments:
            segments.append({"start": round(s.start_seconds + a, 2), "end": round(s.end_seconds + a, 2), "text": s.text})
    return segments


def is_sparse(s: Segment) -> bool:
    """区間の長さに比べて文字が少なすぎる区間か（区間の時刻を残したまま、中身だけが抜けた疑い）。"""
    return (s["end"] - s["start"]) - len(s["text"]) / SPEECH_CPS >= GAP_WARN


def find_gaps(segments: list[Segment], duration: float) -> list[Gap]:
    """GAP_WARN 秒以上の空き（先頭と末尾、中身が抜けた疑いのある区間を含む）。
    音楽・ジングル・広告のこともあるが、取りこぼしの目安になる。"""
    gaps: list[Gap] = []
    covered = 0.0
    for s in segments + [{"start": duration, "end": duration, "text": ""}]:
        if is_sparse(s):
            continue
        if s["start"] - covered >= GAP_WARN:
            gaps.append({"from": round(covered, 2), "to": round(s["start"], 2)})
        covered = max(covered, s["end"])
    return gaps


def retry_gaps(model: Any, wav: Path, power: "np.ndarray", segments: list[Segment], gaps: list[Gap], duration: float,
               workdir: Path) -> tuple[int, list[Segment]]:
    """空きを、前後に RETRY_PAD 秒ずつ広げて区切り直して文字起こしし、空きに入る区間を足す。

    区切る位置が変わると拾えることがある。足した区間と重なる、中身が抜けた疑いのある区間は除く。
    足した区間の数と、新しい区間の一覧を返す。
    """
    added = []
    for g in gaps:
        a, b = max(0.0, g["from"] - RETRY_PAD), min(duration, g["to"] + RETRY_PAD)
        for s in transcribe_chunks(model, wav, cut_points(a, b, power), workdir):
            if g["from"] <= (s["start"] + s["end"]) / 2 < g["to"] and not is_sparse(s):
                added.append(s)
    kept = [
        s for s in segments
        if not (is_sparse(s) and any(x["start"] < s["end"] and s["start"] < x["end"] for x in added))
    ]
    return len(added), sorted(kept + added, key=lambda s: s["start"])


def encrypt(src: Path, cert_pem: str, dest: Path, workdir: Path) -> None:
    """src を証明書の公開鍵で暗号化して dest に書き出す（OpenSSL の CMS 形式。復号は run_kaggle.py）。"""
    cert = workdir / "recipient.pem"
    cert.write_text(cert_pem)
    run("openssl", "cms", "-encrypt", "-binary", "-aes256", "-outform", "DER",
        "-in", str(src), "-out", str(dest), str(cert))


def mmss(sec: float) -> str:
    return f"{int(sec // 60):02d}:{int(sec % 60):02d}"


def main() -> None:
    parser = argparse.ArgumentParser(description="ON-AIRDO の 1 回分を文字起こしする")
    parser.add_argument("episode", type=episode_key, help="回番号（タイトルの「#99」）か、番号のない回は公開日（YYYY-MM-DD）")
    parser.add_argument("--out", type=Path, default=OUT_DIR, help=f"出力先のディレクトリ（既定: {OUT_DIR}）")
    parser.add_argument("--encrypt-for", metavar="CERT_PEM",
                        help="この証明書（PEM の文字列）で暗号化して <名前>.p7m として書き出す。平文は残さない")
    argv = sys.argv[1:] or PUSH_ARGS
    args = parser.parse_args(argv)

    # venv で動かし直した子プロセスでは、親が動き始めた時刻から数える（time.monotonic はプロセスをまたいで共通）
    started = float(os.environ.get(STARTED_ENV) or time.monotonic())
    def log(msg: str) -> None:
        print(f"[{time.monotonic() - started:6.1f}s] {msg}", flush=True)

    if not os.environ.get(VENV_ENV):
        run_in_venv(argv, started, log)
        return

    title, audio_url = find_episode(args.episode)
    log(title)
    with tempfile.TemporaryDirectory() as tmp:
        workdir = Path(tmp)
        wav, duration = to_wav(audio_url, workdir)
        power = loudness(wav)
        cuts = cut_points(0.0, duration, power)
        log(f"音声 {mmss(duration)} を {len(cuts) - 1} 個に区切った")

        from reazonspeech.nemo.asr import load_model

        model = load_model(device="cuda")
        segments = transcribe_chunks(model, wav, cuts, workdir)
        gaps = find_gaps(segments, duration)
        log(f"{len(segments)} 区間を文字起こしした（{GAP_WARN}秒以上の空き {len(gaps)} か所）")
        if gaps:
            added, segments = retry_gaps(model, wav, power, segments, gaps, duration, workdir)
            gaps = find_gaps(segments, duration)
            log(f"空きを区切り直して取り直し、{added} 区間を足した（残った空き {len(gaps)} か所）")

        result = {"episode": args.episode, "title": title, "audio_url": audio_url, "duration": round(duration, 2),
                  "cuts": cuts, "gaps": gaps, "segments": segments}
        json_name, txt_name = output_names(args.episode)
        files = {
            json_name: json.dumps(result, ensure_ascii=False, indent=2),
            txt_name: "".join(f"[{mmss(s['start'])}] {s['text']}\n" for s in segments),
        }
        args.out.mkdir(parents=True, exist_ok=True)
        for name, text in files.items():
            if args.encrypt_for:
                plain = workdir / name
                plain.write_text(text, encoding="utf-8")
                encrypt(plain, args.encrypt_for, args.out / f"{name}.p7m", workdir)
            else:
                (args.out / name).write_text(text, encoding="utf-8")
        log(f"{args.out} に保存した: {', '.join(n + ('.p7m' if args.encrypt_for else '') for n in files)}")
    if gaps:
        print(f"{GAP_WARN}秒以上の空き（取りこぼしの疑い） {len(gaps)} か所:",
              ", ".join(f"{mmss(g['from'])}→{mmss(g['to'])}" for g in gaps))


if __name__ == "__main__":
    main()
