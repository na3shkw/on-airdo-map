# 新しい回の取り込みの流れ

新しい回が配信されてから PR がレビュー待ちになるまでの流れは下記の通りです。

```mermaid
sequenceDiagram
    participant CF as Cloudflare Worker
    participant ING as ingest.yml
    participant PR as PR (GitHub)
    participant TR as transcribe.yml
    participant CK as Colab / Kaggle
    participant GD as Google ドライブ
    participant CL as Claude

    Note over CF: cron 起動
    CF->>+ING: workflow_dispatch で起動
    ING->>ING: RSS から新しい回を取得
    ING->>PR: ブランチを push して Draft PR を作成
    ING->>PR: needs transcription ラベルを付与
    deactivate ING
    Note over PR: Draft / needs transcription

    PR-->>+TR: ラベル付与で起動
    TR->>+CK: 回番号を渡して文字起こしを依頼<br>Colab 失敗時は Kaggle にフォールバック
    CK->>CK: RSS から音声を取得して文字起こし
    CK-->>-TR: 文字起こし結果ファイル
    TR->>GD: 文字起こし結果ファイルをアップロード
    TR->>+CL: PR 番号を渡して起動（Webhook）
    TR->>PR: needs transcription ラベルを削除
    deactivate TR
    Note over PR: Draft

    CL->>PR: 差分を取得
    CL->>GD: 文字起こし結果ファイルを取得
    CL->>CL: 紹介物の校正、座標の候補探し
    CL->>PR: 校正のコミットを push
    CL->>PR: 結果をコメント
    CL->>PR: Ready for review にする
    deactivate CL
    Note over PR: Ready for review
```

## 関連ファイル

| 工程 | 関連ファイル |
|---|---|
| 起動 | [worker/src/index.ts](../worker/src/index.ts)、[worker/wrangler.jsonc](../worker/wrangler.jsonc)（[worker/README.md](../worker/README.md)） |
| 取り込み | [.github/workflows/ingest.yml](../.github/workflows/ingest.yml)、[scripts/fetch-episodes.mjs](../scripts/fetch-episodes.mjs) |
| 文字起こし | [.github/workflows/transcribe.yml](../.github/workflows/transcribe.yml)、[transcribe/](../transcribe/README.md) |
| 校正 | [.claude/skills/ingest-episode/SKILL.md](../.claude/skills/ingest-episode/SKILL.md) |

## 途中で止まったとき

- 文字起こしは `transcribe.yml` の手動再実行でやり直せます。
  - 回番号と PR 番号を入力すると校正のタスクも起動します。
  - PR 番号を省くと、アップロードまでで止まります。
- 校正のコミットがすでにある PR で校正のタスクを起動しても何も実行しません。
- 校正のタスクが中断されたときは理由が PR のコメントに報告されます。
- 座標を決定できなかったスポットは `coords` が `null` のままになります。
