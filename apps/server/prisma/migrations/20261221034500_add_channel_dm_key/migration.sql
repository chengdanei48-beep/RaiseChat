-- AlterTable
ALTER TABLE "channels" ADD COLUMN     "dm_key" VARCHAR(73);

-- CreateIndex
CREATE UNIQUE INDEX "channels_workspace_id_dm_key_key" ON "channels"("workspace_id", "dm_key");

