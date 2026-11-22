"""文字起こしのファイルを Google ドライブのフォルダにアップロードする。

使い方:
    uv run --project transcribe transcribe/upload_drive.py --folder <フォルダの ID> <ファイル>...

必要な環境変数（README.md を参照）:
- GOOGLE_APPLICATION_CREDENTIALS: drive.file のスコープ付きの Application Default Credentials のファイル
- GOOGLE_CLOUD_QUOTA_PROJECT: Drive の API を有効にした Google Cloud のプロジェクトの ID

フォルダに同じ名前のファイルがあれば上書きし、なければ作る。
drive.file のスコープでは、同じ認証情報で作ったフォルダにしかアップロードできない。
"""

import mimetypes
import os
import sys
from pathlib import Path
from typing import Annotated, Any

import google.auth
import typer
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload


def upload(drive: Any, folder: str, path: Path) -> str:
    """ファイルをアップロードする。同じ名前のファイルがあれば中身を上書きする。"""
    escaped = path.name.replace("\\", "\\\\").replace("'", "\\'")
    query = f"name = '{escaped}' and '{folder}' in parents and trashed = false"
    existing = drive.files().list(q=query, fields="files(id)").execute()["files"]
    media = MediaFileUpload(path, mimetype=mimetypes.guess_type(path.name)[0])
    if existing:
        drive.files().update(fileId=existing[0]["id"], media_body=media).execute()
        return "上書き"
    drive.files().create(body={"name": path.name, "parents": [folder]}, media_body=media, fields="id").execute()
    return "作成"


def main(
    files: Annotated[list[Path], typer.Argument(help="アップロードするファイル", exists=True, dir_okay=False)],
    folder: Annotated[str, typer.Option(envvar="DRIVE_FOLDER_ID", help="アップロード先のフォルダの ID")],
) -> None:
    """文字起こしのファイルを Google ドライブのフォルダにアップロードする。"""
    for name in ("GOOGLE_APPLICATION_CREDENTIALS", "GOOGLE_CLOUD_QUOTA_PROJECT"):
        if not os.environ.get(name):
            sys.exit(f"環境変数 {name} を指定してください")

    # GOOGLE_APPLICATION_CREDENTIALS の認証情報を読み、GOOGLE_CLOUD_QUOTA_PROJECT を quota project に設定する
    credentials, _ = google.auth.default()
    drive = build("drive", "v3", credentials=credentials)
    for path in files:
        print(f"{path.name}: {upload(drive, folder, path)}")


if __name__ == "__main__":
    typer.run(main)
