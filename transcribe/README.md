# transcribe

エピソードの音声を文字起こしするスクリプトです。RSS に載っていない紹介物を拾ったり、RSS の誤りを直したりするために使います。

`transcribe.py` は、RSS から指定した回の音声を取得し、[ReazonSpeech](https://github.com/reazon-research/ReazonSpeech)（nemo-v2）で文字起こしします。結果は次の 2 つのファイルに書き出します。

- `transcript-<回番号>.json`: 区間ごとの開始・終了の秒と本文、区切った位置（`cuts`）、取りこぼしの疑いがある空き（`gaps`）
- `transcript-<回番号>.txt`: `[mm:ss] 本文` の可読性の高い形式

文字起こしは番組の内容そのもののため、公開される場所に読める形で置かないようにします。

| ファイル | 内容 |
|---|---|
| `transcribe.py` | 文字起こしの本体。Colab や Kaggle などの GPU の利用できる環境で動く |
| `run_colab.py` | `transcribe.py` を Google Colab で動かし、結果を取り出す |
| `run_kaggle.py` | `transcribe.py` を Kaggle に push して動かし、結果を取り出して復号する |
| `upload_drive.py` | 文字起こしの結果を Google ドライブのフォルダにアップロードする |
| `pyproject.toml`、`uv.lock` | `run_colab.py`・`run_kaggle.py`・`upload_drive.py` が使うライブラリ |

## 実行方法

Colab と Kaggle のどちらでも動かせます。2 つのスクリプトは同じ使い方で、結果も同じ形（`out/transcript-<回番号>.json` と `.txt`）です。処理の流れは、各スクリプトの先頭のコメントを参照してください。

スクリプトは `uv run --project transcribe` で実行します。Colab CLI と Kaggle CLI を含む依存は、`pyproject.toml` に従って uv がインストールします。

### GitHub Actions で動かす

ワークフロー `transcribe.yml` は、次のどちらかで起動します。Colab で失敗したときは Kaggle で動かし、結果を Google ドライブにアップロードします。

- **ラベル**: 取り込みの PR（`ingest/episode-<回>` のブランチ。複数の回は `_` 区切り）に `needs transcription` ラベルを付ける。アップロードのあと、校正のタスクを起動してラベルを外す。
- **手動実行**: 文字起こしのコードを直した PR を、取り込む前に試すときに使う。Actions の画面で実行するブランチを選ぶか、`gh workflow run transcribe.yml --ref <ブランチ> -f episode=<回> [-f pr=<PR の番号>]` を実行する。
  - `episode`: 回番号か公開日（`YYYY-MM-DD`）。複数はスペース区切り。
  - `pr`: 続きを進める取り込みの PR の番号。指定すると、ラベルのときと同じく校正のタスクを起動してラベルを外す。PR のブランチ名が `episode` と合わなければ止める。空なら、アップロードまでで止める。

手動実行は、選んだブランチのワークフローとコードで動きます。ワークフローは Environment `transcribe` のシークレットを使うため、選ぶブランチがその Environment で許可されている必要があります。

### 認証情報（Application Default Credentials）

Colab と Google ドライブで使います。ほかの用途の ADC と混ざらないよう、専用の gcloud の設定ディレクトリに作り、使うときだけ `GOOGLE_APPLICATION_CREDENTIALS` でそのファイルを指します。

```bash
CLOUDSDK_CONFIG=~/.config/on-airdo-map/gcloud gcloud auth application-default login --scopes=openid,https://www.googleapis.com/auth/cloud-platform,https://www.googleapis.com/auth/userinfo.email,https://www.googleapis.com/auth/colaboratory,https://www.googleapis.com/auth/drive.file
```

```bash
export GOOGLE_APPLICATION_CREDENTIALS=~/.config/on-airdo-map/gcloud/application_default_credentials.json
```

`colaboratory` は Colab に、`drive.file` は Google ドライブへのアップロード（`upload_drive.py`）に使います。

### Colab（run_colab.py）

```bash
uv run --project transcribe transcribe/run_colab.py 99
```

必要なもの:

- 上の認証情報

Colab CLI 0.8.0 は既定の認証が oauth2（毎回ブラウザでの許可が必要）なため、`colab` を手で使うときは `uv run --project transcribe colab --auth adc ...` のように `--auth adc` を付けます。

### Kaggle（run_kaggle.py）

```bash
uv run --project transcribe transcribe/run_kaggle.py 99 --kernel <Kaggleのユーザー名>/on-airdo-transcribe --key ~/.config/on-airdo-map/transcribe-key.pem
```

必要なもの:

- Kaggle CLI の認証（`uv run --project transcribe kaggle auth login`）と openssl
- 暗号化に使う証明書と、復号に使う秘密鍵（作り方は次の「暗号化について」）。
  - 証明書は、`--cert` でファイルを指定するか、環境変数 `TRANSCRIBE_CERT` に PEM の文字列を入れます。どちらもなければ `transcribe/recipient.pem` を利用します。
  - 秘密鍵は、`--key` でファイルを指定するか、環境変数 `TRANSCRIBE_PRIVATE_KEY` に PEM の文字列を入れます。`--kernel` も、環境変数 `KAGGLE_KERNEL` で指定できます。

### 暗号化について

push したカーネルからは Kaggle Secrets を読めない（[Kaggle/kaggle-cli#582](https://github.com/Kaggle/kaggle-cli/issues/582)）ため、Kaggle 側には認証情報を一切持たせず、結果は Output から取り出します。Output は Kaggle に残るので、`transcribe.py` は結果を証明書の公開鍵で暗号化（OpenSSL の CMS 形式、`.p7m`）し、平文は残しません。復号に使う秘密鍵は Kaggle に渡しません。

鍵と証明書は、次のように作ります。

```bash
openssl req -x509 -newkey rsa:3072 -nodes -keyout ~/.config/on-airdo-map/transcribe-key.pem \
  -out transcribe/recipient.pem -subj "/CN=on-airdo-map transcribe" -days 36500
```

## Google ドライブにアップロードする（upload_drive.py）

```bash
GOOGLE_CLOUD_QUOTA_PROJECT=<プロジェクトの ID> uv run --project transcribe transcribe/upload_drive.py --folder <フォルダの ID> out/transcript-99.json out/transcript-99.txt
```

フォルダに同じ名前のファイルがあれば上書きします。認証には、Colab と同じ認証情報を使います。

Drive の API をユーザーの認証情報で呼ぶには、利用を数える Google Cloud のプロジェクト（quota project）が要ります。Drive の API を有効にしたプロジェクトを用意し（課金の設定は要りません）、その ID を環境変数 `GOOGLE_CLOUD_QUOTA_PROJECT` で渡します。ADC を使うほかのプログラムまでこのプロジェクトで数えられないよう、`gcloud auth application-default set-quota-project` で ADC には設定しません。

`drive.file` のスコープでは、同じ認証情報で作ったフォルダにしかアップロードできません。アップロード先のフォルダは、ドライブの画面ではなく、次のように作ります（表示された ID を `--folder` に指定します。失敗したときはエラーの中身が表示されます）。作ったあとは、ドライブの画面で名前を変えたり、移動したりして構いません。

```bash
curl -s -X POST https://www.googleapis.com/drive/v3/files \
  -H "Authorization: Bearer $(CLOUDSDK_CONFIG=~/.config/on-airdo-map/gcloud gcloud auth application-default print-access-token)" \
  -H "x-goog-user-project: <プロジェクトの ID>" \
  -H "Content-Type: application/json" \
  -d '{"name": "ON-AIRDO 文字起こし", "mimeType": "application/vnd.google-apps.folder"}' | jq '.id // .error'
```

## ReazonSpeech の入れ方について

- Colab（`colab run`）は、スクリプトを Jupyter のカーネルの中で動かす。カーネルは起動時に `packaging` などを読み込み済みのため、同じ Python に pip で入れると、読み込み済みの版と入れ替わった版が混ざって import に失敗することがある。
- そのため `transcribe.py` は、システムのパッケージ（torch など）を使い回せる venv（`--system-site-packages`）を作って ReazonSpeech を入れ、自分の写しをその venv の Python で動かし直す。Colab でも Kaggle でも同じ動きになる。
- uv の venv はシステムのパッケージを入っているものと見なさず、torch などを入れ直して時間がかかるため、標準の `venv` と pip を使う。

## 区切り方について

- ReazonSpeech は長い音声をまとめて渡すと取りこぼすため、15〜25 秒ずつに区切る。
- 区切る位置は、その範囲で一番静かな瞬間（話の切れ目）にする。番組は BGM が流れ続けていて、無音がほとんどないため。
- 12 秒以上の空きは取りこぼしの疑いとして、前後を少し広げて 1 度だけ取り直す。残った空きは最後に一覧を表示する。
