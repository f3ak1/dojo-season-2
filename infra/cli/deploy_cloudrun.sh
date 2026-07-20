#!/usr/bin/env bash
set -euo pipefail

# ログ出力設定
LOG_DIR="$(dirname "$0")/logs"
mkdir -p "$LOG_DIR"
SCRIPT_NAME=$(basename "$0" .sh)
LOG_FILE="${LOG_DIR}/${SCRIPT_NAME}.log"

echo "=== Execution started at $(date '+%Y-%m-%d %H:%M:%S') ===" >> "$LOG_FILE"
exec > >(tee -a "$LOG_FILE") 2>&1

# 統一コンテナデプロイスクリプト (Cloud Run / Artifact Registry)

PROJECT_ID=$(gcloud config get-value project 2>/dev/null || echo "")
if [ -z "$PROJECT_ID" ]; then
    echo "エラー: GCPプロジェクトが設定されていません。'gcloud config set project [PROJECT_ID]' を実行してください。"
    exit 1
fi

REGION="us-central1"
REPO_NAME="asset-nav-images"
SERVICE_NAME="asset-navigator-poc"
IMAGE_TAG="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO_NAME}/${SERVICE_NAME}:latest"

echo "=== 統一コンテナのビルドと Cloud Run へのデプロイを開始します ==="

# 1. ローカル Docker ビルド
echo "[1/3] ルートの Dockerfile を使用して統合コンテナイメージをビルドしています..."
# スクリプトの場所からプロジェクトルートへ移動
ROOT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT_DIR"

docker build -t "$IMAGE_TAG" -f Dockerfile .

# 2. Artifact Registry へのプッシュ
echo "[2/3] Artifact Registry へイメージをプッシュしています..."
gcloud auth configure-docker "${REGION}-docker.pkg.dev" --quiet
docker push "$IMAGE_TAG"

# 3. Cloud Run へのデプロイ
# SQLite のデータ一貫性を保つため (複数インスタンスでDBが分裂しないよう)、最大インスタンス数を 1 に制限します。
echo "[3/3] Cloud Run へサービスをデプロイしています..."
gcloud run deploy "$SERVICE_NAME" \
    --image="$IMAGE_TAG" \
    --platform=managed \
    --region="$REGION" \
    --allow-unauthenticated \
    --port=8080 \
    --memory=512Mi \
    --cpu=1 \
    --max-instances=1 \
    --project="$PROJECT_ID"

# 4. Artifact Registry の古いイメージ（タグ無し）を削除してクリーンアップ
echo "[4/4] Artifact Registry 内の古い（タグ無しの）コンテナイメージを削除しています..."
IMAGE_PATH="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO_NAME}/${SERVICE_NAME}"
UNTAGGED_DIGESTS=$(gcloud artifacts docker images list "$IMAGE_PATH" --include-tags --filter="-tags:*" --format="value(version)" 2>/dev/null || true)

if [ -n "$UNTAGGED_DIGESTS" ]; then
    for DIGEST in $UNTAGGED_DIGESTS; do
        echo "古いイメージを削除中: $DIGEST"
        # エラーが発生してもデプロイ自体を失敗させないよう '|| true' を付与
        gcloud artifacts docker images delete "${IMAGE_PATH}@${DIGEST}" --delete-tags --quiet || true
    done
    echo "古いイメージの削除が完了しました。"
else
    echo "削除対象の古いイメージはありません。"
fi

echo "=== Cloud Run へのデプロイが完了しました ==="
