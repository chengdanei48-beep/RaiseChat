-- 同じワークスペース・招待先ユーザー名へのpending招待の重複作成を防ぐ(部分一意インデックス)。
-- status='pending'の行のみを対象とすることで、メンバーが後で抜けた場合などに
-- 同じユーザー名への再招待(新しいpending行の作成)を妨げないようにする。
CREATE UNIQUE INDEX "invitations_workspace_id_invited_username_pending_key"
  ON "invitations"("workspace_id", "invited_username")
  WHERE "status" = 'pending';
